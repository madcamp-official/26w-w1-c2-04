// Read-only checks against ONE explicitly provided KCLOUD endpoint. No scanning,
// credentials, TLS verification bypasses or firewall changes.
import WebSocket from 'ws';

const target=process.argv[2];
if(!target){console.error('Usage: node scripts/check-voice-https.mjs https://<VPN-VM-host>');process.exit(2);}
const base=new URL(target);
if(base.protocol!=='https:'||base.username||base.password||(base.port&&base.port!=='443'))throw new Error('Use HTTPS on port 443 without embedded credentials');
base.pathname='/';base.search='';base.hash='';
try {
  for(const path of ['/','/voice/client.js']){
    const response=await fetch(new URL(path,base),{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw new Error(`${path}: HTTP ${response.status}`);
    console.log(`TLS verified, ${path}: HTTP ${response.status}`);
  }
  await new Promise((resolve,reject)=>{
    const url=new URL('/voice',base);url.protocol='wss:';
    const ws=new WebSocket(url,{origin:base.origin,handshakeTimeout:10000});
    ws.on('unexpected-response',(_,response)=>{response.resume();ws.terminate();if(response.statusCode===403){console.log('WSS /voice reachable; anonymous connection correctly rejected (403)');resolve();}else reject(new Error(`Unexpected WSS status: ${response.statusCode}`));});
    ws.on('open',()=>{ws.close();reject(new Error('Anonymous voice connection unexpectedly accepted'));});
    ws.on('error',reject);
  });
  console.log('HTTPS/WSS checks passed. Browser CA trust, microphone permission and VPN P2P still need separate tests.');
}catch(error){console.error(`HTTPS/WSS check failed: ${error.cause?.code||error.code||error.message}`);process.exitCode=1;}
