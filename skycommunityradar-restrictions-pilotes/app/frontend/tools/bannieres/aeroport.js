// The airport, as a photograph taken at dusk: solid shapes, one light, wet ground. x to the right, y up, z away from the camera, in metres.

// ---------- control tower ----------
const TWR={x:14,z:150,f:2.2,h:10,hz:-.26}; // where it stands; focal length, height of the camera, line of the horizon
const EVENING=`
vec3 dusk(vec3 d){float y=max(d.y,0.),w=exp(-pow((d.x+.62)*1.15,2.)*1.5);
 vec3 c=mix(vec3(.060,.090,.190),vec3(.010,.022,.070),smoothstep(.02,.34,y));c=mix(c,vec3(.250,.130,.170),exp(-y*13.)*(.35+.50*w));c+=vec3(.95,.36,.11)*exp(-y*27.)*(.16+.80*w);c+=vec3(.90,.55,.25)*exp(-y*75.)*w*.45;
 vec2 q=d.xy/(y+.13);float s=fbm(vec2(q.x*.85+q.y*.5,q.y*2.9)+vec2(3.,1.7)),k=smoothstep(.47,.80,s)*smoothstep(.0,.06,y);vec3 lit=mix(vec3(.62,.23,.17),vec3(.12,.10,.19),smoothstep(.05,.26,y));lit*=.45+.9*w;c=mix(c,mix(lit,vec3(.030,.034,.070),smoothstep(.52,.80,fbm(q*vec2(1.7,5.)+9.))),k*.72);return c;}
`;
SH.fond_tour=EVENING+`
const float PI=3.14159265;
float poly(vec2 p,float n){float s=2.*PI/n,a=atan(p.y,p.x);return length(p)*cos(a-floor(a/s+.5)*s);}
float slab(float r,float y,float a,float b){return max(r,max(a-y,y-b));}
float box(vec3 p,vec3 b){vec3 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);}
float shaft(float y){return mix(3.7,3.0,smoothstep(0.,24.,y))+3.9*pow(smoothstep(23.,33.,y),2.2);}
// distance, and what it is: 1 concrete, 2 glass of the cab, 3 dark metal, 4 band of windows, 5 terminal, 6 hangar, 7 white dome
vec2 map(vec3 w){vec3 p=w-vec3(${TWR.x}.,0.,${TWR.z}.);vec2 m=vec2(1e4,0.);float r=length(p.xz),g=poly(p.xz,16.);
 #define ADD(D,M) {float d_=D;if(d_<m.x)m=vec2(d_,M);}
 if(r<22.){ADD(slab(r-shaft(p.y),p.y,0.,33.)*.62,1.)
 ADD(slab(r-7.0,p.y,32.9,35.7),4.) ADD(slab(r-7.35,p.y,35.6,36.1)-.06,1.) ADD(slab(r-8.9,p.y,36.1,36.55)-.05,1.)
 ADD(length(vec2(r-8.75,p.y-37.65))-.055,3.) ADD(length(vec2(r-8.75,p.y-37.1))-.035,3.)
 {float a=atan(p.z,p.x),s=2.*PI/36.;a-=floor(a/s+.5)*s;vec2 q=vec2(cos(a),sin(a))*r;ADD(max(length(q-vec2(8.75,0.))-.045,max(36.5-p.y,p.y-37.65)),3.)}
 ADD(slab((g-mix(6.35,7.75,(p.y-36.5)/6.2))*.93,p.y,36.5,42.7),2.)
 ADD(slab(g-8.75,p.y,42.75,43.35)-.10,3.) ADD(slab(g-7.6,p.y,43.35,43.95)-.05,1.) ADD(slab(r-3.4,p.y,43.9,45.5)-.05,1.)
 ADD(length(p-vec3(-1.1,46.9,0.))-1.55,7.) ADD(max(length(p.xz-vec2(1.9,0.))-.10,abs(p.y-48.2)-3.4),3.) ADD(max(length(p.xz-vec2(5.6,-1.5))-.06,abs(p.y-46.)-2.4),3.) ADD(max(length(p.xz-vec2(-5.2,-2.))-.06,abs(p.y-45.6)-1.9),3.) ADD(box(p-vec3(1.9,49.6,0.),vec3(.95,.05,.05)),3.) ADD(box(p-vec3(1.9,50.4,0.),vec3(.6,.05,.05)),3.)}else m.x=r-20.;
 // the terminal, long, under a roof that leans; the block at the foot of the tower; a hangar
 {vec3 q=w-vec3(-150.,0.,255.);float top=13.5+2.6*sin((q.x+20.)*.012+1.);ADD(box(q-vec3(0.,6.,0.),vec3(118.,6.+.001*top,16.)),5.) ADD(box(q-vec3(0.,top,-3.),vec3(123.,.55,21.))*.9,3.)}
 ADD(box(w-vec3(17.,3.6,146.),vec3(23.,3.6,8.)),4.)
 {vec3 q=w-vec3(168.,0.,262.);ADD(max(length(vec2(q.x*.42,q.y+11.))-27.,abs(q.z)-20.)*.8,6.)}
 return m;}
vec3 nor(vec3 p){vec2 e=vec2(.012,0.);return normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x,map(p+e.yxy).x-map(p-e.yxy).x,map(p+e.yyx).x-map(p-e.yyx).x));}
// inside the cab: ceiling and its lamps, desks with their screens, the window behind, two controllers standing
vec3 room(vec3 p,vec3 d){vec3 c=vec3(0.);float t=1e3;float tc=(42.55-p.y)/max(d.y,1e-4);vec2 o=p.xz,v=d.xz;float A=dot(v,v),B=dot(o,v),C=dot(o,o)-46.;float tw=(-B+sqrt(max(B*B-A*C,0.)))/A;
 if(tc<tw){vec3 q=p+d*tc;float rr=length(q.xz);float ring=smoothstep(.35,.0,abs(rr-4.6))+smoothstep(.25,.0,abs(rr-2.2))*.7;c=vec3(.36,.235,.125)*(.55+.45*exp(-rr*.18))+vec3(2.3,1.65,.95)*ring;}
 else{vec3 q=p+d*tw;float a=atan(q.z,q.x);c=dusk(normalize(vec3(d.x,abs(d.y)+.02,d.z)))*.55+vec3(.050,.034,.020);float m=abs(fract(a/(2.*PI/16.)+.5)-.5);c*=smoothstep(.485,.455,m)*.9+.1;}
 // desks and screens, in a ring close to the glass
 float tk=(-B+sqrt(max(B*B-A*(dot(o,o)-22.),0.)))/A;vec3 q=p+d*tk;float a=atan(q.z,q.x);if(q.y<38.55){c=vec3(.016,.017,.021);float s=fract(a*3.4);if(q.y>37.75&&s>.12&&s<.86)c=mix(vec3(.05,.34,.36),vec3(.10,.30,.16),step(.5,h1(vec2(floor(a*3.4),3.))))*(.7+.6*n(vec2(a*60.,q.y*14.)));}
 for(int i=0;i<4;i++){float fi=float(i);vec2 h=vec2(-3.7+2.55*fi+.5*sin(fi*7.),-1.2-1.4*h1(vec2(fi,4.)));float k=(h.y-o.y)/v.y;vec3 e=p+d*k;vec2 z=vec2(e.x-h.x,e.y-36.55);float b=min(length((z-vec2(0.,1.72))*vec2(1.,.86))-.145,min(length(max(abs(z-vec2(0.,1.12))-vec2(.16,.27),0.))-.10,length(max(abs(z-vec2(0.,.4))-vec2(.11,.5),0.))-.07));b/=1.25;c=mix(c,vec3(.010,.010,.013),smoothstep(.05,-.03,b)*step(0.,k));}
 return c;}
void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec3 ro=vec3(0.,${TWR.h}.,0.),rd=normalize(vec3(u.x,u.y-(${TWR.hz}),${TWR.f}));vec3 c;float t=90.;vec2 h=vec2(1.,0.);bool hit=false;
 for(int i=0;i<260;i++){h=map(ro+rd*t);if(h.x<.0016*t*.12){hit=true;break;}t+=h.x*.86;if(t>420.)break;}
 float tg=rd.y<-1e-4?-ro.y/rd.y:1e5;
 if(hit&&t<tg){vec3 p=ro+rd*t,nn=nor(p),q=p-vec3(${TWR.x}.,0.,${TWR.z}.);float m=h.y;vec3 sky=dusk(normalize(nn*vec3(1.,1.,-1.)+vec3(0.,.25,0.)));
  vec3 west=vec3(1.,.42,.18)*pow(max(dot(nn,normalize(vec3(-.93,.10,.34))),0.),1.3),blue=vec3(.055,.075,.140)*(.55+.45*nn.y),flood=vec3(1.,.74,.44)*(.35+.65*max(dot(nn,normalize(vec3(.45,-.35,-.8))),0.))*exp(-p.y*.050);
  vec3 L=blue*1.15+west*.50+flood*.17;
  if(m<1.5){float a=atan(q.z,q.x);vec3 k=vec3(.50,.49,.48)*(.80+.34*fbm(vec2(a*7.,q.y*.55)));k*=1.-.30*smoothstep(.07,.02,abs(fract(q.y/3.+.02)-.5)*3.);k*=1.-.35*smoothstep(.56,.85,fbm(vec2(a*16.,q.y*.10)));c=k*L;
   float wx=abs(a+PI*.60);if(q.y<30.&&wx<.085){c=vec3(.012,.015,.022)+sky*.10;float f=floor(q.y/3.);if(h1(vec2(f,8.))>.45&&abs(fract(q.y/3.)-.5)<.36)c+=vec3(1.,.66,.32)*.55;}
   if(q.y>36.&&q.y<36.7)c+=vec3(.9,.6,.32)*.05;}
  else if(m<2.5){float s=2.*PI/16.,a=atan(q.z,q.x);float e=abs(fract(a/s)-.5)*s*length(q.xz);float fr=max(smoothstep(.20,.12,abs(fract(a/s+.5)-.5)*0.+ (s*.5-abs((fract(a/s+.5)-.5)*s))*length(q.xz)),max(smoothstep(36.95,36.75,q.y),smoothstep(42.35,42.5,q.y)));
   vec3 rf=reflect(rd,nn);float fz=.045+.95*pow(1.-max(dot(-rd,nn),0.),5.);c=room(q,rd)*vec3(.90,1.,.97)*(1.-fz)+dusk(normalize(vec3(rf.x,abs(rf.y),rf.z)))*(fz+.05);c=mix(c,vec3(.020,.022,.028)+L*.05,clamp(fr,0.,1.));}
  else if(m<3.5){c=vec3(.085,.088,.10)*L*1.3;if(nn.y<-.5&&q.y>42.&&length(q.xz)<10.)c+=vec3(1.,.70,.38)*.20;}
  else if(m<4.5){vec3 k=vec3(.33,.33,.34)*(.85+.3*fbm(p.xy*1.3));c=k*L;bool twr=q.y>30.;float a=atan(q.z,q.x);vec2 g=twr?vec2(a*9.,(q.y-32.9)/2.8):vec2(p.x/2.6,p.y/3.6);vec2 f=fract(g);bool win=twr?(f.y>.30&&f.y<.78&&f.x>.06&&f.x<.94):(abs(nn.z)>.5&&f.y>.32&&f.y<.80&&f.x>.10&&f.x<.90);if(win){float on=h1(floor(g)+vec2(5.,twr?2.:9.));c=vec3(.010,.013,.020)+sky*.14;if(twr?on>.35:on>.66)c+=vec3(1.,.60,.27)*(twr?.75:.42)*(.35+.9*on)*(.45+.75*f.y)*(.8+.4*n(f*vec2(5.,3.)+floor(g)*7.));}}
  else if(m<5.5){vec2 g=vec2((p.x+300.)/3.1,p.y/4.1),f=fract(g);float on=h1(floor(g*vec2(.34,1.))+3.),fl=floor(g.y);vec3 in_=mix(vec3(1.,.56,.24),vec3(1.,.70,.40),n(g*vec2(.23,1.)))*(.30+.55*n(vec2(g.x*.17,fl*3.)))*(.35+.95*f.y*f.y)*(.8+.4*n(g*vec2(3.,2.)));in_+=vec3(1.,.80,.52)*.9*smoothstep(.10,.02,abs(f.y-.80))*step(.4,fract(g.x*.5));in_*=1.-.75*step(.72,n(vec2(g.x*5.,fl)))*step(f.y,.42);if(fl<1.)in_*=.30;c=in_;float fr=max(step(.93,f.x),max(step(.90,f.y),step(f.y,.05)));c=mix(c,vec3(.016,.018,.024)+L*.06,fr);c+=sky*.08;if(abs(nn.z)<.5)c=vec3(.05)*L;}
  else if(m<6.5){float rib=.75+.25*smoothstep(.1,.3,abs(fract(p.x/3.)-.5));c=vec3(.15,.16,.19)*L*rib;if(nn.z<-.5){c=vec3(.05,.055,.07)*(.8+.4*rib);if(p.y<11.&&abs(p.x-168.)<34.){float g=abs(fract((p.x-168.)/11.3)-.5);c=vec3(1.,.66,.34)*(.22+.55*smoothstep(0.,11.,p.y))*step(.02,abs(g-.5)+.0)*.8+.01;if(h1(vec2(floor((p.x-168.)/11.3),6.))<.6)c=vec3(.06,.065,.08)*rib;}}}
  else c=vec3(.72,.73,.76)*L*1.25;
  float fog=1.-exp(-max(t-150.,0.)*.0030);c=mix(c,vec3(.150,.090,.095),fog*.35);
 }else if(rd.y<0.&&tg<3500.){vec3 p=ro+rd*tg;float z=p.z;float wet=smoothstep(.36,.66,fbm(p.xz*vec2(.030,.012)+4.));vec2 b=(vec2(fbm(p.xz*vec2(.9,.22)),fbm(p.xz*vec2(.7,.25)+7.))-.5)*.05;vec3 rf=normalize(vec3(rd.x+b.x,-rd.y+abs(b.y)*.6,rd.z));
  vec3 base=vec3(.030,.031,.036)*(.65+.7*fbm(p.xz*vec2(.25,.06)));float jx=smoothstep(.10,.03,abs(fract(p.x/7.5)-.5)*7.5)+smoothstep(.45,.10,abs(fract(p.z/9.)-.5)*9.);base*=1.-.35*clamp(jx,0.,1.)*smoothstep(220.,60.,z);
  vec3 g=base*(vec3(.40,.42,.60)+vec3(1.,.70,.42)*.85*smoothstep(330.,130.,z));
  // what stands on the ground, upside down in the wet
  vec3 mir=vec3(0.);for(int j=0;j<14;j++){vec2 q=h2(gl_FragCoord.xy+float(j)*37.1)-.5;vec3 e_=normalize(rf+vec3(q.x*.030,abs(q.y)*.150,0.));vec3 k_=dusk(e_)*.8;float tt=2.;
   for(int i=0;i<70;i++){vec3 e=p+e_*tt;vec2 k=map(e);if(k.x<.08){if(k.y>4.5&&k.y<5.5)k_=vec3(1.,.58,.27)*(.12+.75*step(4.1,e.y));else if(k.y>1.5&&k.y<2.5)k_=vec3(1.1,.75,.40);else if(k.y>3.5&&k.y<4.5)k_=e.y>30.?vec3(.5,.32,.17):vec3(.16,.10,.06);else k_=vec3(.045,.038,.045);break;}tt+=max(k.x,.5);if(tt>330.)break;}mir+=k_/14.;}
  float fz=.10+.75*pow(1.-max(-rd.y,0.),9.);c=g+mir*fz*(.16+.62*wet);float far=smoothstep(300.,900.,z);c=mix(c,vec3(.030,.030,.045)+vec3(.35,.15,.08)*exp(-abs(u.x+1.4)*1.0)*.18,far*.9);
 }else{c=dusk(rd);float hill=.006+.030*fbm(vec2(u.x*1.3+2.,4.))+.008*fbm(vec2(u.x*16.,2.));float e=smoothstep(.0012,-.0012,u.y-(${TWR.hz})-hill);c=mix(c,vec3(.030,.028,.045)+vec3(.20,.085,.055)*exp(-pow(u.x+1.4,2.)*.5)*.45,e);}
 fin(c*.62,u);}`;
