// Objects of the feasts, lit like real ones: balls, pumpkins and eggs are drawn in 3D one by one (gl, square picture with a
// transparent ground), then laid in the landscapes of nuits.js and paysages.js. Also the fir, bare trees, the manor, the rabbit.
const SOLID=`
mat2 rot(float a){float s=sin(a),c=cos(a);return mat2(c,-s,s,c);}
vec3 tone(vec3 c){return pow(aces(c),vec3(1./2.2));}
vec4 shot(vec2 p);
void main(){vec4 s=vec4(0);for(int i=0;i<9;i++){vec2 q=(gl_FragCoord.xy+vec2(i%3,i/3)/3.-.33-.5*R)/R.y*2.5;s+=shot(q);}s/=9.;o=s;}
`;
const BALL=SOLID+`
vec3 env(vec3 d){vec3 c=mix(vec3(.05,.07,.16),vec3(.010,.016,.05),smoothstep(-.1,.8,d.y));c=mix(c,vec3(.12,.17,.30),smoothstep(-.05,-.6,d.y)*.8);
 vec2 g=vec2(atan(d.x,-d.z)*3.4,d.y*4.2),i=floor(g);for(int x=-1;x<2;x++)for(int y=-1;y<2;y++){vec2 q=i+vec2(x,y);float r=length(g-q-.2-.6*h2(q));float k=h1(q+5.);c+=(k<.55?vec3(1.,.62,.24):k<.75?vec3(1.,.2,.12):vec3(.95,.9,.8))*smoothstep(.17,.09,r)*3.2*step(.35,h1(q+2.));}
 vec3 s=normalize(vec3(-.55,.72,-.55));c+=vec3(1.,.96,.9)*5.*smoothstep(.95,.985,dot(d,s))*step(.02,abs(d.x+.62))*step(.02,abs(d.y-.74));return c;}
vec4 shot(vec2 p){float r=length(p);if(r>1.)return vec4(0);vec3 N=vec3(p,-sqrt(1.-r*r)),V=vec3(0,0,1),L=normalize(vec3(-.55,.72,-.55));vec3 rf=reflect(V,N);int k=int(T);
 vec3 b=k==0?vec3(.62,.012,.018):k==1?vec3(.86,.50,.12):k==2?vec3(.02,.24,.12):vec3(.80,.84,.92);float fr=pow(1.+N.z,3.);float df=max(dot(N,L),0.);
 vec3 q=N;q.xy*=rot(.35);float band=0.;if(k==0){band=smoothstep(.02,.0,abs(abs(q.y)-.30)-.018);float z=q.y-.16*(abs(fract(atan(q.x,-q.z)*1.9)-.5)*2.-.5);band=max(band,smoothstep(.02,.0,abs(z)-.012));}if(k==3)band=smoothstep(.03,.0,abs(fract(q.y*3.)-.5)-.10);
 float gl=k==2?pow(h1(floor(N.xy*90.)),14.)*3.:0.;vec3 c=b*(.10+.62*df)+env(rf)*mix(b*1.3,vec3(1.),.12+.75*fr)+b*vec3(1.,.9,.8)*fr*.5+gl*vec3(1.,.95,.7);
 c=mix(c,(k==3?vec3(.45,.02,.03):vec3(1.,.72,.28))*(.12+.9*df+.8*env(rf)),band);c*=.55+.45*smoothstep(1.,.75,r);return vec4(tone(c),1.);}`;
