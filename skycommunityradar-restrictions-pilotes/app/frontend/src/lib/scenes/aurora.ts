/** Northern lights over a lake. Each curtain is a real ribbon that winds over the ground, a hundred kilometres up: it makes large bends,
 *  folds back on itself, comes over our heads and goes down to the horizon. Seen edge on, where it folds, it shines brighter; its lower edge
 *  is clean, its top melts into the night. The mountains, the water and the snow are lit by what is above them at that moment. */
const STEPS = 420;
const HEAD = `#version 300 es
precision highp float;precision highp sampler2D;uniform vec2 R,O,V;uniform float T;uniform sampler2D N;
float tn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return textureLod(N,(i+f+.5)/256.,0.).r;}`;
/** A ribbon has some thickness: it is drawn as several sheets side by side, the middle ones brighter, so that a fold ends softly. */
const SHEETS = 19;
const RIBBON = `${HEAD}
out vec3 q;out vec3 k; // q: along the ribbon, up the ribbon, which ribbon; k: brightness, distance, sheet
// where the ribbon stands on the ground: x to the right, y away from us
vec2 path(float s,float f){float t=T*.9;vec2 p;
 if(f<.5)p=vec2(mix(-7.4,7.8,s),1.85+.85*sin(s*9.6+.1+t*.050)+.38*sin(s*19.-t*.085+1.7));
 else if(f<1.5)p=vec2(mix(-12.,12.,s),4.1+1.3*sin(s*8.3+3.4-t*.040)+.7*sin(s*17.+t*.07));
 else p=vec2(mix(-4.2,4.6,s),1.15+.42*sin(s*7.4+3.9+t*.055)+.18*sin(s*15.-t*.10));
 float wild=.30+.80*smoothstep(.28,.66,tn(vec2(s*4.6+f*11.3+2.,t*.050+f*3.7)));float z=f<.5?1.:f<1.5?1.75:.55;
 float a=s*(f<1.5?31.:24.)+t*.30+f*2.1+2.2*tn(vec2(s*5.,t*.07+f)),b=s*83.-t*.52+f*5.+2.*tn(vec2(s*13.,t*.1+f*3.));
 p+=wild*z*(vec2(.56*sin(a),.60*cos(a+.7))+vec2(.115*sin(b),.150*cos(b+.9)));p.y=.55+log(1.+exp((p.y-.55)*3.2))/3.2;return p;}
vec2 see(vec2 g,float up){float y=.43/g.y;return vec2(1.12*g.x/g.y*(1.-.10*up*y),-.118+y*(1.+up));}
void main(){float f=floor(float(gl_InstanceID)/${SHEETS}.),n=float(gl_InstanceID)-f*${SHEETS}.,s=float(gl_VertexID/2)/${STEPS}.,up=float(gl_VertexID%2);vec2 g=path(s,f),e=path(s+.0009,f)-g;float side=(n-${(SHEETS - 1) / 2}.)/${(SHEETS - 1) / 2}.;
 float cut=abs(g.x*e.y-g.y*e.x)/(length(g)*length(e)+1e-6);g+=normalize(vec2(-e.y,e.x))*side*.120*(f<.5?1.:f<1.5?2.2:.6)*(.6+.9*tn(vec2(s*21.,T*.08+f)));
 float tall=(f>.5&&f<1.5?1.:1.05)*(.72+.62*tn(vec2(s*9.+f*4.,T*.06)))*(1.-.16*side);
 vec2 u=see(g,up*tall);q=vec3(s,up,f);k=vec3(exp(-side*side*2.2)*cut/(cut*cut+.045),g.y,side);gl_Position=vec4(((u*R.y+.5*R-O)/V)*2.-1.,0.,1.);}`;
