/** Run inside the producer's own process environment before generating speech. */
import fs from "node:fs";
import {spawnSync} from "node:child_process";
import {pathToFileURL} from "node:url";
import {resolveWhisperConfig,isWhisperSttAvailable,resolveVoiceTranscriptionTransport} from "./whisper-stt.mjs";

export function voiceRuntime(env=process.env,execute=spawnSync){
  const available=isWhisperSttAvailable(env),config=resolveWhisperConfig(env);
  let executable=false;
  if(available){
    const probe=execute(config.bin,["--help"],{env,encoding:"utf8",timeout:10000,maxBuffer:200000});
    executable=!probe.error&&probe.status===0;
  }
  const locales={};
  for(const locale of ["ru-RU","tg-TJ","uz-UZ"]){
    try{locales[locale]=resolveVoiceTranscriptionTransport({locale,apiProvider:"openrouter",env});
      if(locales[locale]==="whisper"&&!executable)locales[locale]="blocked-before-tts";
    }
    catch{locales[locale]="blocked-before-tts";}
  }
  return {node:process.version,available,executable,modelBytes:available?fs.statSync(config.model).size:null,
    locales,apiCalls:0,needsModelLoadCheck:available};
}
if(import.meta.url===pathToFileURL(process.argv[1]??"").href){
  const result=voiceRuntime();
  console.log(JSON.stringify(result));
  if(!result.available||!result.executable)process.exitCode=2;
}
