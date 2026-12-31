// December 2026: winter, the lavender field, the taxiways at night, and the birthday, its emblem in gold.
Object.assign(SH,{
// Winter: firs under the snow, the lake has frozen, a pale sun
fond_hiver:FOREST+`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec2 S=vec2(-.55,.075);float ds=length((u-S)*vec2(.55,1.));vec3 c=mix(vec3(.62,.50,.50),vec3(.115,.205,.37),smoothstep(-.06,.44,u.y));c+=vec3(1.05,.66,.42)*exp(-ds*4.4)*.62+vec3(1.4,1.15,.9)*exp(-ds*26.)*1.1;
 c+=vec3(.40,.32,.34)*smoothstep(.46,.82,fbm(vec2(u.x*1.1+u.y*2.,u.y*8.)+13.))*.42*smoothstep(.0,.18,u.y);float g=.55+.75*exp(-abs(u.x-S.x)*.9);
 for(int k=0;k<3;k++){float t=float(k)/2.;float x=u.x+float(k)*4.7+3.4,y=mix(.080,-.050,t),a=mix(.30,.13,t),f=mix(.85,1.2,t),s=float(k)*5.+21.;float m=mtn(x,y,a,f,s),e=.010;float sl=(mtn(x+e,y,a,f,s)-mtn(x-e,y,a,f,s))/(2.*e);float q=m-u.y;float rib=.55*ridge(vec2(x*15.+q*16.,u.y*13.+s))+.45*ridge(vec2(x*34.-q*30.,u.y*26.+s));float li=smoothstep(-1.1,1.0,sl*(u.x<S.x?-1.:1.)*-1.+(rib-.5)*7.);
  vec3 a2=mix(vec3(.105,.155,.28),vec3(1.05,.78,.68),li*g*.95);a2=mix(a2,vec3(.44,.42,.50)*g+vec3(.05,.08,.12),smoothstep(.03,.24,q)*.62);c=mix(c,a2,smoothstep(-.0015,.0015,q));}
 for(int k=0;k<5;k++){float t=float(k)/5.;float h=mix(.045,.15,pow(t,1.2));vec3 f=forest(u,mix(-.070,-.158,t),mix(.032,.010,t),mix(1.6,.8,t),float(k)*6.1+4.,mix(.013,.034,pow(t,1.2)),h);float gr=fbm(vec2(u.x*mix(150.,62.,t),u.y*mix(230.,120.,t))+f.z*37.);float sn=smoothstep(mix(.40,.47,t),mix(.56,.60,t),gr+.10*f.y);sn=max(sn,step(f.y,.001));
  vec3 bark=mix(vec3(.075,.115,.150),vec3(.012,.026,.036),t);vec3 snow=mix(vec3(.46,.54,.70),vec3(.30,.41,.62),t)*(.55+.75*gr)+vec3(1.,.56,.34)*exp(-abs(u.x-S.x)*1.25)*.10*(.35+f.y);vec3 a=mix(bark,snow,sn*.55);
  vec3 fog=mix(vec3(.36,.41,.54),vec3(.66,.50,.46),exp(-abs(u.x-S.x)*1.3)*.75);float fg=smoothstep(.02,-.17,u.y)*(.80-.62*t)*(.45+.85*fbm(vec2(u.x*2.+float(k)*3.,u.y*8.)));c=mix(c,mix(a,fog,clamp(fg,0.,1.)),f.x);}
 fin(c*.54,u);}`,
// Provence: the rows go to the horizon, seen from between two of them
fond_lavande:`float per=1.75;
float bush(vec2 p){float r=p.x/per;float d=abs(fract(r)-.5)*2.;float i=floor(r);float w=.76+.12*n(vec2(p.y*1.1,i*7.));return smoothstep(.0,1.,clamp((w-d)*1.75,0.,1.));}
float hgt(vec2 p){float b=bush(p);float cl=n(vec2(p.x*3.6,p.y*2.6)+3.);return pow(b,.62)*(.46+.12*cl)+b*.045*n(p*vec2(13.,10.))+b*.105*n(p*vec2(58.,40.));}
vec3 heaven(vec2 u,vec2 S){float ds=length((u-S)*vec2(.55,1.));vec3 c=mix(vec3(.98,.47,.24),vec3(.52,.26,.36),smoothstep(-.02,.20,u.y));c=mix(c,vec3(.085,.115,.27),smoothstep(.10,.47,u.y));c+=vec3(1.2,.62,.26)*exp(-ds*4.8)*.75+vec3(1.9,1.4,.85)*smoothstep(.0535,.051,length(u-S));
 float b=fbm(vec2(u.x*1.0+u.y*2.2,u.y*8.)+fbm(u*2.2)*.6+31.);float l=exp(-abs(u.y-.12)*3.)*(.45+.9*exp(-ds*1.4));c=mix(c,mix(vec3(.24,.13,.24),vec3(1.4,.58,.34),clamp(l,0.,1.)),smoothstep(.49,.78,b)*.70*smoothstep(.02,.12,u.y));return c;}
void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;float hz=.015;vec2 S=vec2(.62,.075);vec3 c=heaven(u,S);float g=.42+1.0*exp(-abs(u.x-S.x)*.95);
 for(int k=0;k<4;k++){float t=float(k)/3.;float m=mtn(u.x+float(k)*4.7+12.3,mix(.075,.018,t),mix(.10,.026,t),mix(.55,1.3,t),float(k)*5.+12.);float q=m-u.y;vec3 a=mix(vec3(.42,.215,.26),vec3(.10,.070,.115),t)*g+vec3(.62,.28,.16)*g*(1.-t*.7)*smoothstep(0.,.07,q)*.55;c=mix(c,a,smoothstep(-.0012,.0012,q));}
 if(u.y<hz){vec3 ro=vec3(.0,2.55,0.),rd=normalize(vec3(u.x-.10,u.y-hz,1.02));float t=(ro.y-.76)/-rd.y,dt=0.;vec3 p;bool hit=false;for(int i=0;i<150;i++){p=ro+rd*t;float d=p.y-hgt(p.xz);if(d<.0007*t){hit=true;break;}t+=max(d*.34,.0012*t);if(t>140.)break;}
  p=ro+rd*t;float far=1.-exp(-t*.020);float b=bush(p.xz),h=hgt(p.xz);vec2 e=vec2(.012+t*.0016,0.);vec3 N=normalize(vec3(hgt(p.xz-e.xy)-hgt(p.xz+e.xy),2.*e.x,hgt(p.xz-e.yx)-hgt(p.xz+e.yx)));vec3 L=normalize(vec3(S.x-.10,.20,1.02));
  float fine=n(p.xz*vec2(58.,40.)),mid=n(p.xz*vec2(11.,8.));float top=smoothstep(.16,.56,h);vec3 leaf=mix(vec3(.045,.050,.040),vec3(.115,.115,.085),mid);vec3 fl=mix(vec3(.13,.065,.33),vec3(.40,.21,.68),fine*.62+mid*.42);vec3 soil=mix(vec3(.13,.070,.055),vec3(.24,.130,.085),fbm(p.xz*5.));
  vec3 a=mix(soil,mix(leaf,fl,top),smoothstep(.02,.16,b));float back=pow(max(dot(rd,L),0.),3.);float df=max(dot(N,L),0.);a*=.30+.95*df+.34*N.y;a+=vec3(1.05,.42,.34)*top*top*fine*(.10+.62*back)*(.35+.9*df);a*=mix(.26,1.,smoothstep(.02,.40,h));a*=.62+.50*fine;
  vec3 hzc=mix(vec3(.36,.19,.40),vec3(1.0,.50,.36),exp(-abs(u.x-S.x)*1.3)*.85)*g*1.05;c=mix(a*1.18,hzc,clamp(far*.92,0.,1.));c=mix(c,hzc,smoothstep(.018,.0,hz-u.y)*.6);}
 fin(c*.66,u);}`,
// The airport from above, at night: the ground only, everything else is lights
fond_roulage:plain('0x0A1326','0x070C19','float gr=fbm(u*vec2(3.,3.)+5.);c*=.80+.42*gr;c+=vec3(.022,.040,.060)*exp(-length((u-vec2(.1,-.32))*vec2(.55,1.9))*2.4);'),
});
// ---------- winter ----------
/** firs loaded with snow: six of them, drawn once, then planted by size. From the foot to the top, branch by branch: the wood, the
 *  needles that hang, and the snow lying on it, warmer on the side of the sun */
