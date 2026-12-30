// Draws the profile banners of the shop (gen.html) into src/assets/bannieres, and the pictures of the packs into src/assets/packs: node tools/bannieres/gen.mjs [name]. OUT=folder/ to try without touching the site. Needs Google Chrome.
import os from 'node:os';
import {spawn} from 'node:child_process';import fs from 'node:fs';
const D=import.meta.dirname,port=9671,p=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--remote-debugging-port='+port,'--user-data-dir='+fs.mkdtempSync(os.tmpdir()+'/ban-'),'--no-first-run','file://'+D+'/gen.html'],{stdio:'ignore'});
let t;for(let i=0;i<60&&!t;i++){await new Promise(r=>setTimeout(r,200));try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const m=new Map();ws.onmessage=e=>{const d=JSON.parse(e.data);m.get(d.id)?.(d)};
const ev=x=>new Promise(r=>{const id=++n;m.set(id,r);ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression:x,returnByValue:true}}))});
await new Promise(r=>setTimeout(r,500));await ev('window.AIRPORTS='+JSON.stringify(Object.values(JSON.parse(fs.readFileSync(D+'/../../../backend/data/airports_ref.json'))).map(a=>[a[1],a[2]]))+`;window.LOGO=new Image();LOGO.src='data:image/png;base64,${fs.readFileSync(D+'/../../public/logo.png').toString('base64')}';0`);await new Promise(r=>setTimeout(r,300));const keys=process.argv.slice(2).length?process.argv.slice(2):(await ev('KEYS')).result.result.value;
for(const k of keys){const r=await ev(`(()=>{try{return make('${k}')}catch(e){return 'ERR '+(e.stack||e)}})()`);const v=r.result.result.value;if(!v?.startsWith(k+'|')){console.log(k,v?.slice(0,600)||JSON.stringify(r).slice(0,400));continue}
 const out=process.env.OUT||D+'/../../src/assets/bannieres/';console.log(k,v.split('\n').map(l=>{const[name,x]=l.split('|'),b=Buffer.from(x.split(',')[1],'base64');fs.writeFileSync((process.env.OUT||!/^(pack|flotte)_/.test(name)?out:out+'../packs/')+name+'.webp',b);return Math.round(b.length/1024)}).join(' / '),'Ko')}
ws.close();p.kill();process.exit(0)
