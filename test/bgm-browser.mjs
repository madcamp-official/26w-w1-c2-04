import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile,mkdir,writeFile } from 'node:fs/promises';
import { boot,sleep } from './client.js';

const maps=['kaist','wasteland','frozen','jungle'];
const hashes={
  kaist:'1cf9fd214556a37692cd404f0c7240d83b674d8ee99c38cbf137ff537d6bb941',
  wasteland:'be9511190d5080ed5ff8d0b2b314d1bdd12773bc828210bf60e7c8003a86c6ac',
  frozen:'76e1135569d9c886694c8141da16b1ced273e0ac9f06ed5d3cb67e2af277d237',
  jungle:'d053d2c0ca85875cb432870472d1174f764cc589684b2ca3ae64dd46eaab4b88',
};
for(const map of maps){
  const copy=await readFile(`public/assets/audio/bgm/${map}.mp3`);
  assert.equal(createHash('sha256').update(copy).digest('hex'),hashes[map]);
}
const app=await boot(),errors=[],requests=[],checks=[];
const browser=await chromium.launch({headless:true,executablePath:process.env.BGM_BROWSER||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--autoplay-policy=document-user-activation-required']});
const context=await browser.newContext({permissions:['local-network-access']});
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
page.on('request',r=>{if(r.url().endsWith('.mp3'))requests.push(new URL(r.url()).pathname);});
const harness=`<!doctype html><html><body><button id="gesture">계속</button><div id="settings"></div><script type="module">
import {bgm} from '/bgm.js';import {settings} from '/app/ui.js';import {screens} from '/app/menu.js';
window.bgm=bgm;window.states=[];bgm.addEventListener('state',e=>states.push(e.detail));
bgm.setVolume(settings.bgmVolume);bgm.setMuted(settings.bgmMuted);
document.querySelector('#settings').append(screens.settings());
if(new URLSearchParams(location.search).has('autostart'))bgm.start('kaist',1);
window.ready=true;
</script></body></html>`;
const wait=async fn=>{try{await page.waitForFunction(fn,{},{timeout:15000});}catch(error){console.error('BGM_STATE',await page.evaluate(()=>({states:window.states,paused:window.bgm?.audio?.paused,context:window.bgm?.context?.state,active:window.bgm?.active,duration:window.bgm?.audio?.duration,time:window.bgm?.audio?.currentTime,mediaError:window.bgm?.audio?.error?.message})));throw error;}};
try{
  await page.route('**/bgm-test*',r=>r.fulfill({contentType:'text/html',body:harness}));
  await page.goto(`http://localhost:${app.port}/bgm-test`);await wait(()=>window.ready);
  assert.equal(requests.length,0);assert.equal(await page.evaluate(()=>bgm.volume),.25);
  await page.goto(`http://localhost:${app.port}/bgm-test?autostart=1`);await wait(()=>window.ready&&bgm.listening&&states.some(s=>s.state==='blocked'));
  await page.click('#gesture');await wait(()=>!bgm.audio.paused&&bgm.context.state==='running'&&bgm.audio.currentTime>.1);
  assert.deepEqual([...new Set(requests)],['/assets/audio/bgm/kaist.mp3']);
  assert.equal(await page.evaluate(()=>bgm.gain.gain.value),.25);assert.ok(await page.evaluate(()=>bgm.audio.loop));
  await page.evaluate(()=>{window.originalAudio=bgm.audio;window.beforeDuplicate=bgm.audio.currentTime;bgm.start('kaist',1);});
  await sleep(200);assert.ok(await page.evaluate(()=>bgm.audio===originalAudio&&bgm.audio.currentTime>=beforeDuplicate));
  checks.push('Original MP3 hashes, default 25%, selected-map-only loading, actual playback, autoplay retry, one player per match');

  await page.getByLabel('배경음악 음량').evaluate(e=>{e.value='.4';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.getByLabel('배경음악 음소거').check();assert.ok(await page.evaluate(()=>bgm.audio.paused));
  assert.deepEqual(await page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('settings'));return [s.bgmVolume,s.bgmMuted];}),[.4,true]);
  const beforeReload=requests.length;await page.reload();await wait(()=>window.ready);assert.equal(requests.length,beforeReload);
  assert.deepEqual(await page.evaluate(()=>[bgm.volume,bgm.muted,!!bgm.audio]),[.4,true,false]);
  await page.evaluate(()=>bgm.start('kaist',2));assert.equal(requests.length,beforeReload);
  await page.getByLabel('배경음악 음소거').uncheck();await wait(()=>!bgm.audio.paused&&bgm.audio.currentTime>.1);
  await page.evaluate(async()=>{(await import('/audio.js')).setVolume(0);});
  assert.ok(Math.abs(await page.evaluate(()=>bgm.gain.gain.value)-.4)<.001);
  checks.push('Settings slider/mute persist across reload; muted race does not load; effects volume is independent');

  for(let i=0;i<maps.length;i++){
    await page.evaluate(({map,id})=>{window.sameAudio=bgm.audio;bgm.start(map,id);},{map:maps[i],id:i+10});
    await wait(()=>bgm.audio.readyState>=3&&!bgm.audio.paused&&bgm.audio.currentTime>.05);
    assert.equal(await page.evaluate(()=>bgm.audio===sameAudio),true);
    assert.equal(await page.evaluate(()=>new URL(bgm.audio.currentSrc).pathname),`/assets/audio/bgm/${maps[i]}.mp3`);
  }
  await wait(()=>Number.isFinite(bgm.audio.duration)&&bgm.audio.duration>2);
  await page.evaluate(()=>{window.loops=0;bgm.audio.addEventListener('seeking',()=>{if(bgm.audio.currentTime<1)loops++;});bgm.audio.currentTime=bgm.audio.duration-.2;});
  await wait(()=>loops>0&&bgm.audio.currentTime<2&&!bgm.audio.paused&&!bgm.audio.seeking);
  checks.push('All four map MP3s decode, switch without overlapping players, and loop at the actual file boundary');

  await page.evaluate(()=>bgm.stop());await sleep(200);
  assert.ok(await page.evaluate(()=>!bgm.audio.paused&&bgm.gain.gain.value>0&&bgm.gain.gain.value<.4));
  await wait(()=>bgm.audio.paused&&!bgm.audio.getAttribute('src')&&!bgm.listening);
  await page.click('#gesture');assert.ok(await page.evaluate(()=>bgm.audio.paused&&!bgm.active));
  await page.evaluate(()=>bgm.start('kaist',30));await wait(()=>!bgm.audio.paused);
  await page.evaluate(()=>bgm.stop());await sleep(100);await page.evaluate(()=>bgm.start('frozen',31));await sleep(800);
  assert.ok(await page.evaluate(()=>bgm.active.mapId==='frozen'&&!bgm.audio.paused&&bgm.audio.currentTime>.1));
  checks.push('600ms fade, source release, no revival after leave, rematch during a pending fade');
  await page.evaluate(()=>bgm.destroy());

  // Use the actual application DOM and its existing game event handlers. The
  // renderer role is omitted so this audio test does not require a WebGL GPU.
  await page.goto(`http://localhost:${app.port}/`);
  await page.waitForFunction(async()=>{const {S}=await import('/app/ui.js');return S.user&&S.online;});
  await page.evaluate(async()=>{
    window.ui=await import('/app/ui.js');window.net=(await import('/app/net.js')).net;window.bgm=(await import('/bgm.js')).bgm;
    bgm.setMuted(false);bgm.setVolume(.25);
  });
  const modes=[['SOLO','practice',1],['DUO','practice',2],['TRIO','coop',3],['TEAM','versus',6]];
  for(let i=0;i<modes.length;i++){
    const [label,mode,count]=modes[i];
    await page.evaluate(({mode,count,mapId,matchId})=>{
      const {S}=ui;
      S.room={code:'TEST',state:'PLAYING',mode,mapId,teams:mode==='versus'?2:1,members:Array.from({length:count},(_,i)=>({...S.user,id:S.user.id+i,roles:[i?'steer':'pedal'],team:mode==='versus'?Math.floor(i/3):0,online:true}))};
      net.on.start({matchId,mapId,mode,team:0,roles:['pedal'],limit:300});
    },{mode,count,mapId:maps[i],matchId:100+i});
    await page.locator('#roleTag').click();await wait(()=>!!bgm.active&&!bgm.audio.paused&&bgm.audio.currentTime>.05);
    await page.evaluate(()=>{ui.S.room.state='FINISHED';net.on.room({room:ui.S.room});});
    await wait(()=>bgm.audio.paused&&!bgm.active);
    await page.evaluate(({mapId,mode,matchId})=>{ui.S.room.state='PLAYING';net.on.start({mapId,mode,matchId,team:0,roles:['pedal'],limit:300});},{mapId:maps[i],mode,matchId:200+i});
    await wait(()=>!bgm.audio.paused&&!!bgm.active);await page.evaluate(()=>net.on.left({}));await wait(()=>bgm.audio.paused&&!bgm.active);
    checks.push(`${label}: actual start/FINISHED/left event handlers, rematch`);
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual([...new Set(requests)].sort(),maps.map(m=>`/assets/audio/bgm/${m}.mp3`).sort());
  await mkdir('data/bgm-tests',{recursive:true});
  await page.evaluate(async()=>{(await import('/app/menu.js')).nav.go('settings');});
  await page.getByLabel('배경음악 음량').waitFor();
  await page.screenshot({path:`data/bgm-tests/settings-${process.env.BGM_REPORT||'chromium'}.png`,fullPage:true});
  await writeFile(`data/bgm-tests/${process.env.BGM_REPORT||'chromium'}.json`,JSON.stringify({browser:await browser.version(),checks,errors},null,2));
  console.log(JSON.stringify({browser:await browser.version(),checks,errors}));
}finally{try{await page.evaluate(()=>bgm.destroy());}catch{}await browser.close();await app.close();}
