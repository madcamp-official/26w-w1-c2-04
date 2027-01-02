import { VoicePeer } from './peer.js';
import { createMeter } from './meter.js';

export class VoiceClient extends EventTarget {
  constructor({url,relayOnly=false}={}) {
    super();this.url=url||`${location.protocol==='https:'?'wss:':'ws:'}//${location.host}/voice`;
    this.relayOnly=relayOnly;this.peers=new Map();this.preferences=new Map();this.context=null;this.wanted=false;this.micMuted=true;this.micVolume=1;this.speakerVolume=1;this.speakerMuted=false;this.ptt=false;this.pressed=false;this.speaking=false;this.state='idle';this.retryCount=0;this.generation=0;this.stream=null;this.capture=null;
    this.keyDown=e=>{if(e.code!=='KeyV'||e.repeat||e.ctrlKey||e.altKey||e.metaKey||/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)||e.target?.isContentEditable||!this.ptt)return;this.pressed=true;this.applyMic();};
    this.keyUp=e=>{if(e.code==='KeyV'){this.pressed=false;this.applyMic();}};
    this.blur=()=>{this.pressed=false;this.applyMic();};
    this.visibility=()=>{if(document.hidden)this.blur();};
    this.pageHide=()=>this.leave();
    addEventListener('keydown',this.keyDown);addEventListener('keyup',this.keyUp);addEventListener('blur',this.blur);addEventListener('pagehide',this.pageHide);document.addEventListener('visibilitychange',this.visibility);
  }
  emit(type,detail){this.dispatchEvent(new CustomEvent(type,{detail}));}
  error(error){this.emit('error',{code:error.name||'VOICE_ERROR',message:error.message});}
  setState(state){this.state=state;this.emit('state',{state});}
  setGameContext(context) {
    const old=this.context;this.context=context;
    if(!context?.inRoom){this.leave();return;}
    if(old&&(old.userId!==context.userId||old.roomCode!==context.roomCode||old.team!==context.team)){this.leave();return;}
    if(context.online===false){this.stopMicrophone();this.disconnect();this.setState('waiting-game');}
    else if(this.wanted&&!this.ws)this.open();
  }
  join() {
    if(!this.context?.inRoom||this.context.online===false)throw new Error('GAME_TEAM_REQUIRED');
    if(!globalThis.isSecureContext||!globalThis.RTCPeerConnection)throw new Error('HTTPS_OR_WEBRTC_REQUIRED');
    this.wanted=true;this.open();return this;
  }
  open() {
    if(this.ws||!this.wanted||!this.context?.inRoom||this.context.online===false)return;
    clearTimeout(this.retryTimer);this.setState('connecting');
    const ws=this.ws=new WebSocket(this.url);
    ws.onopen=()=>{if(this.ws===ws)this.send({t:'voice:join'});};
    ws.onmessage=e=>{if(this.ws!==ws)return;try{this.message(JSON.parse(e.data));}catch(error){this.error(error);}};
    ws.onerror=()=>this.emit('error',{code:'SIGNALING_CONNECTION_FAILED'});
    ws.onclose=e=>{if(this.ws!==ws)return;this.ws=null;this.resetPeers();this.stopMicrophone();clearTimeout(this.credentialTimer);if(e.code===4001){this.wanted=false;this.setState('replaced');}else if(this.wanted){this.setState('reconnecting');this.retry();}else this.setState('idle');};
  }
  retry(){clearTimeout(this.retryTimer);if(this.wanted)this.retryTimer=setTimeout(()=>{if(this.ws?.readyState===1)this.send({t:'voice:join'});else this.open();},Math.min(10000,500*2**Math.min(this.retryCount++,5)));}
  send(message){if(this.ws?.readyState!==1)return false;this.ws.send(JSON.stringify({session:this.session,...message}));return true;}
  message(m) {
    if(m.t==='voice:joined') {
      if(m.self!==this.context.userId)throw new Error('IDENTITY_CHANGED');
      if(this.session&&m.session!==this.session)this.resetPeers();
      this.session=m.session;this.self=m.self;this.iceServers=m.iceServers;this.retryCount=0;this.setState('joined');
      const ids=new Set(m.peers.map(p=>p.id));for(const id of this.peers.keys())if(!ids.has(id))this.removePeer(id);
      for(const peer of m.peers)this.ensurePeer(peer);
      for(const peer of this.peers.values())peer.link.configure(m.iceServers);
      clearTimeout(this.credentialTimer);this.credentialTimer=setTimeout(()=>this.send({t:'voice:join'}),Math.max(30000,(m.expiresAt-Date.now())*.75));
      this.emit('ice-config',{turnConfigured:m.turnConfigured,expiresAt:m.expiresAt});this.applyMic();
    } else if(m.t==='voice:peer-joined') {if(this.session)this.ensurePeer(m.peer);}
    else if(m.t==='voice:peer-left') {if(this.peers.get(m.id)?.info.session===m.session)this.removePeer(m.id);}
    else if(m.t==='voice:status') {const peer=this.peers.get(m.from);if(peer?.info.session===m.session){peer.info.status=m.status;this.emit('peer-status',{id:m.from,status:m.status});}}
    else if(m.t==='voice:leave') {
      this.resetPeers();this.session=null;this.stopMicrophone();clearTimeout(this.credentialTimer);
      if(m.reason==='game-offline'&&this.wanted){this.setState('waiting-game');this.retry();}
      else {this.wanted=false;this.disconnect();this.setState('idle');}
    } else if(m.t==='voice:error') {this.emit('error',{code:m.code});if(m.code==='NOT_IN_TEAM'&&this.wanted)this.retry();}
    else if(['voice:offer','voice:answer','voice:ice-candidate'].includes(m.t)) {
      const peer=this.peers.get(m.from);if(peer?.info.session===m.session&&m.toSession===this.session)void peer.link.receive(m);
    }
  }
  ensurePeer(info) {
    if(info.id===this.self||!Number.isSafeInteger(info.id))return;
    let peer=this.peers.get(info.id);if(peer?.info.session===info.session)return peer;
    if(peer)this.removePeer(info.id);if(this.peers.size>=2)throw new Error('VOICE_TEAM_LIMIT');
    peer={info,state:'new'};this.peers.set(info.id,peer);
    peer.link=new VoicePeer({self:this.self,peer:info,iceServers:this.iceServers,track:this.outTrack,relayOnly:this.relayOnly,send:m=>this.send(m),onTrack:track=>this.attachAudio(peer,track),onState:state=>{peer.state=state;this.emit('peer-state',{id:info.id,state});this.status();},onError:e=>{this.emit('peer-error',{id:info.id,code:e.message});if(e.message==='ICE_RETRY_EXHAUSTED'&&this.wanted){this.disconnect();this.session=null;this.stopMicrophone();this.setState('reconnecting');this.retry();}}});
    this.emit('peer-joined',info);return peer;
  }
  audio() {
    if(!this.audioContext){const Context=globalThis.AudioContext||globalThis.webkitAudioContext;this.audioContext=new Context({latencyHint:'interactive'});this.output=this.audioContext.createGain();this.output.gain.value=this.speakerMuted?0:this.speakerVolume;this.output.connect(this.audioContext.destination);}
    return this.audioContext;
  }
  async resumeAudio(){
    const results=await Promise.allSettled([this.audio().resume(),...[...this.peers.values()].filter(p=>p.playback).map(p=>p.playback.play())]);
    if(this.audioContext?.state!=='running'||results.some(r=>r.status==='rejected'))this.emit('playback-blocked',{});
  }
  attachAudio(peer,track) {
    peer.track=track;
    peer.stopMeter?.();peer.source?.disconnect();peer.gain?.disconnect();
    if(peer.playback){peer.playback.pause();peer.playback.srcObject=null;}
    const stream=new MediaStream([track]);
    // Chromium needs a playing media element to start remote WebRTC decoding.
    // Keep it muted: all audible output and per-peer volume go through Web Audio.
    const playback=peer.playback=new Audio();playback.muted=true;playback.srcObject=stream;
    void playback.play().catch(()=>this.emit('playback-blocked',{}));
    const context=this.audio(),source=peer.source=context.createMediaStreamSource(stream),gain=peer.gain=context.createGain();
    source.connect(gain);gain.connect(this.output);this.applyPeerVolume(peer);
    peer.stopMeter=createMeter(context,source,speaking=>this.emit('peer-speaking',{id:peer.info.id,speaking}));
    if(context.state!=='running')this.emit('playback-blocked',{});
  }
  async enableMicrophone() {
    if(this.stream)return;if(this.capture)return this.capture;
    if(!this.context?.inRoom||!this.wanted)throw new Error('JOIN_VOICE_FIRST');
    if(navigator.userActivation&&!navigator.userActivation.isActive)throw new Error('USER_GESTURE_REQUIRED');
    const generation=this.generation;
    this.capture=(async()=>{
      try {
        const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1},video:false});
        for(const track of stream.getTracks())track.enabled=false;
        if(generation!==this.generation||!this.wanted){stream.getTracks().forEach(t=>t.stop());return;}
        this.stream=stream;this.micMuted=true;this.pressed=false;
        const track=stream.getAudioTracks()[0];track.onended=()=>this.stopMicrophone();
        await this.resumeAudio();
        this.localSource=this.audio().createMediaStreamSource(stream);
        // Send the microphone through a gain node so that its level can be adjusted.
        this.micGain=this.audio().createGain();this.micGain.gain.value=this.micVolume;
        const out=this.audio().createMediaStreamDestination();this.localSource.connect(this.micGain);this.micGain.connect(out);this.outTrack=out.stream.getAudioTracks()[0];
        this.stopLocalMeter=createMeter(this.audio(),this.localSource,speaking=>{const next=speaking&&this.transmitting;if(next!==this.speaking){this.speaking=next;this.emit('speaking',{speaking:next});this.status();}});
        await Promise.all([...this.peers.values()].map(p=>p.link.setTrack(this.outTrack)));
        this.applyMic();this.emit('microphone',{available:true,muted:true});
      }catch(error){this.stopMicrophone();this.error(error);throw error;}finally{this.capture=null;}
    })();
    return this.capture;
  }
  setMicMuted(muted){if(!muted&&!this.stream)throw new Error('MICROPHONE_NOT_ENABLED');this.micMuted=!!muted;this.applyMic();}
  setPushToTalk(enabled){this.ptt=!!enabled;this.pressed=false;this.applyMic();}
  applyMic(){this.transmitting=!!(this.stream&&!this.micMuted&&(!this.ptt||this.pressed)&&this.state==='joined');for(const t of this.stream?.getAudioTracks()||[])t.enabled=this.transmitting;if(!this.transmitting&&this.speaking){this.speaking=false;this.emit('speaking',{speaking:false});}this.emit('microphone',{available:!!this.stream,muted:this.micMuted,transmitting:this.transmitting,pushToTalk:this.ptt});this.status();}
  setSpeakerMuted(muted){this.speakerMuted=!!muted;if(this.output)this.output.gain.value=muted?0:this.speakerVolume;this.status();this.emit('speaker',{muted:this.speakerMuted});}
  setSpeakerVolume(volume){this.speakerVolume=Math.max(0,Math.min(1,volume));if(this.output)this.output.gain.value=this.speakerMuted?0:this.speakerVolume;}
  setMicVolume(volume){this.micVolume=Math.max(0,Math.min(2,volume));if(this.micGain)this.micGain.gain.value=this.micVolume;}
  setPeerMuted(id,muted){const pref=this.preferences.get(id)||{volume:1};pref.muted=!!muted;this.preferences.set(id,pref);this.applyPeerVolume(this.peers.get(id));}
  setPeerVolume(id,volume){if(!Number.isFinite(volume)||volume<0||volume>2)throw new RangeError('Volume must be 0..2');const pref=this.preferences.get(id)||{muted:false};pref.volume=volume;this.preferences.set(id,pref);this.applyPeerVolume(this.peers.get(id));}
  applyPeerVolume(peer){if(peer?.gain){const p=this.preferences.get(peer.info.id)||{volume:1,muted:false};peer.gain.gain.value=p.muted?0:p.volume;}}
  status(){clearTimeout(this.statusTimer);if(this.state!=='joined'||!this.session)return;this.statusTimer=setTimeout(()=>this.send({t:'voice:status',status:{muted:!this.transmitting,deafened:this.speakerMuted,speaking:this.speaking,state:[...this.peers.values()].some(p=>p.state==='failed')?'failed':[...this.peers.values()].every(p=>p.state==='connected')?'connected':'connecting'}}),150);}
  removePeer(id){const p=this.peers.get(id);if(!p)return;p.link.close();p.stopMeter?.();p.source?.disconnect();p.gain?.disconnect();if(p.playback){p.playback.pause();p.playback.srcObject=null;}p.track?.stop();this.peers.delete(id);this.emit('peer-left',{id});}
  resetPeers(){for(const id of [...this.peers.keys()])this.removePeer(id);}
  stopMicrophone(){this.generation++;this.stopLocalMeter?.();this.stopLocalMeter=null;this.localSource?.disconnect();this.localSource=null;this.micGain?.disconnect();this.micGain=null;this.outTrack?.stop();this.outTrack=null;const stream=this.stream;this.stream=null;for(const t of stream?.getTracks()||[]){t.onended=null;t.stop();}for(const p of this.peers.values())void p.link.setTrack(null).catch(e=>this.error(e));this.micMuted=true;this.pressed=false;this.speaking=false;this.applyMic();}
  disconnect(){const ws=this.ws;this.ws=null;if(ws){ws.onclose=ws.onmessage=ws.onerror=ws.onopen=null;ws.close();}this.resetPeers();}
  leave(){this.wanted=false;clearTimeout(this.retryTimer);clearTimeout(this.credentialTimer);clearTimeout(this.statusTimer);this.send({t:'voice:leave'});this.session=null;this.disconnect();this.stopMicrophone();if(this.audioContext){void this.audioContext.close();this.audioContext=null;this.output=null;}this.setState('idle');}
  async getStats(){return Promise.all([...this.peers.values()].map(async p=>({id:p.info.id,state:p.state,reports:[...(await p.link.pc.getStats()).values()].filter(s=>['inbound-rtp','outbound-rtp','candidate-pair','local-candidate','remote-candidate','codec'].includes(s.type))})));}
  destroy(){this.leave();removeEventListener('keydown',this.keyDown);removeEventListener('keyup',this.keyUp);removeEventListener('blur',this.blur);removeEventListener('pagehide',this.pageHide);document.removeEventListener('visibilitychange',this.visibility);void this.audioContext?.close();this.preferences.clear();}
}
