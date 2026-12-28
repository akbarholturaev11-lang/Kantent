// Synthetic portability fixture only. No existing source, media, voice or publication.
import React from 'react';
import {AbsoluteFill, Composition, registerRoot, useCurrentFrame} from 'remotion';

const SyntheticScene: React.FC = () => {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={{backgroundColor:'#142638',color:'#ffffff',fontFamily:'Noto Sans CJK SC, sans-serif',alignItems:'center',justifyContent:'center'}}>
    <div style={{fontSize:84}}>合成测试 · СИНОВ</div>
    <div style={{fontSize:42}}>Mavjud emas · Санҷиш · Проверка</div>
    <div style={{width:800,height:24,backgroundColor:'#e5e7eb',marginTop:80}}>
      <div style={{height:24,width:(frame+1)/30*800,backgroundColor:'#4ade80'}} />
    </div>
  </AbsoluteFill>;
};

registerRoot(() => <Composition id="CloudLinuxSynthetic" component={SyntheticScene}
  durationInFrames={30} fps={30} width={1080} height={1920}/>);