const PUMPKIN=SOLID+`
float tri(vec2 q,float h){return max(abs(q.x)*.866+q.y*.5,-q.y)-h*.5;}
float face(vec2 p){int k=int(T);vec2 q=vec2(abs(p.x)-.35,p.y-.20);float e;if(k==1){q*=rot(.42);e=tri(q*vec2(.8,1.25),.21);}else if(k==2){{q*=rot(-.30);e=max(length(q*vec2(1.,.95))-.17,.05-q.y-.07);}}else e=tri(q+vec2(0,.02),.21);
 float d=min(e,tri(p-vec2(0,-.045),.085));float x2=p.x*p.x;float yt=-.22+.32*x2,yb=-.54+1.15*x2;if(k==1){yt+=.05*(abs(fract(p.x*4.)-.5)*4.-1.);yb+=.05*(abs(fract(p.x*4.+.5)-.5)*4.-1.);}
 float m=max(p.y-yt,yb-p.y)*.75;if(k!=1){m=max(m,-max(abs(abs(p.x)-.23)-.06,(yt-.13)-p.y));m=max(m,-max(abs(p.x)-.07,p.y-(yb+.13)));}return min(d,m);}
float body(vec3 p){vec3 q=p;q.y/=.80;float l=length(q),a=atan(q.z,q.x)+.12*sin(q.y*2.),th=acos(clamp(abs(q.y)/l,0.,1.));float g=pow(1.-abs(sin(a*6.5)),2.6);return(l-(1.-.30*exp(-th*th*6.)-.10*g*sin(th)+.012*sin(a*3.+T)))*.62;}
float stem(vec3 p){vec3 q=p-vec3(0,.50,0);float y=clamp(q.y,0.,.5);q.xz-=vec2(.62,-.15)*y*y;return max(length(q.xz)-(.070+.13*exp(-y*13.)+.012*sin(atan(q.z,q.x)*6.)+.02*smoothstep(.3,.42,y)),abs(q.y-.2)-.24)*.55;}
float map(vec3 p){float b=body(p),s=max(b,-(b+.10));if(p.z<0.)s=max(s,-face(p.xy)*.8);return min(s,stem(p));}
vec4 shot(vec2 p){vec3 ro=vec3(p*.98,-3.),rd=vec3(0,0,1);mat2 tx=rot(-.16),ty=rot(T==1.?.32:T==2.?-.30:-.12);ro.yz*=tx;rd.yz*=tx;ro.xz*=ty;rd.xz*=ty;float t=1.2,d=1.;for(int i=0;i<170;i++){d=map(ro+rd*t);if(d<.0008||t>5.)break;t+=d*.8;}if(t>5.)return vec4(0);
 vec3 P=ro+rd*t;vec2 e=vec2(.0025,0);vec3 N=normalize(vec3(map(P+e.xyy)-map(P-e.xyy),map(P+e.yxy)-map(P-e.yxy),map(P+e.yyx)-map(P-e.yyx)));float b=body(P);vec3 c;
 vec3 K=normalize(vec3(-.55,.6,-.7)),M=normalize(vec3(.45,.75,.65));K.xz*=ty;M.xz*=ty;
 if(stem(P)<.004){c=mix(vec3(.10,.085,.035),vec3(.26,.22,.11),fbm(P.xy*vec2(26.,6.)))*(.16+.55*max(dot(N,K),0.)+1.3*pow(max(dot(N,M),0.),2.));}
 else if(b>-.012){float a=atan(P.z,P.x);float g=pow(1.-abs(sin((a+.12*sin(P.y/.8*2.))*6.5)),2.);vec3 al=mix(vec3(.70,.20,.018),vec3(.42,.085,.008),g);al*=.72+.55*fbm(vec2(a*9.,P.y*5.)+3.);al=mix(al,vec3(.55,.36,.12),smoothstep(.62,.8,fbm(vec2(a*14.,P.y*16.)))*.5);
  c=al*(vec3(.10,.09,.15)+vec3(.80,.78,.95)*.36*max(dot(N,K),0.)+vec3(1.2,.80,.52)*1.5*pow(max(dot(N,M),0.),1.6));c+=vec3(.9,.8,.8)*pow(max(dot(reflect(rd,N),K),0.),26.)*.12;c*=.45+.55*smoothstep(-.85,-.1,P.y);
  if(P.z<0.)c+=vec3(1.5,.42,.05)*exp(-max(face(P.xy),0.)*17.)*.62+vec3(.8,.16,.01)*exp(-max(face(P.xy),0.)*4.)*.16;}
 else{vec3 l=vec3(0,-.30,.05)-P;float dd=dot(l,l);c=vec3(1.,.50,.10)*(.50+1.25*max(dot(N,normalize(l)),0.)/(.22+dd))*1.45+vec3(1.,.8,.3)*exp(-dd*6.)*1.5;c*=.8+.3*fbm(P.xy*12.);}
 return vec4(tone(c),1.);}`;
