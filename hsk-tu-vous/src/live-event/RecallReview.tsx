/** Dedicated review entry. Never registered in the production composition tree. */
import {Composition, registerRoot, getInputProps, interpolate} from "remotion";
import {LiveEventTrack} from "./LiveEventTrack";
import {FONT, LIVE, W, easeOut} from "./theme";
import {type CompiledLiveEvents} from "../../scripts/live-event-plan.mjs";

type Proof = {plan: CompiledLiveEvents; total: number; cues: number[]; ids: string[]};
const data = getInputProps() as Proof;
const L = LIVE.layout;
const width = W - L.stageLeftPx - L.stageRightPx;
const progress = (f: number, cue: number, n = 7) => easeOut(interpolate(f - cue, [0,n], [0,1], {extrapolateLeft:"clamp",extrapolateRight:"clamp"}));
const days = ["Bugun","Ertaga","3 kundan keyin","7 kundan keyin"];
const offsets = [0,1,3,7];

const Calendar: React.FC<{frame: number; cues: number[]}> = ({frame:f,cues}) => {
  const selected = cues.slice(1,5).filter(c=>f>=c).length-1;
  const open = progress(f,cues[1]);
  const active = offsets[selected];
  return <div style={{opacity:progress(f+1,cues[0]),textAlign:"center"}}>
    <div style={{fontSize:66,fontWeight:800,letterSpacing:-2}}>Qachon takrorlaymiz?</div>
    <div style={{margin:"146px auto 0",width:width-38,height:620,perspective:1600}}>
      <div style={{position:"relative",height:"100%",background:"#FFFDF7",borderRadius:48,boxShadow:"0 24px 0 #AACEC3,0 60px 80px #00291d70"}}>
        <div style={{background:"#E95140",height:104,borderRadius:"48px 48px 0 0"}}/>
        {[108, width-188].map(x=><div key={x} style={{position:"absolute",top:-42,left:x,width:42,height:106,background:"#E7F5EF",borderRadius:23,boxShadow:"0 10px 0 #842E24"}}/>)}
        {selected>=0&&<div style={{padding:"52px 38px",color:"#063E32"}}>
          <div style={{display:"grid",gridTemplateColumns:"repeat(4, 1fr)",gap:14}}>
            {Array.from({length:8},(_,i)=>{
              const j=offsets.indexOf(i),seen=j>=0&&j<=selected,current=i===active;
              const pop=seen?Math.sin(Math.PI*progress(f,cues[j+1],10)):0;
              return <div key={i} style={{height:110,borderRadius:24,display:"grid",placeItems:"center",fontSize:i===0?38:54,
                background:current?"#006249":seen?"#AFE6CF":"#E8EEEC",color:current?"white":"#174A40",fontWeight:800,
                transform:"scale("+(1+.08*pop)+")"}}>{seen?(i===0?days[0]:"+"+i):""}</div>;
            })}
          </div>
          <div style={{marginTop:46,fontSize:66,fontWeight:850,letterSpacing:-2}}>{days[selected]}</div>
        </div>}
        {open<1&&<div style={{position:"absolute",top:104,left:0,width:"100%",bottom:0,borderRadius:"0 0 48px 48px",background:"#FFFDF7",color:"#006249",
          display:"grid",placeItems:"center",fontSize:250,fontWeight:850,transformOrigin:"top",transform:"rotateX("+(-100*open)+"deg)",opacity:1-open}}>?</div>}
      </div>
    </div>
    {selected>1&&<div style={{fontSize:48,fontWeight:650,marginTop:96}}>Bugundan boshlab</div>}
  </div>;
};

const Card: React.FC<{frame:number; cues:number[]}> = ({frame:f,cues}) => {
  const shut=progress(f+1,cues[5]),ask=progress(f+1,cues[6]);
  return <div style={{textAlign:"center"}}>
    <div style={{fontSize:66,fontWeight:800,opacity:shut}}>Tarjimaga qarama</div>
    <div style={{position:"relative",overflow:"hidden",margin:"100px auto 0",width:width-54,background:"#fff",borderRadius:44,height:344,boxShadow:"0 20px 0 #A8C7EB",fontWeight:800}}>
      <div style={{color:"#133967",lineHeight:"160px",fontSize:74}}>So‘z</div>
      <div style={{color:"#7892AD",lineHeight:"180px",fontSize:60}}>Tarjima</div>
      <div style={{position:"absolute",bottom:0,left:0,width:"100%",lineHeight:"180px",background:"#072C64",fontSize:62,
        transform:"translateX("+(-100*(1-shut))+"%)"}}>{ask>0?"O‘zing esla!":"?"}</div>
    </div>
  </div>;
};

const Comparison: React.FC = () => <LiveEventTrack plan={data.plan} envelope={[]} preview={(event,f)=>{
  const i=data.ids.indexOf(event.id);
  if(i<0)return null;
  if(f>=event.to)return <></>;
  return <div style={{position:"absolute",left:L.stageLeftPx,top:L.headlineTopPx+50,width,fontFamily:FONT,color:"white"}}>
    {i===0?<Calendar frame={f} cues={data.cues}/>:<Card frame={f} cues={data.cues}/>}
  </div>;
}}/>;
const Root: React.FC = () => <Composition id="RecallReview" component={Comparison} width={1080} height={1920} fps={data.plan.fps} durationInFrames={data.total}/>;
registerRoot(Root);
