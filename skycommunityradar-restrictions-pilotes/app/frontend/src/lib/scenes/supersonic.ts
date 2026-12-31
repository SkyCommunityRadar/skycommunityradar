/** Mach 2 at the edge of space. The Earth turns below, ice crystals streak past, the burners beat; every 13 seconds they open for good:
 *  shock wave, cone of vapour, and the aircraft leaps ahead. P: the aircraft (x, y, size, thrust), drawn over the scene by aircraft.ts. */
export const SUPERSONIC = {
  still: [`void main(){vec2 u=here();vec2 c=vec2(.55,-5.62);float h=length(u-c)-5.4;o=vec4(pow(stars(u,17.,.0009),vec3(1.7))*3.4*smoothstep(.1,.42,h)+pow(stars(u+3.,55.,.016),vec3(1.6))*.45*smoothstep(.12,.45,h),1.);}`],
  live: `
void main(){vec2 u=here();float b=P.w;float s=mod(T,13.);vec2 K=vec2(.55,-5.62);float RR=5.4;u+=vec2(sin(T*71.),cos(T*57.))*.0011*b;float h=length(u-K)-RR,ang=atan(u.x-K.x,u.y-K.y);const float SA=.13;float g0=exp(-pow((ang-SA)*5.2,2.));
 float pulse=1.+.05*sin(T*1.3)+.03*sin(T*3.1);
 vec3 c=vec3(.0015,.0022,.0075)+texture(A,UV(u)).rgb*(.72+.28*sin(T*2.4+u.x*70.+u.y*113.));
 vec3 sky=vec3(.05,.12,.36)*exp(-max(h,0.)*7.5)*(.6+.9*g0)+vec3(.16,.34,.72)*exp(-max(h,0.)*19.)*(.35+.9*g0)+mix(vec3(.55,.2,.09),vec3(1.5,.62,.2),g0)*exp(-max(h,0.)*46.)*(.35+1.3*g0)+vec3(1.9,1.25,.7)*exp(-max(h,0.)*150.)*(.12+1.5*g0);
 // the ground goes by, with its clouds, its seas that shine, its towns where it is still night
 float mv=T*.40;vec2 q=vec2(ang*26.+mv,pow(max(-h,0.),.55)*11.);float dp=clamp(-h/.3,0.,1.);float cl=tf(q*vec2(.8,1.3)+3.,6),cl2=tf(q*vec2(2.2,3.6)+9.+vec2(T*.02,0.),6);float cv=smoothstep(.40,.70,cl*.65+cl2*.35);
 vec3 gr=mix(vec3(.022,.032,.075),vec3(.004,.007,.02),dp);float land=smoothstep(.50,.55,tf(q*vec2(.45,.7)+21.,5));float night=smoothstep(-.02,-.30,ang-SA);vec2 cg=q*vec2(9.,13.),ci=floor(cg);float town=smoothstep(.30,.02,length(fract(cg)-.2-.6*h2(ci)))*step(.62,h1(ci+4.))*smoothstep(.45,.7,tn(q*1.6+40.));gr+=vec3(1.3,.66,.24)*town*land*night*(1.-cv)*1.3;
 gr+=mix(vec3(.75,.30,.13),vec3(.05,.075,.16),smoothstep(0.,.42,dp))*cv*(.22+1.25*g0)*(1.-.55*dp);gr+=vec3(1.5,.80,.36)*(1.-land)*(1.-cv)*exp(-pow((ang-SA)*13.,2.))*exp(-dp*3.2)*(.55+.6*tn(q*vec2(9.,22.)))*.9;gr+=vec3(1.3,.55,.2)*exp(h*60.)*(.1+.8*g0);
 c=mix(c+sky,gr,smoothstep(.0016,-.0016,h));
 // the Sun on the edge of the world
 vec2 S=K+(RR+.006)*vec2(sin(SA),cos(SA));vec2 v=u-S;float d=length(v*vec2(.8,1.));float a=atan(v.y,v.x);float beam=.72+.34*tn(vec2(a*7.+T*.12,3.))+.20*tn(vec2(a*19.-T*.2,8.));c+=(vec3(1.6,1.05,.62)*exp(-d*20.)*1.5+vec3(1.,.5,.22)*exp(-d*4.4)*.34*beam)*pulse;c+=vec3(1.,.72,.45)*exp(-abs(v.y)*130.)*exp(-abs(v.x)*1.8)*.55*pulse;
 // crystals of ice that go by: three depths
 for(int i=0;i<3;i++){float f=float(i);float rows=mix(26.,9.,f/2.),sp=mix(1.7,5.2,f/2.),ln=mix(.10,.42,f/2.)*(1.+1.5*b);float y=u.y*rows+f*7.3,id=floor(y);float x=u.x*.42+T*sp*.42*(.8+.4*h1(vec2(id,f)))+h1(vec2(id,f+3.))*9.;float ix=floor(x),fx=(x-ix)/.42;float on=step(.87-.13*b,h1(vec2(ix,id+f*31.)));float yy=(fract(y)-.25-.5*h1(vec2(ix+5.,id)))/rows;
  c+=vec3(.62,.78,1.)*on*exp(-pow(yy*R.y/max(1.,R.y/480.*1.1),2.))*smoothstep(0.,.35*ln,fx)*smoothstep(ln,.35*ln,fx)*mix(.05,.20,f/2.)*(.55+1.25*b)*smoothstep(-.02,.06,h);}
 // ---- around the aircraft: its own axes, x ahead, in lengths of about half a banner height
 vec2 p=u-P.xy;float an=.035+.02*b;p=mat2(cos(an),-sin(an),sin(an),cos(an))*p;p/=P.z*.5208;float unit=1./(P.z*.5208*R.y);
 // two burners, one behind the other; diamonds of shock in the flame
 for(int i=0;i<2;i++){float oy=i==0?-.0135:-.0330;vec2 f=vec2(-(p.x+.425),p.y-oy);{float fx=max(f.x,0.);float L=mix(.36,1.35,b);float tb=tn(vec2(f.x*26.-T*34.,f.y*70.+float(i)*9.))-.5,t2=tn(vec2(f.x*60.-T*62.,f.y*160.))-.5;float l=fx/L;float wd=mix(.0115,.0150,b)*(1.+.9*l)*(1.-.55*smoothstep(.5,1.,l));float yy=(f.y+tb*.010*l*(1.+l*2.))/wd;float core=exp(-yy*yy)*smoothstep(-.004,.006,f.x)*pow(max(0.,1.-l),1.35)*(1.+tb*.7+t2*.5);
   float dia=pow(.5+.5*cos(f.x*mix(118.,86.,b)-.4),7.)*exp(-l*4.6)*exp(-yy*yy*2.2)*smoothstep(-.004,.006,f.x);vec3 hot=mix(vec3(1.25,.62,.28),vec3(.50,.62,1.45),smoothstep(.04,.55,l+.25*b));c+=hot*core*mix(1.15,2.3,b)+vec3(1.9,1.65,1.45)*dia*mix(1.1,2.6,b)+vec3(1.6,1.45,1.35)*core*exp(-l*9.)*(.6+1.4*b);
   c+=mix(vec3(.55,.24,.10),vec3(.26,.32,.80),.35+.5*b)*exp(-length(vec2(f.x<0.?f.x*5.:f.x*.55/L,f.y*3.2))*5.5)*mix(.16,.46,b);}}
 // the cone of vapour, and the wave that leaves at the moment the burners open
 {float x=p.x-.02;float cone=.085+.62*max(0.,-x)*.55;float r=abs(p.y+.004);float disc=exp(-pow((x+.055+r*.35)/(.020+r*.16),2.))*smoothstep(.25,.03,r)*(.30+1.0*tn(vec2(p.y*30.+T*3.,x*22.-T*20.)));float edge=exp(-pow((r-(.050+max(0.,-x+.02)*.52))/.0085,2.))*smoothstep(.06,-.02,x)*smoothstep(-1.0,-.05,x);float on=smoothstep(6.15,6.8,s)*(1.-smoothstep(8.4,10.2,s));c+=vec3(.72,.86,1.)*(disc*.40+edge*.17*(.5+.8*tn(vec2(x*20.+T*13.,r*30.))))*on;}
 float w=s-6.15;if(w>0.&&w<1.6){vec2 z=(u-P.xy)*vec2(1.5,1.)+vec2(w*.55,0.);float rr=length(z);float fr=w*1.25;c+=vec3(.55,.74,1.)*(exp(-pow((rr-fr)/.0065,2.))*.42+exp(-pow((rr-fr*.93)/.030,2.))*.13)*(.55+.7*tn(z*7./max(rr,.05)))*pow(1.-w/1.6,1.8);}
 c+=vec3(1.,.86,.72)*exp(-pow((s-6.35)*5.5,2.))*exp(-length((u-P.xy+vec2(.27,.02))*vec2(1.,1.6))*7.5)*1.5;
 fin(c);}`,
};