let WOOD;const snowFir=v=>{const s=document.createElement('canvas');s.width=420;s.height=560;const c=s.getContext('2d'),x=210,y0=542,h=512;seed=500+v*37;c.lineCap='round';c.fillStyle='#1B1518';c.fillRect(x-6,y0-46,12,48);
 const N=25,G=['#0B1A22','#10242C','#17313A','#21424B'],lean=R_(-.012,.012);for(let i=0;i<=N;i++){const t=i/N,cx=x+lean*h*t,cy=y0-h*(.085+.875*t),w=h*(.215*Math.pow(1-t,.86)+.012)*R_(.90,1.08),m=Math.round(16+26*(1-t)),L=[];for(let b=0;b<m;b++)L.push((b+rnd())/m*2-1);L.sort((a,b)=>Math.abs(b)-Math.abs(a));
  for(const q of L){const l=w*R_(.74,1.10),ex=cx+Math.sin(q*1.5)*l,ey=cy+l*(.30+.34*(1-Math.abs(q)))+R_(-2,3),mx=cx+(ex-cx)*.55,my=cy+(ey-cy)*.32,P=k=>[(1-k)**2*cx+2*k*(1-k)*mx+k*k*ex,(1-k)**2*cy+2*k*(1-k)*my+k*k*ey];c.strokeStyle='#12181C';c.lineWidth=1.6;c.beginPath();c.moveTo(cx,cy);c.quadraticCurveTo(mx,my,ex,ey);c.stroke();
   const n=Math.round(5+l*.16);for(let k=0;k<n;k++){const[a,b]=P(.12+.88*(k+rnd())/n),d=Math.PI/2-q*.75+R_(-.55,.55),z=h*R_(.012,.026)*(1.1-.4*t);c.strokeStyle=G[Math.min(3,(rnd()*2.2+(q<0?1.2:.3))|0)];c.lineWidth=1.5;c.beginPath();c.moveTo(a,b);c.lineTo(a+Math.cos(d)*z,b+Math.sin(d)*z);c.stroke()}
   if(rnd()<.70)for(let k=0;k<n;k++){const u=.30+.72*(k+rnd())/n,[a,b]=P(Math.min(1,u)),r=h*R_(.0040,.0090)*(1.15-.35*t);c.fillStyle=q<-.1?pick(['#F6E9E4','#E9E6F0','#FFF4EC']):q<.4?pick(['#C9D6EE','#DCE4F4','#B4C5E3']):pick(['#8FA5CB','#A4B7D8','#7F96BE']);c.globalAlpha=R_(.75,1);c.beginPath();c.ellipse(a,b-r*.55,r*1.5,r*.72,q*.5,0,7);c.fill();c.globalAlpha=1}}}
 return s};
