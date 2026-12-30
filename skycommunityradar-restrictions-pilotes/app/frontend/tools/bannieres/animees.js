// The banners that move: the rarest ones and those sold in euros. Each layer is a picture as large as the banner, laid over it by
// components/Banner.tsx, which only changes its opacity or slides it: nothing is computed on the phone of the visitor.
// - another moment of the same scene (`at`): the two pictures melt into one another, so the light really travels;
// - something cut out (aircraft, lanterns, embers) that moves alone.
const at=(k,t)=>c=>{c.drawImage(gl(SH[k],t),0,0);seed=7;OVER[k](c,t)};
const embers=s=>c=>{seed=s;lighter(c,()=>{for(let i=0;i<260;i++){const d=Math.pow(rnd(),2.2);const x=X(R_(-2.5,2.5)),y=Y(R_(-.5,.5)),r=2.6+d*9;glow(c,x,y,r,'255,120,40',R_(.35,.95));if(d>.25)glow(c,x+r*.5,y+r*1.6,r*.8,'255,90,30',.4)}})};
const sparks=s=>c=>{seed=s;lighter(c,()=>{for(let i=0;i<34;i++){const d=Math.pow(rnd(),2);glow(c,X(R_(-2.4,2.4)),Y(R_(-.4,.42)),3+d*9,'255,214,130',.95)}})};
const star=(c,x,y,s)=>lighter(c,()=>{glow(c,X(x),Y(y),s*.34,'225,236,255',1);for(const[dx,dy]of[[1,0],[0,1]]){const g=c.createLinearGradient(X(x)-dx*s,Y(y)-dy*s,X(x)+dx*s,Y(y)+dy*s);g.addColorStop(0,'rgba(200,220,255,0)');g.addColorStop(.5,'rgba(255,255,255,1)');g.addColorStop(1,'rgba(200,220,255,0)');c.fillStyle=g;c.beginPath();c.ellipse(X(x),Y(y),dx?s:1.8,dy?s:1.8,0,0,7);c.fill()}});
const LAYERS={
 fond_orage:[at('fond_orage',1)], // the same sky without lightning: it is taken away for a moment
 fond_aurore:[at('fond_aurore',1),at('fond_aurore',2)],
 fond_or:[at('fond_or',1),at('fond_or',2),sparks(3)],
 fond_volcan:[at('fond_volcan',1),embers(31),embers(77)],
 fond_eclipse:[at('fond_eclipse',1),at('fond_eclipse',2)],
 fond_orbite:[STATION,c=>lighter(c,()=>{glow(c,X(1.02),Y(-.215),420,'255,214,160',.55)})],
 fond_anniversaire:[c=>lanterns(c,(d,i)=>d>=.12&&i%2===1),c=>lanterns(c,(d,i)=>d>=.12&&i%2===0)],
 fond_obsidienne:[at('fond_obsidienne',1),at('fond_obsidienne',2)],
 fond_supersonique:[BURNERS,CONCORDE],
 fond_diamant:[at('fond_diamant',1),at('fond_diamant',2),c=>{star(c,.335,.02,50);star(c,1.035,-.13,38)}],
};
// storm: no lightning in the calm sky
const STORM=OVER.fond_orage;OVER.fond_orage=(c,t=0)=>{if(!t)return STORM(c);lighter(c,()=>{glow(c,X(-.163),Y(.021),12,'255,250,240',.95);glow(c,X(-.262),Y(.048),7,'255,70,70',.9)})};