const LIGHT = `in vec3 q;in vec3 k;
void main(){float s=q.x,v=q.y,f=q.z;float L=mix(16.,24.,step(.5,f)*step(f,1.5));L=mix(L,9.,step(1.5,f));float m=s*L+k.z*.03; // metres of ribbon, so to speak
 // patches of light that wander, a pulse that runs along, and fine rays, soft, hardly there where the ribbon is calm
 float patch_=smoothstep(.16,.72,tn(vec2(m*.42+f*7.,T*.045+f*2.)))*.85+.15;float w=mod(T,14.)/14.;float run=exp(-pow((s-mix(-.15,1.2,w))*7.5,2.));
 float ray=.62+.38*tn(vec2(m*3.1+T*.10,f*5.+T*.07));ray*=.70+.55*tn(vec2(m*8.5-T*.16,f*9.+T*.10+v*.5));ray*=.86+.28*tn(vec2(m*23.+T*.22,f*3.+v*.8));
 float reach=.55+.75*tn(vec2(m*1.7-T*.06,f*4.+T*.05));float h=v/reach;
 float body=smoothstep(.0,.050,v)*(exp(-h*4.6)*1.05+.40*exp(-h*1.15))*smoothstep(1.,.45,v);
 vec3 c=mix(vec3(.34,1.,.46),vec3(.07,.92,.42),smoothstep(.02,.24,h));c=mix(c,vec3(.10,.50,.62),smoothstep(.20,.42,h));c=mix(c,vec3(.56,.27,1.10),smoothstep(.30,.60,h));c=mix(c,vec3(1.10,.34,.86),smoothstep(.56,1.0,h)); // green, then violet, then a touch of pink at the very top
 vec3 hem=vec3(.95,.24,.52)*smoothstep(0.,.018,v)*smoothstep(.075,.025,v)*(.06+.55*run);
 float far=exp(-k.y*.13);c=mix(c*vec3(1.35,.95,.55),c,far); // low on the horizon the air turns it yellow
 float l=k.x*patch_*ray*(.78+.80*run)*mix(1.,.62,step(1.5,f))*mix(1.,.80,step(.5,f)*step(f,1.5))*far;l*=smoothstep(0.,.06,s)*smoothstep(1.,.94,s);
 o=vec4((c*body+hem*.5)*l*.0385,0.);}`;