const EGG=SOLID+`
vec4 shot(vec2 p){vec3 ro=vec3(p,-3.),rd=vec3(0,0,1);float t=1.5,d=1.;for(int i=0;i<90;i++){vec3 q=ro+rd*t;d=(length(vec3(q.xz/(1.-.20*q.y),q.y*.755))-.75)*.75;if(d<.0006||t>4.6)break;t+=d;}if(t>4.6||d>.004)return vec4(0);
 vec3 P=ro+rd*t;vec3 N;{vec2 e=vec2(.002,0);
#define M(q) length(vec3((q).xz/(1.-.20*(q).y),(q).y*.755))
 N=normalize(vec3(M(P+e.xyy)-M(P-e.xyy),M(P+e.yxy)-M(P-e.yxy),M(P+e.yyx)-M(P-e.yyx)));}
 float a=atan(P.x,-P.z)+.25,y=P.y;int k=int(T);float wob=.012*(fbm(vec2(a*4.,y*4.)*2.)-.5)*2.;y+=wob;
 vec3 W=vec3(.86,.83,.76),G=vec3(.80,.50,.14),b=k==0?vec3(.09,.42,.46):k==1?vec3(.72,.16,.20):k==2?vec3(.82,.56,.12):k==3?vec3(.36,.24,.56):k==4?vec3(.16,.34,.64):k==5?vec3(.74,.62,.46):vec3(.30,.48,.16);vec3 c=b;float gold=0.;
 float w=.012;
 if(k==0||k==4){float z=abs(fract(a*2.2)-.5)*2.;for(int i=-1;i<2;i++){float q=y-float(i)*.36-.05;c=mix(c,W,smoothstep(w,0.,abs(q-.07*(z-.5))-.022));c=mix(c,k==0?vec3(.80,.24,.18):G,smoothstep(w,0.,abs(abs(q)-.115)-.010));}vec2 g=vec2(fract(a*4.4)-.5,0);for(int i=0;i<2;i++){float q=y-(float(i)-.5)*.36-.05;c=mix(c,W,smoothstep(.16,.10,length(vec2(g.x,q*4.4*.75))));}}
 if(k==1||k==6){float row=floor(y*5.2);vec2 g=vec2(fract(a*2.6+row*.5)-.5,(fract(y*5.2)-.5));float r=length(g*vec2(1.,1.));c=mix(c,W,smoothstep(.24,.20,r));c=mix(c,k==1?G:vec3(.78,.30,.12),smoothstep(.12,.08,r));}
 if(k==2){vec2 q=vec2(a*2.1+.5*floor(y*2.6),y*2.6);vec2 g=vec2(fract(q.x)-.5,(fract(q.y)-.5))*2.;float r=length(g),an=atan(g.y,g.x);c=mix(c,W,smoothstep(.04,0.,r-.34-.20*abs(cos(an*2.5))));c=mix(c,vec3(.80,.30,.10),smoothstep(.17,.13,r));}
 if(k==3||k==5){for(int i=0;i<3;i++){float s=11.+float(i)*13.;vec2 q=vec2(a*s*.75,y*s),j=floor(q);float r=length(q-j-.25-.5*h2(j+float(i)*7.));gold=max(gold,smoothstep(.30,.18,r*(.8+.5*h1(j+3.)))*step(.45,h1(j+9.)));}c=mix(c,k==3?G*1.1:vec3(.20,.10,.05),gold);}
 vec3 L=normalize(vec3(-.55,.70,-.38)),B=normalize(vec3(.55,.55,.62));float df=max(dot(N,L)*.75+.25,0.);vec3 r=reflect(rd,N);
 vec3 li=vec3(1.25,1.10,.86)*df*1.05+vec3(.30,.40,.52)*(.45+.45*N.y)+vec3(.20,.30,.07)*max(-N.y,0.)*.9+vec3(1.3,1.05,.6)*pow(max(dot(N,B),0.),1.5)*.9;c*=li;
 c+=vec3(1.,.97,.9)*(1.5*smoothstep(.955,.985,dot(r,L))+.16*pow(max(dot(r,L),0.),7.))+vec3(.5,.6,.65)*pow(1.+N.z,3.5)*.55;c*=.42+.58*smoothstep(-1.,-.15,P.y);return vec4(tone(c*.95),1.);}`;