const PLANT=(c,x,h,haze)=>{WOOD=WOOD||[0,1,2,3,4,5].map(snowFir);const s=WOOD[rnd()*6|0],k=h/500;c.save();c.translate(X(x),Y(-.158)+R_(-2,3));c.scale(k*R_(.92,1.12),k);c.filter=`brightness(${.90-.06*haze})`;c.drawImage(s,-210,-540);c.filter='none';c.restore();};
OVER.fond_hiver=c=>{seed=12;mist(c,-.55,-.10,900,40,'255,206,176',.10);seed=41;for(let i=0;i<58;i++){const x=-2.55+i*.0895+R_(-.03,.03);PLANT(c,x,R_(58,100)*(1+.25*Math.sin(x*2.1)),1)}
 mist(c,0,-.120,1500,34,'196,204,226',.30);mist(c,-.55,-.09,700,46,'255,186,146',.13);chalet(c,.52,-.150,1.25);seed=19;for(const[x,h]of[[-2.42,232],[-2.20,176],[-2.02,250],[-1.80,150],[-1.62,206],[-1.42,128],[-1.24,96],[1.02,118],[1.20,168],[1.40,136],[1.58,222],[1.80,182],[2.00,262],[2.22,204],[2.44,246]])PLANT(c,x,h,0);
 // what the shore keeps of the snow
 c.fillStyle='#B9C7E4';c.beginPath();c.moveTo(0,Y(-.166));for(let x=0;x<=W;x+=10)c.lineTo(x,Y(-.156)-4*Math.sin(x*.011+1)-R_(0,2.5));c.lineTo(W,Y(-.166));c.fill();mist(c,0,-.150,1500,15,'214,226,250',.16);lake(c,-.166,[.022,.034,.054]);
 // what the wind left on the ice, then the bank in front
 lighter(c,()=>{for(let i=0;i<60;i++){const y=-.18-Math.pow(rnd(),1.3)*.30,k=(-.166-y)*3.4;shade(c,X(R_(-2.5,2.5)),Y(y),R_(60,300)*(.4+k),R_(1.5,4)*(.5+k*1.3),'190,212,246',R_(.05,.20))}});
 const bank=(f,top,low)=>{const g=c.createLinearGradient(0,Y(-.26),0,Y(-.5));g.addColorStop(0,top);g.addColorStop(1,low);c.fillStyle=g;c.beginPath();c.moveTo(-5,H+5);for(let x=-2.6;x<=2.6;x+=.02)c.lineTo(X(x),Y(f(x)));c.lineTo(W+5,H+5);c.fill()};
 bank(x=>-.52+.21*Math.exp(-(((x+2.35)/.85)**2))+.17*Math.exp(-(((x-2.3)/.95)**2))+.020*Math.sin(x*3.1+1)+.007*Math.sin(x*11),'#C4D2EC','#6F86B4');
 seed=6;for(let i=0;i<170;i++){const x=R_(-2.5,2.5),e=Math.abs(x)-1.35;if(e<0)continue;const y=-.50+R_(0,.17)*Math.min(1,e/.8);shade(c,X(x),Y(y),R_(50,170),R_(2.5,8),rnd()<.5?'236,242,255':'96,122,172',R_(.10,.26))}lighter(c,()=>{for(let i=0;i<120;i++){const x=R_(-2.5,2.5);if(Math.abs(x)>1.5)glow(c,X(x),Y(R_(-.5,-.36)),R_(1.2,2.6),'255,250,244',R_(.3,.9))}});
 mist(c,-.2,-.168,1400,9,'240,232,240',.34)};
