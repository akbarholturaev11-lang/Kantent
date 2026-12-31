"""Refresh the read-only MCP declarations (no tool calls, credentials or approval).
Default is a CI-friendly comparison; --write is the explicit maintainer update."""
import json, os, pathlib, subprocess, sys, tempfile
from threading import Timer
ROOT=pathlib.Path(__file__).resolve().parents[3]
OUTPUT=ROOT/'cloud/auth-worker/src/canonical-tool-declarations.json'
def main():
    if sys.argv[1:] not in ([], ['--write']): raise SystemExit('use --write or no arguments')
    with tempfile.TemporaryDirectory(prefix='kantent-schema-') as home:
        proc=subprocess.Popen(['node','scripts/mcp-server.mjs'],cwd=ROOT,env={'PATH':os.environ['PATH'],'HOME':home,'TMPDIR':home},
                              stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
        timer=Timer(30,proc.kill);timer.start()
        try:
            def send(value):
                proc.stdin.write(json.dumps(value)+'\n');proc.stdin.flush()
            def call(rid,method,params):
                send({'jsonrpc':'2.0','id':rid,'method':method,'params':params})
                for line in proc.stdout:
                    row=json.loads(line)
                    if row.get('id')==rid:return row['result']
                raise ValueError('MCP process exited before complete schema read')
            init=call(1,'initialize',{'protocolVersion':'2025-03-26','capabilities':{},'clientInfo':{'name':'kantent-schema-generator','version':'1'}})
            if init['serverInfo']['name']!='hsk-ai-content':raise ValueError('wrong source')
            send({'jsonrpc':'2.0','method':'notifications/initialized'})
            tools=[];cursor=None
            for i in range(10):
                res=call(i+2,'tools/list',{'cursor':cursor} if cursor else {});tools.extend(res['tools']);cursor=res.get('nextCursor')
                if not cursor:break
            registry=json.loads(subprocess.check_output(['node','--input-type=module','-e',
                "import {canonicalMcpNames} from './scripts/cloud-lifecycle-registry.mjs';import {currentNames} from './cloud/private-executor/current-controller.mjs';console.log(JSON.stringify({canonicalMcpNames,currentNames}))"],cwd=ROOT))
            if cursor or sorted(t['name'] for t in tools)!=sorted(registry['canonicalMcpNames']): raise ValueError('incomplete canonical inventory')
            # GitHub factory tools have their own route, outside the private snapshot executor.
            tools=[t for t in tools if t['name'] in registry['currentNames']]
            if len(tools)!=len(registry['currentNames']):raise ValueError('missing current adapter')
            declarations={}
            for t in sorted(tools,key=lambda t:t['name']):
                schema=t['inputSchema'];schema.pop('$schema',None)
                declarations[t['name']]={'title':t.get('title') or t['name'],'description':t.get('description','')[:480],'inputSchema':schema}
        finally:
            timer.cancel();proc.terminate();proc.wait(timeout=5)
    if sys.argv[1:]==['--write']:
        OUTPUT.write_text(json.dumps(declarations,ensure_ascii=False,sort_keys=True,separators=(',',':'))+'\n')
    elif json.loads(OUTPUT.read_text())!=declarations:
        raise SystemExit('Canonical MCP declarations changed; refresh and review public adapters.')
    print(f'{len(declarations)} original MCP declarations match, no real operation invoked')
if __name__=='__main__':main()