FINE.push('fond_tour');
const AT=(x,y,z)=>[X(x/z*TWR.f),Y((y-TWR.h)/z*TWR.f+TWR.hz)];
const HIDE=[[-277,-25,234],[TWR.x-4,TWR.x+4,TWR.z],[100,236,242]].map(([a,b,z])=>[AT(a,0,z)[0],AT(b,0,z)[0]]); // terminal, tower, hangar
const FIELD=(c,part)=>{seed=404;const L=[];for(let i=0;i<300;i++)L.push([R_(-1000,1000),R_(0,9),R_(620,900),R_(1.6,3.6),pick(['255,186,104','255,186,104','255,226,190','190,214,255']),R_(.3,.8),1]);
 for(const z of[128,196,232])for(let x=-260;x<=260;x+=15)L.push([x+z*.03,.4,z,z<150?4.6:3,'64,120,255',.95,0]);for(let x=-240;x<=240;x+=11)L.push([x,.2,106,3.6,'70,255,150',.75,0]);
 L.forEach(([x,y,z,r,col,a,far],i)=>{if((i%3===0)!==part)return;const[px,py]=AT(x,y,z);if(!far&&z>146&&px>AT(-8,0,138)[0]&&px<AT(42,0,138)[0])return;if(far&&HIDE.some(([a,b])=>px>a&&px<b))return;glow(c,px,py,r*2.2,col,a);if(!far)shade(c,px,py+r*3.4,r*.8,r*3.6,col,.20)})};
