import {AbsoluteFill,Easing,Img,interpolate,staticFile} from "remotion";
import visualSystem from "../content/visual-system.json";
import {expertZoomTarget} from "../scripts/pro-motion-plan.mjs";
export type ExpertShot={id:string;cueText:string;cueOccurrence?:number;assetPath:string;focalSubject:string;action:string;headline?:string};
export type TimedExpertShot={id:string;assetPath:string;headline?:string;startFrame:number};
const p=visualSystem.expertPresentation;
const ease={extrapolateLeft:"clamp",extrapolateRight:"clamp",easing:Easing.bezier(.18,.82,.2,1)} as const;
/** Review-only editorial shot treatment. Shared episode audio and captions are rendered by EpisodeComposition. */
export const ExpertScene:React.FC<{shots:TimedExpertShot[];frame:number;durationFrames:number;motionVersion?:1|2;sharedMark?:boolean}>=({shots,frame,durationFrames,motionVersion=1,sharedMark=false})=>{
  if(!shots.length||shots[0].startFrame!==0)throw Error("Missing compiled expert shots");
  const index=shots.reduce((last,shot,i)=>shot.startFrame<=frame?i:last,0);
  const shot=shots[index], local=Math.max(0,frame-shot.startFrame);
  const span=(shots[index+1]?.startFrame??durationFrames)-shot.startFrame;
  const zoom=interpolate(local,[0,Math.max(1,span)],[1,motionVersion===2?expertZoomTarget(span,Boolean(shot.headline),p):p.zoomEnd],ease);
  const titleEntry=interpolate(local,[0,p.entryFrames],[0,1],ease);
  return <AbsoluteFill style={{background:visualSystem.colors.foreground,overflow:"hidden"}}>
    <Img src={staticFile(shot.assetPath)} style={{width:"100%",height:"100%",objectFit:"cover",transform:`scale(${zoom})`}}/>
    <AbsoluteFill style={{background:"linear-gradient(180deg,rgba(0,0,0,.62) 0%,rgba(0,0,0,.12) 38%,transparent 58%,rgba(0,0,0,.48) 100%)"}}/>
    {!sharedMark&&<Img src={staticFile(p.brandAsset)} style={{position:"absolute",left:p.safeLeftPx,top:p.logoTopPx,width:p.logoSizePx,height:p.logoSizePx,borderRadius:12}}/>}
    {shot.headline&&<div style={{position:"absolute",left:p.safeLeftPx,right:p.safeRightPx,top:sharedMark?p.headlineTopPx+130:p.headlineTopPx,fontSize:p.headlineFontPx,lineHeight:1.06,fontWeight:850,color:"#fff",textShadow:"0 3px 12px rgba(0,0,0,.65)",fontFamily:"sans-serif",opacity:titleEntry,transform:`translateY(${(1-titleEntry)*18}px)`,overflowWrap:"break-word"}}>{shot.headline}</div>}
  </AbsoluteFill>;
};