LAYERS.fond_hiver=[flakes(83),flakes(84)];
// ---------- lavender: the farm and its cypresses, far away ----------
OVER.fond_lavande=c=>{seed=9;const f='#2A1830',b=Y(.020),cy=(x,h)=>{c.fillStyle=f;c.beginPath();c.moveTo(X(x),b-h);c.bezierCurveTo(X(x)+h*.17,b-h*.45,X(x)+h*.13,b,X(x),b+2);c.bezierCurveTo(X(x)-h*.13,b,X(x)-h*.17,b-h*.45,X(x),b-h);c.fill()};
 const box=(x,w,h,r)=>{c.fillStyle='#3A2136';c.fillRect(X(x),b-h,w,h+2);c.fillStyle='#4C2A38';c.beginPath();c.moveTo(X(x)-3,b-h+1);c.lineTo(X(x)+w*.10,b-h-r);c.lineTo(X(x)+w*.90,b-h-r);c.lineTo(X(x)+w+3,b-h+1);c.fill()};
 box(-.92,62,19,9);box(-.80,34,28,9);box(-1.0,40,13,6);c.fillStyle='#FFC98A';for(const[x,h]of[[-.90,11],[-.86,11],[-.775,18],[-.755,8]])c.fillRect(X(x),b-h,3.4,4.6);for(const[x,h]of[[-1.06,46],[-1.03,38],[-.70,52],[-.665,42],[-.64,34]])cy(x,h);
 const oak=(x,r)=>{c.fillStyle=f;c.fillRect(X(x)-r*.07,b-r*.8,r*.14,r*.85);for(let i=0;i<70;i++){const a=R_(0,6.283),q=Math.sqrt(rnd());c.beginPath();c.arc(X(x)+Math.cos(a)*q*r*.95,b-r*1.25+Math.sin(a)*q*r*.55,r*R_(.12,.26),0,7);c.fill()}};oak(1.42,34);oak(-1.72,18);oak(-1.62,14);oak(2.1,16);
 lighter(c,()=>{for(const[x,h]of[[-.90,9],[-.775,16]])glow(c,X(x)+2,b-h,17,'255,176,96',.45);shade(c,X(.62),Y(.045),900,40,'255,170,110',.26)});mist(c,.1,.006,1500,9,'255,176,150',.26)};
