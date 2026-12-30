// The flat drawings of aviation: what a pilot or a controller reads (approach chart, artificial horizon, departures board, tower).
// Rule of the shop: skies and landscapes are painted, machines and instruments are drawn, simple and sharp, in two or three colours.
const plain=(top,bottom,more='')=>`vec3 hx(int h){return vec3(h>>16&255,h>>8&255,h&255)/255.;}void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec3 c=mix(hx(${bottom}),hx(${top}),smoothstep(-.5,.5,u.y));${more}c+=(h1(gl_FragCoord.xy)-.5)/120.;o=vec4(c,1.);}`;
const DIN='"DIN Alternate","Helvetica Neue",Arial,sans-serif';
const write=(c,t,x,y,s,col,al='center')=>{c.font=`700 ${s}px ${DIN}`;c.textAlign=al;c.textBaseline='middle';c.fillStyle=col;c.fillText(t,x,y)};
const path=(c,pts,col,w,dash=[])=>{c.save();c.setLineDash(dash);c.strokeStyle=col;c.lineWidth=w;c.lineJoin='round';c.lineCap=dash.length?'butt':'round';c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(X(x),Y(y)):c.moveTo(X(x),Y(y)));c.stroke();c.restore()};
const fade=(c,x0,x1,...s)=>{const g=c.createLinearGradient(X(x0),0,X(x1),0);s.forEach(([k,v])=>g.addColorStop(k,v));return g};
Object.assign(SH,{
fond_finale:plain('0x0A0D20','0x1C1226','c+=vec3(.30,.13,.06)*exp(-length((u-vec2(1.05,-.21))*vec2(.55,1.5))*3.2);'),
// the attitude: sky and earth, 6 degrees of bank
fond_horizon:plain('0x0A2348','0x0A2348','float k=u.y-.035-u.x*.075;vec3 s=mix(hx(0x3B8BD6),hx(0x0B2B5C),smoothstep(0.,.52,k)),g=mix(hx(0x8C5A2E),hx(0x2C180B),smoothstep(0.,.50,-k));c=mix(g,s,smoothstep(-.0012,.0012,k));c*=mix(1.,.34,smoothstep(1.1,2.5,abs(u.x)));'),
fond_escale:plain('0x11141B','0x090B10'),
fond_tour:plain('0x090B26','0x090B26','c=mix(hx(0xF2A07E),hx(0x8C4F7C),smoothstep(-.24,-.10,u.y));c=mix(c,hx(0x2E2A66),smoothstep(-.14,.14,u.y));c=mix(c,hx(0x0A0C28),smoothstep(.05,.5,u.y));c*=1.-.25*smoothstep(1.2,2.6,abs(u.x-.5));'),
});
// The profile of an ILS approach, as on a chart: level, then three degrees down to the runway. Heights are the true ones (318 ft per mile)
OVER.fond_finale=c=>{const G=-.215,TX=1.08,NM=.365,top=.235,F=6,at=d=>[TX-d*NM,G+(top-G)*d/F],cream='#FFF1DC',peri='#93A2FF';
 for(let y=G+.15;y<.5;y+=.15)path(c,[[-2.6,y],[2.6,y]],'rgba(147,162,255,.09)',1.5);
 // the beam
 c.save();c.fillStyle=fade(c,-2.6,TX,[0,'rgba(255,158,107,.02)'],[.55,'rgba(255,158,107,.10)'],[1,'rgba(255,170,115,.42)']);c.beginPath();c.moveTo(X(TX),Y(G));const far=10,[bx,by]=at(far);c.lineTo(X(bx),Y(by+.13));c.lineTo(X(bx),Y(by-.13));c.closePath();c.fill();c.restore();
 // distances
 path(c,[[-2.6,G],[2.6,G]],'rgba(255,241,220,.42)',2);
 for(let d=0;d<=10;d++){const x=TX-d*NM;path(c,[[x,G],[x,G-(d%2?.018:.030)]],'rgba(255,241,220,.7)',2);if(d%2===0)write(c,String(d),X(x),Y(G-.066),23,'rgba(255,241,220,.72)')}
 for(const[d,h]of[[6,'1960'],[4,'1320'],[2,'690']]){const[x,y]=at(d);path(c,[[x,G],[x,y-.02]],'rgba(147,162,255,.55)',2,[7,7]);write(c,h,X(x)+16,Y(y+.058),27,cream,'left')}
 // the path flown, and the missed approach
 const p=[[-2.6,top],[TX-F*NM,top],[TX,G]];path(c,p,fade(c,-2.6,TX,[0,'rgba(147,162,255,.35)'],[.35,peri],[.7,'#FF9E6B'],[1,cream]),5);
 c.save();c.setLineDash([16,11]);c.strokeStyle=fade(c,TX,2.5,[0,'rgba(147,162,255,.85)'],[1,'rgba(147,162,255,.15)']);c.lineWidth=3;c.beginPath();c.moveTo(X(TX-.22),Y(G+.045));c.bezierCurveTo(X(TX+.25),Y(G+.03),X(TX+.55),Y(G+.18),X(2.5),Y(.36));c.stroke();c.restore();
 for(const d of[6,4,2]){const[x,y]=at(d);c.save();c.translate(X(x),Y(y));c.rotate(Math.PI/4);c.fillStyle='#120F22';c.strokeStyle=cream;c.lineWidth=3;c.fillRect(-7,-7,14,14);c.strokeRect(-7,-7,14,14);c.restore()}
 // runway, threshold, PAPI
 c.fillStyle=cream;c.fillRect(X(TX),Y(G)-5,.74*H,10);c.fillStyle='#1C1226';for(let i=0;i<9;i++)c.fillRect(X(TX+.07+i*.072),Y(G)-1.5,17,3);
 lighter(c,()=>[0,1,2,3].forEach(i=>glow(c,X(TX-.055-i*.048),Y(G+.002),17,i<2?'255,70,55':'255,244,226',1)));
 // three degrees, and where the aircraft is
 const a=Math.atan2((top-G),F*NM);c.strokeStyle='rgba(255,241,220,.55)';c.lineWidth=2;c.beginPath();c.arc(X(TX),Y(G),.47*H,Math.PI,Math.PI+a);c.stroke();write(c,'3.0°',X(TX-.555),Y(G+.045),27,cream);
 const[x,y]=at(3.05);lighter(c,()=>{glow(c,X(x),Y(y),62,'255,170,115',.75);glow(c,X(x),Y(y),24,'255,240,220',1)});c.strokeStyle='rgba(255,241,220,.8)';c.lineWidth=2.5;c.beginPath();c.arc(X(x),Y(y),17,0,7);c.stroke()};
