// Taxiing at night after the rain, from the flight deck: the green lights to follow, the signs, the wet tarmac. Metres, x right, z ahead.
const TAX={h:8.2,f:1.62,hz:.115,z1:40,r:74,a:1.13}; // straight as far as z1, then a bend to the right of radius r, through the angle a
const PT=(x,y,z)=>[X(x/z*TAX.f),Y((y-TAX.h)/z*TAX.f+TAX.hz)];
/** the point at `s` metres along the way, `o` metres to its right */
const way=(s,o=0)=>{const{z1,r,a}=TAX;if(s<z1)return[o,s];const t=(s-z1)/r;if(t<a)return[r-(r-o)*Math.cos(t),z1+(r-o)*Math.sin(t)];const l=s-z1-a*r;return[r-(r-o)*Math.cos(a)+Math.sin(a)*l,z1+(r-o)*Math.sin(a)+Math.cos(a)*l]};
SH.fond_roulage=EVENING+`
float side(vec2 p,out float s){vec2 c=vec2(${TAX.r}.,${TAX.z1}.);float A=${TAX.a};if(p.y<c.y){s=p.y;return p.x;}vec2 v=p-c;float t=atan(v.y,-v.x);if(t<A){s=c.y+t*c.x;return c.x-length(v);}vec2 e=c+c.x*vec2(-cos(A),sin(A)),dir=vec2(sin(A),cos(A));vec2 q=p-e;s=c.y+A*c.x+dot(q,dir);return dot(q,vec2(dir.y,-dir.x));}
void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec3 d=normalize(vec3(u.x,u.y-${TAX.hz},${TAX.f}));vec3 c;vec3 glowC=vec3(.115,.060,.050);
 vec3 sky=dusk(normalize(vec3(d.x*.8-.25,abs(d.y)*1.15+.045,d.z)));sky=sky*vec3(.17,.185,.27)+glowC*.62*exp(-abs(d.y)*15.);
 if(d.y>0.){c=sky;c+=pow(stars(u+3.,34.,.004),vec3(1.7))*.22*smoothstep(.12,.4,u.y);float h=.006+.016*fbm(vec2(u.x*1.4+9.,3.))+.004*step(.55,fbm(vec2(floor(u.x*34.),1.)));c=mix(c,vec3(.0065,.0070,.0125),smoothstep(.001,-.001,u.y-${TAX.hz}-h));}
 else{float t=-${TAX.h}/d.y;vec2 p=vec2(d.x,d.z)*t;float z=p.y;float s;float o_=side(p,s);
  // two paved ways: the one that bends, and the one that goes straight on; a cross one far away
  float px=fwidth(o_)+.02;float a1=smoothstep(11.5+px,11.5-px,abs(o_));float fil=smoothstep(11.5+px,11.5-px,abs(p.x));float a3=smoothstep(12.,11.,abs(z-150.))*smoothstep(-40.,-60.,p.x);float pav=max(max(a1,fil),a3);
  float g1=fbm(p*vec2(3.,3.)),g2=fbm(p*vec2(.35,.12)+3.),g3=n(p*vec2(26.,22.));
  float near=smoothstep(90.,14.,z);
  // grass, cut short, darker in patches
  vec3 gr=vec3(.0050,.0086,.0056)*(.30+.9*fbm(p*vec2(.9,.30)))*(.70+.55*fbm(p*vec2(9.,2.6))*near+.10);
  // tarmac: fine grain, long streaks where the wheels pass, joints of the slabs
  float gn=fbm(p*vec2(14.,9.)),wh=exp(-pow((abs(o_)-3.6)*.9,2.))*.5+exp(-pow((abs(p.x)-3.6)*.9,2.))*.5;
  vec3 ta=vec3(.0098,.0104,.0132)*(.72+.42*g1+.30*(gn-.5)*near*2.);ta*=.86+.28*g2;ta*=1.-.28*wh;float jo=smoothstep(.06,.015,abs(fract(p.x/7.6+.5)-.5)*7.6)+smoothstep(.10,.02,abs(fract(p.y/7.6)-.5)*7.6);ta*=1.-.40*min(jo,1.)*near;
  // the light of the nose gear, on the ground ahead
  float bm=exp(-pow(p.x/(3.2+z*.16),2.))*smoothstep(9.,22.,z)*exp(-max(z-22.,0.)*.030);
  float wet=smoothstep(.36,.60,fbm(p*vec2(.20,.060)+vec2(2.,7.)));wet=max(wet,.25);
  // paint: yellow line edged with black, double line at the edges
  float y0=min(abs(o_),abs(p.x)+step(64.,z)*0.);float ed=smoothstep(.36+px*.6,.30,y0);float ln=smoothstep(.15+px*.6,.08,y0);float db=max(smoothstep(.13+px*.6,.06,abs(abs(o_)-10.6)),smoothstep(.13+px*.6,.06,abs(abs(o_)-11.1)))*max(step(0.,o_),step(11.5,abs(p.x)));
  db=max(db,max(smoothstep(.13+px*.6,.06,abs(p.x+10.6)),smoothstep(.13+px*.6,.06,abs(p.x+11.1)))*smoothstep(142.,138.,z));float wear=.55+.45*smoothstep(.35,.62,g1);
  ta=mix(ta,vec3(.004),ed*.85);vec3 yel=vec3(.42,.245,.030);ta=mix(ta,yel*.16,ln*wear);ta=mix(ta,yel*.11,db*wear);
  vec3 lit=vec3(1.,.90,.74)*bm;ta+=(vec3(.046,.045,.044)*(.55+.7*g1+.5*(gn-.5))*(1.-.55*wet)*(1.-ed*.8)+yel*1.05*max(ln,db*.8)*wear)*lit*1.25;
  // what the water gives back
  vec2 b=(vec2(fbm(p*vec2(1.7,.5)),fbm(p*vec2(1.3,.6)+5.))-.5)*mix(.10,.030,wet);vec3 rs=dusk(normalize(vec3(d.x*.8-.25+b.x,-d.y*1.1+.045+abs(b.y),d.z)))*vec3(.17,.185,.27)+glowC*.85*exp(-abs(d.y)*9.);float fz=.07+.93*pow(1.-max(-d.y,0.),5.);ta+=rs*fz*(.22+1.55*wet);
  c=mix(gr+lit*vec3(.020,.032,.014)*(.4+g3),ta,pav);c=mix(c,vec3(.018,.015,.024),1.-exp(-z*.0016));}
 fin(c*1.15,u);}`;