const SPR={};const solid=(src,t,s=420)=>{const k=src.length+'/'+t;return SPR[k]||(SPR[k]=gl(src,t,s,s))};
/** the object centred on (x,y) pixels, r: its radius in pixels */
const put3=(c,src,t,x,y,r,a=0,blur=0)=>{c.save();c.translate(x,y);c.rotate(a);if(blur)c.filter=`blur(${blur}px)`;c.imageSmoothingQuality='high';c.drawImage(solid(src,t),-r*1.25,-r*1.25,r*2.5,r*2.5);c.restore()};
const shade=(c,x,y,rx,ry,col,a)=>{c.save();c.translate(x,y);c.scale(rx,ry);const g=c.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,`rgba(${col},${a})`);g.addColorStop(.55,`rgba(${col},${a*.5})`);g.addColorStop(1,`rgba(${col},0)`);c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore()};
const pick=l=>l[Math.min(l.length-1,rnd()*l.length|0)];

// ---------- fir ----------
const DARK=['#04100D','#081A15','#0C241C'],LIGHT=['#14382B','#1D4B38','#2C6149','#44805F'];
function needles(c,p,s,dens=1){for(let pass=0;pass<2;pass++){const n=p.length-1;for(let i=0;i<n;i++){const[x0,y0]=p[i],[x1,y1]=p[i+1],a=Math.atan2(y1-y0,x1-x0),l=Math.hypot(x1-x0,y1-y0);const m=Math.max(1,Math.round(l/s*9*dens));
  for(let j=0;j<m;j++){const k=(j+rnd())/m,t=(i+k)/n,sd=rnd()<.5?-1:1,b=a+sd*R_(.30,1.05)*(1-t*.35),q=s*R_(.7,1.05)*Math.min(1,(1-t)*3+.5);const x=x0+(x1-x0)*k,y=y0+(y1-y0)*k;const X1=x+Math.cos(b)*q,Y1=y+Math.sin(b)*q;c.strokeStyle=pass?pick(LIGHT):pick(DARK);c.lineWidth=Math.max(.7,s*(pass?.05:.075));c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+Math.cos(a+sd*.3)*q*.5,y+Math.sin(a+sd*.3)*q*.5,X1,Y1);c.stroke()}}}}
const twig=(x,y,a,l,n,droop)=>{const p=[[x,y]];for(let i=0;i<n;i++){a+=(Math.PI/2-a)*droop+R_(-.03,.03);x+=Math.cos(a)*l/n;y+=Math.sin(a)*l/n;p.push([x,y])}return p};
function snowOn(c,p,s,k){for(let i=1;i<p.length-1;i++){if(rnd()>k)continue;const[x,y]=p[i],[u,v]=p[i+1],n=9;for(const[dy,col,q]of[[.10,'rgba(92,118,170,.55)',1.1],[-.08,'rgba(196,213,240,.75)',1],[-.24,'rgba(250,252,255,.9)',.7]]){c.fillStyle=col;for(let j=0;j<n;j++){const t=j/n+R_(-.1,.1),e=Math.sin(Math.PI*Math.min(1,Math.max(0,t)));const R=s*(.045+.13*e*R_(.5,1.1))*q;c.beginPath();c.ellipse(x+(u-x)*t*1.5,y+(v-y)*t*1.5-s*.05+dy*s*e*.55+R_(-.05,.05)*s,R*1.25,R*.8,R_(-.5,.5),0,7);c.fill()}}}}
function bough(c,x,y,a,l,s,o={}){c.lineCap='round';const p=twig(x,y,a,l,18,o.droop??.012),side=[];for(let i=2;i<17;i++){const t=i/18,sd=i%2?1:-1;const[x0,y0]=p[i],[x1,y1]=p[i+1];const b=Math.atan2(y1-y0,x1-x0)+sd*R_(.55,.85);side.push(twig(x0,y0,b,l*.40*(1-t*.78)*R_(.8,1.1),7,.02))}
 for(const q of side){c.strokeStyle='#24150E';c.lineWidth=s*.09;c.beginPath();q.forEach(([a,b],i)=>i?c.lineTo(a,b):c.moveTo(a,b));c.stroke();needles(c,q,s*.92,o.dens)}c.strokeStyle='#2E1B11';c.lineWidth=s*.17;c.beginPath();p.forEach(([a,b],i)=>i?c.lineTo(a,b):c.moveTo(a,b));c.stroke();needles(c,p,s,o.dens);
 if(o.snow){for(const q of side)snowOn(c,q,s,o.snow*.8);snowOn(c,p,s*1.1,o.snow)}return p}
