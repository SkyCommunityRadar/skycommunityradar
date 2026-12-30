// The other banners (lib/shop): same principle as in gen.html, a sky computed point by point, then what is drawn over it.
const CLOUDS=`
// sea of clouds seen from above, lit from the horizon; a: light, b: shade, s: where the light is
vec3 sea(vec3 c,vec2 u,float hz,vec2 sun,vec3 a0,vec3 a1,vec3 b0,vec3 b1,vec3 gl){for(int k=0;k<9;k++){float t=float(k)/8.;float z=mix(7.,1.1,t);float b=hz-.012-.46*pow(t,1.7);
 float x=u.x*z*.55+float(k)*5.3;float hgt=b+(fbm(vec2(x,float(k)*3.7))-.45)*mix(.03,.34,t);
 float e=smoothstep(-.004-.01*t,.006+.02*t,hgt-u.y+(fbm(vec2(u.x*z*2.,u.y*z*3.)+float(k))-.5)*mix(.01,.09,t));
 float dep=clamp((hgt-u.y)/mix(.05,.28,t),0.,1.);float tex=fbm(vec2(u.x*z*1.3,u.y*z*2.4)+float(k)*2.);
 vec3 cl=mix(mix(a0,a1,t),mix(b0,b1,t),clamp(.12+dep*1.15+(tex-.5)*1.9,0.,1.));cl+=gl*exp(-abs(u.x-sun.x)*1.3)*(1.-dep);c=mix(c,cl,e);}return c;}
`;
Object.assign(SH,{
// First class: threads of gold on black, and the jet that draws them
fond_or:`vec3 gold(float t){return mix(mix(vec3(.16,.07,.012),vec3(.95,.55,.13),smoothstep(0.,.6,t)),vec3(1.5,1.18,.62),smoothstep(.55,1.,t));}
vec3 rib(vec2 u,float s,float y0,float am,float w,float tw){vec3 a=vec3(0);float px=1.15/R.y;const int N=54;for(int i=0;i<N;i++){float t=float(i)/float(N-1);
 float ph=u.x*tw+s;float y=y0+am*sin(u.x*.95+s*1.7)+.05*sin(u.x*2.1+s)+(t-.5)*w*(sin(ph+t*.9)*.85+.18)+.028*sin(u.x*3.1+t*5.+s*2.);
 float e=.004;float x2=u.x+e;float y2=y0+am*sin(x2*.95+s*1.7)+.05*sin(x2*2.1+s)+(t-.5)*w*(sin(x2*tw+s+t*.9)*.85+.18)+.028*sin(x2*3.1+t*5.+s*2.);float k=(y2-y)/e;float d=abs(u.y-y)/sqrt(1.+k*k);
 float sh=pow(.5+.5*sin(u.x*1.25+t*3.4+s*2.3),2.6);float edge=mix(1.,.34,smoothstep(0.,.12,t)*smoothstep(1.,.88,t));float l=smoothstep(px*1.5,px*.2,d);
 a+=gold(.18+.82*sh)*(l*(.16+.95*sh)*edge+exp(-d*70.)*.018*sh);}return a;}
void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec3 c=mix(vec3(.012,.0085,.006),vec3(.0016,.0014,.0018),smoothstep(0.,1.,length(u*vec2(.42,1.3)-vec2(.2,0.))));
 c+=rib(u,.6,-.05,.15,.7,1.12)*.9;c+=rib(u,3.4,.03,.13,.46,.9)*.4;c+=vec3(.05,.026,.007)*exp(-length((u-vec2(.55,.02))*vec2(.55,1.6))*2.2);
 fin(c*1.05,u);}`,
fond_lune:CLOUDS+`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec2 m=vec2(.62,.17);float d=length(u-m);
 vec3 c=mix(vec3(.035,.055,.105),vec3(.004,.008,.024),smoothstep(-.05,.5,u.y));c+=vec3(.28,.36,.52)*exp(-d*5.)*.42+vec3(.5,.6,.8)*exp(-d*17.)*.5;
 c+=(pow(stars(u,13.,.0011),vec3(1.6))*4.+pow(stars(u+4.,60.,.02),vec3(1.5))*.5)*smoothstep(.12,.5,d);
 float ci=fbm(vec2(u.x*1.2+u.y*1.5,u.y*9.)+2.);c+=vec3(.09,.12,.19)*smoothstep(.5,.85,ci)*(.25+1.4*exp(-d*2.4));
 float R0=.135;float disc=smoothstep(R0+.0015,R0-.0015,d);vec2 q=(u-m)/R0;float z=sqrt(max(0.,1.-dot(q,q)));
 float mar=smoothstep(.44,.6,fbm(q*1.15+vec2(4.3,1.2)));float cr=fbm(q*7.+3.);vec3 mo=mix(vec3(1.5,1.45,1.32),vec3(.5,.53,.6),mar*.75)*(.72+.5*cr)*(.5+.5*z);c=mix(c,mo*.72,disc);
 c=sea(c,u,-.03,m,vec3(.15,.2,.31),vec3(.12,.165,.27),vec3(.02,.03,.065),vec3(.004,.007,.02),vec3(.42,.5,.66)*.55);
 fin(c,u);}`,
fond_orage:`float L(vec2 u,vec2 p,float k){vec2 d=u-p;return exp(-length(d*vec2(1.,1.35))*k);}
 void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;float hz=-.2;
 vec2 w=vec2(fbm(u*vec2(1.1,2.2)+3.),fbm(u*vec2(1.3,2.4)+9.));float cl=fbm(u*vec2(1.5,3.4)+w*2.2);float cl2=fbm(u*vec2(3.4,6.)+w*3.+5.);
 float fl=L(u,vec2(.72,.16),2.3)*1.25+L(u,vec2(-.92,.2),3.)*.8+L(u,vec2(1.75,.25),3.4)*.5;
 vec3 c=mix(vec3(.012,.016,.034),vec3(.035,.042,.075),smoothstep(.35,.75,cl));
 c+=vec3(.42,.46,.95)*fl*pow(smoothstep(.28,.8,cl*.65+cl2*.4),1.8)*1.15;c+=vec3(.8,.82,1.25)*pow(min(fl,1.),3.)*smoothstep(.4,.75,cl2)*.5;
 c*=mix(.55,1.,smoothstep(-.32,.1,u.y+.1*(cl-.5)));
 // clear band under the storm, last light
 float base=hz+.10+.07*(fbm(vec2(u.x*1.5,4.))-.5)+.02*(cl2-.5);float under=smoothstep(.05,-.03,u.y-base);
 vec3 band=mix(vec3(.55,.2,.055),vec3(.07,.06,.10),smoothstep(0.,.16,u.y-hz));band+=vec3(.3,.32,.6)*fl*.6;
 float rain=smoothstep(.42,.8,fbm(vec2(u.x*2.2+u.y*.5,1.)))*(.55+.45*n(vec2((u.x+u.y*.28)*90.,u.y*2.)));band=mix(band,vec3(.03,.035,.06)+vec3(.1,.11,.22)*fl,rain*.9);
 c=mix(c,band,under);
 for(int k=0;k<3;k++){float t=float(k)/2.;float m=mtn(u.x+float(k)*3.3+6.,mix(-.215,-.4,t),mix(.05,.16,t),mix(1.6,.9,t),float(k)*5.+1.);
  vec3 mc=mix(vec3(.018,.018,.032),vec3(.0015,.002,.005),pow(t,.6))+vec3(.03,.034,.07)*fl*(1.-t);c=mix(c,mc,smoothstep(-.0015,.0015,m-u.y));}
 fin(c*1.35,u);}`,
fond_nouvel_an:`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;float hz=-.2;vec3 c=mix(vec3(.02,.026,.07),vec3(.0025,.004,.016),smoothstep(-.2,.45,u.y));
 float sm=fbm(u*vec2(1.7,3.)+fbm(u*3.)*1.2);c+=vec3(.05,.03,.055)*smoothstep(.35,.8,sm)*exp(-pow(u.y-.1,2.)*9.);c+=vec3(.25,.12,.05)*exp(-abs(u.y-hz)*16.)*.4;
 if(u.y<hz)c=vec3(.004,.006,.016)+vec3(.012,.012,.03)*fbm(vec2(u.x*3.,(hz-u.y)*60.));fin(c*1.2,u);}`,
fond_valentin:CLOUDS+`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec2 sun=vec2(-.95,-.02);float ds=length((u-sun)*vec2(.5,1.));
 vec3 c=mix(vec3(.95,.42,.34),vec3(.62,.2,.32),smoothstep(-.08,.16,u.y));c=mix(c,vec3(.22,.11,.32),smoothstep(.08,.5,u.y));c+=vec3(1.,.6,.42)*exp(-ds*4.)*.8+vec3(1.,.85,.7)*exp(-ds*32.)*2.4;
 float ci=fbm(vec2(u.x*1.3+u.y*1.8,u.y*8.)+7.);c+=vec3(.75,.3,.32)*smoothstep(.48,.85,ci)*.4*smoothstep(-.02,.2,u.y);
 c=sea(c,u,-.09,sun,vec3(.8,.36,.36),vec3(.72,.34,.4),vec3(.3,.13,.26),vec3(.12,.05,.15),vec3(1.,.55,.4)*.45);fin(c*.9,u);}`,
fond_printemps:`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec3 c=mix(vec3(.72,.66,.62),vec3(.16,.36,.68),smoothstep(-.18,.5,u.y));
 vec2 sun=vec2(.9,.06);float d=length((u-sun)*vec2(.6,1.));c+=vec3(1.,.75,.5)*exp(-d*3.5)*.55;
 float cl=fbm(u*vec2(1.2,3.2)+vec2(1.,6.)+fbm(u*3.)*.5);c=mix(c,vec3(1.,.9,.88),smoothstep(.48,.78,cl)*.6*smoothstep(-.2,.05,u.y));
 for(int k=0;k<5;k++){float t=float(k)/4.;float m=mtn(u.x+float(k)*2.7+3.,mix(-.1,-.38,t),mix(.12,.12,t),mix(.9,1.2,t),float(k)*4.+7.);
  float tr=fbm(vec2(u.x*mix(30.,16.,t),u.y*mix(40.,24.,t))+float(k)*3.);vec3 far=vec3(.4,.5,.62),nr=mix(vec3(.05,.12,.03),vec3(.16,.26,.06),tr);
  float gr=.5+.5*sin((u.x*1.4+u.y*7.+float(k))*9.+4.*fbm(u*3.));nr=mix(nr*vec3(1.05,1.1,.8),vec3(.34,.42,.13),gr*.28);vec3 pk=mix(vec3(.62,.3,.38),vec3(.9,.6,.66),tr);float gv=smoothstep(.6,.66,fbm(vec2(u.x*9.+float(k)*9.,(m-u.y)*46.)))*smoothstep(.05,.012,m-u.y);nr=mix(nr,pk,gv*step(.2,t));nr=mix(nr,vec3(.62,.6,.42),.18);
  vec3 mc=mix(far,nr,pow(t,.7));mc=mix(mc,vec3(.8,.7,.64),(1.-t)*.35*smoothstep(.12,0.,m-u.y));c=mix(c,mc,smoothstep(-.002,.002,m-u.y+(tr-.5)*.012*t));}
 fin(c*.78,u);}`,
fond_ete:`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;float hz=.1;vec3 c=mix(vec3(.5,.7,.82),vec3(.05,.22,.55),smoothstep(0.,.4,u.y-hz));
 vec2 sun=vec2(-1.1,.33);c+=vec3(1.,.9,.7)*exp(-length(u-sun)*4.)*.7;
 float x=u.x*2.2;float cu=fbm(vec2(x,(u.y-hz)*7.)+3.)+.35*fbm(vec2(x*3.,(u.y-hz)*18.));float line=smoothstep(.17,.0,u.y-hz);float cm=smoothstep(.62,.86,cu*(.55+.75*line));float sh=fbm(vec2(x*2.,(u.y-hz)*14.)+1.);c=mix(c,mix(vec3(.55,.62,.72),vec3(1.15,1.1,1.05),smoothstep(.25,.65,sh)),cm*smoothstep(0.,.012,u.y-hz));
 if(u.y<hz){float z=.105/(hz-u.y+.002);vec2 p=vec2(u.x*z,z);
  float dep=.62*fbm(p*vec2(.9,.75)+vec2(5.2,1.))+.38*fbm(p*vec2(2.1,1.7)+9.);float reef=smoothstep(.47,.6,dep);
  vec3 sand=vec3(.95,.82,.58),sh1=vec3(.16,.72,.66),sh2=vec3(.02,.36,.46),deep=vec3(.004,.07,.2);
  vec3 w=mix(sh1,sand,smoothstep(.40,.31,dep));w=mix(w,sh2,smoothstep(.42,.52,dep));w=mix(w,deep,smoothstep(.5,.66,dep));
  float cor=fbm(p*9.);w*=.82+.36*cor;w=mix(w,vec3(.05,.28,.28),smoothstep(.56,.72,cor)*smoothstep(.3,.42,dep)*smoothstep(.55,.45,dep)*.6);
  float rip=n(p*vec2(26.,60.))*n(p*vec2(15.,33.)+7.);w+=vec3(.9,1.,1.)*pow(rip,3.)*.5*smoothstep(3.,.4,z);
  float foam=smoothstep(.012,.0,abs(dep-.355+.012*(n(p*22.)-.5)));w=mix(w,vec3(1.),foam*.55);
  float isl=smoothstep(.285,.25,dep);float tr=fbm(p*vec2(24.,30.));w=mix(w,mix(vec3(.018,.09,.03),vec3(.1,.28,.06),tr),isl);
  c=mix(w,mix(vec3(.05,.22,.4),vec3(.4,.6,.72),smoothstep(.02,0.,hz-u.y)),smoothstep(1.4,7.,z)*.9);}
 fin(c*.82,u);}`,
fond_tricolore:`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec3 c=mix(vec3(.42,.58,.74),vec3(.045,.16,.42),smoothstep(-.35,.5,u.y));c+=vec3(.9,.7,.45)*exp(-length((u-vec2(1.9,-.3))*vec2(.6,1.))*2.6)*.5;
 float ci=fbm(vec2(u.x*1.1+u.y*1.2,u.y*6.)+3.);c=mix(c,vec3(.82,.88,.95),smoothstep(.5,.9,ci)*.4);
 // nine trails, born behind the aircraft (drawn over it), opening and curling as they grow old
 vec2 O=vec2(1.06,.12);float an=.1;vec2 q=mat2(cos(an),-sin(an),sin(an),cos(an))*(u-O);
 for(int k=8;k>=0;k--){float j=float(k)-4.;float back=abs(j)*.058;float x0=-back;float age=x0-.035-q.x;if(age<0.)continue;
  float y0=j*.043*(1.+age*.42)+.0*age;float cu=(fbm(vec2(q.x*2.6+float(k)*7.,float(k)))-.5)*.12*smoothstep(0.,1.6,age);float wd=.0045+.02*pow(age,.72);
  float tb=(fbm(vec2(q.x*11.+float(k)*3.,q.y*24.+float(k)))-.5)*(.010+.034*smoothstep(0.,1.2,age));float d=(q.y-y0-cu+tb)/wd;float al=exp(-d*d)*exp(-age*.34)*smoothstep(0.,.03,age);
  float lt=.72+.6*smoothstep(-1.,1.,d+ (fbm(vec2(q.x*16.,q.y*30.))-.5)*2.);vec3 col=k<3?vec3(.62,.018,.022):k<6?vec3(.92,.93,.96):vec3(.012,.055,.38);c=mix(c,col*lt,clamp(al*1.12,0.,.97));}
 fin(c*.95,u);}`,
fond_eclipse:CLOUDS+`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec2 m=vec2(.3,.13);vec2 q=u-m;float d=length(q),a=atan(q.y,q.x);float R0=.105;
 vec3 c=mix(vec3(.10,.07,.075),vec3(.006,.012,.034),smoothstep(-.12,.34,u.y));c+=vec3(.9,.36,.1)*exp(-abs(u.y+.1)*13.)*.5;c+=(pow(stars(u,12.,.0011),vec3(1.6))*4.+pow(stars(u+3.,46.,.015),vec3(1.5))*.5)*smoothstep(.14,.45,d)*smoothstep(-.05,.15,u.y);
 float e=max(d-R0,0.);vec2 dir=vec2(cos(a),sin(a));float st=fbm(dir*2.6+vec2(2.,5.)+e*.8);float fine=fbm(dir*13.+e*2.);float eq=.55+.75*pow(abs(cos(a-.35)),2.);
 float cor=exp(-e*mix(20.,9.,smoothstep(.25,.85,st)*eq))*(.45+.9*fine);c+=vec3(.75,.85,1.1)*cor*.95+vec3(1.5,1.5,1.6)*exp(-e*70.)*1.3+vec3(.25,.33,.5)*exp(-e*4.)*.28;
 float dk=smoothstep(R0+.001,R0-.0015,d);float pr=pow(n(dir*7.+3.),5.);c+=vec3(2.4,.25,.32)*exp(-abs(d-R0-.001)*330.)*pr*2.2;
 // diamond ring
 vec2 b=m+R0*vec2(cos(.92),sin(.92));float bd=length(u-b);c+=vec3(1.,.97,.9)*(exp(-bd*85.)*9.+exp(-bd*20.)*.8);c=mix(c,vec3(.0015,.002,.004)+vec3(1.,.97,.9)*exp(-bd*150.)*5.,dk);
 c=sea(c,u,-.12,m,vec3(.16,.09,.085),vec3(.09,.075,.1),vec3(.02,.018,.036),vec3(.004,.006,.015),vec3(.4,.42,.55)*.35);fin(c*1.05,u);}`,
fond_orbite:`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec2 C=vec2(.1,-3.52);float RR=3.42;vec2 q=u-C;float r=length(q);float h=r-RR;float ang=atan(q.x,q.y);
 vec3 c=vec3(.0008,.0012,.004)+pow(stars(u,13.,.0011),vec3(1.7))*5.+pow(stars(u+6.,60.,.02),vec3(1.5))*.7;vec2 a2=u*1.1+3.;c+=vec3(.05,.045,.09)*pow(fbm(a2+fbm(a2*2.)),3.)*exp(-pow(u.y-.3+.2*u.x,2.)*18.)*1.3;
 float sx=1.02;float lit=exp(-abs(u.x-sx)*1.25);float day=smoothstep(-1.3,1.6,u.x);
 if(h>0.){c+=vec3(.05,.24,.95)*exp(-h*24.)*(.25+2.*lit)+vec3(.25,.65,1.1)*exp(-h*85.)*(.35+2.6*lit)+vec3(1.4,.55,.2)*exp(-h*190.)*lit*2.;}
 else{float z=sqrt(max(0.,RR*RR-dot(q,q)))/RR;vec2 p=vec2(ang*7.,asin(clamp(-h*1.0/1.0,0.,1.))*3.2);p.y=pow(-h,.62)*3.4;float land=fbm(p*vec2(1.,1.25)+vec2(3.6,2.3));float ld=smoothstep(.5,.52,land);
  vec3 sf=mix(vec3(.0015,.006,.02),vec3(.004,.006,.009),ld);vec3 dy=mix(vec3(.008,.05,.15),mix(vec3(.035,.07,.03),vec3(.18,.13,.07),smoothstep(.52,.68,land)),ld);float cl=smoothstep(.48,.78,fbm(p*vec2(2.4,3.6)+fbm(p*3.)*1.4+8.));
  sf+=dy*day*.85;sf=mix(sf,vec3(.02,.026,.045)+vec3(.42,.46,.55)*day,cl*.85);
  vec2 g=p*vec2(46.,34.);vec2 i=floor(g);vec2 rr=h2(i);float cty=smoothstep(.56,.8,fbm(p*vec2(3.4,4.4)+20.))*ld;float pt=smoothstep(.42,.05,length(fract(g)-rr*.6-.2))*step(.25,rr.x);sf+=vec3(1.3,.68,.22)*pt*cty*(1.-day*.9)*2.1*(1.-cl*.8)+vec3(.5,.22,.06)*cty*(1.-day)*.1;
  c=sf;c+=vec3(.1,.35,1.)*exp(h*9.)*(.12+.75*lit)+vec3(.4,.8,1.2)*exp(h*55.)*(.2+1.1*lit);}
 vec2 S=C+RR*vec2(sin((sx-.1)/RR),cos((sx-.1)/RR));float sd=length(u-S-vec2(0.,.012));c+=vec3(1.,.93,.8)*(exp(-sd*48.)*9.+exp(-sd*9.)*.75);c+=vec3(.6,.8,1.)*exp(-abs(u.y-S.y-.012)*170.)*exp(-abs(u.x-S.x)*2.6)*.7;
 fin(c*1.1,u);}`,
fond_anniversaire:`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;float hz=-.2;vec3 c=mix(vec3(.10,.11,.24),vec3(.006,.013,.05),smoothstep(-.2,.45,u.y));c+=vec3(.75,.3,.14)*exp(-abs(u.y-hz)*8.)*.32;c+=pow(stars(u+1.,14.,.0011),vec3(1.7))*3.*smoothstep(0.,.3,u.y);
 float cl=fbm(vec2(u.x*1.2,u.y*6.)+4.);c+=vec3(.09,.06,.10)*smoothstep(.45,.8,cl);
 for(int k=0;k<2;k++){float t=float(k);float m=mtn(u.x+t*4.+5.,hz+mix(.055,.02,t),mix(.12,.07,t),1.1,t*3.+4.);c=mix(c,mix(vec3(.03,.03,.075),vec3(.008,.009,.028),t),smoothstep(-.0015,.0015,m-u.y));}
 if(u.y<hz){float dy=hz-u.y;c=mix(vec3(.05,.035,.065),vec3(.006,.01,.034),smoothstep(0.,.28,dy))*(.8+.5*n(vec2(u.x*6.,dy*130./(1.+dy*5.))));}
 fin(c*1.25,u);}`});

