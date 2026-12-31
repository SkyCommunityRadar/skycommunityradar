// The radar room at night: a controller's position, the light comes from the screens alone. The main screen stands in the plane z=0 and is
// seen without distortion, so that the sweep (components/Banner.tsx) can turn over it.
const SCOPE={x:0,y:.150,w:.80,h:.272,cx:-.10,cy:.130}; // the main screen: middle and half size; centre of the sweep
const MONO='"Menlo",monospace';
const PLOTS=[['SKY204','340','46',-1.02,.30,1.3],['SKY118','120','31',-.62,-.34,2.3],['SKY330','280','44',-.30,.52,.6],['SKY001','095','29',.26,.10,.95,1],['SKY076','360','47',.66,.56,4.4],['SKY512','210','38',.92,-.42,5.2],['SKY241','370','45',1.02,.16,3.6],['SKY067','060','25',.10,-.52,.2]];
/** the picture on the screen, `t` sweeps later: 2.73 wide for 1 high */
const SCREEN=(()=>{const base={};return t=>board(2353,800,(c,w,h)=>{const K=400,cx=w/2+(SCOPE.cx-SCOPE.x)/SCOPE.h*K,cy=h/2-(SCOPE.cy-SCOPE.y)/SCOPE.h*K,px=x=>w/2+x*K,py=y=>h/2-y*K;
 base.map??=gl(`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y*2.;vec2 q=u-vec2(${((SCOPE.cx-SCOPE.x)/SCOPE.h).toFixed(4)},${((SCOPE.cy-SCOPE.y)/SCOPE.h).toFixed(4)});float r=length(q),a=atan(q.y,q.x);vec3 c=mix(vec3(.0016,.0080,.0095),vec3(.0006,.0026,.0042),smoothstep(0.,2.6,r));
  vec2 lp=u*.62+vec2(3.3,8.1);float land=.62*n(lp)+.26*n(lp*2.7+5.)+.1*n(lp*7.+9.)+.035*n(lp*17.);float e=abs(land-.5)/fwidth(land);c+=vec3(.0012,.0070,.0075)*smoothstep(.498,.502,land);c+=vec3(.02,.15,.135)*smoothstep(2.8,.8,e);
  float rr=abs(fract(r/.42+.5)-.5)*.42;c+=vec3(.02,.20,.15)*smoothstep(.0052,.0016,rr)*.42;float sp=abs(fract(a/6.28318*12.+.5)-.5)/12.*6.28318*r;c+=vec3(.02,.13,.10)*smoothstep(.0042,.0014,sp)*.22;fin(c*1.35,u);}`,0,w,h);
 c.drawImage(base.map,0,0);
 // sector and airway lines, points
 c.strokeStyle='rgba(120,200,220,.34)';c.lineWidth=2;c.setLineDash([12,9]);for(const l of[[[-1.4,.62],[-.42,.20],[.52,-.30],[1.4,-.60]],[[-.42,.20],[.10,.98]],[[.52,-.30],[1.42,.44]]]){c.beginPath();l.forEach(([x,y],i)=>i?c.lineTo(px(x),py(y)):c.moveTo(px(x),py(y)));c.stroke()}c.setLineDash([]);
 c.font=`600 21px ${MONO}`;c.textAlign='left';c.textBaseline='middle';for(const[x,y,n]of[[-.42,.20,'LERGA'],[.52,-.30,'BALOD'],[-.95,-.16,'DIKRO'],[1.16,.28,'ODILO']]){c.strokeStyle=c.fillStyle='rgba(140,220,225,.62)';c.beginPath();c.moveTo(px(x),py(y)-9);c.lineTo(px(x)+9,py(y)+7);c.lineTo(px(x)-9,py(y)+7);c.closePath();c.stroke();c.fillText(n,px(x)+16,py(y)+4)}
 // the aircraft: symbol, past positions, speed vector, label
 for(const[n,alt,sp,x,y,hd,hot]of PLOTS){const k=t*7.5*sp/40,X0=px(x)+Math.sin(hd)*k,Y0=py(y)-Math.cos(hd)*k,col=hot?'#FFD27A':'#A6FFDF',dx=Math.sin(hd),dy=-Math.cos(hd);c.save();c.shadowColor=col;c.shadowBlur=5;c.strokeStyle=c.fillStyle=col;c.lineWidth=3;c.strokeRect(X0-8,Y0-8,16,16);c.beginPath();c.moveTo(X0+dx*12,Y0+dy*12);c.lineTo(X0+dx*62,Y0+dy*62);c.stroke();for(let i=1;i<7;i++){c.globalAlpha=.66-i*.09;c.beginPath();c.arc(X0-dx*i*18,Y0-dy*i*18,3.6,0,7);c.fill()}c.globalAlpha=.6;c.lineWidth=2;c.beginPath();c.moveTo(X0+11,Y0-11);c.lineTo(X0+32,Y0-32);c.stroke();c.globalAlpha=1;c.shadowBlur=0;c.font=`700 33px ${MONO}`;c.fillText(n,X0+38,Y0-52);c.globalAlpha=.88;c.font=`600 29px ${MONO}`;c.fillText(alt+'  '+sp,X0+38,Y0-17);c.restore()}
 // the bar of the software, a list
 c.fillStyle='rgba(10,26,32,.94)';c.fillRect(0,0,w,50);c.fillStyle='rgba(120,220,210,.35)';c.fillRect(0,50,w,2);c.font=`700 25px ${MONO}`;[['APP',22,'#7FF0CC'],['121.150',98,'#EAFBF6'],['QNH 1013',300,'#BFEFE2'],['RWY 27',520,'#BFEFE2'],['TL 60',700,'#BFEFE2']].forEach(([s,x,f])=>{c.fillStyle=f;c.fillText(s,x,27)});c.textAlign='right';c.fillStyle='#EAFBF6';c.fillText('22:41 UTC',w-24,27);
 c.textAlign='left';c.fillStyle='rgba(8,22,28,.82)';c.fillRect(w-372,70,350,176);c.strokeStyle='rgba(120,220,210,.35)';c.lineWidth=2;c.strokeRect(w-372,70,350,176);c.font=`600 23px ${MONO}`;[['SKY001','I27','#FFD27A'],['SKY118','I27','#BFEFE2'],['SKY067','V27','#BFEFE2'],['SKY512','STAR','#BFEFE2']].forEach(([a,b,f],i)=>{c.fillStyle=f;c.fillText(`${i+1}  ${a}`,w-352,96+i*41);c.textAlign='right';c.fillText(b,w-40,96+i*41);c.textAlign='left'})})})();
