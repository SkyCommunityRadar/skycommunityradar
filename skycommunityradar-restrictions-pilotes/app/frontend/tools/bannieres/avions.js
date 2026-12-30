// Aviation, the two pictures that are painted: the wing seen from the window, and the routes of the world. An aircraft is never
// shown whole in 3D (the user found them blocky): the others are flat drawings, in graphiques.js.
const WING=`
// thin wing: height, half thickness, distance outside its outline
float foil(float h,float th,float o){return o>0.?length(vec2(max(abs(h)-th,0.),o)):max(abs(h)-th,o*.35);}
float bump(float t){t=clamp(t,0.,1.);return 2.6*sqrt(t)*(1.-t)+.02;}
float wingY(float ax){float w=max(0.,ax-15.4);return -1.15+.088*(ax-1.5)+.95*w*w;}
float air(vec3 p){float ax=abs(p.x),w=max(0.,ax-15.4);float zl=5.6-.53*(ax-1.5)-.75*w*w,zt=(ax<6.2?-2.3:-2.3-(ax-6.2)*.285)+.02*w;float c=max(zl-zt,.3),t=(zl-p.z)/c;return foil(p.y-wingY(ax),c*.052*bump(t),max(max(p.z-zl,zt-p.z),max(ax-17.05,-ax)))/(1.+1.9*w);}
vec3 airN(vec3 p,float e){vec2 k=vec2(1,-1);return normalize(k.xyy*air(p+k.xyy*e)+k.yyx*air(p+k.yyx*e)+k.yxy*air(p+k.yxy*e)+k.xxx*air(p+k.xxx*e));}
bool near(vec3 o,vec3 d,out vec2 s){vec3 c=vec3(0.,1.2,-.3),q=o-c;float b=dot(q,d),h=b*b-dot(q,q)+21.5*21.5;s=vec2(0);if(h<0.)return false;h=sqrt(h);s=vec2(max(-b-h,.05),-b+h);return s.y>.05;}
float fly(vec3 o,vec3 d){vec2 s;if(!near(o,d,s))return -1.;float t=s.x;for(int i=0;i<260;i++){float h=air(o+d*t);if(h<.0006*t+.002)return t;t+=max(h*.62,.004);if(t>s.y)break;}return -1.;}
float dark(vec3 o,vec3 d){vec2 s;if(!near(o,d,s))return 1.;float t=.12,r=1.;for(int i=0;i<80;i++){float h=air(o+d*t);r=min(r,9.*h/t);if(r<.01)return 0.;t+=max(h*.7,.06);if(t>s.y)break;}return clamp(r,0.,1.);}
float hole(vec3 p,vec3 n){float a=0.;for(int i=1;i<5;i++){float h=.22*float(i*i);a+=max(0.,h-air(p+n*h))/h*.27;}return clamp(1.-a,0.,1.);}
vec3 paint(vec3 p){float ax=abs(p.x);vec3 c=vec3(.52,.55,.60);if(ax>1.9){float zl=5.6-.53*(ax-1.5);c=mix(c,vec3(.74,.77,.82),smoothstep(.45,.35,zl-p.z)*step(-9.,p.z));float zt=ax<6.2?-2.3:-2.3-(ax-6.2)*.285;float f=p.z-zt;c*=1.-.32*smoothstep(.035,.0,abs(f-1.05))*step(-9.,p.z)-.22*smoothstep(.03,.0,abs(zl-p.z-.95))*step(-9.,p.z);}return ax>15.9&&p.z>-9.?mix(c,vec3(.015,.110,.400),.92):c;}
`;

