import { chromium,firefox } from 'playwright';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { boot,sleep } from './client.js';
import assert from 'node:assert/strict';

const app=await boot(),pages=[],contexts=[];
const isFirefox=process.env.VOICE_ENGINE==='firefox';
const benchmark=!isFirefox&&process.env.VOICE_RENDER!=='0';
const executablePath=process.env.VOICE_BROWSER||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser=isFirefox?await firefox.launch({headless:true,firefoxUserPrefs:{'media.navigator.streams.fake':true,'media.navigator.permission.disabled':true}}):await chromium.launch({headless:true,executablePath,args:['--use-fake-device-for-media-stream','--disable-background-timer-throttling','--disable-renderer-backgrounding','--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const harness=await readFile(new URL('./voice-harness.html',import.meta.url),'utf8');
const report={browser:await browser.version(),network:'single-host loopback, synthetic microphone',checks:[],performance:{},pageErrors:[]};
async function wait(page,fn,timeout=15000){await page.waitForFunction(fn,{},{timeout});}
async function send(page,message){await page.evaluate(m=>game.send(JSON.stringify(m)),message);}
async function connected(active){for(const p of active)try{await wait(p,()=>voice.peers.size>0&&[...voice.peers.values()].every(p=>p.state==='connected'));}catch(e){for(const page of active)console.error('PEERS',JSON.stringify(await page.evaluate(()=>({self:me.id,state:voice.state,errors,events:events.filter(e=>!['speaking','peer-speaking'].includes(e.t)).slice(-12),peers:[...voice.peers.values()].map(p=>({id:p.info.id,state:p.state,ice:p.link.pc.iceConnectionState,signaling:p.link.pc.signalingState,local:p.link.pc.localDescription,remote:p.link.pc.remoteDescription}))}))));throw e;}}
async function sample(label){
 if(!benchmark){report.performance[label]={tested:false,reason:isFirefox?'Firefox CDP/SwiftShader benchmark unavailable':'VOICE_RENDER=0; functional test only'};return;}
 const cdp=await browser.newBrowserCDPSession();
 const before=await cdp.send('SystemInfo.getProcessInfo'),cpu=process.cpuUsage(),start=performance.now(),metricsBefore=app.metrics();
 await pages[0].evaluate(()=>{frameTimes.length=0;rtts.length=0;});await sleep(5000);
 const seconds=(performance.now()-start)/1000,after=await cdp.send('SystemInfo.getProcessInfo'),server=process.cpuUsage(cpu);
 const browserCpu=after.processInfo.reduce((sum,p)=>sum+Math.max(0,p.cpuTime-(before.processInfo.find(b=>b.id===p.id)?.cpuTime??p.cpuTime)),0)/seconds*100;
 report.performance[label]={...await pages[0].evaluate(()=>({fps:frameTimes.length>1?(frameTimes.length-1)*1000/(frameTimes.at(-1)-frameTimes[0]):null,gameRttMs:rtts.reduce((a,b)=>a+b,0)/Math.max(1,rtts.length)})),browserCpuOneCorePercent:browserCpu,serverCpuOneCorePercent:(server.user+server.system)/1e6/seconds*100,loopAvgMs:app.metrics().loopAvgMs,lateTicks:app.metrics().lateTicks-metricsBefore.lateTicks,playing:app.metrics().playing};await cdp.detach();
}
try {
 for(let i=0;i<6;i++) {
  const context=await browser.newContext({permissions:isFirefox?[]:['microphone','local-network-access']});contexts.push(context);
  const page=await context.newPage();pages.push(page);page.on('pageerror',e=>{report.pageErrors.push(e.message);console.error('PAGE_ERROR',e.message);});
  await page.route('**/voice-harness',r=>r.fulfill({contentType:'text/html',body:harness}));
  await page.goto(`http://localhost:${app.port}/voice-harness`);try{await wait(page,()=>window.ready&&game.readyState===1&&log.some(m=>m.t==='hello'));}catch(e){console.error('BOOT',i,await page.evaluate(()=>({ready:window.ready,log:window.log,socket:window.game?.readyState,body:document.body.innerText})));throw e;}
 }
 await send(pages[0],{t:'create',mode:'versus',mapId:'kaist'});await wait(pages[0],()=>!!window.room);
 const code=await pages[0].evaluate(()=>room.code);
 for(const p of pages.slice(1)){await send(p,{t:'join',code});await wait(p,()=>!!window.room);}
 for(const p of pages)await wait(p,()=>room.members.length===6);
 const teams=[[],[]];for(const p of pages)teams[await p.evaluate(()=>room.members.find(m=>m.id===me.id).team)].push(p);
 for(const team of teams)for(let i=0;i<team.length;i++){await send(team[i],{t:'role',role:['nav','steer','pedal'][i]});await wait(team[i],()=>room.members.find(m=>m.id===me.id).roles.length===1);await send(team[i],{t:'ready',v:true});}
 await wait(pages[0],()=>room.canStart);await send(pages[0],{t:'start'});await wait(pages[0],()=>room.state==='PLAYING');
 if(benchmark){await pages[0].evaluate(()=>renderScene());await wait(pages[0],()=>frameTimes.length>=20,60000);}await sample('voiceOff');
 for(const p of teams[0].slice(0,2)){await p.click('#join');await wait(p,()=>voice.state==='joined');}
 await connected(teams[0].slice(0,2));
 for(const p of teams[0].slice(0,2)){await p.click('#mic');await wait(p,()=>!!voice.stream);assert.equal(await p.evaluate(()=>voice.stream.getAudioTracks()[0].enabled),false);await p.click('#unmute');}
 await sleep(2000);
 const hasRtp=await teams[0][1].evaluate(async()=> (await voice.getStats()).some(p=>p.reports.some(r=>r.type==='inbound-rtp'&&r.packetsReceived>0)));
 assert.ok(hasRtp,'Audio RTP did not arrive');report.checks.push('2 peers: audio RTP, explicit capture, initial mute');
 await teams[0][2].click('#join');await connected(teams[0]);for(const p of teams[0])assert.equal(await p.evaluate(()=>voice.peers.size),2);
 await teams[0][2].click('#mic');await wait(teams[0][2],()=>!!voice.stream);await teams[0][2].click('#unmute');
 report.checks.push('3 peers mesh: two connections each');
 for(const p of teams[1]){await p.click('#join');await wait(p,()=>voice.state==='joined');await p.click('#mic');await wait(p,()=>!!voice.stream);await p.click('#unmute');}
 await connected(pages);await sleep(1500);
 for(const p of pages){const ids=await p.evaluate(()=>[...voice.peers.keys()]);const allowed=await p.evaluate(()=>room.members.filter(m=>m.team===room.members.find(x=>x.id===me.id).team&&m.id!==me.id).map(m=>m.id));assert.deepEqual(ids.sort(),allowed.sort());}
 for(const p of pages)assert.ok(await p.evaluate(async()=> (await voice.getStats()).every(p=>p.reports.some(r=>r.type==='inbound-rtp'&&r.packetsReceived>0)&&p.reports.some(r=>r.type==='outbound-rtp'&&r.packetsSent>0)&&p.reports.some(r=>r.type==='codec'&&r.mimeType==='audio/opus'))),'Every same-team pair must exchange Opus RTP in both directions');
 await wait(teams[0][0],()=>events.some(e=>e.t==='speaking'&&e.speaking)&&[...voice.peers.keys()].every(id=>events.some(e=>e.t==='peer-speaking'&&e.id===id&&e.speaking)));
 for(const page of pages)await page.waitForFunction(async()=> (await voice.getStats()).every(p=>p.reports.some(r=>r.type==='inbound-rtp'&&r.totalAudioEnergy>0)),{},{timeout:15000});
 report.checks.push('Web Audio detects local and received speech');
 report.checks.push('3vs3: independent 3-person meshes, no opposite-team peers');
 await sample('sixVoicesOn');
 const p=teams[0][0];await p.evaluate(()=>voice.setPushToTalk(true));assert.equal(await p.evaluate(()=>voice.stream.getAudioTracks()[0].enabled),false);
 await p.keyboard.down('v');assert.equal(await p.evaluate(()=>voice.stream.getAudioTracks()[0].enabled),true);
 await p.keyboard.up('v');assert.equal(await p.evaluate(()=>voice.stream.getAudioTracks()[0].enabled),false);
 await p.evaluate(()=>{voice.setSpeakerMuted(true);for(const id of voice.peers.keys()){voice.setPeerVolume(id,.25);voice.setPeerMuted(id,true);}});
 assert.equal(await p.evaluate(()=>voice.output.gain.value),0);assert.ok(await p.evaluate(()=>[...voice.peers.values()].every(p=>p.gain.gain.value===0)));
 report.checks.push('PTT V down/up, speaker mute, individual gain and mute');
 const session=await p.evaluate(()=>voice.session);await p.evaluate(()=>voice.ws.close());await p.waitForFunction(old=>voice.session&&voice.session!==old&&voice.state==='joined',session,{timeout:20000});await connected(teams[0]);
 assert.equal(await p.evaluate(()=>voice.stream),null);report.checks.push('Signaling reconnect: new session, peers restored, capture stopped');
 // Queue both sides' offers before delivery to force a genuine glare collision.
 const pair=[p,teams[0][1]],ids=await Promise.all(pair.map(page=>page.evaluate(()=>me.id)));
 for(let i=0;i<2;i++)await pair[i].evaluate(id=>{const link=voice.peers.get(id).link;window.restartLink=link;window.previousUfrag=link.pc.localDescription.sdp.match(/a=ice-ufrag:(.+)/)[1];link.buffer=[];link.originalSend=link.send;link.send=m=>link.buffer.push(m);link.pc.restartIce();},ids[1-i]);
 for(const page of pair)await wait(page,()=>restartLink.buffer.some(m=>m.t==='voice:offer'));
 for(const page of pair)await page.evaluate(()=>{restartLink.send=restartLink.originalSend;restartLink.buffer.splice(0).forEach(m=>restartLink.send(m));});
 for(const page of pair)await wait(page,()=>restartLink.pc.signalingState==='stable'&&restartLink.pc.localDescription.sdp.match(/a=ice-ufrag:(.+)/)[1]!==previousUfrag);
 await connected(teams[0]);report.checks.push('Simultaneous ICE restart offers: glare resolved, ICE credentials changed');
 const leaving=teams[0][1];await leaving.evaluate(()=>{window.savedTracks=voice.stream.getTracks();window.savedConnections=[...voice.peers.values()].map(p=>p.link.pc);voice.leave();});await wait(leaving,()=>voice.peers.size===0&&voice.stream===null);
 assert.ok(await leaving.evaluate(()=>savedTracks.every(t=>t.readyState==='ended')&&savedConnections.every(pc=>pc.connectionState==='closed')));
 report.checks.push('Leave ends captured tracks and closes every peer connection');
 // Browser permission denial, not a simulated getUserMedia implementation.
 if(!isFirefox){
 const deny=teams[1][2];await deny.evaluate(()=>voice.leave());
 const cdp=await contexts[pages.indexOf(deny)].newCDPSession(deny);const {targetInfo}=await cdp.send('Target.getTargetInfo');await cdp.send('Browser.setPermission',{permission:{name:'microphone'},setting:'denied',origin:`http://localhost:${app.port}`,browserContextId:targetInfo.browserContextId});
 await deny.click('#join');await wait(deny,()=>voice.state==='joined');await deny.click('#mic');await wait(deny,()=>!!window.lastError);
 assert.equal(await deny.evaluate(()=>lastError.name),'NotAllowedError');assert.equal(await deny.evaluate(()=>game.readyState),1);report.checks.push('Browser denies microphone: game socket remains open');
 const snapshots=await deny.evaluate(()=>log.filter(m=>m.t==='s').length);await sleep(500);assert.ok(await deny.evaluate(n=>log.filter(m=>m.t==='s').length>n,snapshots));report.checks.push('Vehicle snapshots continue after voice leave and microphone denial');
 }else report.checks.push('Firefox permission denial and render performance: NOT tested (fake permission preference)');
 report.rtc=await Promise.all(pages.map(p=>p.evaluate(()=>voice.getStats())));
 report.errors=await Promise.all(pages.map(p=>p.evaluate(()=>errors)));
 assert.deepEqual(report.pageErrors,[]);assert.ok(report.errors.flat().every(e=>e.code==='NotAllowedError'),'Unexpected voice errors');
 await mkdir('data/voice-tests',{recursive:true});await writeFile(`data/voice-tests/${process.env.VOICE_REPORT||'chromium'}.json`,JSON.stringify(report,null,2));
 console.log(JSON.stringify({browser:report.browser,checks:report.checks,performance:report.performance,errors:report.errors}));
} finally {for(const p of pages)try{await p.evaluate(()=>{cancelAnimationFrame(window.animation);window.scene?.dispose();voice.destroy();game.close();});}catch{}await browser.close();await app.close();}
