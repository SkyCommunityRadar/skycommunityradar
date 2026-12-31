/** Black volcanic glass, broken and mended with rose gold. A lamp passes over the polished stone; every 12 seconds molten gold leaves the
 *  heart of the break, fills every crack, then cools down into metal. */
export const RELIEF = `
vec2 jag(vec2 p){return p+(vec2(fbm(p*1.3+3.),fbm(p*1.3+19.))-.5)*.75+(vec2(n(p*11.),n(p*11.+7.))-.5)*.05+(vec2(n(p*31.),n(p*31.+7.))-.5)*.016;}
// edges of broken pieces, each one with its own width, some of them closed
float crack(vec2 p,float k,float open){vec2 i=floor(p),f=fract(p);vec2 mr=vec2(0),mc=vec2(0);float md=9.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y),r=g+h2(i+g+k)-f;float d=dot(r,r);if(d<md){md=d;mr=r;mc=g;}}
 float best=0.;for(int y=-2;y<3;y++)for(int x=-2;x<3;x++){vec2 g=mc+vec2(x,y),r=g+h2(i+g+k)-f;if(dot(mr-r,mr-r)<1e-5)continue;float d=dot(.5*(mr+r),normalize(r-mr));vec2 id=i+i+mc+g;float q=h1(id*.37+k);float w=q<open?WD*mix(.0045,.030,pow(h1(id*.71+k+3.),2.6)):0.;if(w>0.)best=max(best,exp(-pow(d/w,2.)));}return best;}
float relief(vec2 u){vec2 p=jag(u*mat2(.88,.47,-.47,.88)*vec2(.9,1.45)+vec2(3.3,1.7));return max(crack(p*1.05,5.,.72),.8*crack(p*2.3+4.,41.,.20));}
`;
export const OBSIDIAN = {
  still: [
    // A: height of the gold, its slope
    `#define WD 1.
${RELIEF}void main(){vec2 u=here();float e=1.3/R.y;float h=relief(u);vec2 g=vec2(relief(u+vec2(e,0))-h,relief(u+vec2(0,e))-h);o=vec4(h,g*.5+.5,1.);}`,
    // B: the glass: its bands, its shell-like waves (slope), old closed cracks
    `#define WD 1.
${RELIEF}float fw(vec2 p){vec2 q=vec2(fbm(p+vec2(1.7,9.2)),fbm(p+vec2(8.3,2.8)));vec2 r=vec2(fbm(p+3.2*q+vec2(1.7,9.2)),fbm(p+3.2*q+vec2(8.3,2.8)));return fbm(p+2.6*r);}
float shell(vec2 u){vec2 p=u+vec2(n(u*.8+2.),n(u*.8+12.))*.9;float a=length(p-vec2(-1.3,1.3)),b=length(p-vec2(1.9,-.9));float k=smoothstep(.35,.65,n(u*.6+5.));return mix(sin(a*9.)*.10+sin(a*23.)*.016,sin(b*8.)*.10+sin(b*19.)*.018,k)+n(u*1.4)*.42+n(u*3.1+4.)*.09;}
void main(){vec2 u=here();float e=.004;float f=fw(u*.8+2.),h=shell(u);vec2 g=vec2(shell(u+vec2(e,0.))-h,shell(u+vec2(0.,e))-h)/e;float sm=crack(jag(u*vec2(1.3,2.2)+9.)*1.6,77.,.4);o=vec4(f,g*.16+.5,sm);}`,
    // C: the way the gold has to go from the heart of the break; grain of the metal; the light it throws close by, and further away
    `void main(){vec2 u=here();float w=length((u-vec2(-.15,.02))*vec2(1.,1.25));w+=(fbm(u*2.1+6.)-.5)*.55;float near=0.,far=0.;for(int i=0;i<90;i++){float k=(float(i)+.5)/90.,a=float(i)*2.39996;vec2 d=vec2(cos(a),sin(a));near+=textureLod(A,UV(u+d*sqrt(k)*.046),log2(R.y*.0075)).r*(1.-k);far+=textureLod(A,UV(u+d*k*.24),log2(R.y*.026)).r*(1.-k);}o=vec4(w,n(u*170.),near/45.*2.2,far/45.*2.);}`,
  ],
  live: `
void main(){vec2 u=here();vec2 q=UV(u);vec4 a=texture(A,q),b=texture(B,q),w=texture(C,q);float s=mod(T,12.);
 // the lamp: a long window of light and a thin one beside it, that slide over the polished glass
 float lx=1.9*sin(T*.42),ly=.55*cos(T*.31);vec3 L=normalize(vec3(vec2(lx,ly+.35)-u,.62));vec2 sg=(b.yz-.5)/.16;vec3 G=normalize(vec3(-sg*.20,1.));
 float ex=u.x+u.y*.42-2.1*sin(T*.30)-sg.x*.62-sg.y*.20,ey=u.y+sg.y*.42;float win=smoothstep(.34,.16,abs(ex))*smoothstep(.60,.10,abs(ey)),win2=smoothstep(.030,.012,abs(ex-.47))*smoothstep(.60,.10,abs(ey))*.8;float shine=win+win2;
 vec3 c=mix(vec3(.0012,.0012,.0018),vec3(.0098,.0098,.0142),smoothstep(.36,.74,b.x));c+=vec3(.040,.044,.058)*shine*(.45+.8*smoothstep(.36,.72,b.x));c+=vec3(.05,.051,.06)*b.w*(.22+1.2*shine);
 // how hot the gold is here: it arrives, burns, cools down
 float age=s-1.2-w.x*1.75;float beat=smoothstep(0.,.22,age);float heat=beat*exp(-max(age,0.)*.62)*(1.-smoothstep(9.8,12.,s));float front=beat*exp(-pow(age-.20,2.)*26.);float dust=tf(u*6.,3);float run=tn(vec2(w.x*9.-T*2.4,dust*8.));heat*=.72+.5*run;
 // cold: polished metal in relief
 vec3 N_=normalize(vec3(-(a.yz-.5)*2.*1.9,1.));float df=max(0.,dot(N_,L));vec3 r2=reflect(vec3(0.,0.,-1.),N_);float sp=pow(max(0.,dot(r2,L)),16.);float env=smoothstep(.42,.02,abs(r2.x*.9+r2.y*.5+u.x*.35-1.05*sin(T*.36)));
 vec3 au=mix(vec3(.085,.026,.016),vec3(.80,.345,.21),df*1.05);au+=vec3(1.5,.98,.76)*(sp*1.1+env*.42);au*=.86+.28*w.y;
 // hot: from white to orange to dark red, with a skin that moves
 float sk=tn(vec2(w.x*26.-T*3.1,dust*34.+w.y));vec3 hot=mix(vec3(.55,.045,.008),vec3(2.6,.72,.11),smoothstep(.05,.45,heat));hot=mix(hot,vec3(4.4,2.7,1.25),smoothstep(.45,1.0,heat+front*.5));hot*=.60+.75*sk;
 float k=smoothstep(.2,.55,a.x);vec3 metal=mix(au,hot,smoothstep(.02,.22,heat));c=mix(c,metal,k);
 // its light on the glass: strong right beside the crack, then a faint glow that the waves of the stone catch
 float close=w.z*(1.-k),wide=w.w*(1.-k*.7);c+=vec3(1.55,.42,.075)*close*(heat*.62+front*1.25);c+=vec3(1.10,.25,.045)*wide*(heat*.55+front*1.25)*(.55+1.1*max(0.,G.x*.8-G.y*.6+.3));c+=vec3(.5,.19,.1)*close*.03;
 // sparks where the gold arrives, dust that shines in the lamp
 for(int i=0;i<2;i++){float f=float(i);vec2 cg=u*mix(15.,24.,f)+vec2(sin(T*1.1+u.y*9.)*.25,-T*mix(1.0,1.7,f))+f*7.,ci=floor(cg);vec2 r=h2(ci);vec2 z=(fract(cg)-.2-.6*r)*vec2(1.,.45);float sf=exp(-dot(z,z)*mix(900.,520.,f))*step(.80,h1(ci+3.));c+=vec3(3.6,1.35,.32)*sf*smoothstep(.05,.45,front*1.2+heat*.35)*smoothstep(.01,.12,w.w)*(.5+.5*sin(T*9.+r.x*40.));}
 for(int i=0;i<2;i++){float f=float(i);vec2 dg=u*mix(8.,4.5,f)+vec2(T*.09,T*(.05+.03*f))+f*9.,di=floor(dg);vec2 z=h2(di+f*5.);float dd=length(fract(dg)-.25-.5*z);float tw=pow(.5+.5*sin(T*(1.+2.*z.x)+z.y*40.),3.);c+=vec3(1.,.66,.44)*exp(-dd*dd*mix(1400.,2600.,f))*step(.70,h1(di+8.))*tw*(.14+1.1*win);}
 // stars of light on the gold when the lamp is right
 c+=vec3(1.6,1.1,.85)*pow(sp,3.)*k*smoothstep(.80,.97,w.y)*3.;
 fin(c*1.22);}`,
};
