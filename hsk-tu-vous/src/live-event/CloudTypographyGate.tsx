import {createContext, useContext, useEffect, useState, type ReactNode, type CSSProperties} from "react";
import {delayRender, continueRender, cancelRender} from "remotion";
import "@fontsource-variable/inter";
import "@fontsource-variable/noto-sans-sc";
import {headlineFit, type CompiledLiveEvent, type CompiledLiveEvents} from "../../scripts/live-event-plan.mjs";
import {CLOUD_LATIN, CLOUD_HANZI, collectTypographyText, createCloudHeadlineMeasure, fitHeadlineDash, loadCloudFonts, type DashFit} from "../../scripts/cloud-typography.mjs";
import {LIVE, W} from "./theme";

const LayoutContext = createContext<ReadonlyMap<CompiledLiveEvent,DashFit>|null>(null);
export const useCloudHeadline = (event:CompiledLiveEvent) => useContext(LayoutContext)?.get(event);
export const cloudFontStyle:CSSProperties = {
  "--kantent-live-font": CLOUD_LATIN,
  "--kantent-live-hanzi": CLOUD_HANZI,
} as CSSProperties;

/** Candidate waits for pinned local font faces and measures all event headlines
 * before any frame can be captured. Default renderer never mounts this gate. */
export const CloudTypographyGate:React.FC<{plan:CompiledLiveEvents; children:ReactNode}> = ({plan,children})=>{
  const [handle] = useState(()=>delayRender("Load and measure cloud review typography"));
  const [layouts,setLayouts] = useState<ReadonlyMap<CompiledLiveEvent,DashFit>|null>(null);
  useEffect(()=>{
    let active=true;
    (async()=>{
      await loadCloudFonts(document.fonts,collectTypographyText(plan));
      const measure = createCloudHeadlineMeasure(document);
      const L=LIVE.layout, width=Math.min(L.headlineMaxWidthPx,W-L.stageLeftPx-L.stageRightPx);
      try {
        const map = new Map<CompiledLiveEvent,DashFit>();
        for(const event of plan.scenes.flatMap(scene=>scene.events)){
          const baseSize=headlineFit(event.headline,L)?.size ?? L.headlineFontPx*.56;
          map.set(event,fitHeadlineDash(event.headline,baseSize,width,measure.measure,{maxLines:L.headlineMaxLines,lineHeight:L.headlineLineHeight,room:L.stageTopPx-L.headlineTopPx-12}));
        }
        if(active)setLayouts(map);
      } finally {measure.dispose();}
    })().catch(error=>{if(active)cancelRender(error instanceof Error?error:new Error(String(error)));});
    return ()=>{active=false;};
  },[plan]);
  // Continue only after the measured component tree is committed.
  useEffect(()=>{if(layouts)continueRender(handle);},[layouts,handle]);
  if(!layouts)return null;
  return <LayoutContext.Provider value={layouts}>{children}</LayoutContext.Provider>;
};