// ---------- drawn over ----------
const lighter=(c,f)=>{c.save();c.globalCompositeOperation='lighter';f();c.restore()};
const R_=(a,b)=>a+(b-a)*rnd();
/** the picture above the horizon, upside down in the water, stretched and rippled */
function mirror(c,hz,alpha=.55,stretch=1.25){const y0=Y(hz),h=H-y0;const t=document.createElement('canvas');t.width=W;t.height=y0;t.getContext('2d').drawImage(c.canvas,0,0,W,y0,0,0,W,y0);c.save();c.globalAlpha=alpha;c.globalCompositeOperation='lighter';
 for(let y=0;y<h;y+=1){const src=y0-1-y*stretch;if(src<0)break;const amp=1.5+y*.075;const dx=(Math.sin(y*.9)+Math.sin(y*.37+1)+Math.sin(y*2.1))*amp*.5;c.globalAlpha=alpha*(1-y/h*.55);c.drawImage(t,0,src,W,1,dx,y0+y,W,1.6)}c.restore()}
const tint=(c,x,y,r,col,a)=>{const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,`rgba(${col},${a})`);g.addColorStop(.4,`rgba(${col},${a*.35})`);g.addColorStop(1,`rgba(${col},0)`);c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)};
function burst(c,x,y,r,col,n=90,tail=1){const[a,b]=col;for(let i=0;i<n;i++){const an=Math.PI*2*i/n+R_(-.03,.03),l=r*R_(.72,1.02);const drop=.16*l*tail;let px=x,py=y;const S=26;for(let k=1;k<=S;k++){const t=k/S,e=1-Math.pow(1-t,2.1);const nx=x+Math.cos(an)*l*e,ny=y+Math.sin(an)*l*e+drop*t*t;if(t>.18){c.globalAlpha=Math.pow(t,1.5)*.8;c.strokeStyle=`rgb(${a})`;c.lineWidth=.9+1.9*t;c.beginPath();c.moveTo(px,py);c.lineTo(nx,ny);c.stroke()}px=nx;py=ny}c.globalAlpha=1;tint(c,px,py,R_(5,11),a,.95);c.fillStyle=`rgba(${b},.9)`;c.beginPath();c.arc(px,py,R_(.8,1.9),0,7);c.fill()}tint(c,x,y,r*1.5,a,.3)}
const blossom=(c,x,y,r,a,near=1)=>{c.save();c.translate(x,y);c.rotate(a);c.scale(1,R_(.7,1));for(let i=0;i<5;i++){c.rotate(Math.PI*2/5);const g=c.createRadialGradient(0,-r*.2,0,0,-r*.55,r*.75);g.addColorStop(0,'#D9487B');g.addColorStop(.35,'#F6A9C0');g.addColorStop(1,near>.5?'#FFF1F4':'#F7C6D4');c.fillStyle=g;c.beginPath();c.moveTo(0,0);c.bezierCurveTo(-r*.62,-r*.35,-r*.5,-r*1.02,-r*.08,-r*.95);c.lineTo(0,-r*.84);c.lineTo(r*.08,-r*.95);c.bezierCurveTo(r*.5,-r*1.02,r*.62,-r*.35,0,0);c.fill()}
 c.strokeStyle='#B23A63';c.lineWidth=Math.max(.6,r*.03);for(let i=0;i<9;i++){const an=i*.7+.2;c.beginPath();c.moveTo(0,0);c.lineTo(Math.cos(an)*r*.36,Math.sin(an)*r*.36);c.stroke();c.fillStyle='#F9D66B';c.beginPath();c.arc(Math.cos(an)*r*.38,Math.sin(an)*r*.38,r*.05,0,7);c.fill()}c.restore()};
