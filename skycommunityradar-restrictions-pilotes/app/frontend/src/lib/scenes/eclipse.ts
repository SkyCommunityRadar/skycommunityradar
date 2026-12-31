/** Total eclipse above the clouds. The corona streams outwards; every 15 seconds the Sun comes out for an instant on one side, then on the
 *  other: Baily's beads, the diamond, its light that runs over the sea of clouds. Moon at (.3, .13). */
export const ECLIPSE = {
  still: [
    `void main(){vec2 u=here();vec3 s=pow(stars(u,12.,.0011),vec3(1.6))*4.+pow(stars(u+3.,46.,.015),vec3(1.5))*.5;o=vec4(s*smoothstep(.12,.42,length(u-vec2(.3,.13)))*smoothstep(-.05,.15,u.y),1.);}`,
  ],
  live: `
const vec2 M=vec2(.3,.13);const float R0=.112;
// how far the Sun comes out (0 to 1), and on which side
vec2 out_(float t){float s=mod(t,15.),side=mod(floor(t/15.),2.);float k=smoothstep(8.2,9.5,s)*(1.-smoothstep(10.3,13.2,s));return vec2(k*k,side<.5?.80:2.45);}
void main(){vec2 u=here();vec2 ev=out_(T);float k=ev.x;vec2 way=vec2(cos(ev.y),sin(ev.y));vec2 q=u-M;float d=length(q);vec2 dir=q/max(d,1e-4);float hz=-.115;
 // sky: the glow of the places all around that still have daylight
 vec3 c=mix(vec3(.120,.078,.085),vec3(.0055,.0110,.0330),smoothstep(-.12,.33,u.y));c+=vec3(.95,.36,.095)*exp(-abs(u.y-hz)*12.5)*.52*(.86+.14*sin(T*.21));c*=1.+k*vec3(.75,.85,1.15);c+=k*vec3(.018,.030,.070);
 c+=texture(A,UV(u)).rgb*(1.-k)*(.7+.3*sin(T*2.+u.x*60.+u.y*91.));
 float ci=tf(vec2(u.x*1.1+u.y*2.4-T*.010,u.y*8.5+4.),5);c+=vec3(.20,.105,.085)*smoothstep(.48,.80,ci)*smoothstep(.02,.20,u.y)*(.30+k*1.6);
 // corona: long streams, and fine threads that leave the Sun
 float e=max(d-R0,0.);float eq=.45+.85*pow(abs(dot(dir,vec2(.94,.34))),2.2);float st=tf(dir*2.3+vec2(2.,5.)+e*1.1-T*.030,4);float th=tf(dir*(15.-e*9.)+vec2(e*2.-T*.16,T*.05),4);float th2=tn(dir*41.+vec2(e*3.-T*.42));
 float br=1.+.10*sin(T*.9)+.05*sin(T*2.3+1.);float cor=exp(-e*mix(17.,5.6,smoothstep(.28,.78,st)*eq))*(.22+1.25*pow(th,1.5)+.22*th2);
 vec3 hal=vec3(.70,.82,1.12)*cor*1.25*br+vec3(1.45,1.5,1.65)*exp(-e*62.)*1.5+vec3(.24,.32,.52)*exp(-e*3.6)*.30;c+=hal*(1.-.45*k);
 // the edge of the Moon; flames of the Sun that lean and fall back
 float an=atan(q.y,q.x);float fl=0.;for(int i=0;i<5;i++){float a0=float(i)*1.31+.5+.03*sin(T*.3+float(i));float w=.045+.03*h1(vec2(float(i),3.));float da=atan(sin(an-a0),cos(an-a0))/w;float hgt=(.010+.014*h1(vec2(float(i),7.)))*(.75+.25*sin(T*(.5+.2*float(i))+float(i)*2.));float arch=hgt*max(0.,1.-da*da);fl+=smoothstep(.0035,.0,abs(e-arch*.92))*step(abs(da),1.)*(.5+.8*tn(vec2(an*46.,e*300.-T*1.6)))+smoothstep(arch,arch*.2,e)*step(abs(da),1.)*.30;}
 c+=vec3(2.6,.34,.42)*fl*(1.-.6*k)+vec3(2.2,.25,.34)*exp(-e*420.)*.55*step(R0,d);
 float moon=smoothstep(R0+.0012,R0-.0008,d);vec3 face=vec3(.0016,.0021,.0044)+vec3(.010,.013,.020)*k*(.4+.9*tf(q*24.+3.,4));c=mix(c,face,moon);
 // the Sun itself, behind: beads between the mountains of the Moon, then the diamond
 vec2 sun=M+way*k*.0098;float ds=length(u-sun);float crest=R0+(tn(vec2(an*34.,2.))-.5)*.0026;float bare=smoothstep(.0012,-.0004,ds-(R0-.0010))*smoothstep(-.0004,.0010,d-crest)*smoothstep(.0,.05,k);c+=vec3(1.,.96,.86)*bare*42.;
 vec2 b=u-(M+way*R0);float bd=length(b);float pw=k*(.94+.06*sin(T*17.));float on=1.-.965*moon;c+=vec3(1.,.95,.84)*(exp(-bd*95.)*20.*mix(1.,.35,moon)+(exp(-bd*17.)*2.6+exp(-bd*4.6)*.55)*on)*pw;
 // rays of the lens, a line of light, a few ghosts
 float ba=atan(b.y,b.x)+.10*sin(T*.35);float ray=pow(abs(cos(ba*3.+.4)),70.)+.55*pow(abs(cos(ba*4.-.9)),130.);c+=vec3(1.,.93,.80)*ray*exp(-bd*5.2)*1.35*pw*on;c+=vec3(.55,.70,1.)*exp(-abs(b.y)*150.)*exp(-abs(b.x)*1.15)*.42*pw*on;
 vec2 ax=M*1.0-vec2(-.2,-.02);for(int i=0;i<4;i++){float f=float(i);vec2 g=M+way*R0-ax*(1.5+f*1.15+.4*f*f*.3);float r=.030+.026*f*(1.-.2*f);float gd=length(u-g);c+=mix(vec3(.20,.34,.55),vec3(.50,.26,.16),f/3.)*(smoothstep(r,r*.82,gd)*.085+smoothstep(.006,.0,abs(gd-r))*.05)*pw;}
 // sea of clouds, far to near: it slides, the near ones faster; the light of the diamond spreads over it
 float run=(mod(T,15.)-8.6)*1.9;float lit=k*smoothstep(run+.7,run-.5,abs(u.x-M.x));
 if(u.y<hz+.05)for(int i=0;i<8;i++){float t=float(i)/7.;float z=mix(7.,1.1,t);float base=hz-.012-.46*pow(t,1.7);float x=u.x*z*.55+float(i)*5.3-T*mix(.035,.060,t);float hg=base+(tf(vec2(x,float(i)*3.7+T*.010),5)-.45)*mix(.030,.34,t);
  float pf=tf(vec2(u.x*z*2.-T*.10,u.y*z*3.+T*.015)+float(i),4);float ed=smoothstep(-.004-.01*t,.006+.02*t,hg-u.y+(pf-.5)*mix(.01,.09,t));if(ed<=0.)continue;float dep=clamp((hg-u.y)/mix(.05,.28,t),0.,1.);float tx=tf(vec2(u.x*z*1.3-T*.055,u.y*z*2.4)+float(i)*2.,5);
  float sh=clamp(.10+dep*1.15+(tx-.5)*2.1,0.,1.);vec3 cl=mix(mix(vec3(.170,.092,.082),vec3(.088,.074,.100),t),mix(vec3(.020,.018,.036),vec3(.0035,.0055,.0140),t),sh);
  float sp=exp(-abs(u.x-M.x)*1.25);cl+=vec3(.36,.40,.56)*.34*sp*(1.-dep)*br;cl+=vec3(1.20,.86,.58)*lit*((1.-sh)*(.20+.72*sp)+.022);c=mix(c,cl,ed);}
 fin(c*1.05);}`,
};
