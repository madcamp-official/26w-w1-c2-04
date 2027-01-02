// Only the four supplied MP3s. No audio is created or fetched before a race.
const TRACKS = Object.freeze({
  kaist: '/assets/audio/bgm/kaist.mp3',
  wasteland: '/assets/audio/bgm/wasteland.mp3',
  frozen: '/assets/audio/bgm/frozen.mp3',
  jungle: '/assets/audio/bgm/jungle.mp3',
});

export class BgmPlayer extends EventTarget {
  constructor() {
    super();this.volume=.25;this.muted=false;this.active=null;this.version=0;this.stopping=false;
    this.unlock=()=>this.play();this.pageHide=()=>this.stop(0);
    addEventListener('pagehide',this.pageHide);
  }
  emit(state,error){this.dispatchEvent(new CustomEvent('state',{detail:{state,error}}));}
  listen(enabled) {
    if(this.listening===enabled)return;this.listening=enabled;
    for(const event of ['pointerdown','pointerup','keydown'])
      (enabled?addEventListener:removeEventListener)(event,this.unlock,true);
  }
  createAudio() {
    if(this.audio)return;
    const Context=globalThis.AudioContext||globalThis.webkitAudioContext;
    this.context=new Context();this.gain=this.context.createGain();this.gain.gain.value=this.muted?0:this.volume;
    this.gain.connect(this.context.destination);
    this.audio=new Audio();this.audio.preload='none';this.audio.loop=true;
    this.source=this.context.createMediaElementSource(this.audio);this.source.connect(this.gain);
    this.audio.onerror=()=>{if(this.active){this.listen(false);this.emit('error',this.audio.error?.message||'BGM_LOAD_FAILED');}};
    this.context.onstatechange=()=>{
      if(!this.active||this.stopping||this.muted||!this.volume)return;
      if(this.context.state!=='running')this.listen(true);
      else if(!this.audio.paused){this.listen(false);this.emit('playing');}
    };
  }
  start(mapId,matchId) {
    if(!Object.hasOwn(TRACKS,mapId)){this.stop();return false;}
    const key=`${matchId}:${mapId}`;
    if(this.active?.key===key){this.play();return true;}
    clearTimeout(this.fadeTimer);this.stopping=false;this.version++;
    this.audio?.pause();if(this.gain)this.gain.gain.cancelScheduledValues(this.context.currentTime);
    this.active={key,mapId};
    if(this.audio){try{this.audio.currentTime=0;}catch{}}
    this.play();return true;
  }
  play() {
    if(!this.active||this.stopping||this.muted||!this.volume)return;
    try{this.createAudio();}catch(error){this.emit('error',error.message);return;}
    if(this.loadedMap!==this.active.mapId){
      this.audio.pause();this.audio.src=TRACKS[this.active.mapId];this.loadedMap=this.active.mapId;
    }
    this.gain.gain.setValueAtTime(this.volume,this.context.currentTime);
    const version=this.version;
    if(this.context.state!=='running'){this.listen(true);this.emit('blocked');}
    // Call both APIs inside the user gesture; never wait for resume() before play().
    void this.context.resume().catch(()=>{if(version===this.version)this.listen(true);});
    if(!this.audio.paused){if(this.context.state!=='running')this.listen(true);return;}
    if(this.attempt?.version===version)return;
    const attempt=this.attempt={version};
    void this.audio.play().then(()=>{
      if(version!==this.version){if(!this.active)this.audio.pause();return;}
      const running=this.context.state==='running';this.listen(!running);this.emit(running?'playing':'blocked');
    }).catch(error=>{
      if(version!==this.version||!this.active||this.muted||!this.volume)return;
      if(error.name==='NotAllowedError'){this.listen(true);this.emit('blocked');}
      else if(error.name!=='AbortError')this.emit('error',error.message);
    }).finally(()=>{if(this.attempt===attempt)this.attempt=null;});
  }
  setVolume(value){this.volume=Number.isFinite(value)?Math.max(0,Math.min(1,value)):.25;this.applySettings();}
  setMuted(value){this.muted=!!value;this.applySettings();}
  applySettings() {
    if(this.stopping){if(this.muted||!this.volume)this.finishStop();return;}
    if(this.gain){const now=this.context.currentTime;this.gain.gain.cancelScheduledValues(now);this.gain.gain.setValueAtTime(this.muted?0:this.volume,now);}
    if(this.muted||!this.volume){this.audio?.pause();this.attempt=null;this.listen(false);}
    else this.play();
  }
  stop(fadeMs=600) {
    if(!this.active){if(this.stopping&&fadeMs===0)this.finishStop();return;}
    this.active=null;this.stopping=true;this.version++;this.listen(false);clearTimeout(this.fadeTimer);
    if(!this.audio||this.audio.paused||this.context.state!=='running'||fadeMs<=0){this.finishStop();return;}
    const now=this.context.currentTime,level=this.gain.gain.value;
    this.gain.gain.cancelScheduledValues(now);this.gain.gain.setValueAtTime(level,now);
    this.gain.gain.linearRampToValueAtTime(0,now+fadeMs/1000);
    const version=this.version;this.fadeTimer=setTimeout(()=>{if(version===this.version)this.finishStop();},fadeMs);
    this.emit('fading');
  }
  finishStop() {
    clearTimeout(this.fadeTimer);this.stopping=false;
    if(this.gain){const now=this.context.currentTime;this.gain.gain.cancelScheduledValues(now);this.gain.gain.setValueAtTime(0,now);}
    if(this.audio){this.audio.pause();this.audio.removeAttribute('src');this.audio.load();}
    this.loadedMap=null;this.emit('stopped');
  }
  destroy(){this.stop(0);this.listen(false);removeEventListener('pagehide',this.pageHide);this.source?.disconnect();this.gain?.disconnect();if(this.context){this.context.onstatechange=null;void this.context.close();}}
}

export const bgm=new BgmPlayer();
