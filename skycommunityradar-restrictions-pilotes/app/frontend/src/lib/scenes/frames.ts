import type { Scene } from "./shaders";
import { RELIEF } from "./obsidian";

/** Frames of the collections sold in euros: the same worlds as their banners, around the picture of the member. Here p is counted in
 *  radiuses of that picture (1 = its edge, 1.44 = the edge of the box), and noises are read on a circle so that nothing shows a seam. */
export const REACH = 1.44;
const P = `vec2 p=here()*${(REACH * 2).toFixed(2)};float r=length(p),a=atan(p.y,p.x);vec2 d=p/max(r,1e-4);float fade=smoothstep(1.43,1.22,r)*smoothstep(.925,.965,r);`;

export const FRAMES: Record<string, Scene> = {
  // the picture is the Moon: the corona streams out around it, and a diamond comes out on the edge, never in the same place
  cadre_eclipse: { live: `
void main(){${P}float px=${(REACH * 2).toFixed(2)}/R.y;const float E=1.055;float e=max(r-E,0.);
 float st=tf(d*1.7+vec2(3.,7.)+e*.8-T*.05,4),th=tf(d*8.+vec2(e*.7-T*.10,T*.06),3),th2=tn(d*31.+vec2(e*.9-T*.22,T*.1)),th3=tn(d*74.+vec2(e*1.2-T*.35));float eq=.55+.75*pow(abs(dot(d,vec2(cos(.4+T*.06),sin(.4+T*.06)))),2.);
 float thr=pow(th*.50+th2*.32+th3*.18,2.4)*4.2;float cor=exp(-e*mix(17.,3.9,smoothstep(.28,.72,st)*eq))*(.05+thr)*(1.+.12*sin(T*1.1))*(.82+.30*tn(vec2(e*9.-T*1.1,th2*3.)));vec3 c=(vec3(.62,.76,1.12)*cor*.78+vec3(1.45,1.5,1.65)*exp(-e*42.)*.95+vec3(.20,.28,.50)*exp(-e*7.)*.20)*step(E-.01,r);
 float fl=0.;for(int i=0;i<4;i++){float f=float(i),a0=f*1.73+.6+.05*sin(T*.4+f),w=.10+.04*h1(vec2(f,3.));float da=atan(sin(a-a0),cos(a-a0))/w,arch=(.035+.03*h1(vec2(f,7.)))*(.75+.25*sin(T*(.8+.2*f)+f*2.))*max(0.,1.-da*da);fl+=smoothstep(.016,.0,abs(e-arch))*step(abs(da),1.)*.8;}c+=vec3(2.4,.34,.42)*fl*step(E,r);
 float s=mod(T,7.),id=floor(T/7.);float k=smoothstep(2.6,3.7,s)*(1.-smoothstep(4.5,6.6,s));k*=k;float w0=.9+id*2.4+(s-4.)*.16;vec2 way=vec2(cos(w0),sin(w0));vec2 b=p-way*E;float bd=length(b),da=atan(sin(a-w0),cos(a-w0));
 float bead=smoothstep(.022,.0,abs(r-E))*smoothstep(.62*k+.01,.0,abs(da))*smoothstep(.42,.62,tn(d*17.+id*5.)+.35*smoothstep(.25,.0,abs(da)));c+=vec3(1.,.95,.84)*(bead*7.*k+exp(-bd*24.)*15.*k+exp(-bd*7.)*1.5*k);
 float ba=atan(b.y,b.x)+.15*sin(T*.5);c+=vec3(1.,.93,.80)*(pow(abs(cos(ba*2.+.4)),60.)+.6*pow(abs(cos(ba*3.-.9)),90.))*exp(-bd*4.2)*2.4*k;c+=vec3(.55,.70,1.)*exp(-abs(b.y)*26.)*exp(-abs(b.x)*2.4)*.8*k;
 float cover=smoothstep(.955-px,.955+px,r)*smoothstep(E+px,E-px,r);float lip=smoothstep(.012,.0,abs(r-.972));vec3 solid=vec3(.0020,.0026,.0056)+vec3(.05,.065,.11)*lip*(.4+.6*sin(a*2.+T*.5))+vec3(.30,.36,.50)*lip*k*smoothstep(1.2,.0,abs(da));
 ring(solid,cover,c*mix(1.,.10,cover*smoothstep(.10,.30,bd))*fade);}` },

  // a round window on the northern lights: ribbons that wave around the picture, green at their foot, violet then pink at their top
  cadre_aurore: { live: `
void main(){${P}float px=${(REACH * 2).toFixed(2)}/R.y;const float I=1.030,E=1.262;float s=mod(T,7.),da=a-(1.6-s*1.5);float run=exp(-pow(atan(sin(da),cos(da))*1.2,2.))*smoothstep(0.,.6,s)*smoothstep(5.6,4.2,s);
 vec3 c=mix(vec3(.004,.012,.022),vec3(.016,.007,.034),smoothstep(I,E,r));
 vec2 sg=p*17.;vec2 si=floor(sg);float sd=length(fract(sg)-.25-.5*h2(si));c+=vec3(.8,.95,1.)*exp(-sd*sd*200.)*step(.72,h1(si+2.))*max(0.,.35+.65*sin(T*(1.5+2.*h1(si))+h1(si+5.)*40.))*.8;
 for(int i=0;i<3;i++){float f=float(i),w=a+(f-1.)*T*.08;vec2 z=vec2(cos(w),sin(w));
  float foot=1.098+f*.012+.034*sin(w*(3.+f)+T*.36*(1.-f)+f*2.1)+.017*sin(w*5.-T*.47+f*4.)+.005*sin(w*11.+T*.7+f);float len=.090+.090*tn(z*1.8+vec2(f*7.,T*.11));float v=(r-foot)/len;
  float lit=.16+1.0*smoothstep(.12,.84,tn(z*1.5+f*6.+T*.09)),ray=(.88+.22*tn(z*5.+f*3.-T*.14))*(.94+.12*tn(z*15.+f*8.+T*.2));
  float body=smoothstep(-.12,.10,v)*(exp(-max(v,0.)*4.2)*1.10+.24*exp(-max(v,0.)*1.05));vec3 k=mix(vec3(.30,1.,.46),vec3(.06,.88,.46),smoothstep(.02,.25,v));k=mix(k,vec3(.52,.26,1.15),smoothstep(.26,.68,v));k=mix(k,vec3(1.20,.32,.86),smoothstep(.66,1.25,v));
  c+=k*body*lit*ray*(.50+.55*run)*mix(1.,.60,f*.5);}
 // two thin rims of glass, lit by the sky they hold
 float lamp=.5+.5*cos(a-2.1+.4*sin(T*.4));float in_=smoothstep(.013,.0,abs(r-(I-.012))),out_=smoothstep(.011,.0,abs(r-E));vec3 glow=mix(vec3(.10,.70,.42),vec3(.62,.30,1.),.5+.5*sin(a*2.+T*.25));
 float band=smoothstep(I-px,I+px,r);vec3 solid=mix(vec3(.004,.016,.022),c,band)+vec3(.30,.95,.66)*in_*(.07+.24*lamp+.25*run)+mix(glow,vec3(.85,.80,1.),.35)*out_*(.09+.30*lamp+.30*run);
 float cover=smoothstep(.955-px,.955+px,r)*smoothstep(E+.010+px,E+.010-px,r);float e=max(r-E,0.);vec3 halo=(glow*.42+vec3(.42,.12,.36)*(.4+.6*lamp))*exp(-e*24.)*(.16+.34*run)*step(E-.01,r);
 ring(solid,cover,halo*(1.-cover)*fade);}` },

  // the edge of the Earth, the Sun that comes round it, and the delta that laps it with its burners on
  cadre_supersonique: { live: `
void main(){${P}float px=${(REACH * 2).toFixed(2)}/R.y;float e=max(r-1.035,0.);float sa=2.3+T*.14;float dl=atan(sin(a-sa),cos(a-sa));float near=exp(-pow(dl*1.15,2.));vec3 c=vec3(0.);
 c+=(vec3(.05,.14,.46)*exp(-e*11.)*(.55+1.3*near)+vec3(.16,.38,.90)*exp(-e*28.)*(.6+1.1*near)+vec3(1.5,.62,.20)*exp(-e*48.)*(.05+1.3*near)+vec3(1.9,1.35,.85)*exp(-e*95.)*(.05+1.5*near))*step(1.03,r);
 vec2 S=1.035*vec2(cos(sa),sin(sa));vec2 v=p-S;float sd=length(v),ba=atan(v.y,v.x);c+=vec3(1.6,1.05,.62)*exp(-sd*17.)*2.6+vec3(1.,.5,.22)*exp(-sd*5.)*.42*(.7+.6*tn(vec2(ba*5.+T*.2,4.)));
 // burners: on the circle of the aircraft, what is left behind it
 float pa=atan(P.y,P.x),R1=length(P.xy)*${(REACH * 2).toFixed(2)},back=mod(a-pa,6.28318)*R1-.105,b=P.w;float y=r-R1;if(back>0.){float L=mix(1.7,3.4,b),l=back/L;float tb=tn(vec2(back*15.-T*15.,y*40.))-.5;float wd=mix(.017,.030,b)*(1.+1.2*l);float yy=(y+tb*.05*l)/wd;float core=exp(-yy*yy)*pow(max(0.,1.-l),1.8)*(1.+tb*.8);
  vec3 hot=mix(vec3(1.9,1.45,1.05),vec3(1.5,.58,.20),smoothstep(.0,.16,l));hot=mix(hot,vec3(.38,.50,1.35),smoothstep(.14,.55,l));c+=hot*core*mix(1.3,2.1,b);float dia=pow(.5+.5*cos(back*44.-.6),5.)*exp(-l*9.)*exp(-yy*yy*2.);c+=vec3(1.9,1.6,1.35)*dia*1.8;c+=mix(vec3(.60,.26,.10),vec3(.16,.24,.70),smoothstep(0.,.4,l))*exp(-abs(y)*20.)*pow(max(0.,1.-l),2.2)*.75;}
 vec2 q=p-P.xy*${(REACH * 2).toFixed(2)};c+=vec3(.55,.70,1.)*exp(-length(q)*10.)*.28;
 // stars left behind
 vec2 sg=p*12.;vec2 si=floor(sg);float dd=length(fract(sg)-.25-.5*h2(si));c+=vec3(.85,.92,1.)*exp(-dd*dd*300.)*step(.80,h1(si+2.))*smoothstep(1.10,1.2,r)*(.35+.65*sin(T*(1.5+2.*h1(si))+h1(si+5.)*40.))*.8;
 // the ground, with its clouds that go by and its towns at night
 float cover=smoothstep(.945-px,.945+px,r)*smoothstep(1.036+px,1.036-px,r);float m=(r-.945)/.09;float w=a+T*.10;vec2 z=vec2(cos(w),sin(w));float cl=smoothstep(.45,.72,tf(z*vec2(7.)+r*9.,4));vec3 solid=mix(vec3(.004,.008,.024),vec3(.020,.040,.115),m)+mix(vec3(.05,.08,.18),vec3(.85,.38,.16),near)*cl*(.25+.9*near)*m+vec3(1.2,.62,.24)*step(.90,h1(floor(vec2(w*42.,r*44.))))*(1.-near)*(1.-cl)*.24*smoothstep(.45,.6,tn(z*6.+9.))+vec3(.20,.42,.95)*smoothstep(.55,1.,m)*(.25+.5*near)+vec3(.35,.50,.85)*smoothstep(.12,.0,abs(m-.07))*.28;
 ring(solid,cover,c*mix(1.,.30,cover*smoothstep(.05,.25,sd))*fade);}` },

  // black glass, broken and mended: molten gold goes round through the cracks, then sets
  cadre_obsidienne: {
    still: [
      `#define WD 2.1\n${RELIEF}float shape(vec2 q){float r=length(q);float gold=relief(q*1.28+vec2(.35,-1.15))*smoothstep(1.185,1.165,r)*smoothstep(.955,.97,r);return max(gold,max(exp(-pow((r-1.172)/.0135,2.)),exp(-pow((r-.966)/.0115,2.))));}
void main(){vec2 q=here()*${(REACH * 2).toFixed(2)};float e=1.5*${(REACH * 2).toFixed(2)}/R.y;float h=shape(q);o=vec4(h,vec2(shape(q+vec2(e,0.))-h,shape(q+vec2(0.,e))-h)*.5+.5,n(q*60.));}`,
      `void main(){vec2 u=here();float near=0.,far=0.;for(int i=0;i<90;i++){float k=(float(i)+.5)/90.,a=float(i)*2.39996;vec2 d=vec2(cos(a),sin(a));near+=textureLod(A,UV(u+d*sqrt(k)*.030),1.5).r*(1.-k);far+=textureLod(A,UV(u+d*k*.12),2.5).r*(1.-k);}o=vec4(near/45.*1.6,far/45.*1.4,0.,1.);}`,
    ],
    live: `
void main(){${P}float px=${(REACH * 2).toFixed(2)}/R.y;vec2 q=UV(here());vec4 h=texture(A,q),w=texture(B,q);
 // the gold leaves from the bottom on both sides, meets at the top, and starts again
 float s=mod(T,7.),way=abs(atan(p.x,-p.y))/3.14159;float age=s-.4-way*2.3+(tn(d*4.)-.5)*.3;float beat=smoothstep(0.,.20,age),heat=beat*exp(-max(age,0.)*.85)*(1.-smoothstep(5.6,7.,s)),front=beat*exp(-pow(age-.18,2.)*24.);float sk=tn(vec2(way*30.-T*2.6,r*26.));
 vec3 L=normalize(vec3(cos(T*.5),sin(T*.5),.75));vec3 N_=normalize(vec3(-(h.yz-.5)*3.2,1.));float df=max(0.,dot(N_,L));vec3 r2=reflect(vec3(0.,0.,-1.),N_);float sp=pow(max(0.,dot(r2,L)),12.),env=.5+.5*sin(a*2.-T*.8+r2.x*3.);
 vec3 au=mix(vec3(.14,.045,.028),vec3(.88,.40,.25),df*.9+.1*env)+vec3(1.4,.94,.74)*(sp*.9+pow(env,8.)*.30);au*=.88+.24*h.w;vec3 hot=mix(vec3(.60,.05,.008),vec3(2.6,.72,.11),smoothstep(.05,.45,heat));hot=mix(hot,vec3(4.2,2.6,1.2),smoothstep(.45,1.,heat+front*.5))*(.62+.7*sk);
 // the glass, cut in a bevel, with a window of light that slides round it
 float m=(r-.955)/.225;float bev=sin(clamp(m,0.,1.)*3.14159);float g=atan(sin(a-1.9-.5*sin(T*.5)),cos(a-1.9-.5*sin(T*.5)));float win=smoothstep(.62,.30,abs(g))*smoothstep(.30,.60,m)*smoothstep(.95,.80,m)+.5*smoothstep(.10,.05,abs(g-.85))*smoothstep(.30,.60,m)*smoothstep(.95,.80,m);vec3 solid=mix(vec3(.0025,.0025,.0035),vec3(.013,.013,.019),bev)+vec3(.075,.082,.105)*win;
 float k=smoothstep(.22,.55,h.x);solid=mix(solid,mix(au,hot,smoothstep(.02,.22,heat)),k);solid+=vec3(1.5,.40,.07)*w.x*(1.-k)*(heat*.55+front*1.1);
 vec3 c=vec3(1.35,.36,.065)*(w.y*(heat*.55+front*1.5)+w.x*(heat*.3+front*.9))*step(1.17,r);
 for(int i=0;i<2;i++){float f=float(i);vec2 cg=p*mix(7.,11.,f)+vec2(sin(T*1.3+p.y*4.)*.25,-T*mix(1.1,1.9,f))+f*7.,ci=floor(cg);vec2 v=h2(ci),z=(fract(cg)-.2-.6*v)*vec2(1.,.5);c+=vec3(3.4,1.3,.32)*exp(-dot(z,z)*mix(420.,300.,f))*step(.76,h1(ci+3.))*smoothstep(.03,.30,heat*.6+front)*smoothstep(1.16,1.20,r);}
 float cover=smoothstep(.952-px,.952+px,r)*smoothstep(1.186+px,1.186-px,r);ring(solid,cover,c*fade);}`,
  },
};
