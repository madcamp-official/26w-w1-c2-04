// Samples amplitude in memory; no audio buffers are retained or recorded.
export function createMeter(context, source, onSpeaking, {threshold=.025,hold=240}={}) {
  const analyser=context.createAnalyser(); analyser.fftSize=512; source.connect(analyser);
  const data=new Float32Array(analyser.fftSize); let active=false,last=-Infinity;
  const timer=setInterval(()=>{
    analyser.getFloatTimeDomainData(data);
    let sum=0;for(const v of data)sum+=v*v;
    if(Math.sqrt(sum/data.length)>threshold)last=performance.now();
    const next=performance.now()-last<hold;
    if(next!==active){active=next;onSpeaking(next);}
  },80);
  return ()=>{clearInterval(timer);source.disconnect(analyser);analyser.disconnect();};
}