// ---------- taxiways: follow the greens ----------
const RWY=.205,TWY=.010,LANE=-.165,HOLD=1.62;
const quarter=(x0,y0,x1,y1,first)=>{const o=[];for(let i=0;i<=14;i++){const t=i/14*Math.PI/2;o.push(first==='x'?[x0+(x1-x0)*Math.sin(t),y0+(y1-y0)*(1-Math.cos(t))]:[x0+(x1-x0)*(1-Math.cos(t)),y0+(y1-y0)*Math.sin(t)])}return o};
const LINKS=[-1.72,-1.02,-.30,.52,1.10,HOLD],DOWN=[-1.38,-.62,.16,.92,1.40],STANDS=[-1.80,-1.52,-1.24,-.96,-.40,-.12,.16,.44,.72,1.24,1.52,1.80];
const rounded=(a,r=.075)=>{const o=[a[0]];for(let i=1;i<a.length-1;i++){const[p,q,s]=[a[i-1],a[i],a[i+1]],d=(m,k)=>{const l=Math.hypot(k[0]-m[0],k[1]-m[1]);return[m[0]+(k[0]-m[0])*r/l,m[1]+(k[1]-m[1])*r/l]},b=d(q,p),e=d(q,s);for(let j=0;j<=10;j++){const t=j/10;o.push([(1-t)**2*b[0]+2*t*(1-t)*q[0]+t*t*e[0],(1-t)**2*b[1]+2*t*(1-t)*q[1]+t*t*e[1]])}}o.push(a[a.length-1]);return o};
const spaced=(p,st)=>{const o=[];let left=0;for(let i=1;i<p.length;i++){const[a,b]=p[i-1],[x,y]=p[i],l=Math.hypot(x-a,y-b);let d=left;for(;d<l;d+=st)o.push([a+(x-a)*d/l,b+(y-b)*d/l]);left=d-l}return o};
const ROUTE=rounded([[-.40,-.300],[-.40,LANE],[.16,LANE],[.16,TWY],[HOLD,TWY],[HOLD,.128]]);
const PLAN=new Path2D('M0-20C1.7-18.5 2-15 2-11.5L2-5L18 6.5L18 9.2L2 4.4L1.5 13.5L6.6 17.6L6.6 19.4L0 18L-6.6 19.4L-6.6 17.6L-1.5 13.5L-2 4.4L-18 9.2L-18 6.5L-2-5L-2-11.5C-2-15-1.7-18.5 0-20Z');
const NEAR=(c,f)=>{c.save();c.translate(X(.06),Y(0));c.scale(1.17,1.17);c.translate(-X(0),-Y(0));f();c.restore()};
OVER.fond_roulage=c=>{NEAR(c,()=>AIRPORT(c));c.fillStyle=fade(c,-2.5,2.5,[0,'rgba(5,8,18,.85)'],[.12,'rgba(5,8,18,0)'],[.90,'rgba(5,8,18,0)'],[1,'rgba(5,8,18,.8)']);c.fillRect(0,0,W,H)};
const AIRPORT=c=>{const road='#141D31',line=(p,w)=>path(c,p,road,w*H);
 // pavement
 c.fillStyle='#111929';c.fillRect(X(-2.05),Y(LANE+.03),4.1*H,.40*H);line([[-2.02,TWY],[1.92,TWY]],.052);line([[-2.02,LANE],[1.92,LANE]],.050);for(const x of LINKS)line([[x,TWY],[x,RWY]],.050);for(const x of DOWN)line([[x,TWY],[x,LANE]],.048);
 c.fillStyle='#1A2338';c.fillRect(X(-2.16),Y(RWY+.055),4.22*H,.110*H);
 // runway markings
 c.fillStyle='rgba(232,238,250,.82)';for(const s of[-1,1])for(let i=0;i<8;i++)c.fillRect(X(s<0?-2.12:1.95),Y(RWY+.043)+i*5.4,34,3);for(let i=0;i<27;i++)c.fillRect(X(-1.72+i*.129),Y(RWY)-1,30,2.4);for(const x of[-1.80,1.62])for(const y of[-15,10])c.fillRect(X(x),Y(RWY)+y,40,5);
 for(const[t,x,a]of[['09',-1.955,Math.PI/2],['27',1.855,-Math.PI/2]]){c.save();c.translate(X(x),Y(RWY));c.rotate(a);write(c,t,0,1,27,'rgba(232,238,250,.88)');c.restore()}
 // yellow lines of the taxiways
 c.globalAlpha=.42;for(const p of[[[-2.02,TWY],[1.92,TWY]],[[-2.02,LANE],[1.92,LANE]],...LINKS.map(x=>[[x,TWY],[x,RWY-.03]]),...DOWN.map(x=>[[x,TWY],[x,LANE]]),...STANDS.map(x=>[[x,LANE],[x,-.30]])])path(c,p,'#D9B13A',1.6);c.globalAlpha=1;
 // terminal and its aircraft
 for(const[a,b]of[[-1.95,-.80],[-.56,.88],[1.08,1.96]]){c.fillStyle='#202B44';c.beginPath();c.roundRect(X(a),Y(-.378),(b-a)*H,.10*H,10);c.fill();c.fillStyle='#2A3757';c.fillRect(X(a)+8,Y(-.386),(b-a)*H-16,3);for(let x=X(a)+12;x<X(b)-12;x+=9){if((x*7|0)%5===0)continue;c.fillStyle='rgba(255,214,150,.85)';c.fillRect(x,Y(-.392),5,4)}}
 STANDS.forEach((x,i)=>{if([4,8].includes(i))return;c.save();c.translate(X(x),Y(-.318));c.rotate(Math.PI);c.scale(1.05,1.05);c.fillStyle='rgba(4,8,18,.55)';c.translate(-2,-3);c.fill(PLAN);c.translate(2,3);c.fillStyle='#C3CDE2';c.fill(PLAN);c.restore()});
 // lights
 lighter(c,()=>{for(const x of STANDS)shade(c,X(x),Y(-.33),70,44,'255,206,140',.16);const dot=(x,y,r,col,a)=>glow(c,X(x),Y(y),r,col,a),B='70,130,255';
  const edge=(p,w)=>{for(const[x,y]of spaced(p,.052))for(const s of[-1,1]){const v=p[0][0]===p[1][0];dot(x+(v?s*w:0),y+(v?0:s*w),7.5,B,.95)}};
  edge([[-2.02,TWY],[1.92,TWY]],.031);for(const x of LINKS)edge([[x,TWY+.045],[x,RWY-.075]],.030);for(const x of DOWN)edge([[x,TWY-.045],[x,LANE+.045]],.029);for(const[x]of spaced([[-2.02,0],[1.92,0]],.052).map(p=>[p[0]]))dot(x,LANE+.030,7,B,.8);
  for(let x=-2.10;x<=2.02;x+=.103)for(const s of[-1,1])dot(x,RWY+s*.062,12,x>1.45?'255,206,120':'255,244,224',1);for(let x=-2.05;x<2;x+=.0515)dot(x,RWY,5.5,'255,250,238',.75);
  for(let i=0;i<9;i++){dot(-2.17,RWY-.052+i*.013,9,'80,255,150',1);dot(2.07,RWY-.052+i*.013,9,'255,70,60',1)}for(let k=1;k<6;k++)for(let i=-2;i<3;i++)dot(-2.20-k*.07,RWY+i*.012,8,'255,246,230',.9);
  // stop bars: red everywhere, except where the greens lead
  for(const x of LINKS)for(let i=-3;i<4;i++)dot(x+i*.0085,.118,8.5,'255,64,56',1);
  // the greens, lit up to the runway
  for(const[x,y]of spaced(ROUTE,.030))dot(x,y,11,'60,255,140',.62)});
 // the aircraft that follows them, seen from above like all the others
 const[ax,ay]=[.62,TWY];c.save();c.translate(X(ax),Y(ay));c.rotate(Math.PI/2);c.scale(1.28,1.28);c.fillStyle='#F2F6FF';c.shadowColor='rgba(120,255,190,.6)';c.shadowBlur=16;c.fill(PLAN);c.restore();lighter(c,()=>{glow(c,X(ax)-3,Y(ay)-25,13,'90,255,150',1);glow(c,X(ax)-3,Y(ay)+25,13,'255,80,70',1);shade(c,X(ax+.10),Y(ay),70,22,'255,248,226',.40)});
 // signs
 for(const[t,x,y,k]of[['A',-1.18,-.068,1],['27',1.735,.078,2],['B',-.42,-.068,1],['C',1.12,-.068,1]]){c.font='700 19px '+DIN;const w=c.measureText(t).width+15;c.fillStyle=k===2?'#C6202A':'#FFC81F';c.beginPath();c.roundRect(X(x)-w/2,Y(y)-12,w,24,4);c.fill();write(c,t,X(x),Y(y)+1,19,k===2?'#FFFFFF':'#14110A')}};