const bulb=(c,x,y,r,col)=>{lighter(c,()=>{glow(c,x,y,r*9,col,.34);glow(c,x,y,r*3.2,col,1)});c.fillStyle='#FFFDF2';c.beginPath();c.arc(x,y,r*.62,0,7);c.fill()};
const HUES=['255,190,96','255,190,96','255,74,58','72,226,128','92,152,255','255,206,120'];
/** ball hung by its thread; (x,y): where the thread is tied */
function hang(c,k,x,y,thread,r,a=0){c.save();c.translate(x,y);c.rotate(a);c.strokeStyle='rgba(236,206,140,.9)';c.lineWidth=Math.max(1,r*.035);c.beginPath();c.moveTo(0,0);c.lineTo(0,thread);c.stroke();const g=c.createLinearGradient(-r*.2,0,r*.2,0);g.addColorStop(0,'#6B4612');g.addColorStop(.35,'#FFE7A6');g.addColorStop(.6,'#D79F3E');g.addColorStop(1,'#5A390C');c.strokeStyle=g;c.lineWidth=r*.06;c.beginPath();c.arc(0,thread+r*.02,r*.1,0,7);c.stroke();put3(c,BALL,k,0,thread+r*1.24,r);c.fillStyle=g;c.beginPath();c.roundRect(-r*.18,thread+r*.09,r*.36,r*.22,r*.04);c.fill();c.restore()}
const goldStar=(c,x,y,r)=>{lighter(c,()=>{glow(c,x,y,r*7,'255,196,96',.55);glow(c,x,y,r*2.6,'255,226,160',.8)});for(let i=0;i<10;i++){const p=j=>{const a=-Math.PI/2+j*Math.PI/5,q=j%2?r*.42:r;return[x+Math.cos(a)*q,y+Math.sin(a)*q]};c.fillStyle=i%2?'#C98A24':'#FFF0B8';c.beginPath();c.moveTo(x,y);c.lineTo(...p(i));c.lineTo(...p(i+1));c.closePath();c.fill()}};
function fir(c,x,y0,h){const w=t=>h*.36*Math.pow(t,.88)+h*.012;const T0=26;c.fillStyle='#160D09';c.fillRect(x-h*.02,y0-h*.1,h*.04,h*.12);
 for(let i=T0;i>=0;i--){const t=(i+.4)/T0,y=y0-h*(1-t*.92)+0,n=9;for(const[j]of Array.from({length:n},(_,j)=>[j]).sort((a,b)=>Math.abs(b[0]-(n-1)/2)-Math.abs(a[0]-(n-1)/2))){const q=(j/(n-1))*2-1+R_(-.06,.06);const l=w(t)*Math.max(.42,Math.abs(q)**.6)*R_(.88,1.1);const a=Math.PI/2-q*1.42+R_(-.05,.05);bough(c,x+q*w(t)*.10,y-l*.16*(1-Math.abs(q)),a,l*(1-.45*(1-Math.abs(q))),h*.021,{droop:.002,dens:.62,snow:.16})}}
 // garland wound round the tree, then the balls
 for(let k=0;k<230;k++){const s=k/230,t=.05+.93*Math.pow(s,.72),a=s*Math.PI*2*7.5;if(Math.cos(a)<-.12)continue;bulb(c,x+Math.sin(a)*w(t)*.93,y0-h*(1-t*.92)+Math.cos(a)*w(t)*.13+h*.02,h*.0058,HUES[k%HUES.length])}
 for(let k=0;k<44;k++){const t=.12+.86*Math.sqrt((k+.5)/44),a=k*2.399;const q=Math.sin(a);if(Math.cos(a)<-.5&&Math.abs(q)<.6)continue;hang(c,[0,1,0,3,1][k%5],x+q*w(t)*.84,y0-h*(1-t*.92)+w(t)*.05,h*.004,h*.0165)}
 goldStar(c,x,y0-h*1.015,h*.042)}

