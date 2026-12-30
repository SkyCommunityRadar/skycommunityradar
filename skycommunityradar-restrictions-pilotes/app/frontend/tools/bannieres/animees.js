// The banners that move: the rarest ones and those sold in euros. Each layer is a picture as large as the banner, laid over it by
// components/Banner.tsx, which only changes its opacity or slides it: nothing is computed on the phone of the visitor.
// - another moment of the same scene (`at`): the two pictures melt into one another, so the light really travels;
// - something cut out (aircraft, lanterns, embers) that moves alone.
const at=(k,t)=>c=>{c.imageSmoothingQuality='high';FINE.includes(k)?c.drawImage(gl(SH[k],t,2*W,2*H),0,0,W,H):c.drawImage(gl(SH[k],t),0,0);seed=7;OVER[k](c,t)};
const embers=s=>c=>{seed=s;lighter(c,()=>{for(let i=0;i<260;i++){const d=Math.pow(rnd(),2.2);const x=X(R_(-2.5,2.5)),y=Y(R_(-.5,.5)),r=2.6+d*9;glow(c,x,y,r,'255,120,40',R_(.35,.95));if(d>.25)glow(c,x+r*.5,y+r*1.6,r*.8,'255,90,30',.4)}})};
const sparks=s=>c=>{seed=s;lighter(c,()=>{for(let i=0;i<34;i++){const d=Math.pow(rnd(),2);glow(c,X(R_(-2.4,2.4)),Y(R_(-.4,.42)),3+d*9,'255,214,130',.95)}})};
const LAYERS={
 fond_orage:[at('fond_orage',1)], // the same sky without lightning: it is taken away for a moment
 // the aircraft two sweeps further each time, then the sweep itself, a square picture that turns round the centre
 fond_radar:[at('fond_radar',1),at('fond_radar',2),{square:1200,small:560,draw:c=>{const s=1200,o=s/2,g=c.createConicGradient(-.6,o,o);for(let i=0;i<=24;i++){const k=i/24;g.addColorStop(.62+.38*k,`rgba(52,232,168,${.42*Math.pow(k,2.4)})`)}g.addColorStop(0,'rgba(52,232,168,0)');c.fillStyle=g;c.fillRect(0,0,s,s);c.save();c.translate(o,o);c.rotate(-.6);const l=c.createLinearGradient(0,0,o,0);l.addColorStop(0,'rgba(214,255,238,.95)');l.addColorStop(1,'rgba(120,255,206,.35)');c.fillStyle=l;c.fillRect(0,-1.3,o,2);c.restore();c.globalCompositeOperation='destination-in';const r=c.createRadialGradient(o,o,0,o,o,o);r.addColorStop(0,'#000');r.addColorStop(.6,'rgba(0,0,0,.8)');r.addColorStop(.98,'rgba(0,0,0,0)');c.fillStyle=r;c.fillRect(0,0,s,s)}}],
 fond_aurore:[at('fond_aurore',1),at('fond_aurore',2)],
 fond_or:[at('fond_or',1),at('fond_or',2),sparks(3)],
 fond_volcan:[at('fond_volcan',1),embers(31),embers(77)],
 fond_eclipse:[at('fond_eclipse',1),at('fond_eclipse',2)],
 fond_orbite:[STATION,c=>lighter(c,()=>{glow(c,X(1.02),Y(-.215),420,'255,214,160',.55)})],
 fond_anniversaire:[c=>lanterns(c,(d,i)=>d>=.12&&i%2===1),c=>lanterns(c,(d,i)=>d>=.12&&i%2===0)],
 fond_obsidienne:[at('fond_obsidienne',1),at('fond_obsidienne',2)],
 fond_supersonique:[BURNERS,CONCORDE],
};
// storm: no lightning in the calm sky
const STORM=OVER.fond_orage;OVER.fond_orage=(c,t=0)=>t?STORMY(c):STORM(c);
