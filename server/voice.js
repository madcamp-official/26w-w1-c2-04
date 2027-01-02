import { WebSocketServer } from 'ws';
import { createHmac, randomUUID } from 'node:crypto';

const SIGNALS = new Set(['voice:offer','voice:answer','voice:ice-candidate']);
const STATES = new Set(['new','connecting','connected','disconnected','failed','closed']);
const list = value => (value || '').split(',').map(v=>v.trim()).filter(Boolean);
// 서로의 주소를 찾을 때 쓰는 STUN 서버. 듣기나 마이크를 켠 사람만 접속한다. VOICE_STUN_URLS를 빈 값으로 두면 끈다.
const DEFAULT_STUN = 'stun:stun.l.google.com:19302';
export function iceConfiguration(id, session, env = process.env, now = Date.now()) {
  const ttl = Math.floor(Math.max(60,Math.min(3600,Number(env.VOICE_TURN_TTL)||600)));
  const iceServers = [], stun = list(env.VOICE_STUN_URLS).filter(v=>/^stuns?:[^\s]+$/.test(v));
  if(stun.length) iceServers.push({urls:stun});
  const turn=list(env.VOICE_TURN_URLS).filter(v=>/^turns?:[^\s]+$/.test(v));
  const expiresAt=Math.floor(now/1000)+ttl;
  if(turn.length && env.TURN_SHARED_SECRET) {
    const username=`${expiresAt}:${id}:${session}`;
    iceServers.push({urls:turn,username,credential:createHmac('sha1',env.TURN_SHARED_SECRET).update(username).digest('base64')});
  }
  return {iceServers,expiresAt:expiresAt*1000,turnConfigured:!!(turn.length&&env.TURN_SHARED_SECRET)};
}