FINE.push('fond_roulage');
const GREENS=(()=>{const l=[];for(let s=20;s<460;s+=s<150?5:10)l.push(s);return l})();
/** a light set in the ground: the lamp, its halo on the tarmac, its long reflection in the wet */
const inset=(c,x,z,r,col,a=1,wet=1)=>{if(z<6)return;const[px,py]=PT(x,.05,z),k=TAX.f*H/z,q=Math.max(1.7,r*k);pool(c,px,py+q*.5,q*10,q*10*Math.min(.55,TAX.h/z*1.5)+2,col,.34*a);if(wet){pool(c,px,py+q*5,q*1.5,q*8.5,col,.50*a*wet);pool(c,px,py+q*3,q*.8,q*4.5,'255,255,255',.16*a*wet)}dot(c,px,py,q*3,col,a,q*3*Math.min(1,.5+z*.010))};
const SIGNFACE=(t,w,h,k)=>{const b=document.createElement('canvas');b.width=Math.ceil(w*k);b.height=Math.ceil(h*k);const q=b.getContext('2d');let x=0;for(const[txt,cw,bg,fg,line]of t){const W0=cw*k,H0=h*k;q.fillStyle=bg;q.fillRect(x,0,W0+1,H0);if(line){q.strokeStyle=fg;q.lineWidth=H0*.055;q.strokeRect(x+H0*.09,H0*.09,W0-H0*.18,H0*.82)}q.fillStyle=fg;q.font=`700 ${H0*.74}px "Helvetica Neue",Arial,sans-serif`;q.textAlign='center';q.textBaseline='middle';if(txt==='>'||txt==='<'){q.save();q.translate(x+W0/2,H0/2);if(txt==='<')q.scale(-1,1);q.lineWidth=H0*.115;q.strokeStyle=fg;q.lineCap='butt';q.lineJoin='miter';q.beginPath();q.moveTo(-H0*.30,0);q.lineTo(H0*.27,0);q.moveTo(H0*.02,-H0*.25);q.lineTo(H0*.28,0);q.lineTo(H0*.02,H0*.25);q.stroke();q.restore()}else q.fillText(txt,x+W0/2,H0*.545);x+=W0}
 // lit from inside by tubes: brighter in the middle, darker at the edges
 q.globalCompositeOperation='multiply';const g=q.createLinearGradient(0,0,0,b.height);g.addColorStop(0,'#8d8a86');g.addColorStop(.42,'#ffffff');g.addColorStop(1,'#7d7a78');q.fillStyle=g;q.fillRect(0,0,b.width,b.height);let e=0;for(const[,cw]of t){const g2=q.createLinearGradient(e,0,e+cw*k,0);g2.addColorStop(0,'#9c9a98');g2.addColorStop(.2,'#fff');g2.addColorStop(.8,'#fff');g2.addColorStop(1,'#9c9a98');q.fillStyle=g2;q.fillRect(e,0,cw*k,b.height);e+=cw*k}return b};