// ---------- Halloween ----------
function crooked(c,x,y,a,l,w,dep=0){const S=16;c.strokeStyle='#050306';c.lineCap='round';let b=a;for(let i=0;i<S;i++){b+=(a-b)*.10+R_(-.20,.20);const k=1-i/S*.80,nx=x+Math.cos(b)*l/S,ny=y+Math.sin(b)*l/S;c.lineWidth=Math.max(.7,w*k);c.beginPath();c.moveTo(x,y);c.lineTo(nx,ny);c.stroke();x=nx;y=ny;if(dep<4&&i>(dep?3:5)&&rnd()<[.62,.30,.20,.12][dep])crooked(c,x,y,b+(rnd()<.5?-1:1)*R_(.35,.95),l*R_(.42,.66),w*k*.58,dep+1)}}
function manor(c,x,y,s){c.save();c.translate(x,y);c.scale(s,s);const f='#07050B',p=(...a)=>{c.fillStyle=f;c.beginPath();a.forEach(([q,w],i)=>i?c.lineTo(q,w):c.moveTo(q,w));c.closePath();c.fill()};
 p([-46,4],[-46,-30],[46,-30],[46,4]);p([-52,-29],[-38,-50],[36,-50],[51,-29]);p([-16,-30],[0,-66],[16,-30]);p([-9,-30],[-9,-46],[9,-46],[9,-30]);
 p([-62,4],[-62,-52],[-40,-52],[-40,4]);p([-66,-51],[-51,-96],[-36,-51]);p([-52,-94],[-51,-108],[-50,-94]);p([34,4],[34,-64],[52,-64],[52,4]);p([30,-63],[43,-104],[56,-63]);p([42.2,-102],[43,-116],[43.8,-102]);p([20,-44],[20,-68],[27,-68],[27,-44]);p([-32,-44],[-32,-63],[-26,-63],[-26,-44]);p([52,4],[52,-20],[74,-20],[74,4]);p([49,-19],[63,-36],[78,-19]);p([-86,4],[-86,-16],[-62,-16],[-62,4]);p([-90,-15],[-75,-30],[-60,-15]);
 const w=(a,b,g=5,h=9)=>{c.fillStyle='#FFB347';c.beginPath();c.moveTo(a-g/2,b);c.lineTo(a-g/2,b-h+g/2);c.arc(a,b-h+g/2,g/2,Math.PI,0);c.lineTo(a+g/2,b);c.closePath();c.fill();c.strokeStyle=f;c.lineWidth=.8;c.beginPath();c.moveTo(a,b);c.lineTo(a,b-h);c.moveTo(a-g/2,b-h*.45);c.lineTo(a+g/2,b-h*.45);c.stroke()};const L=[[-51,-34],[-51,-12],[-28,-14],[-12,-14],[12,-14],[25,-14],[0,-38],[43,-46],[43,-22],[62,-6]];for(const[a,b]of L)w(a,b);c.fillStyle='#FFC266';c.fillRect(-4,-13,8,17);c.restore();lighter(c,()=>{for(const[a,b]of[...L,[0,-2]])glow(c,x+a*s,y+(b-4)*s,15*s,'255,140,40',.42)})}
const BATS=(c,l)=>{for(const[x,y,s,a,f]of l)bat(c,X(x),Y(y),s,a,f)};