// the lights run along the route: one out of three on each layer
LAYERS.fond_roulage=[0,1,2].map(k=>c=>NEAR(c,()=>lighter(c,()=>spaced(ROUTE,.030).forEach(([x,y],i)=>{if(Math.floor(i/2)%3===k&&Math.hypot(x-.62,y-TWY)>.05)glow(c,X(x),Y(y),21,'96,255,166',1)}))));
// ---------- birthday: SkyCommunity in gold, under a rain of confetti ----------
/** out of focus lights: flat discs, a little brighter on the edge */
const bokeh=(c,x,y,r,col,a)=>{const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,`rgba(${col},${a*.62})`);g.addColorStop(.80,`rgba(${col},${a*.78})`);g.addColorStop(.92,`rgba(${col},${a})`);g.addColorStop(1,`rgba(${col},0)`);c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2)};
/** the emblem (letters, aircraft, two rings) as polished gold in relief: the slope of every point says what it reflects */
const goldEmblem=n=>{const cv=()=>{const a=document.createElement('canvas');a.width=a.height=n;return a},m=cv(),g=m.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(LOGO,0,0,n,n);const d=g.getImageData(0,0,n,n),p=d.data,H=new Float32Array(n*n);
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){const k=(j*n+i)*4,r=Math.hypot(i-n/2+.5,j-n/2+.5)/(n/2),l=(p[k]*.3+p[k+1]*.59+p[k+2]*.11)/255;let v=r<.86?Math.min(1,Math.max(0,(.90-l)/.22))*p[k+3]/255:0;const ring=(a,w)=>Math.min(1,Math.max(0,(w-Math.abs(r-a))*n*.5));v=Math.max(v,ring(.955,.030),ring(.885,.008));p[k]=p[k+1]=p[k+2]=255;p[k+3]=v*255;H[j*n+i]=v}
 g.putImageData(d,0,0);
 const soft=q=>{const b=cv(),x=b.getContext('2d',{willReadFrequently:true});x.fillStyle='#000';x.fillRect(0,0,n,n);x.filter=`blur(${q}px)`;x.drawImage(m,0,0);const t=x.getImageData(0,0,n,n).data,o=new Float32Array(n*n);for(let i=0;i<n*n;i++)o[i]=t[i*4]/255;return o},A=soft(n*.0045),B=soft(n*.012);
 const RAMP=[[0,46,22,8],[.18,104,58,18],[.36,176,112,38],[.52,226,170,78],[.66,255,222,140],[.78,255,248,220],[.88,240,192,104],[1,150,92,32]],tone=t=>{t=Math.min(.999,Math.max(0,t));let i=0;while(RAMP[i+1][0]<t)i++;const a=RAMP[i],b=RAMP[i+1],k=(t-a[0])/(b[0]-a[0]);return[1,2,3].map(q=>a[q]+(b[q]-a[q])*k)};
 const o=g.createImageData(n,n);for(let j=1;j<n-1;j++)for(let i=1;i<n-1;i++){const k=j*n+i;if(!H[k])continue;const s=(a,q)=>[(a[k+1]-a[k-1])*q,(a[k+n]-a[k-n])*q],[x1,y1]=s(A,n*.0075),[x2,y2]=s(B,n*.013),nx=x1+x2,ny=y1+y2;const face=.50+.16*Math.sin((i*.8+j*1.7)/n*7.2)+.05*Math.sin((i*2-j)/n*21.);const t=face+(ny*.62+nx*.30)*.42;const[a,b,c]=tone(t),spec=Math.pow(Math.max(0,ny*.7+nx*.45),3)*60;o.data.set([a+spec,b+spec,c+spec*.8,H[k]*255],k*4)}
 g.putImageData(o,0,0);return m};