// a camera, and a scene: SCENE gives env(direction) = what the metal reflects, amb(n) = the light of the sky, sd/sc = the sun
const CAMERA=`
vec3 RO,CW,CR,CU;float FO,OY=0.;void cam(vec3 ro,vec3 at,float f){RO=ro;CW=normalize(at-ro);CR=normalize(cross(CW,vec3(0,1,0)));CU=cross(CR,CW);FO=f;}
vec3 ray(vec2 u){return normalize(u.x*CR+(u.y+OY)*CU+CW*FO);}
vec2 proj(vec3 p){vec3 q=p-RO;float z=dot(q,CW);return z<.1?vec2(99.):vec2(dot(q,CR),dot(q,CU))*FO/z-vec2(0.,OY);}
float lamp(vec2 u,vec3 p,float s){float d=length(u-proj(p));return exp(-d*d/(s*s))+.10*exp(-d/(s*5.));}
`;
const SKIN=`
vec3 skin(vec3 p,vec3 rd){vec3 n=airN(p,.012);float df=max(0.,dot(n,sd));float sh=df>0.?dark(p+n*.04,sd):0.;float ao=hole(p,n);
 vec3 a=paint(p)*(sc*df*sh+amb(n)*ao);vec3 rf=reflect(rd,n);float fr=.155+.62*pow(clamp(1.+dot(rd,n),0.,1.),5.);a+=fr*env(rf)*mix(.35,1.,ao);return a+sc*pow(max(0.,dot(rf,sd)),70.)*sh*.45;}
`;
const SKY5=`float ci(vec2 u,float s){return smoothstep(.46,.80,fbm(vec2(u.x*.8+u.y*1.6,u.y*7.)+s));}`;
Object.assign(SH,{
// The wing, from the window
fond_hublot:WING+CAMERA+CLOUDS+SKY5+`vec3 sd=normalize(vec3(.835,.075,.55)),sc=vec3(3.6,1.75,.85);
vec3 env(vec3 d){float s=max(0.,dot(d,sd));vec3 c=mix(vec3(.72,.36,.22),vec3(.045,.10,.29),smoothstep(-.02,.40,d.y));c=mix(c,vec3(.33,.24,.30),smoothstep(0.,-.10,d.y));return c+vec3(1.3,.60,.24)*pow(s,8.)*.9+vec3(4.,2.6,1.4)*pow(s,260.);}
vec3 amb(vec3 n){return mix(vec3(.24,.17,.17),vec3(.155,.175,.255),.5+.5*n.y)+vec3(.20,.10,.05)*max(0.,dot(n,vec3(.8,0.,.5)));}
`+SKIN+`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;cam(vec3(2.35,1.30,-8.6),vec3(2.35+.903,1.30+.017,-8.6+.429),2.30);vec3 rd=ray(u);vec2 su=proj(RO+sd*500.);float hz=proj(RO+normalize(vec3(CW.x,0.,CW.z))*500.).y;float d=length((u-su)*vec2(.55,1.));
 vec3 c=mix(vec3(.86,.40,.20),vec3(.22,.24,.44),smoothstep(hz,hz+.22,u.y));c=mix(c,vec3(.020,.060,.20),smoothstep(hz+.08,hz+.62,u.y));c+=vec3(1.2,.55,.20)*exp(-d*3.4)*.7+vec3(2.2,1.6,1.)*exp(-length(u-su)*24.);c+=vec3(.55,.30,.24)*ci(u,11.)*.26*smoothstep(hz+.06,hz+.25,u.y);
 c=sea(c,u,hz,su,vec3(.86,.46,.33),vec3(.62,.42,.42),vec3(.26,.20,.32),vec3(.060,.085,.19),vec3(1.1,.55,.25)*.55);
 float t=fly(RO,rd);if(t>0.)c=skin(RO+rd*t,rd);fin(c*.66,u);}`,
// The routes of the world at night, on the real airports of the site
fond_routes:`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec3 c=mix(vec3(.0040,.0105,.0260),vec3(.0012,.0030,.0095),smoothstep(0.,2.6,length(u*vec2(1.,1.9))));vec2 g=abs(fract((u+vec2(0.,.03))/.2727+.5)-.5)*.2727;c+=vec3(.010,.028,.055)*smoothstep(.0016,.0004,min(g.x,g.y))*.55;c*=.94+.10*fbm(u*3.);fin(c*1.2,u);}`,
});
FINE.push('fond_hublot');
// the logo of SkyCommunity, laid on the winglet: a square of the wing is projected with the same camera as above
OVER.fond_hublot=c=>{const ro=[2.35,1.30,-8.6],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],nr=a=>{const l=Math.hypot(...a);return a.map(v=>v/l)},cr=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const w=nr([.903,.017,.429]),r=nr(cr(w,[0,1,0])),u=cr(r,w),P=p=>{const q=p.map((v,i)=>v-ro[i]),z=dot(q,w);return[X(dot(q,r)*2.30/z),Y(dot(q,u)*2.30/z)]};
 const k=1.10,slope=.088+1.9*k,n=Math.hypot(1,slope),o=[15.4+k,-1.15+.088*(13.9+k)+.95*k*k,-4.30],R=.69,[x,y]=P(o),[ax,ay]=P([o[0],o[1],o[2]+R]),[bx,by]=P([o[0]-R/n,o[1]-R*slope/n,o[2]]);
 c.save();c.setTransform(ax-x,ay-y,bx-x,by-y,x,y);c.beginPath();c.arc(0,0,1,0,7);c.clip();c.fillStyle='#E9E6EC';c.fillRect(-1,-1,2,2);c.drawImage(LOGO,-1.02,-1.02,2.04,2.04);
 c.globalCompositeOperation='multiply';const g=c.createLinearGradient(-1,-1,1,1);g.addColorStop(0,'#D9CFD6');g.addColorStop(1,'#A9A6BE');c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore()};