export function createVoiceServer({ server, authenticate, rooms, online, profile, env = { ...process.env, VOICE_STUN_URLS: process.env.VOICE_STUN_URLS ?? DEFAULT_STUN } }) {
  const wss=new WebSocketServer({noServer:true,maxPayload:32768,perMessageDeflate:false});
  const sockets=new Map(), members=new Map(), budgets=new Map(); let reconcilePending=false;
  const consume=(id,cost)=>{
    const now=Date.now(),b=budgets.get(id)||{tokens:100,at:now};
    b.tokens=Math.min(100,b.tokens+(now-b.at)*.02);b.at=now;budgets.set(id,b);
    if(b.tokens<cost)return false;b.tokens-=cost;return true;
  };
  const send=(ws,m)=>{if(ws.readyState===1 && ws.bufferedAmount<131072) ws.send(JSON.stringify(m));};
  const membership=id=>{
    const room=rooms.of(id), member=room?.members.get(id);
    return room&&member&&member.online&&online(id) ? {room,team:member.team,key:`${room.id}:${member.team}`} : null;
  };
  const valid=m=> membership(m.id)?.key===m.key && sockets.get(m.id)===m.ws;
  const peers=m=>[...members.values()].filter(p=>p.id!==m.id&&p.key===m.key&&valid(p));
  const info=m=>({id:m.id,nickname:profile(m.id).nickname,session:m.session,status:m.status});
  const leave=(id,reason='left')=>{
    const member=members.get(id);if(!member)return;
    members.delete(id);
    for(const p of peers(member))send(p.ws,{t:'voice:peer-left',id,session:member.session,reason});
    send(member.ws,{t:'voice:leave',reason});
  };
  function reconcile() {
    if(reconcilePending)return;reconcilePending=true;
    queueMicrotask(()=>{
      reconcilePending=false;
      for(const m of members.values()) if(!valid(m)) {
        const room=rooms.of(m.id), member=room?.members.get(m.id);
        leave(m.id,!member?'room-left':`${room.id}:${member.team}`!==m.key?'channel-changed':'game-offline');
      }
    });
  }
  function handle(id,ws,m) {
    if(m.t==='voice:leave'){leave(id);return;}
    const location=membership(id);if(!location)throw new Error('NOT_IN_TEAM');
    if(m.t==='voice:join') {
      let member=members.get(id);
      if(member&&!valid(member)){leave(id,'channel-changed');member=null;}
      if(!member) {
        if([...members.values()].filter(p=>p.key===location.key&&valid(p)).length>=3)throw new Error('TEAM_FULL');
        member={id,ws,key:location.key,session:randomUUID(),status:{muted:true,deafened:false,speaking:false,state:'new'}};
        members.set(id,member);
        for(const p of peers(member)) send(p.ws,{t:'voice:peer-joined',peer:info(member)});
      }
      send(ws,{t:'voice:joined',self:id,session:member.session,channel:location.key,peers:peers(member).map(info),...iceConfiguration(id,member.session,env)});
      return;
    }
    const member=members.get(id);if(!member||!valid(member))throw new Error('NOT_JOINED');
    if(m.session!==member.session)throw new Error('STALE_SESSION');
    if(m.t==='voice:status') {
      const s=m.status;
      if(!s||['muted','deafened','speaking'].some(k=>typeof s[k]!=='boolean')||!STATES.has(s.state))throw new Error('INVALID_STATUS');
      member.status={muted:s.muted,deafened:s.deafened,speaking:!s.muted&&s.speaking,state:s.state};
      for(const p of peers(member))send(p.ws,{t:'voice:status',from:id,session:member.session,status:member.status});
      return;
    }
    if(!SIGNALS.has(m.t))throw new Error('UNKNOWN_EVENT');
    const target=members.get(m.to);
    if(!target||target.id===id||!valid(target)||target.key!==member.key||m.toSession!==target.session)throw new Error('INVALID_PEER');
    if(m.t==='voice:ice-candidate') {
      const c=m.candidate;
      if(c!==null && (!c||typeof c.candidate!=='string'||c.candidate.length>2048||!(c.sdpMid===null||typeof c.sdpMid==='string'&&c.sdpMid.length<64)||!(c.sdpMLineIndex===null||c.sdpMLineIndex===0)||c.usernameFragment!==undefined&&!(typeof c.usernameFragment==='string'&&c.usernameFragment.length<=256)))throw new Error('INVALID_ICE');
      send(target.ws,{t:m.t,from:id,session:member.session,toSession:target.session,candidate:c===null?null:{candidate:c.candidate,sdpMid:c.sdpMid,sdpMLineIndex:c.sdpMLineIndex,usernameFragment:c.usernameFragment}});
    } else {
      const d=m.description, type=m.t==='voice:offer'?'offer':'answer';
      if(d?.type!==type||typeof d.sdp!=='string'||d.sdp.length>16384||d.sdp.split(/\r?\n/).filter(l=>l.startsWith('m=')).length!==1||!/^m=audio /m.test(d.sdp)||!/^a=rtpmap:\d+ opus\/48000/im.test(d.sdp))throw new Error('AUDIO_OPUS_ONLY');
      send(target.ws,{t:m.t,from:id,session:member.session,toSession:target.session,description:{type,sdp:d.sdp}});
    }
  }
  const upgrade=async(req,socket,head)=>{
    if(new URL(req.url,'http://local').pathname!=='/voice')return;
    socket.on('error',()=>{});
    try {
      // Browsers must send Origin; native test clients also explicitly supply it.
      if(!req.headers.origin||new URL(req.headers.origin).host!==req.headers.host)throw new Error('ORIGIN');
      const user=await authenticate(req);if(!user||!membership(user.id))throw new Error('AUTH');
      wss.handleUpgrade(req,socket,head,ws=>{
        const old=sockets.get(user.id);if(old){leave(user.id,'replaced');old.close(4001,'replaced');}
        sockets.set(user.id,ws);ws.alive=true;
        ws.on('error',()=>{});ws.on('pong',()=>{ws.alive=true;});
        ws.on('message',(raw,binary)=>{
          if(sockets.get(user.id)!==ws)return;
          if(binary){ws.close(1003,'JSON only');return;}
          if(!consume(user.id,1)){send(ws,{t:'voice:error',code:'RATE_LIMIT'});return;}
          try {
            const m=JSON.parse(raw),extra=m?.t==='voice:join'?19:SIGNALS.has(m?.t)&&m.t!=='voice:ice-candidate'?4:0;
            if(extra&&!consume(user.id,extra)){send(ws,{t:'voice:error',code:'RATE_LIMIT'});return;}
            handle(user.id,ws,m);
          }
          catch(error){send(ws,{t:'voice:error',code:['NOT_IN_TEAM','TEAM_FULL','NOT_JOINED','STALE_SESSION','INVALID_STATUS','UNKNOWN_EVENT','INVALID_PEER','INVALID_ICE','AUDIO_OPUS_ONLY'].includes(error.message)?error.message:'INVALID_MESSAGE'});}
        });
        ws.on('close',()=>{if(sockets.get(user.id)===ws){leave(user.id,'disconnected');sockets.delete(user.id);}});
      });
    } catch { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); }
  };
  server.on('upgrade',upgrade);
  const heartbeat=setInterval(()=>{
    for(const ws of wss.clients){if(!ws.alive)ws.terminate();else{ws.alive=false;ws.ping();}}
    for(const [id,b] of budgets)if(!sockets.has(id)&&Date.now()-b.at>300000)budgets.delete(id);
  },15000);
  heartbeat.unref();
  return {reconcile,close(){clearInterval(heartbeat);server.off('upgrade',upgrade);for(const ws of wss.clients)ws.terminate();members.clear();sockets.clear();budgets.clear();wss.close();}};
}
