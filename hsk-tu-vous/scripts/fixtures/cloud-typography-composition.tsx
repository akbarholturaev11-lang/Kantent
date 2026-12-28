/** Standalone synthetic preview of real runtime Headline, Caption and HanziStage.
 * Not registered by src/Root.tsx, never a production composition. */
import {useEffect,useLayoutEffect,useState} from "react";
import {Composition,registerRoot,delayRender,continueRender,cancelRender} from "remotion";
import {LiveEventTrack} from "../../src/live-event/LiveEventTrack";
import {CLOUD_TYPOGRAPHY} from "../cloud-typography.mjs";
import type {CompiledLiveEvent,CompiledLiveEvents} from "../live-event-plan.mjs";
import "../../src/index.css";

const words=["Способ","или","дорога","—","怎么"];
const event:CompiledLiveEvent={id:"synthetic-route",sceneId:"synthetic",from:0,to:60,cueFrame:0,mood:"brand",transition:"first",highlightTone:"brand",highlightStyle:"pill",
  headline:words.map((text,i)=>({text,icon:null,frame:i*2,highlight:i===4})),
  caption:["Пример","как","сказать","怎么"].map((text,i)=>({text,frame:i*3})),
  stage:{type:"hanzi",text:"这是什么？",pinyin:"zhè shì shénme?",meaning:"что это?",size:250},steps:[],cast:null};
const plan:CompiledLiveEvents={schemaVersion:1,styleId:"live-event-v1",episodeId:"synthetic",languageCode:"ru",fps:30,voiceTextHash:"0".repeat(64),audioSha256:null,
  scenes:[{sceneId:"synthetic",from:0,to:60,events:[event]}],sfx:[],coverage:{events:1,steps:0,maxHoldMs:2000,maxHoldAt:null}};
type Props={candidate:boolean;failFonts?:boolean;captureCdp?:boolean};
// Wait for real composition to commit; exact source text, rects and styles
// from actual live-event components (not a separate mock HTML layout).
const Probe:React.FC<Props>=({candidate,failFonts,captureCdp})=>{
  const [handle]=useState(()=>delayRender("Synthetic typography measurements"));
  // Fixture-only simulation of missing webfont resources in the real gate.
  useLayoutEffect(()=>{
    if(!failFonts)return;
    const load=document.fonts.load;
    document.fonts.load=async()=>[];
    return()=>{document.fonts.load=load;};
  },[failFonts]);
  useEffect(()=>{
    let raf=0; const start=performance.now();
    const qaWindow=window as typeof window & {__kantentTypographyCdpAck?:"ok"|"error"};
    const waitForCdp=()=>{
      if(qaWindow.__kantentTypographyCdpAck==="ok"){continueRender(handle);return;}
      if(qaWindow.__kantentTypographyCdpAck==="error"||performance.now()-start>22000){cancelRender(Error("Synthetic actual CDP font capture failed"));return;}
      raf=requestAnimationFrame(waitForCdp);
    };
    const find=(t:string)=>Array.from(document.querySelectorAll<HTMLElement>("span,div")).find(n=>n.childElementCount===0&&n.textContent===t);
    const check=()=>{
      const route=words.map(find); const hanzi=find("这"), pinyin=find("zhè shì shénme?"), caption=find("Пример");
      if(route.some(n=>!n)||!hanzi||!pinyin||!caption){
        if(performance.now()-start>18000){cancelRender(Error("Actual typography probe timed out"));return;}
        raf=requestAnimationFrame(check);return;
      }
      try{
        const metric=(n:HTMLElement)=>{const r=n.getBoundingClientRect(),s=getComputedStyle(n);return {x:r.x,y:r.y,w:r.width,h:r.height,size:parseFloat(s.fontSize),weight:s.fontWeight,family:s.fontFamily}};
        const r=route.map(n=>metric(n!)), h=metric(hanzi), p=metric(pinyin), c=metric(caption);
        const orphan=Math.abs(r[3].y-r[2].y)>2;
        if(candidate && (orphan||!c.family.includes("Inter Variable")||!h.family.includes("Noto Sans SC Variable")||h.weight!=="700"||p.weight!=="600"||c.weight!=="650" || Math.abs(h.size-172.444444)>0.05||Math.abs(p.size-55.182222)>0.05||r[3].x+r[3].w>900.5))
          throw Error("Actual candidate typography invariant failed: "+JSON.stringify({r,h,p,c,orphan}));
        if(!candidate && (c.family.includes("Inter Variable")||h.family.includes("Noto Sans SC Variable")||r[0].size!==78))throw Error("Default typography unexpectedly changed");
        // Test-only attributes point CDP to the exact live renderer text leaves.
        if(captureCdp){
          qaWindow.__kantentTypographyCdpAck=undefined;
          route.forEach((node,i)=>node!.setAttribute("data-kantent-typography-qa","route-"+i));
          hanzi.setAttribute("data-kantent-typography-qa","hanzi");pinyin.setAttribute("data-kantent-typography-qa","pinyin");caption.setAttribute("data-kantent-typography-qa","caption");
        }
        console.log("KANTENT_CLOUD_TYPOGRAPHY_PROBE "+JSON.stringify({candidate,route:r,hanzi:h,pinyin:p,caption:c,orphan}));
        if(captureCdp)raf=requestAnimationFrame(waitForCdp);else continueRender(handle);
      }catch(error){cancelRender(error instanceof Error?error:Error(String(error)));}
    };
    raf=requestAnimationFrame(check);return()=>cancelAnimationFrame(raf);
  },[candidate,captureCdp,handle]);
  return <LiveEventTrack plan={plan} envelope={[]} typographyProfile={candidate?CLOUD_TYPOGRAPHY:undefined}/>;
};
const Root:React.FC=()=> <Composition id="CloudTypographyProbe" component={Probe} defaultProps={{candidate:true}} durationInFrames={60} fps={30} width={1080} height={1920}/>;
registerRoot(Root);