// AIRPORTS: [latitude, longitude] of every airport of the site (backend/data/airports_ref.json), given by gen.mjs
const PM=(la,lo)=>[X((lo-22)*.01515),Y((la-37)*.01515)];
const CITY={CDG:[49,2.5],JFK:[40.6,-73.8],LAX:[33.9,-118.4],GRU:[-23.4,-46.5],DXB:[25.2,55.4],SIN:[1.4,104],HND:[35.5,139.8],SYD:[-33.9,151.2],JNB:[-26.1,28.2],DEL:[28.6,77.1],ORD:[42,-87.9],MIA:[25.8,-80.3],ANC:[61.2,-150],PEK:[40.1,116.6],LOS:[6.6,3.3],CAI:[30.1,31.4],KEF:[64,-22.6],YYZ:[43.7,-79.6],MEX:[19.4,-99.1],BOG:[4.7,-74.1],DKR:[14.7,-17.1],NBO:[-1.3,36.9],BKK:[13.7,100.7],HKG:[22.3,113.9],MAD:[40.5,-3.6],IST:[41.3,28.7],FDF:[14.6,-61],RUN:[-20.9,55.5],SEA:[47.4,-122.3],OSL:[60.2,11.1],SVO:[56,37.4],PTP:[16.3,-61.5]};
const LINES='CDG-JFK CDG-YYZ CDG-FDF CDG-PTP CDG-GRU CDG-DKR CDG-LOS CDG-JNB CDG-RUN CDG-NBO CDG-CAI CDG-IST CDG-DXB CDG-DEL CDG-HND CDG-PEK CDG-HKG CDG-BKK CDG-SIN CDG-LAX CDG-MEX CDG-MIA CDG-KEF CDG-OSL CDG-SEA CDG-BOG CDG-ORD MAD-BOG MAD-MEX IST-DEL IST-PEK DXB-SIN DXB-SYD DXB-NBO DXB-JFK SIN-SYD SIN-HND HKG-SYD JFK-LAX JFK-SEA JFK-MIA MIA-GRU MIA-BOG ORD-HND LAX-SEA KEF-JFK KEF-SEA SVO-PEK SVO-DEL PEK-HND DEL-SIN JNB-DXB'.split(' ').map(s=>s.split('-'));
const arcs=(a,b,m=90)=>{const r=Math.PI/180,v=([la,lo])=>[Math.cos(la*r)*Math.cos(lo*r),Math.cos(la*r)*Math.sin(lo*r),Math.sin(la*r)],p=v(CITY[a]),q=v(CITY[b]),w=Math.acos(p[0]*q[0]+p[1]*q[1]+p[2]*q[2]);return Array.from({length:m+1},(_,i)=>{const t=i/m,k=Math.sin((1-t)*w)/Math.sin(w),l=Math.sin(t*w)/Math.sin(w),[x,y,z]=p.map((e,j)=>e*k+q[j]*l);return[Math.asin(z)/r,Math.atan2(y,x)/r]})};
OVER.fond_routes=(c)=>{lighter(c,()=>{for(const[la,lo]of AIRPORTS){const[x,y]=PM(la,lo);if(x<-9||x>W+9||y<-9||y>H+9)continue;const e=rnd();c.fillStyle=e<.10?'rgba(255,214,150,.90)':e<.45?'rgba(120,190,255,.50)':'rgba(90,160,240,.34)';const s=e<.10?2.6:2;c.fillRect(x-s/2,y-s/2,s,s)}
 for(const[a,b]of LINES){const p=arcs(a,b).map(l=>PM(...l));for(const[w,al]of[[7,.05],[3.2,.12],[1.3,.62]]){c.lineWidth=w;c.lineCap='round';c.beginPath();let px=null;for(const[x,y]of p){if(px!==null&&Math.abs(x-px)>W*.4)px=null;px===null?c.moveTo(x,y):c.lineTo(x,y);px=x}const g=c.createLinearGradient(p[0][0],0,p[p.length-1][0],0);g.addColorStop(0,`rgba(255,196,110,${al})`);g.addColorStop(.5,`rgba(120,200,255,${al*.8})`);g.addColorStop(1,`rgba(255,196,110,${al})`);c.strokeStyle=g;c.stroke()}}
 for(const k in CITY){const[x,y]=PM(...CITY[k]);glow(c,x,y,k==='CDG'?34:19,'255,190,110',k==='CDG'?1:.85)}})};

// dots that travel along the routes: s = where they are
const flights=s=>c=>lighter(c,()=>{seed=77;for(const[a,b]of LINES){const p=arcs(a,b),k=(s+rnd())%1,[x,y]=PM(...p[Math.round(k*90)]);glow(c,x,y,15,'190,228,255',1)}});
LAYERS.fond_routes=[flights(0),flights(.12)];