function branch(c,x,y,a,l,w,out,dep=0){let px=x,py=y;const S=9;for(let i=0;i<S;i++){a+=R_(-.17,.17)+(dep?-.012:.0);const nx=px+Math.cos(a)*l/S,ny=py+Math.sin(a)*l/S;const ww=w*(1-i/S*.55);const g=c.createLinearGradient(px,py-ww/2,px,py+ww/2);g.addColorStop(0,'#6B4A42');g.addColorStop(.5,'#3B2524');g.addColorStop(1,'#1B0F12');c.strokeStyle=g;c.lineCap='round';c.lineWidth=ww;c.beginPath();c.moveTo(px,py);c.lineTo(nx,ny);c.stroke();px=nx;py=ny;if(dep<3&&i>0&&rnd()<.62)branch(c,px,py,a+(rnd()<.5?-1:1)*R_(.4,.95),l*R_(.34,.55),ww*.55,out,dep+1);if(dep>0||i>3)out.push([px,py])}}
function bolt(c,x,y,a,l,w,dep=0){const pts=[[x,y]];const S=Math.max(6,l/9|0);for(let i=0;i<S;i++){a+=(Math.PI/2-a)*.12+R_(-.5,.5);x+=Math.cos(a)*l/S;y+=Math.sin(a)*l/S;pts.push([x,y]);if(dep<3&&rnd()<.15)bolt(c,x,y,a+R_(-.9,.9),l*R_(.2,.45)*(1-i/S*.4),w*.5,dep+1)}
 for(const[ww,al,col]of[[w*9,.05,'120,130,255'],[w*4,.13,'150,160,255'],[w*1.6,.6,'205,212,255'],[w*.7,1,'255,255,255']]){c.strokeStyle=`rgba(${col},${al})`;c.lineWidth=ww;c.lineJoin='round';c.beginPath();pts.forEach(([a,b],i)=>i?c.lineTo(a,b):c.moveTo(a,b));c.stroke()}}