/** the strips, on the left */
const STRIPBOARD=()=>board(1100,800,(c,w,h)=>{c.fillStyle='#0B1017';c.fillRect(0,0,w,h);c.fillStyle='#141C27';c.fillRect(0,0,w,64);c.font=`700 30px ${MONO}`;c.textBaseline='middle';c.fillStyle='#DCE8F4';c.fillText('ARR 27',24,34);c.fillText('DEP 27',w/2+24,34);
 const A=[['SKY001','A320','LFPG','3000','#C98A3A'],['SKY118','B738','EGLL','5000','#4C7FB8'],['SKY067','AT76','LFBO','6000','#4C7FB8'],['SKY512','A359','OMDB','FL90','#4C7FB8'],['SKY330','A333','CYUL','FL120','#4C7FB8']],B=[['SKY204','B77W','KJFK','14L','#3F9A6B'],['SKY076','A20N','LEMD','B22','#3F9A6B'],['SKY241','E190','LSZH','C08','#5E6B7C'],['SKY402','A321','LIRF','A12','#5E6B7C']];
 [A,B].forEach((l,j)=>l.forEach(([n,t,o,a,f],i)=>{const x=j*w/2+14,y=82+i*140,W0=w/2-28;c.fillStyle='#D9DDD8';c.fillRect(x,y,W0,122);c.fillStyle=f;c.fillRect(x,y,18,122);c.strokeStyle='rgba(30,40,50,.35)';c.lineWidth=2;for(const k of[.50,.76]){c.beginPath();c.moveTo(x+W0*k,y);c.lineTo(x+W0*k,y+122);c.stroke()}c.fillStyle='#10161E';c.font=`700 46px ${MONO}`;c.fillText(n,x+34,y+42);c.font=`600 30px ${MONO}`;c.fillStyle='#3A4552';c.fillText(t,x+36,y+92);c.fillText(o,x+W0*.53,y+92);c.fillStyle='#10161E';c.fillText(a,x+W0*.79,y+42);c.fillStyle='#9A3B2E';c.fillText((j?['27','27','CLR',''] : ['I27','I27','V27','STAR',''])[i],x+W0*.53,y+42)}))});
