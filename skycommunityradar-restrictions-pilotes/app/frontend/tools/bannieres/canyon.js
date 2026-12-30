// The canyon: a real relief, walked through ray by ray. Three moments (T): the last sun on the red walls, the glow after it, then the
// night and the Milky Way. components/Banner.tsx melts them into one another.
SH.fond_canyon=`
float f4(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
float riv(float z){return 1.5*sin(z*.15+.4)+.6*sin(z*.33+2.);}
float edge(vec2 p){float d=abs(p.x-riv(p.y));return min(d*.62,2.1+.05*d)-.50+smoothstep(.2,3.,d)*4.4*(f4(p*.21+vec2(9.3,2.7))-.47)+.36*(n(p*1.9)-.5)+.20*(abs(n(p*4.3)-.5)*2.-.4)+.10*(abs(n(p*10.7)-.5)*2.-.4)+.045*(n(p*27.)-.5);}
float ter(vec2 p){float k=edge(p);return .80*smoothstep(0.,.15,k)+.24*clamp(k-.1,0.,.9)+.80*smoothstep(1.0,1.13,k)+.34*clamp(k-1.1,0.,.9)+1.25*smoothstep(1.98,2.14,k)+.55*smoothstep(2.75,2.90,k)+.06*f4(p*3.)*step(0.,k);}
vec3 nor(vec2 p,float e){return normalize(vec3(ter(p-vec2(e,0))-ter(p+vec2(e,0)),2.*e,ter(p-vec2(0,e))-ter(p+vec2(0,e))));}
vec3 SD,SC,AM,HZ;
vec3 mw(vec2 u){float a=.50;vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*(u-vec2(.62,.30));float w=q.y+.07*(fbm(vec2(q.x*1.6,3.))-.5);float b=exp(-w*w*24.),co=exp(-w*w*85.);float cl=fbm(q*vec2(3.2,5.)+fbm(q*4.)*1.1);float du=smoothstep(.42,.72,fbm(q*vec2(2.6,6.5)+vec2(7.,2.)+fbm(q*6.)*.7))*exp(-w*w*110.);
 vec3 c=(vec3(.06,.075,.15)*b*pow(cl,1.6)*2.2+vec3(.36,.22,.16)*co*pow(cl,1.5)*1.1)*(1.-du*.85);float s=(.5+1.4*b)*(1.-du*.7);return c+pow(stars(u,11.,.0011),vec3(1.7))*6.+pow(stars(u+5.,46.,.012),vec3(1.5))*1.4*s+pow(stars(u+11.,120.,.05),vec3(1.4))*.7*s*(.25+b);}
vec3 sky(vec3 d,vec2 u,bool full){float y=max(d.y,0.),s=max(0.,dot(normalize(d),SD)),az=max(0.,dot(normalize(vec2(d.x,d.z)),normalize(SD.xz)));vec3 c;
 if(T<.5){c=mix(vec3(.62,.215,.085),vec3(.27,.105,.165),smoothstep(0.,.13,y));c=mix(c,vec3(.040,.055,.185),smoothstep(.07,.34,y));c+=vec3(1.0,.36,.085)*pow(az,10.)*exp(-y*8.)*.75+vec3(1.5,.80,.32)*pow(s,130.)*.8+vec3(9.,6.,3.4)*smoothstep(.99976,.99986,s);}
 else if(T<1.5){c=mix(vec3(.205,.060,.070),vec3(.085,.042,.125),smoothstep(0.,.10,y));c=mix(c,vec3(.010,.016,.070),smoothstep(.05,.30,y));c+=vec3(.80,.20,.045)*pow(az,8.)*exp(-y*15.)*.80;}
 else{c=mix(vec3(.017,.024,.060),vec3(.0025,.0055,.019),smoothstep(0.,.26,y));c+=vec3(.16,.065,.040)*pow(az,4.)*exp(-y*22.)*.55;if(full)c+=mw(u)*smoothstep(.0,.09,y);}
 if(full&&T<1.5){float k=fbm(vec2(u.x*.9+u.y*1.7,u.y*8.)+3.);float m=smoothstep(.47,.78,k)*smoothstep(.02,.10,y);vec3 cl=T<.5?mix(vec3(.62,.185,.135),vec3(1.25,.55,.20),pow(az,6.)):mix(vec3(.105,.036,.085),vec3(.55,.115,.075),pow(az,5.));c=mix(c,cl,m*(T<.5?.72:.62));}return c;}
vec3 rock(vec3 p,vec3 N){float y=p.y+.05*(n(p.xz*.5)-.5)+.012*(n(p.xz*9.)-.5);float a=n(vec2(y*7.5,1.5)),b=n(vec2(y*19.,4.5)),g=n(vec2(y*46.,9.));vec3 c=mix(vec3(.36,.088,.040),vec3(.62,.215,.085),a);c=mix(c,vec3(.74,.43,.25),smoothstep(.60,.86,b)*.75*(.45+.8*n(vec2((p.x+p.z)*1.7,y*3.))));c=mix(c,vec3(.20,.055,.036),smoothstep(.60,.95,g)*.45);c*=.80+.42*n(vec2(p.x+p.z,p.y*.2)*vec2(9.,1.));c*=.62+.76*fbm(vec2((p.x+p.z)*6.5,p.y*4.5));
 float fl=smoothstep(.72,.92,N.y);vec3 so=mix(vec3(.46,.215,.115),vec3(.27,.185,.105),smoothstep(.42,.62,f4(p.xz*2.7)));return mix(c,so,fl);}
void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;
 if(T<.5){SD=normalize(vec3(-.52,.049,.86));SC=vec3(4.1,1.60,.52);AM=vec3(.105,.088,.180);HZ=vec3(.50,.180,.100);}
 else if(T<1.5){SD=normalize(vec3(-.52,.085,.86));SC=vec3(.50,.125,.060);AM=vec3(.070,.056,.150);HZ=vec3(.125,.048,.088);}
 else{SD=normalize(vec3(-.62,.42,.30));SC=vec3(.120,.185,.360);AM=vec3(.0080,.0135,.0360);HZ=vec3(.012,.018,.046);}
 vec3 RO=vec3(riv(0.)+.3,3.05,-1.),W_=normalize(vec3(.02,-.034,1.)),X_=normalize(cross(vec3(0,1,0),W_)),Y_=cross(W_,X_);vec3 rd=normalize(u.x*X_+u.y*Y_+1.55*W_);
 vec3 SK=SD;if(T>1.5)SK=normalize(vec3(-.52,.04,.86));vec3 keep=SD;SD=SK;vec3 c=sky(rd,u,true);
 float t=.6,hit=0.,was=.6;for(int i=0;i<620;i++){if(t>70.)break;vec3 p=RO+rd*t;if(rd.y>0.&&p.y>5.)break;float h=p.y-ter(p.xz);if(h<.0011*t){hit=1.;for(int j=0;j<9;j++){float m=.5*(was+t);vec3 z=RO+rd*m;if(z.y<ter(z.xz))t=m;else was=m;}break;}was=t;t+=max(h*.16,.0012*t);}
 if(hit>.5){vec3 p=RO+rd*t;float k=edge(p.xz);vec3 q;vec3 hz=sky(normalize(vec3(rd.x,.012,rd.z)),u,false);
  if(k<.02){vec2 w=p.xz*vec2(9.,5.);vec3 N=normalize(vec3((n(w)-.5)*.10,1.,(n(w+9.)-.5)*.10));vec3 r=reflect(rd,N);r.y=abs(r.y);float f=.06+.94*pow(1.-max(0.,-dot(rd,N)),4.);q=mix(vec3(.030,.055,.060)*(AM*4.+.05),sky(r,u,false)*.95,clamp(f+.30,0.,1.));}
  else{p-=rd*.004;vec3 N=nor(p.xz,.0016*t+.004);SD=keep;float df=max(0.,dot(N,SD)),sh=1.;if(df>0.){float s=.05;for(int i=0;i<110;i++){vec3 z=p+N*.03+SD*s;float h=z.y-ter(z.xz);sh=min(sh,14.*h/s);if(sh<.01||z.y>4.4)break;s+=max(h*.30,.03);}sh=clamp(sh,0.,1.);}
   float ao=clamp(.35+.65*smoothstep(-.1,1.1,(p.y-ter(p.xz+N.xz*.5)+.45)),0.,1.);q=rock(p,N)*(SC*df*sh+AM*ao*(.65+.35*N.y)*2.2+SC*.055*max(0.,dot(N,normalize(vec3(SD.x*-1.,.2,-SD.z))))*ao);SD=SK;if(T>1.5)q=mix(q,vec3(.42,.62,1.)*dot(q,vec3(.45,.40,.30)),.55);else if(T>.5)q=mix(q,vec3(.85,.62,1.)*dot(q,vec3(.45,.40,.30)),.25);}
  float fog=1.-exp(-pow(t*.034,1.7));c=mix(q,mix(HZ,hz,.72),fog);}
 fin(c*(T>1.5?1.55:1.0),u);}`;
OVER.fond_canyon=()=>{};LAYERS.fond_canyon=[at('fond_canyon',1),at('fond_canyon',2)];
FINE.push('fond_canyon');
