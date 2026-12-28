// Fixed original project identities. Never accept caller paths, scripts or
// engine/version/quality flags. Archive originals retain every excluded file.
export const STANDALONE='standalone-hyperframes-preview-v1';
export const STANDALONE_PROJECTS=Object.freeze(['hsk-ai-explained','hsk-ai-pro-15s','hsk-ai-voice-promo']);
export const standaloneSpec=id=>id==='hsk-ai-explained'||id==='hsk-ai-pro-15s'?{version:'0.8.107',quality:'standard',fps:30}:id==='hsk-ai-voice-promo'?{version:'0.8.148',quality:'high',fps:30,skill:'product-launch-video'}:null;
const media=/\.(?:png|jpe?g|webp|gif|svg|wav|mp3|aac|m4a|mp4|mov|webm|woff2?|ttf|otf|json|txt|md|vtt|srt)$/i;
const docs=new Set(['index.html','package.json','hyperframes.json','hyperframes.lock.json','meta.json','BRIEF.md','SCRIPT.md','STORYBOARD.md','frame.md','storyboard.html','audio_meta.json','timeline.json','calm-cut-timeline.json','caption-groups.json','caption-words.json','captions.srt','captions.vtt','voice-approval.json','tts-input.txt','QA.json']);
export const standaloneProjectOf=p=>typeof p==='string'?(/^videos\/(hsk-ai-explained|hsk-ai-pro-15s|hsk-ai-voice-promo)\//.exec(p)?.[1]??null):null;
export function standalonePath(p){
 const id=standaloneProjectOf(p);if(!id||p.length>450||p.split('/').some(x=>!x||!(/^[a-zA-Z0-9._-]+$/.test(x))||x==='.'||x==='..'||/^\.(?:git|env)(?:\.|$)/i.test(x)))return false;
 const relative=p.slice(('videos/'+id+'/').length);
 return docs.has(relative)||relative==='scripts/render.mjs'&&id==='hsk-ai-voice-promo'||relative==='assets/vendor/gsap.min.js'||
  relative.startsWith('assets/')&&media.test(relative)||relative.startsWith('capture/')&&media.test(relative)||
  relative.startsWith('compositions/')&&/\.(?:html|css)$/i.test(relative)||relative==='.hyperframes/caption-skin.html'||
  /^\.hyperframes\/frame-packets\/[a-z0-9_.-]+\.md$/i.test(relative);
}