// The artificial horizon, as wide as the banner
OVER.fond_horizon=c=>{const w='#FFFFFF',tilt=-Math.atan(.075),hy=.035;
 path(c,[[-2.6,hy-2.6*.075],[2.6,hy+2.6*.075]],fade(c,-2.5,2.5,[0,'rgba(255,255,255,.12)'],[.28,w],[.72,w],[1,'rgba(255,255,255,.12)']),4);
 c.save();c.beginPath();c.rect(X(-.78),Y(.225),1.56*H,.57*H);c.clip();c.translate(X(0),Y(hy));c.rotate(tilt);const k=.0235*H;
 for(let d=-20;d<=20;d+=2.5){if(!d)continue;const l=d%10===0?96:d%5===0?56:27;c.strokeStyle=w;c.lineWidth=d%5===0?3.5:2.5;c.beginPath();c.moveTo(-l,-d*k);c.lineTo(l,-d*k);c.stroke();if(d%10===0)for(const s of[-1,1])write(c,String(Math.abs(d)),s*(l+27),-d*k+1,25,w)}c.restore();
 // bank
 c.save();c.translate(X(0),Y(0));const r=.345*H;c.strokeStyle=w;c.lineWidth=3;c.beginPath();c.arc(0,0,r,-Math.PI/2-Math.PI/3,-Math.PI/2+Math.PI/3);c.stroke();
 for(const a of[-60,-45,-30,-20,-10,10,20,30,45,60]){const b=(a-90)*Math.PI/180,l=a%30===0?19:11;c.beginPath();c.moveTo(Math.cos(b)*r,Math.sin(b)*r);c.lineTo(Math.cos(b)*(r+l),Math.sin(b)*(r+l));c.stroke()}
 c.fillStyle=w;c.beginPath();c.moveTo(0,-r-1);c.lineTo(-11,-r-18);c.lineTo(11,-r-18);c.fill();c.rotate(tilt);c.fillStyle='#FFC63D';c.beginPath();c.moveTo(0,-r+3);c.lineTo(-13,-r+24);c.lineTo(13,-r+24);c.fill();c.restore();
 // the aircraft
 const m=(x,y,W,h)=>{c.beginPath();c.rect(X(0)+x,Y(0)+y,W,h)};c.lineWidth=5;c.strokeStyle='#0B0E14';c.lineJoin='miter';for(const s of[-1,1]){c.beginPath();const q=[[150,-6],[62,-6],[62,24],[74,24],[74,6],[150,6]];q.forEach(([x,y],i)=>i?c.lineTo(X(0)+s*x,Y(0)+y):c.moveTo(X(0)+s*x,Y(0)+y));c.closePath();c.stroke();c.fillStyle='#FFC63D';c.fill()}m(-7,-7,14,14);c.stroke();c.fill();
 // speed and altitude
 const tape=(x,wd,mid,step,px,side,fmt)=>{const L=X(x),T=Y(.5);c.fillStyle='rgba(6,10,20,.46)';c.fillRect(L,T,wd,H);c.save();c.beginPath();c.rect(L,T,wd,H);c.clip();for(let i=-7;i<=7;i++){const v=mid.base+i*step,y=Y(0)-(v-mid.now)*px;c.strokeStyle='rgba(255,255,255,.85)';c.lineWidth=2.5;const e=side>0?L:L+wd;c.beginPath();c.moveTo(e,y);c.lineTo(e+side*(i%2?12:20),y);c.stroke();if(i%2===0)write(c,fmt(v),side>0?L+34:L+wd-34,y+1,25,'rgba(255,255,255,.88)',side>0?'left':'right')}c.restore();
  c.fillStyle='#070A12';c.strokeStyle='#FFFFFF';c.lineWidth=2.5;c.beginPath();const b=side>0?[[L+4,0],[L+22,-14],[L+22,-26],[L+wd+14,-26],[L+wd+14,26],[L+22,26],[L+22,14]]:[[L+wd-4,0],[L+wd-22,-14],[L+wd-22,-26],[L-14,-26],[L-14,26],[L+wd-22,26],[L+wd-22,14]];b.forEach(([x,y],i)=>i?c.lineTo(x,Y(0)+y):c.moveTo(x,Y(0)+y));c.closePath();c.fill();c.stroke();write(c,fmt(mid.now),side>0?(L+22+L+wd+14)/2:(L-14+L+wd-22)/2,Y(0)+2,33,'#FFC63D')};
 tape(-1.30,118,{base:280,now:284},10,3.1,-1,v=>String(v));tape(1.055,138,{base:24000,now:24000},100,.36,1,v=>String(v))};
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
// The tower, and its voice in the sky
const TW=.52,waves=(c,a,w)=>{for(let i=0;i<13;i++){const r=(.20+i*.155+i*i*.012)*H,g=c.createLinearGradient(0,Y(.34),0,Y(-.10)),k=a*Math.pow(1-i/13,1.25);g.addColorStop(0,`rgba(127,227,210,${k})`);g.addColorStop(1,'rgba(127,227,210,0)');c.strokeStyle=g;c.lineWidth=w;c.beginPath();c.arc(X(TW),Y(.165),r,Math.PI*.8,Math.PI*2.2);c.stroke()}};
OVER.fond_tour=c=>{waves(c,.50,2.5);const night='#0A0B22',poly=(p,f)=>{c.fillStyle=f;c.beginPath();p.forEach(([x,y],i)=>i?c.lineTo(X(x),Y(y)):c.moveTo(X(x),Y(y)));c.closePath();c.fill()};
 const hills=(b,a,f,s,col)=>poly([[-2.6,-.6],...Array.from({length:105},(_,i)=>{const x=-2.6+i*.05;return[x,b+a*(Math.sin(x*f+s)+.5*Math.sin(x*f*2.3+s*2.1)+.25*Math.sin(x*f*4.1+s))]}),[2.6,-.6]],col);
 hills(-.165,.022,1.5,.6,'#6A3F6E');hills(-.205,.016,2.1,2.4,'#3A2A58');poly([[-2.6,-.245],[2.6,-.245],[2.6,-.6],[-2.6,-.6]],night);
 // terminal
 poly([[-1.50,-.25],[-1.50,-.185],[-1.42,-.172],[-.42,-.172],[-.34,-.185],[-.34,-.25]],night);c.fillStyle='#FFD9A0';for(let i=0;i<33;i++)if(![6,13,14,22,29].includes(i))c.fillRect(X(-1.45+i*.033),Y(-.198),10,7);
 // tower
 const m=(p,f)=>poly([...p.map(([x,y])=>[TW-x,y]),...[...p].reverse().map(([x,y])=>[TW+x,y])],f);
 m([[.060,-.25],[.036,-.10],[.034,.055],[.050,.085],[.086,.112],[.086,.124]],night);
 m([[.080,.124],[.100,.200]],'#CFFBF0');c.save();const g=c.createLinearGradient(0,Y(.2),0,Y(.124));g.addColorStop(0,'#F2FFFB');g.addColorStop(1,'#5FCDBE');m([[.080,.124],[.100,.200]],g);c.restore();
 for(const k of[-1,-.5,0,.5,1])path(c,[[TW+k*.081,.124],[TW+k*.101,.200]],night,4.5);path(c,[[TW-.084,.142],[TW+.084,.142]],night,3);
 m([[.114,.199],[.108,.216],[.052,.222],[.048,.240],[.012,.244],[.004,.250],[.003,.318]],night);path(c,[[TW-.030,.24],[TW-.030,.285]],night,3);path(c,[[TW+.034,.24],[TW+.034,.272]],night,3);
 // lights of the runway
 lighter(c,()=>{for(let i=0;i<41;i++)glow(c,X(-2.5+i*.125),Y(-.285),9,i%4===1?'127,227,210':'255,226,170',.9);for(let i=0;i<27;i++)glow(c,X(-2.5+i*.195),Y(-.345),13,i%4===2?'127,227,210':'255,226,170',.9);glow(c,X(TW),Y(.322),15,'255,80,65',1)})};
Object.assign(LAYERS,{
 fond_escale:[c=>lighter(c,()=>glow(c,lampX(1),rowY(3),30,'255,190,60',1))],
 fond_tour:[c=>lighter(c,()=>{glow(c,X(TW),Y(.322),44,'255,70,55',1)}),c=>waves(c,.55,3)],
});