function house(c,x,y,s,church){c.save();c.translate(x,y);c.scale(s,s);c.fillStyle='#1A1725';c.fillRect(-20,-22,40,22);c.fillStyle='#241E2E';c.fillRect(4,-22,16,22);c.fillStyle='#C9D8F2';c.beginPath();c.moveTo(-24,-20);c.lineTo(-12,-39);c.lineTo(16,-39);c.lineTo(25,-20);c.closePath();c.fill();c.fillStyle='#93A9D3';c.beginPath();c.moveTo(16,-39);c.lineTo(25,-20);c.lineTo(8,-20);c.closePath();c.fill();c.fillStyle='#2A2230';c.fillRect(-9,-47,5,10);c.fillStyle='#E4EDFB';c.fillRect(-10,-48.5,7,2.5);
 if(church){c.fillStyle='#1A1725';c.fillRect(-36,-52,15,52);c.fillStyle='#C9D8F2';c.beginPath();c.moveTo(-38,-51);c.lineTo(-28.5,-86);c.lineTo(-19,-51);c.closePath();c.fill()}
 const win=(a,b,w=6,h=8)=>{c.fillStyle='#FFD58A';c.fillRect(a,b,w,h);c.fillStyle='rgba(90,50,20,.8)';c.fillRect(a+w/2-.4,b,.8,h);c.fillRect(a,b+h/2-.4,w,.8)};win(-15,-16);win(-5,-16);win(9,-15);if(church)win(-31.5,-40,6,11);c.restore();lighter(c,()=>{for(const[a,b]of church?[[-12,-12],[-2,-12],[12,-11],[-28,-34]]:[[-12,-12],[-2,-12],[12,-11]])glow(c,x+a*s,y+b*s,13*s,'255,170,80',.42)})}
