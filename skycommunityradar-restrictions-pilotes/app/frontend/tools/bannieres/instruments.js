// The artificial horizon as an object: five real instruments in their panel, glass, bezels, screws and needles, lit by the evening that
// comes through the windshield. The plane of the panel is z=0 and is seen without distortion; what is behind or in front shifts.
/** like gl(), with pictures: {name: canvas} */
const glT=(src,tex,w=2*W,h=2*H)=>{const cv=document.createElement('canvas');cv.width=w;cv.height=h;const g=cv.getContext('webgl2',{preserveDrawingBuffer:true}),sh=(t,x)=>{const a=g.createShader(t);g.shaderSource(a,x);g.compileShader(a);if(!g.getShaderParameter(a,g.COMPILE_STATUS))throw g.getShaderInfoLog(a);return a},p=g.createProgram();
 g.attachShader(p,sh(g.VERTEX_SHADER,'#version 300 es\nvoid main(){vec2 v=vec2(gl_VertexID%2*4-1,gl_VertexID/2*4-1);gl_Position=vec4(v,0,1);}'));g.attachShader(p,sh(g.FRAGMENT_SHADER,LIB+Object.keys(tex).map(k=>`uniform sampler2D ${k};`).join('')+src));g.linkProgram(p);g.useProgram(p);
 const an=g.getExtension('EXT_texture_filter_anisotropic');Object.entries(tex).forEach(([k,c],i)=>{g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,g.createTexture());g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL,true);g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,c);g.generateMipmap(g.TEXTURE_2D);for(const[a,b]of[[g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR],[g.TEXTURE_MAG_FILTER,g.LINEAR],[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D,a,b);if(an)g.texParameterf(g.TEXTURE_2D,an.TEXTURE_MAX_ANISOTROPY_EXT,8);g.uniform1i(g.getUniformLocation(p,k),i)});
 g.uniform2f(g.getUniformLocation(p,'R'),w,h);g.viewport(0,0,w,h);g.enable(g.SCISSOR_TEST);for(let y=0;y<h;y+=40){g.scissor(0,y,w,40);g.drawArrays(g.TRIANGLES,0,3);g.finish()}return cv};
