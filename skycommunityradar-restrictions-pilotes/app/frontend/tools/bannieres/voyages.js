// More collections. Real relief: the ground is a height computed point by point, crossed by a ray for each pixel.
const RELIEF=`
vec3 nd(vec2 p){vec2 i=floor(p),f=fract(p);vec2 w=f*f*f*(f*(f*6.-15.)+10.),dw=30.*f*f*(f*(f-2.)+1.);float a=h1(i),b=h1(i+vec2(1,0)),c=h1(i+vec2(0,1)),d=h1(i+vec2(1,1));return vec3(a+(b-a)*w.x+(c-a)*w.y+(a-b-c+d)*w.x*w.y,dw*(vec2(b-a,c-a)+(a-b-c+d)*w.yx));}
float relief(vec2 p,int oct){float a=0.,b=1.;vec2 d=vec2(0);for(int i=0;i<oct;i++){vec3 q=nd(p);d+=q.yz;a+=b*q.x/(1.+dot(d,d));b*=.5;p=mat2(.8,-.6,.6,.8)*p*2.;}return a;}
`;
// drawn twice as large then reduced: clean edges
FINE.push('fond_desert');
Object.assign(SH,{
fond_brume:FOREST+`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec2 sun=vec2(.55,.20);float ds=length((u-sun)*vec2(.55,1.));
 vec3 c=mix(vec3(.40,.41,.38),vec3(.13,.21,.27),smoothstep(-.05,.5,u.y));c+=vec3(.95,.74,.48)*exp(-ds*3.6)*.55+vec3(1.3,1.1,.8)*smoothstep(.052,.046,length(u-sun))*.75;c+=vec3(.12,.11,.09)*fbm(vec2(u.x*1.2,u.y*7.))*smoothstep(.0,.25,u.y);
 for(int k=0;k<7;k++){float t=float(k)/6.;float y0=mix(.085,-.52,pow(t,1.15)),h=mix(.04,.40,pow(t,1.5));vec3 m=forest(u,y0,mix(.09,.05,t),mix(1.3,.6,t),float(k)*6.1+4.,mix(.018,.125,pow(t,1.4)),h);
  vec3 a=mix(vec3(.24,.29,.29),vec3(.0045,.012,.012),pow(t,.55));a*=.6+.8*fbm(u*mix(70.,30.,t)+m.z*20.);a+=vec3(.35,.24,.12)*m.y*exp(-abs(u.x-sun.x)*1.6)*(1.-t)*.5;
  vec3 fog=mix(vec3(.43,.42,.37),vec3(.15,.20,.21),t)*(.75+.65*exp(-abs(u.x-sun.x)*1.1));float fg=smoothstep(y0+h*.75,y0-.07,u.y)*(.97-.45*t)*(.55+.75*fbm(vec2(u.x*1.5+float(k)*4.,u.y*4.)));c=mix(c,mix(a,fog,clamp(fg,0.,1.)),m.x);}
 fin(c*.95,u);}`,
fond_desert:RELIEF+`float dune(vec2 p){p.x+=.55*sin(p.y*.55+1.3)+.22*sin(p.y*1.3);float a=p.x*.62+.25*n(p*.5);float f=fract(a),i=floor(a);float pk=.68;float s=f<pk?pow(f/pk,1.35):pow((1.-f)/(1.-pk),.92);float hh=mix(.35,1.,n(vec2(i*3.7,p.y*.32)));return s*hh*.62+.16*n(p*.45+9.);}
 float hgt(vec2 p){return dune(p)+.35*dune(p*mat2(.9,.43,-.43,.9)*1.9+5.)*.42;}
 void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec3 sd=normalize(vec3(.74,.098,.70));vec3 ro=vec3(3.1,1.62,-1.);vec3 rd=normalize(vec3(u.x*.95,u.y-.10,1.45));
  float sg=max(0.,dot(rd,sd));vec3 sky=mix(vec3(.80,.34,.15),vec3(.060,.110,.265),smoothstep(-.02,.30,rd.y));sky+=vec3(1.,.55,.22)*pow(sg,9.)*.6+vec3(2.6,1.9,1.1)*smoothstep(.036,.031,length(u-vec2(1.613,.303)))+vec3(1.,.7,.4)*pow(sg,160.)*.9;
  sky+=vec3(.55,.30,.18)*smoothstep(.5,.8,fbm(vec2(u.x*1.2+u.y*2.,u.y*10.)+6.))*.35*smoothstep(.02,.2,u.y);
  vec3 c=sky;float t=.2,hit=0.;for(int i=0;i<420;i++){vec3 p=ro+rd*t;float d=p.y-hgt(p.xz);if(d<.0012*t){hit=1.;break;}t+=max(d*.36,.002*t);if(t>46.||p.y>2.2)break;}
  if(hit>.5){vec3 p=ro+rd*t;float e=.0035*t+.004;vec3 N=normalize(vec3(hgt(p.xz-vec2(e,0))-hgt(p.xz+vec2(e,0)),2.*e,hgt(p.xz-vec2(0,e))-hgt(p.xz+vec2(0,e))));
   float rp=sin((p.x*.9+p.z*.35+.35*n(p.xz*2.2))*95.)*smoothstep(11.,1.5,t);N=normalize(N+vec3(.055,0.,.022)*rp);float sh=1.,s=.03;for(int i=0;i<46;i++){vec3 q=p+sd*s;float d=q.y-hgt(q.xz);sh=min(sh,11.*d/s);if(sh<0.)break;s+=max(d*.5,.03);if(s>7.)break;}sh=clamp(sh,0.,1.);
   float df=max(0.,dot(N,sd));vec3 al=mix(vec3(.62,.30,.12),vec3(.74,.40,.18),n(p.xz*1.7))*(.9+.2*n(p.xz*60.));vec3 a=al*(vec3(3.1,1.62,.72)*df*sh+vec3(.13,.15,.32)*(.55+.45*N.y)+vec3(.24,.11,.045));
   float fg=1.-exp(-pow(t*.034,1.35));c=mix(a,mix(vec3(.56,.25,.135),vec3(1.02,.50,.21),pow(sg,6.)),fg);}
  fin(c*.66,u);}`,
fond_turbine:`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;float r=length(u),a=atan(u.y,u.x);
  // the lip of polished metal around the fan, then the painted cowling
  float R0=.62;vec3 c=vec3(.004,.005,.008);if(r>R0){float k=clamp((r-R0)/.20,0.,1.);float cv=sin(k*3.14159);vec3 N=normalize(vec3(cos(a)*(k*2.-1.),sin(a)*(k*2.-1.),.25+cv));float e=N.y*.5+.5;vec3 met=mix(vec3(.045,.055,.075),vec3(.80,.87,.98),smoothstep(.42,.95,e));met=mix(met,vec3(.95,.62,.34),exp(-pow((e-.44)*20.,2.))*.28);met+=vec3(1.5)*exp(-pow((e-.90)*22.,2.));met*=.93+.09*n(vec2(a*260.,r*3.));c=met;
   if(r>R0+.20){float q=r-R0-.20;vec3 b=mix(vec3(.030,.060,.125),vec3(.004,.008,.022),smoothstep(0.,1.35,q));b*=.45+.95*smoothstep(-.5,.6,u.y/max(r,.2)+.15);b+=vec3(.30,.40,.60)*exp(-pow((u.y-.30-.05*abs(u.x))*9.,2.))*.16;b*=1.-.65*smoothstep(.0022,.0008,abs(q-.34));b*=1.-.5*smoothstep(.0022,.0008,abs(q-.012));float rv=smoothstep(.0042,.0022,length(vec2(q-.030,(fract(a*38.)-.5)/38.*r)));b+=vec3(.10,.13,.18)*rv;c=b;}}
  fin(c,u);}`,
fond_comete:`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec3 c=mix(vec3(.070,.085,.135),vec3(.004,.008,.030),smoothstep(-.22,.42,u.y));c+=vec3(.55,.24,.11)*exp(-max(u.y+.24,0.)*10.)*.62*(.6+.5*exp(-pow(u.x-.9,2.)));
  c+=(pow(stars(u,12.,.0011),vec3(1.7))*5.+pow(stars(u+5.,48.,.013),vec3(1.5))*1.1+pow(stars(u+11.,120.,.05),vec3(1.4))*.35)*smoothstep(-.18,.12,u.y);
  vec2 K=vec2(.86,-.005);float an=2.66;vec2 q=u-K;vec2 d=vec2(cos(an),sin(an));vec2 p=vec2(dot(q,d),dot(q,vec2(-d.y,d.x)));float l=max(p.x,0.);
  // gas: straight, blue, combed by the wind of the sun; dust: wide, curved, cream
  float y1=p.y/(.010+.085*l);float ry=.55+.9*pow(fbm(vec2(y1*3.2+T*.10,l*1.3-T*.35)),1.3)*1.6;float gas=exp(-y1*y1*1.3)*exp(-l*1.05)*ry*smoothstep(-.012,.02,p.x);c+=vec3(.16,.42,1.05)*gas*.62;
  float y2=(p.y-.20*l*l-.055*l)/(.014+.20*l);float st=.62+.75*fbm(vec2(y2*4.+l*1.2,l*2.2-T*.22));float du=exp(-y2*y2*1.5)*exp(-l*1.35)*st*smoothstep(-.012,.03,p.x);c+=vec3(1.05,.82,.56)*du*.78;
  float r=length(q);c+=vec3(.75,.95,1.)*exp(-r*30.)*1.1+vec3(1.4,1.35,1.2)*exp(-r*120.)*3.4+vec3(.10,.22,.34)*exp(-r*8.)*.45;
  for(int k=0;k<4;k++){float t=float(k)/3.;float x=u.x+float(k)*4.1+2.4;float m=mtn(x,mix(-.225,-.43,t),mix(.15,.17,t),mix(1.2,.8,t),float(k)*5.+4.);float in_=m-u.y;vec3 mc=mix(vec3(.040,.043,.068),vec3(.0014,.002,.005),pow(t,.55))+vec3(.09,.055,.05)*(1.-t)*smoothstep(.0,.13,in_)*.5;c=mix(c,mc,smoothstep(-.0015,.0015,in_));}
  fin(c*1.2,u);}`,
});
// ---------- the fan, a square picture that turns ----------
const FAN=`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y*1.27;float r=length(u),a=atan(u.y,u.x);const float NB=22.;vec3 c=vec3(0);float R0=.635;
 if(r<R0){float tw=a+1.05*pow(r/R0,1.25);float s=tw/6.2831853*NB;float f=fract(s),id=floor(s);float w=mix(.94,.80,smoothstep(.15,.62,r));float aa=NB/(6.283*r*R.y)*1.6;float bl=smoothstep(0.,aa,f)*smoothstep(w+aa,w,f);float x=f/w;
  vec3 m=mix(vec3(.030,.036,.050),vec3(.36,.42,.52),pow(x,1.4));m+=vec3(.95,.99,1.05)*exp(-pow((x-.955)*24.,2.))*.85;m+=vec3(.42,.27,.15)*exp(-pow((x-.60)*7.,2.))*.30;m*=.55+.75*smoothstep(.10,.60,r);m*=.92+.12*n(vec2(r*210.,id*7.));m*=1.-.45*smoothstep(.55,.64,r);
  vec3 gap=vec3(.0035,.0045,.0075)+vec3(.03,.035,.05)*step(.5,fract(a/6.2831853*46.))*smoothstep(.15,.5,r);c=mix(gap,m,bl);
  float h=.178;if(r<h){float z=sqrt(1.-r*r/(h*h));vec3 k=mix(vec3(.010,.012,.018),vec3(.075,.088,.115),z);k+=vec3(.15,.18,.23)*exp(-pow((r/h-.42)*5.,2.))*.35;float sp=a+9.5*r/h;float sw=smoothstep(.42,.36,abs(mod(sp,6.2831853)-3.14159)/(.9+.9*r/h))*smoothstep(.86,.80,r/h)*smoothstep(.06,.12,r/h);k=mix(k,vec3(.80,.83,.88)*(.45+.6*z),sw);c=k*(1.-.6*smoothstep(.93,1.,r/h));}}
 c=pow(aces(c*1.25),vec3(1./2.2));o=vec4(c,1.)*smoothstep(R0,R0-.004,r);}`;
