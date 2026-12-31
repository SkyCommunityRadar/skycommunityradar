// The departures board, and the tools of the flat drawings (used by the packs too).
const plain=(top,bottom,more='')=>`vec3 hx(int h){return vec3(h>>16&255,h>>8&255,h&255)/255.;}void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec3 c=mix(hx(${bottom}),hx(${top}),smoothstep(-.5,.5,u.y));${more}c+=(h1(gl_FragCoord.xy)-.5)/120.;o=vec4(c,1.);}`;
const DIN='"DIN Alternate","Helvetica Neue",Arial,sans-serif';
const write=(c,t,x,y,s,col,al='center')=>{c.font=`700 ${s}px ${DIN}`;c.textAlign=al;c.textBaseline='middle';c.fillStyle=col;c.fillText(t,x,y)};
const path=(c,pts,col,w,dash=[])=>{c.save();c.setLineDash(dash);c.strokeStyle=col;c.lineWidth=w;c.lineJoin='round';c.lineCap=dash.length?'butt':'round';c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(X(x),Y(y)):c.moveTo(X(x),Y(y)));c.stroke();c.restore()};
const fade=(c,x0,x1,...s)=>{const g=c.createLinearGradient(X(x0),0,X(x1),0);s.forEach(([k,v])=>g.addColorStop(k,v));return g};
Object.assign(SH,{
fond_escale:plain('0x11141B','0x090B10'),
});
// The departures board: flaps, one line about to leave. Cities written the same in French and in English
const BOARD=[['21:35','OSLO','SKY118','A04',''],['21:50','NEW YORK','SKY204','B12',''],['22:10','MONTREAL','SKY330','C08','+10'],['22:25','TOKYO','SKY512','B27',''],['22:40','DAKAR','SKY076','A16',''],['23:05','MADRID','SKY241','C21','']]; // the last one: minutes late
const BW=57,BH=80,BP=92,BX=-2.105,COLS=[[0,5],[5.7,12],[18.4,6],[25.1,3],[31.4,3]],rowY=i=>H/2+(i-2.5)*BP,lampX=i=>X(BX)+(29.1+i*.9)*BW+14;
OVER.fond_escale=c=>{BOARD.forEach((row,i)=>{const y=rowY(i)-BH/2,hot=i===3;row.forEach((t,j)=>{const[at,n]=COLS[j];for(let k=0;k<n;k++){const x=X(BX)+(at+k)*BW,w=BW-5;
   let g=c.createLinearGradient(0,y,0,y+BH/2);g.addColorStop(0,'#1C2029');g.addColorStop(1,'#2C313C');c.fillStyle=g;c.beginPath();c.roundRect(x,y,w,BH/2,[5,5,0,0]);c.fill();
   g=c.createLinearGradient(0,y+BH/2,0,y+BH);g.addColorStop(0,'#1D2129');g.addColorStop(1,'#262B35');c.fillStyle=g;c.beginPath();c.roundRect(x,y+BH/2,w,BH/2,[0,0,5,5]);c.fill();
   if(t[k]&&t[k]!==' ')write(c,t[k],x+w/2,y+BH/2+3,64,hot?'#FFC94A':'#F4F0E6');
   c.fillStyle='rgba(0,0,0,.16)';c.fillRect(x,y+BH/2,w,BH/2);c.fillStyle='#07090D';c.fillRect(x-1,y+BH/2-1.5,w+2,3);c.fillStyle='#4A505D';c.fillRect(x-1,y+BH/2-7,3,14);c.fillRect(x+w-2,y+BH/2-7,3,14)}});
  for(const k of[0,1]){c.fillStyle='#262B35';c.beginPath();c.arc(lampX(k),rowY(i),15,0,7);c.fill();c.fillStyle='#14171E';c.beginPath();c.arc(lampX(k),rowY(i),11,0,7);c.fill()}});
 c.fillStyle=fade(c,-2.5,2.5,[0,'rgba(5,7,12,.75)'],[.2,'rgba(5,7,12,0)'],[.8,'rgba(5,7,12,0)'],[1,'rgba(5,7,12,.75)']);c.fillRect(0,0,W,H);lighter(c,()=>glow(c,lampX(0),rowY(3),30,'255,190,60',1))};
Object.assign(LAYERS,{
 fond_escale:[c=>lighter(c,()=>glow(c,lampX(1),rowY(3),30,'255,190,60',1))],
});