const board=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'),w,h);return c};
// ---------- the faces, printed ----------
const FACES=()=>board(5000,1000,c=>{const D=Math.PI/180,FT='"Helvetica Neue",Arial,sans-serif',R0=470;
 const at=(i,f)=>{c.save();c.translate(i*1000+500,500);f();c.restore()};
 const tick=(a,r0,r1,w,col='#fff')=>{c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(Math.sin(a)*r0,-Math.cos(a)*r0);c.lineTo(Math.sin(a)*r1,-Math.cos(a)*r1);c.stroke()};
 const txt=(t,x,y,s,w=600,col='#fff')=>{c.font=`${w} ${s}px ${FT}`;c.textAlign='center';c.textBaseline='middle';c.fillStyle=col;c.fillText(t,x,y)};const num=(t,a,r,s)=>txt(t,Math.sin(a)*r,-Math.cos(a)*r+s*.04,s);
 const arc=(a,b,r,w,col)=>{c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.arc(0,0,r,a-Math.PI/2,b-Math.PI/2);c.stroke()};
 // vertical speed
 at(0,()=>{for(const s of[-1,1])for(let v=0;v<=20;v++){const a=-Math.PI/2+s*v*8.2*D;tick(a,v%5?430:405,R0,v%5?5:9)}num('0',-Math.PI/2,345,84);for(const s of[-1,1])[5,10,15].forEach(v=>num(String(v),-Math.PI/2+s*v*8.2*D,335,74));num('20',Math.PI/2,325,74);txt('VERTICAL SPEED',30,-128,40);txt('UP',-150,-96,38);txt('DN',-150,100,38);txt('100 FT PER MIN',30,132,34,500)});
 // airspeed
 const AS=v=>(v-60)*.93*D+.35;at(1,()=>{arc(AS(110),AS(260),448,26,'#29a35a');arc(AS(260),AS(330),448,26,'#d9a520');arc(AS(90),AS(185),420,12,'#f2f2f2');for(let v=60;v<=400;v+=10)tick(AS(v),v%20?430:398,R0,v%20?5:9);for(let v=60;v<=400;v+=40)num(String(v),AS(v),326,66);tick(AS(332),385,R0+4,14,'#e0392c');txt('AIRSPEED',0,-150,42);txt('KNOTS',0,146,42)});
 // the ring round the ball: bank angles
 at(2,()=>{for(const a of[-60,-45,-30,-20,-10,10,20,30,45,60])tick(a*D,a%30?424:404,R0,a%30?8:13);for(const a of[-90,90])tick(a*D,400,R0,13);c.fillStyle='#fff';c.beginPath();c.moveTo(0,-400);c.lineTo(-30,-462);c.lineTo(30,-462);c.fill()});
 // altitude
 at(3,()=>{for(let v=0;v<50;v++){const a=v*7.2*D;tick(a,v%5?432:400,R0,v%5?5:10)}for(let v=0;v<10;v++)num(String(v),v*36*D,336,92);txt('ALT',0,-172,48);txt('100 FT',-128,-52,30,500);c.fillStyle='#050506';c.fillRect(150,-44,156,88);c.strokeStyle='#777';c.lineWidth=5;c.strokeRect(150,-44,156,88);txt('1013',228,3,58)});
 // heading: the rose turned to 285
 at(4,()=>{c.save();c.rotate(-285*D);for(let v=0;v<360;v+=5){tick(v*D,v%10?438:414,R0,v%10?5:8);if(v%30===0){c.save();c.rotate(v*D);txt(v%90?String(v/10):'NESW'[v/90],0,-356,v%90?70:88,700);c.restore()}}c.restore();c.fillStyle='#ff9a3c';c.beginPath();c.moveTo(0,-466);c.lineTo(-22,-500);c.lineTo(22,-500);c.fill();
  c.strokeStyle='#ff9a3c';c.lineWidth=13;c.lineJoin='round';c.lineCap='round';c.stroke(new Path2D('M0-215C16-200 20-170 20-130L20-60L190 40L190 72L20 28L16 128L70 172L70 196L0 178L-70 196L-70 172L-16 128L-20 28L-190 72L-190 40L-20-60L-20-130C-20-170-16-200 0-215Z'))})});
// the skin of the ball: sky, earth, the ladder. 20 px per degree
const BALLSKIN=()=>board(2000,2000,(c,w,h)=>{const m=1000,K=15,FT='"Helvetica Neue",Arial,sans-serif';let g=c.createLinearGradient(0,m-800,0,m);g.addColorStop(0,'#0d3f86');g.addColorStop(.55,'#2a78c8');g.addColorStop(1,'#6fb1e6');c.fillStyle=g;c.fillRect(0,0,w,m);g=c.createLinearGradient(0,m,0,m+800);g.addColorStop(0,'#9a6230');g.addColorStop(.4,'#6b4019');g.addColorStop(1,'#2c190a');c.fillStyle=g;c.fillRect(0,m,w,m);
 c.strokeStyle='rgba(255,255,255,.42)';c.lineWidth=5;for(const x of[-620,-390,-190,190,390,620]){c.beginPath();c.moveTo(m+x*.35,m+6);c.lineTo(m+x*2.1,m+900);c.stroke()} // ground lines that run to the horizon
 c.fillStyle='#fff';c.fillRect(0,m-6,w,12);for(let d=-40;d<=40;d+=5){if(!d)continue;const l=d%10?92:200,y=m-d*K;c.fillRect(m-l,y-4.5,2*l,9);if(d%10===0)for(const s of[-1,1]){c.font=`700 62px ${FT}`;c.textAlign='center';c.textBaseline='middle';c.fillText(String(Math.abs(d)),m+s*(l+58),y+3)}}});
