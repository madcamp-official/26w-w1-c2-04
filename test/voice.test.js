import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createHmac } from 'node:crypto';
import { boot,clients,until,sleep } from './client.js';
import { iceConfiguration } from '../server/voice.js';

const sdp='v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\n';
async function voice(client){
  const log=[], ws=new WebSocket(client.base.replace('http','ws')+'/voice',{headers:{cookie:client.cookie,origin:client.base}});
  ws.on('message',data=>log.push(JSON.parse(data)));await new Promise((r,j)=>{ws.once('open',r);ws.once('error',j);});
  const send=m=>ws.send(JSON.stringify(m));send({t:'voice:join'});const joined=await until(()=>log.find(m=>m.t==='voice:joined'));
  return {ws,log,joined,send:m=>send({session:joined.session,...m})};
}
test('TURN credentials have bounded expiry and use coturn REST authentication',()=>{
  const env={VOICE_TURN_TTL:'600',TURN_SHARED_SECRET:'unit-test-secret',VOICE_TURN_URLS:'turn:turn.example:3478?transport=udp',VOICE_STUN_URLS:'stun:turn.example:3478'};
  const config=iceConfiguration(12,'session',env,1700000000000),turn=config.iceServers[1];
  assert.equal(config.expiresAt,1700000600000);assert.equal(turn.username,'1700000600:12:session');
  assert.equal(turn.credential,createHmac('sha1',env.TURN_SHARED_SECRET).update(turn.username).digest('base64'));
  assert.equal(JSON.stringify(config).includes(env.TURN_SHARED_SECRET),false);
  assert.deepEqual(iceConfiguration(12,'session',{},1700000000000).iceServers,[]);
  assert.equal(iceConfiguration(12,'session',{...env,VOICE_TURN_TTL:'1'},1700000000000).expiresAt,1700000060000);
  assert.equal(iceConfiguration(12,'session',{...env,VOICE_TURN_TTL:'99999'},1700000000000).expiresAt,1700003600000);
});
test('Voice signaling: 3vs3 isolation, stale sessions, media validation, team changes, duplicate sockets, rate limit',async t=>{
  const app=await boot();t.after(()=>app.close());const cs=await clients(app,6);t.after(()=>cs.forEach(c=>c.close()));
  cs[0].send({t:'create',mode:'versus'});await cs[0].wait('room');
  for(const c of cs.slice(1)){c.send({t:'join',code:cs[0].room.code});await c.wait('room');}
  await until(()=>cs[0].room.members.length===6);
  const voices=[];t.after(()=>voices.forEach(v=>v.ws.terminate()));for(const c of cs)voices.push(await voice(c));
  await until(()=>voices[0].log.filter(m=>m.t==='voice:peer-joined').length===2);
  for(let i=0;i<6;i++)assert.equal(new Set([...voices[i].joined.peers.map(p=>p.id),...voices[i].log.filter(m=>m.t==='voice:peer-joined').map(m=>m.peer.id)]).size,2);
  const source=0,team=cs[0].me().team,same=cs.findIndex((c,i)=>i!==0&&c.me().team===team),other=cs.findIndex(c=>c.me().team!==team);
  voices[source].send({t:'voice:offer',from:cs[other].user.id,to:cs[same].user.id,toSession:voices[same].joined.session,description:{type:'offer',sdp}});
  await until(()=>voices[same].log.some(m=>m.t==='voice:offer'));
  assert.equal(voices[same].log.find(m=>m.t==='voice:offer').from,cs[source].user.id);
  voices[source].send({t:'voice:offer',to:cs[other].user.id,toSession:voices[other].joined.session,description:{type:'offer',sdp}});
  await until(()=>voices[source].log.some(m=>m.code==='INVALID_PEER'));assert.equal(voices[other].log.some(m=>m.t==='voice:offer'),false);
  voices[source].send({t:'voice:offer',to:cs[same].user.id,toSession:voices[same].joined.session,description:{type:'offer',sdp:sdp+'m=video 9 UDP/TLS/RTP/SAVPF 96\r\n'}});
  await until(()=>voices[source].log.some(m=>m.code==='AUDIO_OPUS_ONLY'));
  voices[source].send({t:'voice:status',status:{muted:true,deafened:false,speaking:true,state:'connected'}});
  await until(()=>voices[same].log.some(m=>m.t==='voice:status'));assert.equal(voices[same].log.find(m=>m.t==='voice:status').status.speaking,false);
  assert.equal(voices[other].log.some(m=>m.t==='voice:status'),false);
  const replacement=await voice(cs[source]);voices.push(replacement);await until(()=>voices[source].log.some(m=>m.t==='voice:leave'&&m.reason==='replaced'));
  const invalid=voices[same].log.length;
  replacement.send({t:'voice:status',session:voices[source].joined.session,status:{muted:true,deafened:false,speaking:false,state:'new'}});
  await until(()=>replacement.log.some(m=>m.code==='STALE_SESSION'));
  replacement.send({t:'voice:offer',to:cs[same].user.id,toSession:'stale',description:{type:'offer',sdp}});
  await until(()=>replacement.log.some(m=>m.code==='INVALID_PEER'));assert.equal(voices[same].log.length,invalid);
  cs[same].send({t:'leave'});await cs[same].wait('left');await until(()=>voices[same].log.some(m=>m.t==='voice:leave'&&m.reason==='room-left'));
  cs[other].send({t:'leave'});await cs[other].wait('left');
  cs[source].send({t:'team',team:1-team});await until(()=>cs[source].me().team===1-team);await until(()=>replacement.log.some(m=>m.t==='voice:leave'&&m.reason==='channel-changed'));
  for(let i=0;i<150;i++)replacement.send({t:'voice:join'});await until(()=>replacement.log.some(m=>m.code==='RATE_LIMIT'));
  // Reconnecting must not reset the authenticated user's signaling allowance.
  const rateLog=[],rateWs=new WebSocket(cs[source].base.replace('http','ws')+'/voice',{headers:{cookie:cs[source].cookie,origin:cs[source].base}});
  voices.push({ws:rateWs});rateWs.on('message',data=>rateLog.push(JSON.parse(data)));await new Promise((resolve,reject)=>{rateWs.once('open',resolve);rateWs.once('error',reject);});rateWs.send(JSON.stringify({t:'voice:join'}));
  await until(()=>rateLog.some(m=>m.code==='RATE_LIMIT'));assert.equal(rateLog.some(m=>m.t==='voice:joined'),false);
  const disconnected=cs.findIndex((_,i)=>![source,same,other].includes(i));cs[disconnected].ws.terminate();
  await until(()=>voices[disconnected].log.some(m=>m.t==='voice:leave'&&m.reason==='game-offline'));
  const rejected=headers=>new Promise(resolve=>{const ws=new WebSocket(cs[0].base.replace('http','ws')+'/voice',{headers});ws.on('error',()=>resolve(true));ws.on('open',()=>{ws.terminate();resolve(false);});});
  assert.equal(await rejected({origin:cs[0].base}),true);assert.equal(await rejected({cookie:cs[0].cookie,origin:'https://evil.example'}),true);
});