export const AURORA = {
  still: [
    // A: the sky without its lights; how much of it a mountain hides
    `void main(){vec2 u=here();vec3 c=mix(vec3(.0078,.0100,.0290),vec3(.0024,.0028,.0150),smoothstep(-.12,.45,u.y));c+=vec3(.0040,.0016,.0062)*fbm(u*vec2(.7,1.6)+4.);float a=0.;
 for(int k=0;k<3;k++){float t=float(k)/2.;float x=u.x+float(k)*5.3+2.;float m=mtn(x,mix(-.060,-.142,t),mix(.25,.12,t),mix(.8,1.3,t),float(k)*6.+3.);float e=smoothstep(-.0014,.0014,m-u.y);a=max(a,e);
  c=mix(c,mix(vec3(.0030,.0062,.0120),vec3(.0007,.0014,.0030),pow(t,.6))+vec3(.0022,.0050,.0075)*(1.-t)*smoothstep(0.,.12,m-u.y),e);}
 o=vec4(c,a);}`,
    // B: the stars; the snow left in the gullies, brighter near the tops
    `void main(){vec2 u=here();vec3 s=pow(stars(u,11.,.0011),vec3(1.7))*5.5+pow(stars(u+4.,64.,.018),vec3(1.5))*.55;float w=0.;
 for(int k=0;k<3;k++){float t=float(k)/2.;float x=u.x+float(k)*5.3+2.,y=mix(-.060,-.142,t),a=mix(.25,.12,t),f=mix(.8,1.3,t),z=float(k)*6.+3.;float m=mtn(x,y,a,f,z);float d=m-u.y;if(d>0.){float sl=(mtn(x+.02,y,a,f,z)-mtn(x-.02,y,a,f,z))/.04;
  float gully=ridge(vec2(x*13.+sl*d*9.+fbm(vec2(x*9.,d*30.))*1.6,d*7.+float(k)*4.));float top=smoothstep(.085,.0,d)*smoothstep(-.10,.02,m);w=smoothstep(.40,.80,gully-.30+top*.62)*top*(.35+.65*smoothstep(.45,-.45,sl))*(1.-t);}}
 o=vec4(s,w);}`,
  ],
  // a faint green breath above the horizon; the ribbons are added to it
  soft: `void main(){vec2 u=here();o=vec4(vec3(.003,.013,.012)*exp(-abs(u.y+.03)*7.)*(.7+.6*tf(vec2(u.x*.8+T*.02,u.y*2.),3)),1.);}`,
  mesh: { vertex: RIBBON, fragment: LIGHT, points: (STEPS + 1) * 2, copies: 3 * SHEETS },
  fine: true,
  live: `
// a blurred level read with a smooth curve: read plainly, its large pixels would show as the light moves
vec3 haze(vec2 q,float l){vec2 n=vec2(textureSize(F,int(l))),p=q*n-.5,f=fract(p);p-=f;vec2 a=f*f,b=a*f,w0=(1.-3.*f+3.*a-b)/6.,w1=(4.-6.*a+3.*b)/6.,w3=b/6.,w2=1.-w0-w1-w3,g0=w0+w1,g1=w2+w3,h0=(p-.5+w1/g0)/n,h1_=(p+1.5+w3/g1)/n;
 return (textureLod(F,vec2(h0.x,h0.y),l).rgb*g0.x+textureLod(F,vec2(h1_.x,h0.y),l).rgb*g1.x)*g0.y+(textureLod(F,vec2(h0.x,h1_.y),l).rgb*g0.x+textureLod(F,vec2(h1_.x,h1_.y),l).rgb*g1.x)*g1.y;}
vec3 light(vec2 q,float blur){return haze(q,floor(max(blur,1.)+.5))*.74+haze(q,3.)*.26+haze(q,5.)*.16+haze(q,6.)*.06;}
vec3 above(vec2 p,float blur){vec2 q=UV(p);vec4 a=textureLod(A,q,min(blur,1.)),b=textureLod(B,q,min(blur,2.));vec3 l=light(q,blur);float tw=.62+.38*sin(T*(1.5+3.*h1(floor(p*11.)))+40.*h1(floor(p*11.)+3.));
 vec3 g=haze(vec2(q.x,.74),5.);vec3 land=a.rgb+b.a*(g*.42+vec3(.0050,.0085,.0150));land+=g*.018;vec3 sky=a.rgb+b.rgb*tw*(1.-min(1.,dot(l,vec3(.9))))+l;return mix(sky,land,a.a);}
void main(){vec2 u=here();float wl=-.165;vec3 c;
 if(u.y>wl){c=above(u,0.);
  // a star that falls, now and then
  float s=mod(T+3.,9.5);if(s<.8){float id=floor((T+3.)/9.5);vec2 a=vec2(mix(-1.7,1.9,h1(vec2(id,2.))),.47),dir=normalize(vec2(h1(vec2(id,5.))<.5?-1.:1.,-.46));vec2 q=u-a-dir*s*.95;float al=dot(q,dir),ac=abs(dot(q,vec2(-dir.y,dir.x)));c+=vec3(.85,.95,1.)*exp(-ac*ac*2.6e5)*smoothstep(-.26,0.,al)*step(al,0.)*1.5*sin(s/.8*3.1416)*(1.-textureLod(A,UV(u),0.).a);}}
 else{float dy=wl-u.y;float z=1./(dy+.045);c=vec3(0.);
  // small waves that come towards us; each point gives back a stretched piece of sky
  vec2 w=vec2(u.x*z*.62,z*2.1);float ph=tn(w*vec2(.9,.55)+T*.06)*5.;
  // a wave thinner than a pixel is not drawn: it would only crackle
  float px=2.1*z*z/R.y;vec4 see=exp(-pow(vec4(4.,6.,10.,17.)*px*.75,vec4(2.)));float tx=see.x*sin(w.x*5.1+w.y*3.7+T*1.10+ph)+see.y*.7*sin(w.x*-8.3+w.y*6.1+T*1.65+ph*1.7)+see.z*.45*sin(w.x*15.+w.y*11.-T*2.3+ph*.6);float ty=see.y*sin(w.y*5.3+w.x*1.1+T*1.35+ph*1.2)+see.z*.7*sin(w.y*9.7-w.x*2.3+T*1.95+ph)+see.w*.5*sin(w.y*17.+w.x*4.+T*2.9-ph);float calm=.35+.65*smoothstep(.30,.65,tn(w*vec2(.35,.30)-T*.03));
  vec2 off=vec2(tx*.0065,ty*.0135)*calm*(.35+dy*5.2);
  for(int i=0;i<5;i++){float k=(float(i)-2.)*.4;vec2 p=vec2(u.x,wl+dy*1.32)+off+vec2(0.,k*(.006+dy*.12));c+=above(vec2(p.x,max(p.y,wl+.002)),1.6+dy*2.6)*.2;}
  c*=mix(.82,.52,smoothstep(0.,.33,dy));c+=vec3(.0012,.0030,.0062);vec3 g=haze(vec2(UV(u).x,.72),4.);c+=g*pow(max(0.,ty*.30+tx*.10),4.)*.10*calm*smoothstep(.01,.12,dy);}
 // mist that slides on the water
 float ms=tf(vec2(u.x*1.5-T*.035,u.y*9.+T*.02),4);vec3 g2=haze(vec2(UV(u).x,.70),6.);c+=(g2*.20+vec3(.005,.009,.015))*exp(-pow((u.y-wl-.004)*34.,2.))*smoothstep(.25,.75,ms)*1.3;
 fin(c*1.30);}`,
};