/** the ground, on the right */
const GROUNDMAP=()=>board(1100,800,(c,w,h)=>{c.fillStyle='#0A1420';c.fillRect(0,0,w,h);const l=(p,k,f)=>{c.strokeStyle=f;c.lineWidth=k;c.lineJoin=c.lineCap='round';c.beginPath();p.forEach(([x,y],i)=>i?c.lineTo(x*w,y*h):c.moveTo(x*w,y*h));c.stroke()};
 for(const[k,f]of[[46,'#27384B'],[40,'#1D2C3D']]){l([[.05,.26],[.95,.16]],k*1.5,f);l([[.06,.44],[.94,.34]],k*.8,f);for(const x of[.10,.32,.55,.78,.92])l([[x,.26-(x-.05)*.11],[x+.01,.44-(x-.06)*.11]],k*.7,f);l([[.20,.43],[.24,.72]],k*.8,f);l([[.62,.38],[.60,.70]],k*.8,f);l([[.14,.72],[.86,.70]],k*.8,f)}
 l([[.07,.258],[.93,.162]],3,'rgba(255,255,255,.75)');c.fillStyle='#31455C';for(const[x,y,a,b]of[[.17,.80,.20,.10],[.42,.79,.18,.11],[.66,.79,.17,.10]])c.fillRect(x*w,y*h,a*w,b*h);l([[.60,.70],[.62,.38],[.90,.345],[.92,.17]],7,'#48F0A0');
 for(const[x,y,n,f]of[[.61,.55,'SKY204','#48F0A0'],[.36,.41,'SKY076','#FFD27A'],[.24,.70,'SKY241','#8FC7FF'],[.80,.175,'SKY118','#FFFFFF']]){c.fillStyle=f;c.beginPath();c.arc(x*w,y*h,13,0,7);c.fill();c.font=`700 32px ${MONO}`;c.textBaseline='middle';c.fillText(n,x*w+24,y*h-26)}c.fillStyle='#142536';c.fillRect(0,0,w,58);c.fillStyle='#DCE8F4';c.font=`700 28px ${MONO}`;c.fillText('GND 121.800',24,31);c.fillText('LVP OFF',w-190,31)});