Object.assign(OVER,{
 fond_brume(c){},
 fond_desert(c){},
 fond_turbine(c){},
 fond_comete(c){lighter(c,()=>{glow(c,X(-1.02)+31,Y(.20)-1,8,'255,250,240',.9);glow(c,X(-1.02)-27,Y(.20)-9,6,'255,70,60',.9)})},
});
Object.assign(LAYERS,{
 fond_turbine:[{square:760,draw:c=>c.drawImage(gl(FAN,0,760,760),0,0)},c=>{ // the light that stays still while the blades turn
  c.save();c.beginPath();c.arc(X(0),Y(0),.622*H,0,7);c.clip();let g=c.createLinearGradient(X(-.5),Y(.6),X(.45),Y(-.6));g.addColorStop(0,'rgba(215,232,255,.34)');g.addColorStop(.42,'rgba(120,150,200,.03)');g.addColorStop(1,'rgba(0,0,8,.62)');c.fillStyle=g;c.fillRect(0,0,W,H);g=c.createRadialGradient(X(0),Y(0),.44*H,X(0),Y(0),.625*H);g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,'rgba(0,0,4,.80)');c.fillStyle=g;c.fillRect(0,0,W,H);c.restore()}],
 fond_comete:[at('fond_comete',1),at('fond_comete',2),c=>{c.save();c.translate(X(-.55),Y(.28));c.rotate(.42);const g=c.createLinearGradient(-150,0,0,0);g.addColorStop(0,'rgba(190,215,255,0)');g.addColorStop(1,'rgba(255,255,255,1)');c.fillStyle=g;c.beginPath();c.moveTo(-150,0);c.lineTo(0,-1.8);c.lineTo(0,1.8);c.fill();c.restore();lighter(c,()=>glow(c,X(-.55),Y(.28),11,'225,238,255',1))}],
});