const Y_='#F6B91C',K_='#0B0B0D',RD='#C3241C';
const SIGNS=[[-19.5,47,2.0,[['A',2.3,K_,Y_,1],['<',2.0,Y_,K_],['B',2.0,Y_,K_]],'255,190,60'],[-18.5,112,2.0,[['A',2.3,K_,Y_,1],['C',2.0,Y_,K_],['>',2.0,Y_,K_]],'255,190,60'],[31,58,2.0,[['27',3.7,RD,'#FFFFFF']],'255,66,48']];
const sign=(c,[x,z,h,t,col])=>{const w=t.reduce((n,e)=>n+e[1],0),k=TAX.f*H/z,[px,py]=PT(x-w/2,.45+h,z),[,g0]=PT(x,0,z),pw=w*k,ph=h*k,b=.09*k;
 lighter(c,()=>{pool(c,px+pw/2,g0+ph*.12,pw*1.15,ph*.72,col,.34);pool(c,px+pw/2,py+ph/2,pw*1.05,ph*1.8,col,.13)});
 c.fillStyle='#1b1c20';for(let i=0;i<=t.length;i++){const lx=px+pw*(.06+.88*i/t.length);c.fillRect(lx-.035*k,py+ph,.07*k,g0-py-ph)}
 // the case: its thickness on the side turned to us, its lid
 const dz=.42,[qx,qy]=PT(x-w/2,.45+h,z+dz),K2=TAX.f*H/(z+dz),s=x>0?-1:1;c.fillStyle='#24262b';c.beginPath();if(s<0){c.moveTo(px-b,py-b);c.lineTo(qx-b,qy-b);c.lineTo(qx-b,qy+h*K2+b);c.lineTo(px-b,py+ph+b)}else{c.moveTo(px+pw+b,py-b);c.lineTo(qx+w*K2+b,qy-b);c.lineTo(qx+w*K2+b,qy+h*K2+b);c.lineTo(px+pw+b,py+ph+b)}c.fill();
 c.fillStyle='#101114';c.fillRect(px-b,py-b,pw+2*b,ph+2*b);c.drawImage(SIGNFACE(t,w,h,Math.max(k,60)),px,py,pw,ph);c.strokeStyle='rgba(255,255,255,.20)';c.lineWidth=Math.max(.8,b*.28);c.strokeRect(px-b*.7,py-b*.7,pw+1.4*b,ph+1.4*b);
 lighter(c,()=>pool(c,px+pw/2,py+ph/2,pw*.72,ph*1.05,col,.16))};
const MASTROW=[[-560,7,300,68],[250,6,330,74]];
const FARSIDE=c=>{seed=515;lighter(c,()=>{for(let i=0;i<360;i++){const x=R_(-1500,1500),z=R_(560,980);const[a,b]=PT(x,R_(0,9),z);dot(c,a,b,R_(1.6,4.2),pick(['255,186,110','255,186,110','255,232,200','190,214,255','255,90,70']),R_(.25,.8))}
  for(const[x0,n,z,st]of MASTROW)for(let i=0;i<n;i++){const x=x0+i*st,[a,b]=PT(x,25,z),[,g]=PT(x,0,z);pool(c,a,g+3,170,20,'255,200,134',.42);pool(c,a,b,54,40,'255,208,150',.26);for(const e of[-6,-2,2,6])dot(c,a+e,b,6,'255,240,214',1)}});
 for(const[x0,n,z,st]of MASTROW)for(let i=0;i<n;i++){const[a,b]=PT(x0+i*st,25,z),[,g]=PT(0,0,z);c.fillStyle='rgba(9,9,14,.92)';c.fillRect(a-1.1,b+2,2.2,g-b-2);c.fillRect(a-9,b+1,18,2.4)}};