SH.fond_horizon='void main(){o=vec4(0,0,0,1);}';
const PANEL=`
const vec3 CAM=vec3(.42,.34,2.55);const float DX=.955,PITCH=-.085,ROLL=-.135;const float PI=3.14159265;
float id(float x){return clamp(floor(x/DX+.5),-3.,3.);}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float rbox(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float rb3(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float asi(float v){return (v-60.)*.93*PI/180.+.35;}
// a hand: from the back of the hub to its point, clockwise from the top
float hand(vec3 q,float a,float l,float w,float z,float tail){vec2 p=rot(-a)*q.xy;float t=clamp((p.y+tail)/(l+tail),0.,1.);float ww=w*(p.y>l*.78?max(0.,(l-p.y)/(l*.22)):1.)*(p.y<0.?1.25:1.);vec2 k=abs(vec2(p.x,p.y-(l-tail)*.5))-vec2(ww,(l+tail)*.5);float d2=length(max(k,0.))+min(max(k.x,k.y),0.);vec2 e=vec2(d2,abs(q.z-z)-.0035);return (length(max(e,0.))+min(max(e.x,e.y),0.))*.8;}
// materials: 1 panel, 2 bezel, 3 face, 4 white hand, 5 screw, 6 ball, 7 knob, 8 aircraft symbol, 9 inner wall, 10 hub
vec2 map(vec3 p){vec2 m=vec2(1e3,0.);
 #define ADD(D,M) {float d_=D;if(d_<m.x)m=vec2(d_,M);}
 float i=id(p.x);vec3 q=vec3(p.x-i*DX,p.y,p.z);float l=length(q.xy);bool real=abs(i)<2.5;
 ADD(max(p.z,.392-l),1.)
 // a plate behind each instrument, its bezel, its well
 {vec2 e=vec2(l-.412,q.z-.012);float d=length(max(abs(e)-vec2(.022,.016)+.012,0.))-.012+min(max(abs(e.x)-.022+.012,abs(e.y)-.016+.012),0.);ADD(d,2.)}
 ADD(max(rbox(q.xy,vec2(.455),.17),abs(q.z-.004)-.007)>0.?max(max(rbox(q.xy,vec2(.455),.17),abs(q.z-.004)-.007),.392-l):max(max(rbox(q.xy,vec2(.455),.17),abs(q.z-.004)-.007),.392-l),2.)
 ADD(max(l-.42,max(.386-l,q.z)),9.)
 vec2 s=abs(q.xy)-.372;float sl=length(s);{float d=max(sl-.026,abs(q.z-.014)-.010);vec2 k=rot(.6+i*1.7+step(0.,q.x)*1.1+step(0.,q.y)*2.3)*s;d=max(d,-max(max(abs(k.x)-.0045,abs(k.y)-.03),.016-q.z));ADD(d,5.)}
 if(i==0.){ADD(max(q.z+.082,.328-l),3.) vec3 b=q-vec3(0.,0.,-.470);ADD(length(b)-.430,6.)
  float a=min(rb3(vec3(abs(q.x)-.165,q.y,q.z+.030),vec3(.075,.0095,.005),.003),rb3(vec3(abs(q.x)-.093,q.y+.018,q.z+.030),vec3(.0085,.027,.005),.003));a=min(a,length(q-vec3(0.,0.,-.030))-.013);ADD(a,8.)
  ADD(max(length(q.xy-vec2(0.,-.372))-.030-.0018*sin(atan(q.y+.372,q.x)*22.),abs(q.z-.055)-.028)-.004,7.)}
 else{ADD(q.z+.085,3.)
  if(i==-2.)ADD(hand(q,-PI*.5+1.0,.305,.0135,-.052,.09),4.)
  if(i==-1.)ADD(hand(q,asi(243.),.315,.0135,-.052,.09),4.)
  if(i==1.){ADD(hand(q,PI,.325,.0105,-.040,.09),4.) ADD(hand(q,4.084,.215,.019,-.052,.05),4.) ADD(hand(q,.408,.120,.026,-.062,.03),4.)}
  if(abs(i)<1.5||i==-2.)ADD(max(l-.030,abs(q.z+.046)-.020)-.003,10.)
  if(i==1.||i==2.){vec2 k=q.xy-vec2(-.372,-.372);float a=atan(k.y,k.x);ADD(max(length(k)-.060-.0022*sin(a*26.),abs(q.z-.052)-.040)*.8-.005,7.)}}
 return m;}
vec3 nor(vec3 p){vec2 e=vec2(.0007,0.);return normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x,map(p+e.yxy).x-map(p-e.yxy).x,map(p+e.yyx).x-map(p-e.yyx).x));}
float shade_(vec3 p,vec3 l,float k){float r=1.,t=.006;for(int i=0;i<34;i++){float d=map(p+l*t).x;r=min(r,k*d/t);t+=clamp(d,.004,.05);if(r<.01||t>.9)break;}return clamp(r,0.,1.);}
float ao(vec3 p,vec3 n){float a=0.,s=1.;for(int i=1;i<6;i++){float h=.012*float(i*i)*.5;a+=(h-map(p+n*h).x)*s;s*=.62;}return clamp(1.-7.*a,0.,1.);}
// what the glass and the metal see: the dark flight deck, the windshield with its posts, the sunset in it
vec3 room(vec3 d){vec3 c=vec3(.0045,.005,.008);float y=d.y/max(d.z,.05),x=d.x/max(d.z,.05);float w=smoothstep(.10,.16,y)*smoothstep(.92,.80,y);float px=abs(fract(x*.62+.21)-.5);w*=smoothstep(.030,.055,.5-px);vec3 s=mix(vec3(1.30,.50,.18),vec3(.12,.16,.34),smoothstep(.12,.72,y));s+=vec3(1.2,.55,.2)*exp(-pow((x-.9)*1.1,2.)-pow((y-.2)*4.,2.))*1.4;return c+s*w;}
void main(){vec3 acc=vec3(0.);
 {vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec3 ro=CAM,rd=normalize(vec3(u,0.)-CAM);float t=(.13-ro.z)/rd.z;vec2 h=vec2(1.,0.);for(int i=0;i<150;i++){h=map(ro+rd*t);if(h.x<.00025)break;t+=h.x*.85;}
 vec3 p=ro+rd*t,n=nor(p),c=vec3(0.);float i=id(p.x);vec3 q=vec3(p.x-i*DX,p.y,p.z);float l=length(q.xy),m=h.y;
 vec3 L=normalize(vec3(.62,.72,.62)),L2=normalize(vec3(-.55,.50,.75));
 if(m<1.5){float g=fbm(p.xy*62.);n=normalize(n+vec3(n_(p.xy),0.)*.0+vec3(fbm(p.xy*90.+3.)-.5,fbm(p.xy*90.+9.)-.5,0.)*.24);}
 float sh=shade_(p+n*.0015,L,9.),A=ao(p,n);vec3 warm=vec3(1.25,.76,.47),cool=vec3(.13,.18,.31);
 vec3 E=warm*max(dot(n,L),0.)*sh+cool*(.35+.65*max(dot(n,L2),0.))*A;vec3 rf=reflect(rd,n);float fr=pow(1.-max(dot(-rd,n),0.),5.);
 // the lamp hidden under the top of each bezel
 float in_=smoothstep(.0,-.03,p.z)*smoothstep(.42,.38,l);vec3 lamp=vec3(1.,.80,.56)*in_*(.10+.42*smoothstep(-.30,.42,q.y))*A;
 if(m<1.5)c=vec3(.040,.043,.050)*(E+lamp*.0)+room(rf)*(.010+.10*fr);
 else if(m<2.5){c=vec3(.020,.021,.024)*E+room(rf)*(.035+.5*fr)*A;c+=warm*pow(max(dot(rf,L),0.),40.)*.20*sh;}
 else if(m<3.5){vec2 uv=vec2((i+2.)*.2+.1+q.x/.770*.2,.5+q.y/.770);vec4 k=abs(i)<2.5?textureLod(FACE,uv,max(0.,log2(fwidth(u.x)*1000./.77))):vec4(0.);c=vec3(.0105,.0110,.0130)*(E+lamp*2.2);c+=k.rgb*k.rgb*k.a*((E*.30+lamp*1.25)+vec3(.30,.27,.22)*.55);}
 else if(m<4.5){c=vec3(.80,.79,.76)*(E*.42+lamp*1.3+vec3(.050));vec2 w=q.xy;if(length(w)<.075)c*=.10;}
 else if(m<5.5)c=vec3(.10,.10,.11)*E*.9+room(rf)*.32*A+warm*pow(max(dot(rf,L),0.),30.)*.35*sh;
 else if(m<6.5){vec3 b=(q-vec3(0.,0.,-.470))/.430;b.xy=rot(ROLL)*b.xy;b.yz=mat2(cos(PITCH),sin(PITCH),-sin(PITCH),cos(PITCH))*b.yz;vec2 g=vec2(atan(b.x,b.z),asin(clamp(b.y,-1.,1.)))*180./PI;vec2 uv=.5+g*vec2(11.,11.)/1000.;vec3 k=texture(BALL,uv).rgb;k*=k;c=k*(E*.62+lamp*2.0+vec3(.10));c+=warm*pow(max(dot(rf,L),0.),60.)*.30*sh+warm*pow(max(dot(rf,L),0.),8.)*.03;
  // the bank pointer, at the top of the ball
  vec2 w=rot(ROLL)*q.xy;float tr=max(.262-w.y,(w.y-.262)+abs(w.x)*1.7-.034);c=mix(c,vec3(1.,.40,.06)*(E*.5+lamp*1.6+vec3(.10)),smoothstep(.0012,-.0012,tr));}
 else if(m<7.5){c=vec3(.022,.022,.025)*E+room(rf)*(.04+.4*fr)*A+warm*pow(max(dot(rf,L),0.),24.)*.16*sh;if(q.z>.075)c+=vec3(.012);}
 else if(m<8.5)c=vec3(1.,.36,.045)*(E*.55+lamp*1.7+vec3(.10));
 else if(m<9.5)c=vec3(.012)*(E+lamp*3.);
 else c=vec3(.018)*(E+lamp*2.)+room(rf)*.10;
 // the glass in front of the wells
 {float tg=(-.002-ro.z)/rd.z;vec3 g=ro+rd*tg;float gi=id(g.x);vec2 e=vec2(g.x-gi*DX,g.y);if(length(e)<.390&&t>tg-.0005&&m!=7.){vec3 gn=normalize(vec3(e*.16,1.));vec3 r=reflect(rd,gn);float f=.045+.95*pow(1.-max(dot(-rd,gn),0.),5.);c=c*.95+room(r)*f*1.15;c+=vec3(.9,.6,.4)*pow(fbm(g.xy*vec2(210.,34.)+4.),9.)*.10*smoothstep(-.2,.3,e.y);}}
 float v=smoothstep(2.75,.55,abs(u.x-.12));c*=mix(.10,1.,v)*mix(.72,1.,smoothstep(-.52,-.1,u.y));acc=c;fin(acc*1.45,u);}}`.replace('vec3(n_(p.xy),0.)*.0+','');
let DIALS;OVER.fond_horizon=c=>{DIALS??={FACE:FACES(),BALL:BALLSKIN()};c.imageSmoothingQuality='high';c.drawImage(glT(PANEL,DIALS),0,0,W,H)};