const bat=(c,x,y,s,a=0,f=1)=>{c.save();c.translate(x,y);c.rotate(a);c.scale(s,s*f);c.fillStyle='#080409';c.beginPath();c.moveTo(0,-3);c.lineTo(-1.6,-6);c.lineTo(-2.6,-2.6);c.bezierCurveTo(-7,-7,-14,-10,-26,-8);c.bezierCurveTo(-22,-4,-21,0,-21.5,4);c.bezierCurveTo(-18,0,-14,1,-12,5);c.bezierCurveTo(-9,1.5,-5,2,-2.4,5);c.lineTo(0,8);c.lineTo(2.4,5);c.bezierCurveTo(5,2,9,1.5,12,5);c.bezierCurveTo(14,1,18,0,21.5,4);c.bezierCurveTo(21,0,22,-4,26,-8);c.bezierCurveTo(14,-10,7,-7,2.6,-2.6);c.lineTo(1.6,-6);c.closePath();c.fill();c.restore()};
function deadTree(c,x,y,a,l,w,dep=0){let px=x,py=y;const S=6;c.strokeStyle='#050306';c.lineCap='round';for(let i=0;i<S;i++){a+=R_(-.22,.22);const nx=px+Math.cos(a)*l/S,ny=py+Math.sin(a)*l/S;c.lineWidth=w*(1-i/S*.5);c.beginPath();c.moveTo(px,py);c.lineTo(nx,ny);c.stroke();px=nx;py=ny;if(dep<4&&i>1&&rnd()<.72)deadTree(c,px,py,a+(rnd()<.5?-1:1)*R_(.35,1),l*R_(.4,.62),w*(1-i/S*.5)*.55,dep+1)}}
function lantern(c,x,y,s,a,bl){c.save();c.translate(x,y);c.rotate(a);if(bl)c.filter=`blur(${bl}px)`;const g=c.createLinearGradient(0,-s,0,s*.75);g.addColorStop(0,'#C5561B');g.addColorStop(.45,'#F39A3C');g.addColorStop(.85,'#FFE3A0');g.addColorStop(1,'#FFF6D8');c.fillStyle=g;c.beginPath();c.moveTo(-s*.42,s*.72);c.bezierCurveTo(-s*.62,s*.1,-s*.66,-s*.62,-s*.4,-s*.86);c.quadraticCurveTo(0,-s*1.06,s*.4,-s*.86);c.bezierCurveTo(s*.66,-s*.62,s*.62,s*.1,s*.42,s*.72);c.closePath();c.fill();c.strokeStyle='rgba(110,40,10,.55)';c.lineWidth=s*.035;for(const k of[-.24,.24]){c.beginPath();c.moveTo(s*k*1.2,s*.72);c.quadraticCurveTo(s*k*2,-s*.2,s*k*1.3,-s*.92);c.stroke()}c.fillStyle='rgba(90,30,8,.8)';c.beginPath();c.ellipse(0,s*.72,s*.42,s*.07,0,0,7);c.fill();c.fillStyle='#FFFBE8';c.beginPath();c.ellipse(0,s*.6,s*.13,s*.16,0,0,7);c.fill();c.restore();lighter(c,()=>glow(c,x,y+s*.2,s*3,'255,150,60',.2))}
const JET=new Path2D('M0 0L-9 -1.6L-14 -8L-18 -8L-15.6 -1.8L-22 -1.4L-24 -4.6L-26 -4.6L-25 0L-26 4.6L-24 4.6L-22 1.4L-15.6 1.8L-18 8L-14 8L-9 1.6Z');
const contrail=(c,f,w0,w1,al)=>{const N=160;for(let p=0;p<2;p++){for(let i=0;i<N;i++){const t=i/N,[x,y]=f(t);const r=w0+(w1-w0)*Math.pow(t,.8);const g=c.createRadialGradient(x,y,0,x,y,r*(p?1:1.7));const a=al*(p?.34:.13)*(1-t*.55)*(.7+.6*rnd());g.addColorStop(0,`rgba(255,248,246,${a})`);g.addColorStop(1,'rgba(255,240,240,0)');c.fillStyle=g;c.fillRect(x-r*2,y-r*2,r*4,r*4)}}};
Object.assign(OVER,{
 fond_or(c){lighter(c,()=>{for(let i=0;i<46;i++)glow(c,X(R_(-2.5,2.5)),Y(R_(-.42,.42)),R_(1.5,4),'255,205,110',R_(.2,.65))});
 const x=.84,y=.215,a=.2,g=c.createLinearGradient(X(-.6),0,X(x-.12),0);g.addColorStop(0,'rgba(255,214,130,0)');g.addColorStop(1,'rgba(255,232,176,.95)');c.strokeStyle=g;c.lineCap='round';for(const o of[-.0065,.0065]){c.lineWidth=1.7;c.beginPath();c.moveTo(X(-.6),Y(-.075+o*.2));c.bezierCurveTo(X(0),Y(-.03+o*.4),X(.45),Y(.1+o),X(x-.075),Y(y-.018+o));c.stroke()}
 c.save();c.translate(X(x),Y(y));c.rotate(-a);c.scale(-.86,.86);c.translate(-50,0);const m=c.createLinearGradient(0,-19,0,13);m.addColorStop(0,'#FFF3CF');m.addColorStop(.5,'#F3C96A');m.addColorStop(.62,'#8A5714');m.addColorStop(1,'#E9B652');c.shadowColor='rgba(255,190,80,.55)';c.shadowBlur=16;c.fillStyle=m;c.fill(SIDE);c.restore()},
 fond_lune(c){plane(c,.62,.185,74,.05,'#0A0F1C')},
 fond_orage(c){seed=41;lighter(c,()=>{c.lineCap='round';bolt(c,X(.72),Y(.16),1.5,205,3.2);bolt(c,X(-.92),Y(.2),1.75,215,2.4);bolt(c,X(1.75),Y(.22),1.4,190,1.5);glow(c,X(.72),Y(.16),120,'170,180,255',.35)});plane(c,-.22,.02,56,.05,'#06070F');lighter(c,()=>{glow(c,X(-.163),Y(.021),12,'255,250,240',.95);glow(c,X(-.262),Y(.048),7,'255,70,70',.9)})},
 fond_nouvel_an(c){seed=23;const hz=-.2;let x=-2.55;c.fillStyle='#070914';const win=[];while(x<2.55){const w=R_(.03,.1),h=R_(.02,.075)+(rnd()<.14?R_(.04,.09):0);c.fillStyle=rnd()<.5?'#080A17':'#0B0E1F';c.fillRect(X(x),Y(hz+h),w*H+1,h*H);for(let i=0;i<w*h*2600;i++)win.push([X(x+R_(.004,w-.004)),Y(hz+R_(.004,h-.006))]);x+=w}
  for(const[a,b]of win){c.fillStyle=rnd()<.75?'rgba(255,205,130,.85)':'rgba(190,215,255,.75)';c.fillRect(a,b,2,2.4)}
  c.save();c.fillStyle='#090B18';c.fillRect(X(-.5),Y(hz+.17),7,.17*H);c.beginPath();c.moveTo(X(-.53),Y(hz+.17));c.lineTo(X(-.455),Y(hz+.17));c.lineTo(X(-.468),Y(hz+.2));c.lineTo(X(-.517),Y(hz+.2));c.closePath();c.fill();c.fillStyle='#8FE3FF';c.fillRect(X(-.522),Y(hz+.19),X(-.463)-X(-.522),4);c.restore();
  lighter(c,()=>{c.lineCap='round';const B=[[.38,.18,150,['255,176,40','255,236,180'],130],[-.98,.17,118,['255,40,110','255,190,215'],104],[1.28,.1,96,['40,130,255','200,228,255'],92],[-.28,.27,72,['30,230,130','200,255,228'],70],[1.95,.24,104,['255,110,30','255,220,170'],90],[-1.72,.27,84,['150,70,255','226,205,255'],78],[.86,.3,56,['255,50,50','255,200,190'],58],[-2.2,.08,70,['30,190,240','200,240,255'],64]];for(const[a,b,r,k,n]of B)burst(c,X(a),Y(b),r,k,n);for(const[a,b]of B){const g=c.createLinearGradient(0,Y(hz),0,Y(b));g.addColorStop(0,'rgba(255,200,140,0)');g.addColorStop(1,'rgba(255,220,170,.25)');c.strokeStyle=g;c.lineWidth=2;c.beginPath();c.moveTo(X(a+.02),Y(hz+.02));c.quadraticCurveTo(X(a+.012),Y((hz+b)/2),X(a),Y(b));c.stroke()}});mirror(c,hz,.7,1.35)},
 fond_printemps(c){seed=77;plane(c,-.2,.17,60,-.03,'#33415E');
  const layer=(bl,al,f)=>{const t=document.createElement('canvas');t.width=W;t.height=H;const x=t.getContext('2d');f(x);c.save();c.globalAlpha=al;c.filter=bl?`blur(${bl}px)`:'none';c.drawImage(t,0,0);c.restore()};
  const tree=(x,y,a,l,w,n,r,lo)=>g=>{const o=[];branch(g,x,y,a,l,w,o);o.sort(()=>rnd()-.5);for(let i=0;i<n;i++){const[p,q]=o[i%o.length];blossom(g,p+R_(-1,1)*r*1.25,q+R_(-1,1)*r*1.05,R_(.62,1.1)*r,R_(0,6.3),rnd()+lo)}};
  layer(7,.85,tree(X(-2.62),Y(.52),.5,700,24,150,34,.1));layer(7,.8,tree(X(2.62),Y(.55),2.55,560,22,120,34,.1));
  layer(0,1,tree(X(2.66),Y(.3),2.98,900,22,330,19,.35));layer(0,1,tree(X(-2.62),Y(.1),-.32,640,18,240,18,.35));layer(0,1,tree(X(1.4),Y(.6),2.35,420,11,120,16,.35));
  for(let i=0;i<70;i++){const x=R_(-2.5,2.5),y=R_(-.48,.42),r=R_(3,7);c.save();c.translate(X(x),Y(y));c.rotate(R_(0,6));c.scale(1,R_(.35,.8));c.fillStyle=rnd()<.5?'rgba(255,226,234,.92)':'rgba(248,176,198,.9)';c.beginPath();c.moveTo(0,r);c.bezierCurveTo(-r*1.1,0,-r*.6,-r*1.1,0,-r*.7);c.bezierCurveTo(r*.6,-r*1.1,r*1.1,0,0,r);c.fill();c.restore()}},
 fond_ete(c){seed=9;c.save();c.filter='blur(5px)';c.globalAlpha=.32;plane(c,.5,-.16,120,.03,'#02323E');c.restore();plane(c,.34,.2,128,.05,'#14304A');lighter(c,()=>glow(c,X(.47),Y(.205),11,'255,250,235',.95))},
 fond_tricolore(c){const O=[1.06,.12],an=.1;for(let k=0;k<9;k++){const j=k-4,x=-Math.abs(j)*.058,y=j*.043;const px=O[0]+x*Math.cos(an)-y*Math.sin(an),py=O[1]+x*Math.sin(an)+y*Math.cos(an);c.save();c.translate(X(px),Y(py));c.rotate(-an);c.scale(.98,.98);c.fillStyle='#101B38';c.fill(JET);c.restore()}},
 fond_eclipse(c){plane(c,-.42,.05,60,.06,'#05070E');lighter(c,()=>{glow(c,X(-.36),Y(.054),9,'255,250,240',.9);glow(c,X(-.465),Y(.078),6,'255,70,70',.9)})},
 fond_orbite(c){// space station, far away, in the light
  c.save();c.translate(X(-.42),Y(.2));c.rotate(-.32);c.scale(1.25,1.25);const s=c.createLinearGradient(0,-10,0,10);s.addColorStop(0,'#F4F8FF');s.addColorStop(1,'#6D7F9C');c.fillStyle=s;c.fillRect(-62,-1.2,124,2.4);for(const x of[-58,-40,34,52]){const g=c.createLinearGradient(x,0,x+9,0);g.addColorStop(0,'#D59A3C');g.addColorStop(1,'#6E4312');c.fillStyle=g;c.fillRect(x-1,-27,10,25);c.fillRect(x-1,2,10,25);c.strokeStyle='rgba(30,16,4,.6)';c.lineWidth=.6;for(let i=1;i<6;i++)for(const o of[-27,2]){c.beginPath();c.moveTo(x-1,o+i*4.2);c.lineTo(x+9,o+i*4.2);c.stroke()}}c.fillStyle=s;c.beginPath();c.roundRect(-22,-5,44,10,4);c.fill();c.beginPath();c.roundRect(-4,-17,8,34,3);c.fill();c.fillStyle='#E9F0FC';c.beginPath();c.roundRect(-14,-4,9,8,2);c.fill();c.restore();lighter(c,()=>glow(c,X(-.42),Y(.2),60,'150,200,255',.16))},
 fond_anniversaire(c){seed=19;const hz=-.2;lighter(c,()=>{for(let i=0;i<120;i++)glow(c,X(R_(-2.5,2.5)),Y(hz+R_(0,.012)),R_(2,4.5),'255,190,110',R_(.4,.9))});
  const L=[];for(let i=0;i<150;i++){const d=Math.pow(rnd(),2.1);L.push([R_(-2.55,2.55),R_(-.12,.5)-d*.02,4+d*30,d])}L.sort((a,b)=>a[2]-b[2]);for(const[x,y,s,d]of L)lantern(c,X(x),Y(y),s,R_(-.12,.12),d>.72?1.6:0);mirror(c,hz,.62,1.3)}
});