/** a terminal: three floors of glass lit from inside, pillars, people, a roof that reaches out */
const HALLS=c=>{seed=99;for(const[x,w,h,z,bow]of[[-860,560,19,350,16],[262,640,21,390,18]]){const[a,b]=PT(x,h,z),[a2,g]=PT(x+w,0,z),n=3,fh=(g-b-5)/n;let q=c.createLinearGradient(0,b,0,g);q.addColorStop(0,'#15131b');q.addColorStop(1,'#1b1820');c.fillStyle=q;c.fillRect(a,b,a2-a,g-b);
  const step=5.4;for(let f=0;f<n;f++)for(let i=0;a+i*step<a2-4;i++){const px=a+i*step,py=b+5+f*fh,z1=.62+.38*Math.sin(i*.11+f*2.1),dark=rnd()<.06?.25:1,v=(f===n-1?.40:.92)*z1*dark;q=c.createLinearGradient(0,py,0,py+fh-1.6);q.addColorStop(0,`rgba(255,226,176,${v})`);q.addColorStop(.25,`rgba(255,196,124,${v*.86})`);q.addColorStop(1,`rgba(214,128,62,${v*.60})`);c.fillStyle=q;c.fillRect(px,py,step-1,fh-1.6);if(rnd()<.17){c.fillStyle='rgba(26,16,14,.75)';c.fillRect(px+1+rnd()*2,py+fh*.45,1.4,fh*.5-1.6)}}
  c.fillStyle='#0B0A10';c.beginPath();c.moveTo(a-26,b+5);c.quadraticCurveTo((a+a2)/2,b-bow*2,a2+26,b+3);c.lineTo(a2+26,b+7);c.quadraticCurveTo((a+a2)/2,b-bow*2+9,a-26,b+9);c.closePath();c.fill();c.fillRect(a,b+1,a2-a,5);c.strokeStyle='rgba(255,176,128,.20)';c.lineWidth=1;c.beginPath();c.moveTo(a-26,b+5);c.quadraticCurveTo((a+a2)/2,b-bow*2,a2+26,b+3);c.stroke();
  lighter(c,()=>{for(let i=a;i<a2;i+=60)pool(c,i,g+4,86,15,'255,184,108',.42);pool(c,(a+a2)/2,(b+g)/2,(a2-a)*.62,60,'255,170,100',.10)})}
 // the tower, its cab lit
 {const x=205,z=360,k=TAX.f*H/z,[cx,g]=PT(x,0,z),y=h=>g-h*k,sh=(p,f)=>{c.fillStyle=f;c.beginPath();p.forEach(([d,h],i)=>i?c.lineTo(cx+d*k,y(h)):c.moveTo(cx+d*k,y(h)));[...p].reverse().forEach(([d,h])=>c.lineTo(cx-d*k,y(h)));c.closePath();c.fill()},lit=(w,l,d)=>{const q=c.createLinearGradient(cx-w*k,0,cx+w*k,0);q.addColorStop(0,l);q.addColorStop(.45,d);q.addColorStop(1,'#08080d');return q};
  sh([[3.4,0],[2.7,26],[3.2,31],[6.2,37],[6.2,39.5]],lit(5,'#4a3436','#1d1a24'));c.fillStyle='rgba(255,196,120,.75)';for(let h=4;h<28;h+=4)if(rnd()<.75)c.fillRect(cx-1.2,y(h+2),2.4,2.2*k);sh([[7.4,39.5],[7.4,40.4]],'#2a2329');
  let q=c.createLinearGradient(0,y(46),0,y(40.4));q.addColorStop(0,'#FFE6B4');q.addColorStop(.35,'#D99A58');q.addColorStop(1,'#3b2a2c');sh([[5.6,40.4],[6.9,46]],q);c.strokeStyle='#120f16';c.lineWidth=1.6;for(const d of[-1,-.62,-.22,.22,.62,1]){c.beginPath();c.moveTo(cx+d*5.6*k,y(40.4));c.lineTo(cx+d*6.9*k,y(46));c.stroke()}
  sh([[7.8,46],[7.8,46.9],[3,47.4],[3,49]],lit(7,'#3a2a30','#121118'));c.fillStyle='#0d0c13';c.fillRect(cx+1.2*k,y(55),1.6,6*k);c.fillRect(cx-2.2*k,y(52),1.4,3.4*k);lighter(c,()=>{pool(c,cx,y(43),80,46,'255,190,120',.34);dot(c,cx+1.2*k+.8,y(55),11,'255,62,50',1)})}};
const TAXILIGHTS=(c,part)=>lighter(c,()=>{GREENS.forEach((s,i)=>{if(part===undefined||i%3===part){const[x,z]=way(s);inset(c,x,z,part===undefined?.105:.14,'56,255,136',part===undefined?.95:1)}})});
OVER.fond_roulage=c=>{FARSIDE(c);HALLS(c);
 lighter(c,()=>{const E=[];for(let s=30;s<330;s+=12){E.push(way(s,13))}for(let s=84;s<330;s+=12)E.push(way(s,-13));for(let z=15;z<138;z+=12)E.push([-13,z]);for(let z=92;z<260;z+=12)E.push([13,z]);for(let z=164;z<300;z+=12)E.push([-13,z]);for(let x=-30;x>-420;x-=14)E.push([x,138],[x,163]);E.sort((a,b)=>b[1]-a[1]);for(const[x,z]of E){if(z<8)continue;const[px,py]=PT(x,.35,z),k=TAX.f*H/z,q=Math.max(1.6,.13*k),[,g]=PT(x,0,z);pool(c,px,g,q*9,q*3.4,'52,104,255',.46);pool(c,px,g+q*4,q*1.2,q*6,'70,120,255',.30);dot(c,px,py,q*2.6,'70,124,255',1)}});
 [...SIGNS].sort((a,b)=>b[1]-a[1]).forEach(s=>sign(c,s));TAXILIGHTS(c)};
LAYERS.fond_roulage=[0,1,2].map(p=>c=>TAXILIGHTS(c,p));
