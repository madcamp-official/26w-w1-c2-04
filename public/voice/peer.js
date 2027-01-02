export class VoicePeer {
  constructor({self,peer,iceServers,track,send,onTrack,onState,onError,relayOnly=false}) {
    this.peer=peer;this.send=send;this.onError=onError;this.closed=false;this.track=track||null;
    this.polite=self>peer.id;this.makingOffer=false;this.ignoreOffer=false;this.answerPending=false;this.candidates=[];this.chain=Promise.resolve();this.retries=0;
    const pc=this.pc=new RTCPeerConnection({iceServers,iceTransportPolicy:relayOnly?'relay':'all',bundlePolicy:'max-bundle'});
    // Only one side creates the first m-section. Creating two empty transceivers
    // before a glare rollback can leave an unassociated duplicate in Chromium.
    if(!this.polite)this.bindTransceiver(pc.addTransceiver('audio',{direction:'sendrecv'}));
    pc.ontrack=e=>{if(e.track.kind==='audio')onTrack(e.track);};
    pc.onicecandidate=e=>this.signal('voice:ice-candidate',{candidate:e.candidate?.toJSON()??null});
    pc.onnegotiationneeded=async()=>{
      try {this.makingOffer=true;await pc.setLocalDescription();if(!this.closed)this.signal(`voice:${pc.localDescription.type}`,{description:pc.localDescription.toJSON()});}
      catch(e){if(!this.closed)onError(e);}finally{this.makingOffer=false;}
    };
    const state=()=>{
      if(this.closed)return;
      onState(pc.connectionState);
      if(pc.connectionState==='connected'){this.retries=0;clearTimeout(this.retryTimer);this.retryTimer=null;}
      else if(pc.connectionState==='failed'||pc.iceConnectionState==='failed')this.retry(0);
      else if(pc.connectionState==='disconnected')this.retry(2500);
    };
    pc.onconnectionstatechange=pc.oniceconnectionstatechange=state;
  }
  signal(t,data){if(!this.closed)this.send({t,to:this.peer.id,toSession:this.peer.session,...data});}
  receive(message) {
    this.chain=this.chain.then(async()=>{
      if(this.closed)return;
      const pc=this.pc,description=message.description;
      if(description) {
        const collision=description.type==='offer' && (this.makingOffer || !(pc.signalingState==='stable'||this.answerPending));
        this.ignoreOffer=!this.polite&&collision;if(this.ignoreOffer)return;
        this.answerPending=description.type==='answer';
        try{await pc.setRemoteDescription(description);}finally{this.answerPending=false;}
        if(!this.transceiver)this.bindTransceiver(pc.getTransceivers()[0]);
        await this.transceiver.sender.replaceTrack(this.track);
        for(const candidate of this.candidates.splice(0))await pc.addIceCandidate(candidate);
        if(description.type==='offer'){await pc.setLocalDescription();this.signal('voice:answer',{description:pc.localDescription.toJSON()});}
      } else if('candidate' in message) {
        if(this.ignoreOffer)return;
        if(pc.remoteDescription)await pc.addIceCandidate(message.candidate);
        else {if(this.candidates.length>=64)throw new Error('ICE_QUEUE_LIMIT');this.candidates.push(message.candidate);}
      }
    }).catch(e=>{if(!this.closed&&!this.ignoreOffer)this.onError(e);});
    return this.chain;
  }
  retry(delay) {
    if(this.retryTimer||this.closed)return;
    this.retryTimer=setTimeout(()=>{
      this.retryTimer=null;if(this.closed||this.pc.connectionState==='connected')return;
      if(this.retries++>=5){this.onError(new Error('ICE_RETRY_EXHAUSTED'));return;}
      this.pc.restartIce();this.retry(Math.min(10000,1000*2**this.retries));
    },delay);
  }
  bindTransceiver(transceiver){
    this.transceiver=transceiver;transceiver.direction='sendrecv';
    const opus=RTCRtpSender.getCapabilities?.('audio')?.codecs.filter(c=>c.mimeType.toLowerCase()==='audio/opus');
    if(opus?.length&&transceiver.setCodecPreferences)transceiver.setCodecPreferences(opus);
    if(this.track)void transceiver.sender.replaceTrack(this.track).catch(this.onError);
  }
  setTrack(track){this.track=track;return this.transceiver?.sender.replaceTrack(track)||Promise.resolve();}
  configure(iceServers){if(!this.closed)this.pc.setConfiguration({...this.pc.getConfiguration(),iceServers});}
  close(){if(this.closed)return;this.closed=true;clearTimeout(this.retryTimer);this.pc.onnegotiationneeded=this.pc.onicecandidate=this.pc.ontrack=this.pc.onconnectionstatechange=this.pc.oniceconnectionstatechange=null;this.pc.close();this.candidates.length=0;}
}
