// Draws the profile banners of the shop (gen.html) into src/assets/bannieres, and the pictures of the packs into src/assets/packs: node tools/bannieres/gen.mjs [name]. OUT=folder/ to try without touching the site. Needs Google Chrome.
// The banners and frames sold in euros are living scenes (src/lib/scenes): what is written here is the picture of their first moment.
import os from 'node:os';
import {spawn} from 'node:child_process';import fs from 'node:fs';
const D=import.meta.dirname,port=9671,p=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--remote-debugging-port='+port,'--user-data-dir='+fs.mkdtempSync(os.tmpdir()+'/ban-'),'--no-first-run','file://'+D+'/gen.html'],{stdio:'ignore'});
let t;for(let i=0;i<60&&!t;i++){await new Promise(r=>setTimeout(r,200));try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const m=new Map();ws.onmessage=e=>{const d=JSON.parse(e.data);m.get(d.id)?.(d)};
const ev=x=>new Promise(r=>{const id=++n;m.set(id,r);ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression:x,returnByValue:true}}))});
await new Promise(r=>setTimeout(r,500));await ev('window.AIRPORTS='+JSON.stringify(Object.values(JSON.parse(fs.readFileSync(D+'/../../../backend/data/airports_ref.json'))).map(a=>[a[1],a[2]]))+`;window.LOGO=new Image();LOGO.src='data:image/png;base64,${fs.readFileSync(D+'/../../public/logo.png').toString('base64')}';0`);await new Promise(r=>setTimeout(r,300));const SCENES=['aurore','eclipse','obsidienne','supersonique'].flatMap(k=>['fond_'+k,'cadre_'+k]);
const keys=process.argv.slice(2).length?process.argv.slice(2):[...(await ev('KEYS')).result.result.value,...SCENES];
if(keys.some(k=>SCENES.includes(k))){const{rolldown}=await import('rolldown');const b=await rolldown({input:D+'/../../src/lib/scenes/engine.ts',logLevel:'silent'});await ev((await b.generate({format:'iife',name:'Scenes'})).output[0].code+';window.Scenes=Scenes;0')}
for(const k of keys.filter(k=>SCENES.includes(k))){const frame=k.startsWith('cadre_'),dir=process.env.OUT||D+'/../../src/assets/'+(frame?'cadres/':'bannieres/');fs.mkdirSync(dir,{recursive:true});
 for(const[end,w,h]of frame?[['',320,320],['_s',144,144]]:[['',2400,480],['_s',800,160]]){const r=(await ev(`(()=>{try{return Scenes.moment('${k}',${w},${h},Scenes.START).toDataURL('image/webp',${frame?.9:.86})}catch(e){return 'ERR '+(e.stack||e)}})()`)).result.result.value;if(!r?.startsWith('data:image/webp')){console.log(k,r?.slice(0,600));continue}
  const x=Buffer.from(r.split(',')[1],'base64');fs.writeFileSync(dir+k+end+'.webp',x);console.log(k+end,Math.round(x.length/1024),'Ko')}}
for(const k of keys.filter(k=>!SCENES.includes(k))){const r=await ev(`(()=>{try{return make('${k}')}catch(e){return 'ERR '+(e.stack||e)}})()`);const v=r.result.result.value;if(!v?.startsWith(k+'|')){console.log(k,v?.slice(0,600)||JSON.stringify(r).slice(0,400));continue}
 const out=process.env.OUT||D+'/../../src/assets/bannieres/';console.log(k,v.split('\n').map(l=>{const[name,x]=l.split('|'),b=Buffer.from(x.split(',')[1],'base64');fs.writeFileSync((process.env.OUT||!/^(pack|flotte)_/.test(name)?out:out+'../packs/')+name+'.webp',b);return Math.round(b.length/1024)}).join(' / '),'Ko')}
ws.close();p.kill();process.exit(0)