// ---------- Easter ----------
const blade=(c,x,y,l,b,w,c0,c1)=>{const g=c.createLinearGradient(x,y,x+b,y-l);g.addColorStop(0,c0);g.addColorStop(1,c1);c.fillStyle=g;c.beginPath();c.moveTo(x-w/2,y);c.quadraticCurveTo(x-w*.4+b*.25,y-l*.6,x+b,y-l);c.quadraticCurveTo(x+w*.6+b*.25,y-l*.55,x+w/2,y);c.fill()};
function daisy(c,x,y,r,k=.55,a=0){c.save();c.translate(x,y);c.rotate(a);c.scale(1,k);for(let p=0;p<2;p++)for(let i=0;i<17;i++){c.save();c.rotate(i*6.283/17+p*.18+R_(-.05,.05));const g=c.createLinearGradient(0,0,r,0);g.addColorStop(.15,p?'#D9DEE6':'#AEB9C8');g.addColorStop(.6,p?'#FFFFFF':'#DCE3EC');g.addColorStop(1,p?'#FFF7F2':'#E6EAF0');c.fillStyle=g;c.beginPath();c.ellipse(r*.60,0,r*.42*R_(.9,1.08),r*.105,0,0,7);c.fill();c.restore()}c.scale(1,1/k*.8);const g=c.createRadialGradient(-r*.08,-r*.12,0,0,0,r*.3);g.addColorStop(0,'#FFE76A');g.addColorStop(.7,'#F0AE1C');g.addColorStop(1,'#A96A08');c.fillStyle=g;c.beginPath();c.arc(0,-r*.05,r*.27,0,7);c.fill();for(let i=0;i<26;i++){c.fillStyle=pick(['rgba(255,244,150,.8)','rgba(150,86,6,.55)']);c.beginPath();c.arc(R_(-.2,.2)*r,R_(-.25,.15)*r,r*.028,0,7);c.fill()}c.restore()}
const STRAW=['#5A3A18','#7E5524','#A87A36','#CDA257','#E6C681','#8E6630'];
/** straws of a nest: half ring behind the eggs (front=0) or before them */
function nest(c,x,y,rx,ry,front){c.save();c.lineCap='round';for(let i=0;i<1500;i++){const k=i/1500,a=front?R_(-.12,Math.PI+.12):R_(Math.PI-.1,2*Math.PI+.1);const q=R_(.80,1.12),h=R_(-1,1)*ry*(front?.62:.45);const px=x+Math.cos(a)*rx*q,py=y+Math.sin(a)*ry*q+h*.55+(front?ry*.42:0);const l=R_(26,80),t=Math.atan2(Math.cos(a)*ry,-Math.sin(a)*rx)+R_(-.38,.38);const col=STRAW[Math.min(5,Math.max(0,(k*3+R_(0,2.6))|0))];c.strokeStyle=k<.35?mixc(col,'#1E1206',.6):col;c.lineWidth=R_(1.4,3.6);c.beginPath();c.moveTo(px-Math.cos(t)*l/2,py-Math.sin(t)*l/2);c.quadraticCurveTo(px+R_(-6,6),py+R_(-7,5),px+Math.cos(t)*l/2,py+Math.sin(t)*l/2);c.stroke()}c.restore()}
const RABBIT=(()=>{const p=new Path2D(),e=(...a)=>{const q=new Path2D();q.ellipse(...a,0,7);p.addPath(q)};e(-17,-21,21,20,-.2);e(-6,-33,17,21,-.62);e(6,-31,12,20,-.25);e(10,-50,10,12,.35);e(17,-61,12.5,10,.22);e(25,-57.500,6.500,5.500,.2);e(5,-86,4.300,18.500,-.28);e(13,-87,4.300,18.500,.02);e(13,-12,4.200,13,-.06);e(7,-11,4.200,12,.05);e(15,-1.800,6,2.600,0);e(-8,-2.500,15,4,0);return p})();
function rabbit(c,x,y,s,f=1){c.save();c.translate(x,y);c.scale(s*f,s);c.fillStyle='#F2E6D2';c.beginPath();c.ellipse(-37,-13,7,6.500,0,0,7);c.fill();c.save();c.translate(-1.3*f,-1.4);c.fillStyle='#FFE9B8';c.fill(RABBIT);c.restore();c.fillStyle='#6B4E33';c.fill(RABBIT);c.save();c.clip(RABBIT);
 const v=(a,b,q,w,col,al)=>shade(c,a,b,q,w,col,al);v(-20,-31,24,18,'188,150,106',.9);v(-4,-46,20,16,'176,138,96',.8);v(15,-66,14,9,'200,164,120',.9);v(9,-22,9,22,'216,192,160',.75);v(-14,-4,30,8,'34,22,12',.75);v(-1,-20,7,18,'44,30,18',.55);v(18,-50,9,5,'48,32,20',.6);v(26,-54,6,4,'236,220,196',.8);
 c.lineCap='round';for(let i=0;i<2600;i++){const a=R_(-42,40),b=R_(-106,2);c.strokeStyle=pick(['rgba(226,192,146,.30)','rgba(46,30,16,.32)','rgba(150,112,72,.35)']);c.lineWidth=.45;c.beginPath();c.moveTo(a,b);c.lineTo(a-R_(1,3.5),b+R_(1.500,4));c.stroke()}
 c.fillStyle='rgba(222,150,130,.75)';c.beginPath();c.ellipse(13.500,-86,2,14,.02,0,7);c.fill();c.restore();c.fillStyle='#140B06';c.beginPath();c.ellipse(19,-63,2.300,2.500,0,0,7);c.fill();c.fillStyle='#fff';c.beginPath();c.arc(19.700,-64,.75,0,7);c.fill();c.fillStyle='#8E4B40';c.beginPath();c.ellipse(30.600,-59,1.500,1.100,.3,0,7);c.fill();c.strokeStyle='rgba(255,250,240,.6)';c.lineWidth=.3;for(let i=0;i<5;i++){c.beginPath();c.moveTo(27,-56.500);c.quadraticCurveTo(33,-57+i*1.200,39,-60+i*2.600);c.stroke()}c.restore()}