const FOIL=[['#FFF1C2','#E0AE55','#8A5A1E'],['#FFE2B0','#D29A44','#7A4C18'],['#FFFFFF','#D8DEEC','#8790A8'],['#BFE0FF','#4A9BEC','#1E4E9A'],['#FFD8CC','#D98C7A','#7E3F38']];
/** a piece of foil, seen more or less from its edge */
const foil=(c,x,y,s,i,b)=>{const[l,m,d]=FOIL[i%FOIL.length],a=R_(0,6.28),tilt=R_(.18,1);c.save();if(b>.3)c.filter=`blur(${b}px)`;c.translate(x,y);c.rotate(a);const g=c.createLinearGradient(-s,0,s,0);const k=rnd();g.addColorStop(0,k<.5?d:m);g.addColorStop(.45,k<.5?m:l);g.addColorStop(1,k<.5?l:d);c.fillStyle=g;c.beginPath();const h=s*.62*tilt,q=R_(-.25,.25)*s;c.moveTo(-s,-h);c.quadraticCurveTo(0,-h+q,s,-h);c.lineTo(s,h);c.quadraticCurveTo(0,h+q,-s,h);c.closePath();c.fill();c.restore()};
/** a paper streamer that hangs and turns on itself */
const streamer=(c,x,l,w,i,ph)=>{const[lt,m,d]=FOIL[i];for(let t=0;t<l;t+=1.2){const a=t*.052+ph,A=w*(1.5+t/l*.9),px=x+Math.sin(a)*A+Math.sin(t*.008+ph)*16,front=Math.cos(a);c.fillStyle=front>0?(Math.sin(a)>-.2?lt:m):d;c.globalAlpha=.92*Math.min(1,(l-t)/30);c.fillRect(px-w*.12-Math.abs(front)*w*.10,t-w*.34,w*.24+Math.abs(front)*w*.2,w*.68)}c.globalAlpha=1};
OVER.fond_anniversaire=c=>{seed=37;let g=c.createLinearGradient(0,0,0,480);g.addColorStop(0,'#070C1C');g.addColorStop(.6,'#0E1D3E');g.addColorStop(1,'#152A52');c.fillStyle=g;c.fillRect(0,0,2400,480);const cx=1200,cy=222,R=158;
 lighter(c,()=>{shade(c,cx,cy,900,380,'70,130,235',.30);shade(c,cx,cy,430,300,'255,190,110',.26);c.save();c.filter='blur(9px)';for(let i=0;i<30;i++){const a=i/30*6.283+R_(-.06,.06),w=R_(.012,.045),q=c.createRadialGradient(cx,cy,R*.9,cx,cy,1050);q.addColorStop(0,`rgba(255,206,130,${R_(.05,.17)})`);q.addColorStop(1,'rgba(120,150,230,0)');c.fillStyle=q;c.beginPath();c.moveTo(cx,cy);c.lineTo(cx+Math.cos(a-w)*1300,cy+Math.sin(a-w)*1300);c.lineTo(cx+Math.cos(a+w)*1300,cy+Math.sin(a+w)*1300);c.fill()}c.restore();
  for(let i=0;i<90;i++){const k=rnd();bokeh(c,R_(-40,2440),R_(-10,490),8+k*k*44,['255,196,110','120,170,255','255,226,170','90,140,240'][i%4],(.04+.13*rnd())*(1-k*.35))}});
 [[70,230,0,.4],[250,150,3,2],[520,190,1,4],[820,120,0,1.2],[960,140,3,3],[1450,150,0,.6],[1660,190,3,1.8],[1880,235,3,2.2],[2110,150,1,5],[2320,215,0,1.4]].forEach(([x,l,i,p])=>streamer(c,x,l,15,i,p));
 for(let i=0;i<210;i++){const x=R_(-10,2410),y=R_(-10,485),k=rnd();if(Math.hypot(x-cx,y-cy)<R*1.12)continue;foil(c,x,y,2.6+k*k*8,i,k>.86?2.4:k<.25?.9:0)}
 const e=goldEmblem(760);c.save();c.filter='blur(13px)';c.globalAlpha=.75;c.fillStyle='#02040C';c.beginPath();c.arc(cx+4,cy+13,R*.97,0,7);c.fill();c.restore();
 g=c.createRadialGradient(cx-40,cy-60,10,cx,cy,R);g.addColorStop(0,'#1C3A72');g.addColorStop(1,'#0A1530');c.fillStyle=g;c.beginPath();c.arc(cx,cy,R*.96,0,7);c.fill();
 c.save();c.shadowColor='rgba(0,0,0,.65)';c.shadowBlur=7;c.shadowOffsetY=5;c.imageSmoothingQuality='high';c.drawImage(e,cx-R,cy-R,R*2,R*2);c.restore();lighter(c,()=>{for(const[x,y,r]of[[-.66,-.70,30],[.70,.62,20],[.12,-.52,16]]){shade(c,cx+x*R,cy+y*R,r,r*.12,'255,250,230',.95);shade(c,cx+x*R,cy+y*R,r*.12,r,'255,250,230',.95);shade(c,cx+x*R,cy+y*R,r*.5,r*.5,'255,226,160',.6)}})};
const rain=s=>c=>{seed=s;for(let i=0;i<70;i++){const k=rnd();foil(c,R_(-10,2410),R_(-10,485),3+k*k*10,i,k>.8?3:.3)}};
LAYERS.fond_anniversaire=[rain(91),rain(92),c=>lighter(c,()=>{for(const[x,y,r]of[[1096,111,60],[1311,320,44],[1219,140,36]]){shade(c,x,y,r,r*.10,'255,250,230',.95);shade(c,x,y,r*.10,r,'255,250,230',.95);shade(c,x,y,r*.5,r*.5,'255,220,150',.55)}})];