/** the keys of the radio, a touch panel */
const RADIO=()=>board(700,440,(c,w,h)=>{c.fillStyle='#0C1016';c.fillRect(0,0,w,h);const L=[['APP','#1E7A52'],['TWR','#243140'],['GND','#243140'],['ACC N','#243140'],['ACC S','#7A5A1E'],['DEP','#243140'],['MET','#243140'],['121.5','#5E2426']];L.forEach(([t,f],i)=>{const x=20+(i%4)*168,y=24+(i/4|0)*200;c.fillStyle=f;c.beginPath();c.roundRect(x,y,152,176,14);c.fill();c.fillStyle='#EAF2FA';c.font=`700 36px "Helvetica Neue",Arial`;c.textAlign='center';c.textBaseline='middle';c.fillText(t,x+76,y+88)})});
SH.fond_radar='void main(){o=vec4(0,0,0,1);}';
const DESK=`
const vec3 CAM=vec3(.0,.33,2.35);const float PI=3.14159265,TB=-.235;const vec2 SM=vec2(${SCOPE.x.toFixed(3)},${SCOPE.y.toFixed(3)}),SZ=vec2(${SCOPE.w},${SCOPE.h});
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float rb(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
// the side screens: turned towards the chair, leaning back a little
vec3 left(vec3 p){vec3 q=p-vec3(-1.375,.125,.235);q.xz=rot(-.52)*q.xz;return q;}vec3 right(vec3 p){vec3 q=p-vec3(1.375,.125,.235);q.xz=rot(.52)*q.xz;return q;}
const vec2 SS=vec2(.470,.283);
vec3 radio(vec3 p){vec3 q=p-vec3(-.800,TB+.072,.36);q.xz=rot(-.30)*q.xz;q.yz=rot(-.95)*q.yz;return q;}
vec3 phones(vec3 p){vec3 q=p-vec3(.99,TB+.036,.45);q.xz=rot(.5)*q.xz;return q;}
// materials: 1 screen frame, 2 desk, 3 key, 4 body of the keyboard, 5 rubber, 6 cup, 7 metal, 8 paper, 9 pen, 10 radio, 11 stand
vec2 map(vec3 p){vec2 m=vec2(1e3,0.);
 #define ADD(D,M) {float d_=D;if(d_<m.x)m=vec2(d_,M);}
 ADD(rb(p-vec3(SM,-.030),vec3(SZ+.016,.030),.010),1.) {vec3 q=left(p);ADD(rb(q-vec3(0.,0.,-.026),vec3(SS+.015,.026),.010),1.)} {vec3 q=right(p);ADD(rb(q-vec3(0.,0.,-.026),vec3(SS+.015,.026),.010),1.)}
 ADD(rb(p-vec3(0.,TB+.055,-.09),vec3(.055,.10,.018),.01),11.) ADD(rb(p-vec3(0.,TB+.006,-.03),vec3(.23,.007,.13),.006),11.)
 ADD(p.y-TB+.0,2.)
 // keyboard
 {vec3 q=p-vec3(-.02,TB+.014,.41);q.yz=rot(-.07)*q.yz;float b=rb(q,vec3(.375,.012,.118),.010);if(b<.08){ADD(b,4.) vec2 s=vec2(.0405,.0405);vec2 g=q.xz+vec2(.3645,.1015);vec2 k=floor(g/s);k=clamp(k,vec2(0.),vec2(17.,4.));bool space=k.y==4.&&k.x>=4.&&k.x<=9.;vec2 c=(k+.5)*s;float hx=.0168;if(space){c.x=(7.)*s.x;hx=.1180;}bool gap=(k.x==14.);vec3 w=vec3(g.x-c.x,q.y-.0185,g.y-c.y);if(!gap)ADD(rb(w,vec3(hx,.0085,.0168),.0045),3.)}else ADD(b,4.)}
 // mouse, its mat
 {vec3 q=p-vec3(.59,TB+.003,.43);ADD(rb(q,vec3(.155,.003,.135),.003),5.) vec3 e=(q-vec3(.0,.010,.0))/vec3(.043,.034,.068);float k=length(e);ADD(max((k-1.)*.030,-q.y),4.)}
 {vec3 q=radio(p);ADD(rb(q-vec3(0.,0.,-.014),vec3(.190,.122,.016),.010),10.)}
 // a cup
 {vec3 q=p-vec3(-1.215,TB,.50);float l=length(q.xz);float d=max(max(l-.058,q.y-.125),-(max(l-.0525,-(q.y-.012))));ADD(d*.9,6.) vec3 h=q-vec3(.066,.064,.0);h.x*=1.1;float t=length(vec2(length(h.xy)-.030,h.z))-.0075;ADD(max(t,.055-l)*.8,6.)}
 // headset
 {vec3 q=phones(p);float a=length(vec2(length(q.xz-vec2(0.,-.03))-.125,q.y*.62))-.0085;ADD(max(a,q.z-.045)*.8,5.) for(int i=0;i<2;i++){float s=i==0?-1.:1.;vec3 e=q-vec3(s*.128,.010,.055);e.xy=rot(s*.35)*e.xy;float d=length(vec2(max(length(e.yz)-.030,0.),max(abs(e.x)-.012,0.)))-.014;ADD(d,5.) ADD(max(length(e.yz)-.030,abs(e.x-s*.022)-.006)-.003,7.)}
  vec3 b=q-vec3(-.128,.0,.075);vec3 dir=normalize(vec3(.62,-.02,.66));float t=clamp(dot(b,dir),0.,.135);ADD(length(b-dir*t)-.0042,7.) ADD(length(b-dir*.140)-.0125,5.)}
 // notes and a pen
 {vec3 q=p-vec3(-.500,TB+.003,.60);q.xz=rot(.16)*q.xz;ADD(rb(q,vec3(.105,.004,.082),.002),8.) vec3 e=q-vec3(.03,.0105,.0);e.xz=rot(.8)*e.xz;ADD(max(length(e.yz)-.0055,abs(e.x)-.075),9.)}
 return m;}
vec3 nor(vec3 p){vec2 e=vec2(.0008,0.);return normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x,map(p+e.yxy).x-map(p-e.yxy).x,map(p+e.yyx).x-map(p-e.yyx).x));}
float ao(vec3 p,vec3 n){float a=0.,s=1.;for(int i=1;i<6;i++){float h=.010*float(i*i)*.6;a+=(h-map(p+n*h).x)*s;s*=.6;}return clamp(1.-6.*a,0.,1.);}
float soft(vec3 p,vec3 l,float mx){float r=1.,t=.012;for(int i=0;i<30;i++){float d=map(p+l*t).x;r=min(r,7.*d/t);t+=clamp(d,.008,.08);if(r<.01||t>mx)break;}return clamp(r,0.,1.);}
vec3 lin(vec3 c){return c*c*1.02;}
vec3 S0(vec2 q,float lod){return lin(textureLod(MAIN,.5+q/SZ*.5,lod).rgb);}vec3 S1(vec2 q,float lod){return lin(textureLod(BAYS,.5+q/SS*.5,lod).rgb);}vec3 S2(vec2 q,float lod){return lin(textureLod(SOIL,.5+q/SS*.5,lod).rgb);}
// what a ray meets among the lit screens; lod: how blurred
vec4 glowing(vec3 ro,vec3 rd,float lod){float t=-ro.z/rd.z;if(t>0.){vec2 q=(ro+rd*t).xy-SM;vec2 e=smoothstep(SZ+.03*lod*.12,SZ-.03*lod*.12-.001,abs(q));if(e.x*e.y>0.)return vec4(S0(q,lod)*e.x*e.y,1.);}
 for(int i=0;i<2;i++){vec3 o_=i==0?left(ro):right(ro),d=i==0?left(ro+rd)-left(ro):right(ro+rd)-right(ro);float k=-o_.z/d.z;if(k>0.&&o_.z>0.){vec2 q=(o_+d*k).xy;vec2 e=smoothstep(SS+.03*lod*.12,SS-.03*lod*.12-.001,abs(q));if(e.x*e.y>0.)return vec4((i==0?S1(q,lod)*.20:S2(q,lod)*.75)*e.x*e.y,1.);}}return vec4(0.);}
// behind: the other positions, out of focus, and the small lamps of the ceiling
vec3 back(vec3 ro,vec3 rd){vec3 c=vec3(.0045,.0065,.0100);float t=(-3.0-ro.z)/rd.z;vec3 p=ro+rd*t;c+=vec3(.010,.020,.026)*exp(-pow((p.y-.10)*1.3,2.))*(.6+.4*sin(p.x*1.3));
 float i=floor(p.x/1.25+.5);vec2 q=vec2(p.x-i*1.25,p.y-.36);vec2 h=vec2(.47,.26);vec2 e=smoothstep(h+.055,h-.055,abs(q));float k=mod(i+30.,3.);vec2 uv=.5+q/h*.5;vec3 s=k<.5?textureLod(MAIN,uv,4.6).rgb:k<1.5?textureLod(SOIL,uv,4.4).rgb:textureLod(BAYS,uv,4.6).rgb*.55;c+=lin(s)*e.x*e.y*1.15;
 for(int j=0;j<2;j++){float z=-1.2-1.5*float(j);float tt=(z-ro.z)/rd.z;vec3 w=ro+rd*tt;float ii=floor(w.x/.62+.5);vec2 g=vec2(w.x-ii*.62,w.y-(.553+.055*float(j)));float r=.036;float d=length(g*vec2(1.,1.15));c+=vec3(1.,.62,.30)*(.075+.06*h1(vec2(ii,float(j))))*smoothstep(r+.007,r-.007,d)*(.75+.45*smoothstep(r*.55,r,d));}
 return c;}
void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec3 ro=CAM,rd=normalize(vec3(u,0.)-CAM);float t=.9;vec2 h=vec2(1.,0.);bool hit=false;for(int i=0;i<170;i++){h=map(ro+rd*t);if(h.x<.0004){hit=true;break;}t+=h.x*.88;if(t>4.6)break;}
 vec3 c;vec3 p=ro+rd*t;if(hit&&p.z<-.75)hit=false;
 if(!hit){c=back(ro,rd);}
 else{vec3 n=nor(p);float m=h.y;vec3 al=vec3(.05),rough=vec3(4.6);float gloss=.05;float A=ao(p,n);
  float lod=max(0.,log2(fwidth(u.x)*800./.63)-.8);
  bool scr=false;if(m<1.5){vec4 g=vec4(0.);if(abs(p.z)<.002&&all(lessThan(abs(p.xy-SM),SZ))){g=vec4(S0(p.xy-SM,lod)*1.05,1.);}vec3 a=left(p),b=right(p);if(abs(a.z)<.002&&all(lessThan(abs(a.xy),SS)))g=vec4(S1(a.xy,lod)*.205,1.);if(abs(b.z)<.002&&all(lessThan(abs(b.xy),SS)))g=vec4(S2(b.xy,lod)*.75,1.);
   if(g.a>.5){c=g.rgb;scr=true;vec3 r=reflect(rd,n);c+=vec3(.004,.006,.009)*(1.+2.*smoothstep(.2,.9,r.y));}al=vec3(.030,.032,.036);}
  if(m>9.5&&m<10.5){vec3 q=radio(p);if(abs(q.z-.002)<.003&&all(lessThan(abs(q.xy),vec2(.176,.110)))){c=lin(textureLod(KEYS,.5+q.xy/vec2(.352,.220),lod).rgb)*.62;scr=true;}al=vec3(.03);}
  if(!scr){
   if(m>1.5&&m<2.5){float w=fbm(p.xz*vec2(3.,46.)+fbm(p.xz*vec2(1.,8.))*1.5);al=mix(vec3(.040,.036,.034),vec3(.066,.056,.048),w);n=normalize(n+vec3(fbm(p.xz*70.)-.5,0.,fbm(p.xz*70.+7.)-.5)*.035);gloss=.075;}
   else if(m<3.5&&m>2.5){al=vec3(.030,.032,.037);gloss=.05;}else if(m<4.5&&m>3.5){al=vec3(.034,.035,.040);gloss=.06;}else if(m<5.5&&m>4.5){al=vec3(.018,.019,.022);gloss=.035;}
   else if(m<6.5&&m>5.5){al=vec3(.56,.57,.58);gloss=.06;vec3 q=p-vec3(-1.215,TB,.50);if(length(q.xz)<.054&&q.y<.10)al=vec3(.030,.016,.008);}
   else if(m<7.5&&m>6.5){al=vec3(.10,.105,.115);gloss=.22;}else if(m<8.5&&m>7.5){al=vec3(.62,.60,.54);gloss=.0;vec3 q=p-vec3(-.500,TB+.003,.60);q.xz=rot(.16)*q.xz;float ln=smoothstep(.0016,.0006,abs(fract(q.z/.018)-.5)*.018)*step(abs(q.x),.092);al*=1.-.30*ln;float ink=step(.42,fbm(q.xz*vec2(120.,260.)))*step(abs(fract(q.z/.018+.5)-.5),.24)*step(q.x,.02+.05*h1(vec2(floor(q.z/.018+.5),2.)))*step(-.085,q.x)*step(q.z,.03);al=mix(al,vec3(.05,.07,.18),ink*.75);}else if(m<9.5&&m>8.5){al=vec3(.05,.09,.24);gloss=.1;}
   // the screens light the room: each one is a few points of its own colour
   vec3 E=vec3(.010,.013,.018)*(.6+.4*n.y)*A;for(int i=0;i<5;i++){vec3 lp;vec3 lc;if(i<3){lp=vec3(SM.x+(float(i)-1.)*.52,SM.y,.0);lc=textureLod(MAIN,vec2(.5+(float(i)-1.)*.30,.5),7.).rgb;lc=lin(lc)*7.;}else if(i==3){lp=vec3(-1.37,.12,.25);lc=vec3(.26,.275,.285);}else{lp=vec3(1.37,.12,.25);lc=vec3(.050,.095,.135)*1.5;}
    vec3 d=lp-p;float r2=dot(d,d);vec3 l=d/sqrt(r2);vec3 sn=i<3?vec3(0,0,1):i==3?normalize(vec3(.50,0.,.87)):normalize(vec3(-.50,0.,.87));float w=max(dot(n,l),0.)*max(dot(-l,sn),0.)/(r2+.05);E+=lc*w*soft(p+n*.002,l,sqrt(r2)*.8)*1.15;}
   // a lamp far behind the chair, warm and weak
   E+=vec3(.105,.062,.032)*max(dot(n,normalize(vec3(.35,.85,.55))),0.)*A;
   c=al*E*2.0;vec3 r=reflect(rd,n);float f=gloss+(1.-gloss)*.65*pow(1.-max(dot(-rd,n),0.),5.);if(m>6.5&&m<7.5)f=.35;vec3 g=vec3(0.);if(m>1.5&&m<2.5){for(int j=0;j<20;j++){vec2 k=h2(gl_FragCoord.xy+float(j)*41.3)-.5;vec2 k2=h2(gl_FragCoord.yx*.7+float(j)*17.9)-.5;vec2 e=(k+k2);g+=glowing(p+n*.002,normalize(r+vec3(e.x*.10,e.y*.20,0.)),4.6).rgb/20.;}}else g=glowing(p+n*.002,r,5.).rgb;c+=g*f*(m>1.5&&m<2.5?1.5:.9)*mix(.4,1.,A);
  }
  c=mix(c,vec3(.0045,.0065,.0100),smoothstep(-.2,-1.1,p.z)*.8);
 }
 c*=mix(.42,1.,smoothstep(2.65,1.35,abs(u.x)));fin(c*1.55,u);}`;
let POST;OVER.fond_radar=(c,t=0)=>{POST??={BAYS:STRIPBOARD(),SOIL:GROUNDMAP(),KEYS:RADIO()};c.imageSmoothingQuality='high';c.drawImage(glT(DESK,{...POST,MAIN:SCREEN(t)}),0,0,W,H)};
LAYERS.fond_radar=[at('fond_radar',1),at('fond_radar',2),LAYERS.fond_radar[2]];