const MASTS=[[-205,30,214],[-128,30,222],[-62,30,208],[74,30,214],[128,30,232],[205,30,222]];
OVER.fond_tour=c=>{for(const[x,h,z]of MASTS){const[a,b]=AT(x,0,z),[,t]=AT(x,h,z);c.fillStyle='#0B0C14';c.fillRect(a-1.1,t,2.2,b-t);c.fillRect(a-9,t-2,18,3.4)}
 lighter(c,()=>{FIELD(c,false);for(const[x,h,z]of MASTS){const[a,t]=AT(x,h,z);for(const d of[-7,-2.4,2.4,7])glow(c,a+d,t+1,5,'255,226,184',.9);glow(c,a,t+2,46,'255,190,120',.16);const[,g]=AT(x,0,z-12);shade(c,a,g+4,110,13,'255,196,130',.20)}
  const[cx,cy]=AT(TWR.x,39.6,TWR.z);glow(c,cx,cy,150,'255,180,104',.14);});
 const[bx,by]=AT(TWR.x+1.9,51.8,TWR.z);lighter(c,()=>glow(c,bx,by,9,'255,70,58',.9))};
LAYERS.fond_tour=[c=>lighter(c,()=>FIELD(c,true)),c=>lighter(c,()=>{const[x,y]=AT(TWR.x+1.9,51.8,TWR.z);glow(c,x,y,16,'255,64,52',1);glow(c,x,y,62,'255,64,52',.28)})];
