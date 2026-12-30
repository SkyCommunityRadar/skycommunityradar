// Seasons and volcano, same realistic light as the others: forests in the mist, snow, molten rock. Replaces the drawings of
// the same name.
const FOREST=`
float px(){return 1.1/R.y;}
float cone(vec2 u,vec2 p,float h,float s){float t=(u.y-p.y)/h;if(t<-.05||t>1.02)return 0.;float N=11.+floor(h1(vec2(s,4.))*6.);float k=(1.-t)*N;float saw=fract(k);float w=h*(.20+.05*h1(vec2(s,7.)))*pow(max(1.-t,0.),.92)*(.50+.50*saw);w*=.80+.42*n(vec2(u.y*260./(h*14.+.4)+s*9.,s+step(p.x,u.x)*3.));w+=h*.004;return smoothstep(px(),-px(),abs(u.x-p.x+(n(vec2(u.y*40.,s))-.5)*h*.012)-w);}
float gnd(float x,float y0,float amp,float f,float s){return y0+amp*(fbm(vec2(x*f,s))-.5)*2.;}
// x: how much of the forest covers the point, y: height inside it (0 foot, 1 top), z: number of the tree
vec3 forest(vec2 u,float y0,float amp,float f,float s,float cell,float h){vec3 r=vec3(0);float b=gnd(u.x,y0,amp,f,s);r=vec3(smoothstep(px(),-px(),u.y-b),0.,0.);for(int row=0;row<2;row++){float c=cell*(row==0?1.:.73);float i=floor(u.x/c+float(row)*.37);for(int k=-3;k<4;k++){float j=i+float(k);float q=h1(vec2(j,s+float(row)*31.));if(q<.12)continue;float x=(j-float(row)*.37+.5+(h1(vec2(j,s+3.))-.5)*.9)*c;float hh=h*mix(.42,1.,pow(h1(vec2(j,s+6.)),1.4));float y=gnd(x,y0,amp,f,s)-hh*.08;float m=cone(u,vec2(x,y),hh,j+s);if(m>r.x){r=vec3(m,clamp((u.y-y)/hh,0.,1.),q);}}}return r;}
`;
Object.assign(SH,{
fond_automne:FOREST+`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec2 sun=vec2(-.62,.16);float ds=length((u-sun)*vec2(.6,1.));
 vec3 c=mix(vec3(.46,.27,.16),vec3(.10,.14,.21),smoothstep(.0,.55,u.y+.05*abs(u.x-sun.x)));c+=vec3(1.1,.66,.30)*exp(-ds*3.2)*.8+vec3(1.4,1.1,.75)*exp(-ds*22.)*1.5;
 c+=vec3(.55,.36,.22)*smoothstep(.45,.8,fbm(vec2(u.x*1.1+u.y*2.,u.y*8.)+3.))*.3*smoothstep(.05,.3,u.y);
 for(int k=0;k<7;k++){float t=float(k)/6.;float y0=mix(.10,-.50,pow(t,1.15)),h=mix(.035,.36,pow(t,1.5));vec3 m=forest(u,y0,mix(.07,.05,t),mix(1.7,.7,t),float(k)*7.3+2.,mix(.016,.115,pow(t,1.4)),h);
  vec3 a=mix(vec3(.60,.38,.23),vec3(.030,.014,.008),pow(t,.62));vec3 leaf=m.z<.45?vec3(.62,.20,.045):m.z<.75?vec3(.74,.36,.06):vec3(.36,.10,.035);a=mix(a,leaf*mix(.95,.42,t),smoothstep(.1,.55,t)*step(.001,m.y)*(.35+.65*m.y));
  a+=vec3(1.,.5,.18)*m.y*exp(-abs(u.x-sun.x)*1.1)*.24*(1.-.5*t);a*=.45+1.0*fbm(u*mix(70.,30.,t)+m.z*20.);a*=mix(1.,.42,smoothstep(.45,1.,t));
  vec3 fog=mix(vec3(.72,.43,.24),vec3(.20,.115,.075),t)*(.7+.75*exp(-abs(u.x-sun.x)*.9));float fg=smoothstep(y0+h*.55,y0-.07,u.y)*(.86-.62*t)*(.55+.75*fbm(vec2(u.x*1.6+float(k)*4.,u.y*5.)));c=mix(c,mix(a,fog,clamp(fg,0.,1.)),m.x);}
 fin(c*.92,u);}`,
fond_halloween:FOREST+`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec2 M=vec2(.46,.115);float d=length(u-M);
 vec3 c=mix(vec3(.135,.052,.060),vec3(.010,.009,.020),smoothstep(-.1,.5,u.y));c+=vec3(.85,.34,.12)*exp(-d*3.6)*.42+vec3(1.,.55,.26)*exp(-d*13.)*.35;c+=pow(stars(u,15.,.0009),vec3(1.7))*1.6*smoothstep(.3,.9,d);
 float R0=.215;vec2 q=(u-M)/R0;float z=sqrt(max(0.,1.-dot(q,q)));float mar=smoothstep(.42,.62,fbm(q*1.2+vec2(4.3,1.2)));float cr=fbm(q*7.+3.);vec3 mo=mix(vec3(1.5,.92,.48),vec3(.62,.31,.15),mar*.8)*(.68+.55*cr)*(.55+.45*z);c=mix(c,mo*.86,smoothstep(R0+.0015,R0-.0015,d));
 float ci=fbm(vec2(u.x*1.1+u.y*2.4,u.y*11.)+7.);c=mix(c,vec3(.075,.03,.036)+vec3(.55,.22,.09)*exp(-d*3.5)*.5,smoothstep(.5,.74,ci)*.72*smoothstep(-.05,.12,u.y));
 for(int k=0;k<6;k++){float t=float(k)/5.;float y0=mix(.015,-.53,pow(t,1.1)),h=mix(.07,.60,pow(t,1.5));vec3 m=forest(u,y0,mix(.05,.05,t),mix(1.5,.6,t),float(k)*9.1+5.,mix(.026,.17,pow(t,1.35)),h);
  vec3 a=mix(vec3(.105,.045,.050),vec3(.0025,.002,.0035),pow(t,.5));vec3 fog=mix(vec3(.33,.14,.10),vec3(.085,.036,.042),t)*(.55+1.1*exp(-abs(u.x-M.x)*1.2));float fg=smoothstep(y0+h*.62,y0-.06,u.y)*(.9-.35*t)*(.4+.95*fbm(vec2(u.x*1.4+float(k)*3.,u.y*5.)));c=mix(c,mix(a,fog,clamp(fg,0.,1.)),m.x);}
 fin(c*1.12,u);}`,
fond_noel:FOREST+`float m0(float z){return z*37.;}
float peak(float x){return .045+.36*pow(ridge(vec2(x*.72+.6,3.7)),2.4)+.02*ridge(vec2(x*6.,8.));}
void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec3 c=mix(vec3(.036,.055,.118),vec3(.004,.008,.026),smoothstep(-.05,.5,u.y));c+=(pow(stars(u,14.,.0010),vec3(1.7))*2.4+pow(stars(u+4.,60.,.018),vec3(1.5))*.3)*smoothstep(.02,.25,u.y);
 for(int L=0;L<2;L++){float o=float(L)*4.3,sc=L==0?1.:.62;float y=(peak(u.x*1.05+o)-.045)*sc+(L==0?.045:-.03),e=.006;float m=smoothstep(px(),-px(),u.y-y);float dn=max(y-u.y,0.);
  vec2 q=vec2(u.x*5.2+dn*3.*sin(u.x*4.+o),dn*2.6+o);q+=vec2(fbm(q*1.3),fbm(q*1.3+8.))*.5;float g=ridge(q+vec2(.05,0.))-ridge(q-vec2(.05,0.));float sl=(peak((u.x+e)*1.05+o)-peak((u.x-e)*1.05+o))/(2.*e);float li=clamp(.46+g*2.6+sl*.32,0.,1.);
  vec3 sn=mix(vec3(.016,.026,.062),vec3(.21,.27,.42),li*li);sn=mix(sn,vec3(.014,.019,.040),smoothstep(.56,.72,ridge(q*vec2(1.9,1.2)+5.))*smoothstep(.02,.12,dn)*.85);sn=mix(sn,L==0?vec3(.062,.088,.165):vec3(.050,.072,.140),smoothstep(.02,.30,dn)*.85);c=mix(c,sn,m);}
 float v=gnd(u.x,-.115,.02,.8,4.);vec3 val=mix(vec3(.070,.098,.180),vec3(.022,.032,.07),smoothstep(v,v-.3,u.y))*(.8+.4*fbm(u*vec2(3.,16.)));val+=vec3(.85,.40,.13)*exp(-length((u-vec2(.42,-.135))*vec2(3.1,11.)))*.34;c=mix(c,val,smoothstep(.004,-.004,u.y-v));
 for(int k=0;k<5;k++){float t=float(k)/4.;float y0=mix(-.185,-.60,pow(t,.9))+.13*smoothstep(1.1,2.6,abs(u.x-.4));float h=mix(.05,.52,pow(t,1.35));vec3 f=forest(u,y0,.03,.8,float(k)*8.7+3.,mix(.024,.15,pow(t,1.2)),h);
  vec3 a=mix(vec3(.026,.040,.085),vec3(.0022,.0038,.0095),pow(t,.5));float gr=fbm(vec2(u.x*mix(90.,40.,t),u.y*mix(160.,80.,t))+m0(f.z));a+=mix(vec3(.05,.065,.11),vec3(.085,.11,.18),t)*smoothstep(.46,.72,gr)*step(.001,f.y)*(.35+.65*f.y);if(f.y<.001)a=mix(vec3(.060,.085,.160),vec3(.035,.050,.098),t)*(.75+.5*fbm(u*vec2(3.,14.)));
  vec3 fog=vec3(.060,.085,.160);c=mix(c,mix(a,fog,clamp(smoothstep(y0+h*.5,y0-.03,u.y)*(.75-.6*t),0.,1.)),f.x);}
 fin(c*1.2,u);}`,
fond_volcan:`vec2 vor(vec2 p){vec2 i=floor(p),f=fract(p),mr=vec2(0),mc=vec2(0);float md=9.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y),r=g+h2(i+g)-f;float d=dot(r,r);if(d<md){md=d;mr=r;mc=g;}}float e=9.;for(int y=-2;y<3;y++)for(int x=-2;x<3;x++){vec2 g=mc+vec2(x,y),r=g+h2(i+g)-f;if(dot(mr-r,mr-r)>1e-5)e=min(e,dot(.5*(mr+r),normalize(r-mr)));}return vec2(e,h1(i+mc+3.));}
vec3 heat(float t){return vec3(2.6,.72,.10)*pow(t,1.35)+vec3(1.6,1.2,.45)*pow(t,4.5);}
void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;float hz=.085;vec3 c=mix(vec3(.17,.034,.014),vec3(.008,.004,.006),smoothstep(hz,.5,u.y));float sm=fbm(vec2(u.x*1.1,u.y*2.3)+vec2(fbm(u*2.+3.),1.)*1.2);c*=.35+1.5*smoothstep(.3,.78,sm);c+=vec3(.95,.23,.05)*exp(-abs(u.y-hz)*9.)*(.10+.5*exp(-pow((u.x-.45)*1.1,2.)))*(.5+sm);
 // far slope, with rivers of lava
 float sl=hz+.02+.21*exp(-pow((u.x-.45)*1.25,2.))-.05*smoothstep(.0,.13,.13-abs(u.x-.45))+.035*(fbm(vec2(u.x*5.,2.))-.5);if(u.y<sl){vec3 a=vec3(.009,.005,.006)*(1.+2.*fbm(u*24.));vec2 q=vec2((u.x-.45)/(sl-u.y+.055)+ (fbm(u*9.)-.5)*1.1,u.y);float rv=exp(-pow(abs(fract(q.x*.62+.23)-.5)*13.,2.))*step(abs(q.x),2.3)*smoothstep(sl-.21,sl-.01,u.y)*(.5+.6*fbm(vec2(q.x*3.,u.y*30.)));a+=heat(rv*.8);a=mix(a,vec3(.20,.05,.022),smoothstep(sl,hz-.02,u.y)*.5);c=mix(c,a,smoothstep(px0(),-px0(),u.y-sl));}
 // crust that breaks, seen flat to the horizon
 if(u.y<hz){float z=.17/(hz-u.y+.012);vec2 p=vec2(u.x*z*1.15,z*1.7+1.);vec2 w=p+(vec2(fbm(p*1.7),fbm(p*1.7+9.))-.5)*1.0;vec2 a=vor(w*1.25),b=vor(w*3.6+7.);float riv=smoothstep(.52,.74,fbm(vec2(p.x*.55,p.y*.34)+vec2(6.,2.)));float f=fbm(p*9.);
  float hot=exp(-a.x*mix(30.,9.,riv))*mix(.62,1.,riv)+.42*exp(-b.x*26.)*(.08+.9*riv);hot*=.35+1.0*f;hot=clamp(hot,0.,1.);vec3 rock=vec3(.016,.012,.013)*(.5+2.1*pow(fbm(p*6.+a.y*9.),1.6))*(1.+1.1*smoothstep(.02,.2,a.x));rock+=vec3(.42,.075,.016)*exp(-a.x*7.)*(.10+.42*riv);
  vec3 g=rock+heat(hot)*(.30+.55*riv);g=mix(g,vec3(.17,.036,.014)*(.45+.8*exp(-pow((u.x-.45)*.9,2.))),exp(-(hz-u.y)*17.)*.8);c=mix(c,g,smoothstep(.0,.004,hz-u.y));}
 fin(c*.95,u);}`.replace('vec2 vor','float px0(){return 1.2/R.y;}\nvec2 vor'),
});
Object.assign(OVER,{
 fond_automne(c){plane(c,.62,.27,46,.05,'#3A2A26')},
 fond_halloween(c){plane(c,.40,.165,64,.06,'#120708');lighter(c,()=>{glow(c,X(.467),Y(.17),7,'255,70,60',.8)})},
 fond_noel(c){seed=77;lighter(c,()=>{for(let i=0;i<150;i++){const r=Math.pow(rnd(),1.2),a=rnd()*6.28;const x=.42+Math.cos(a)*r*.58,y=-.142+Math.sin(a)*r*.032-.01*r;glow(c,X(x),Y(y),R_(2,5),rnd()<.75?'255,176,84':'255,214,160',R_(.55,1))}
   for(let i=0;i<620;i++){const d=Math.pow(rnd(),3);glow(c,X(R_(-2.5,2.5)),Y(R_(-.5,.5)),1.6+d*11,'226,236,255',.16+.42*rnd()*(1-d*.6))}});plane(c,-.55,.29,40,.05,'#0A1024');lighter(c,()=>{glow(c,X(-.5),Y(.2935),9,'255,250,240',1);glow(c,X(-.59),Y(.292),6,'255,70,70',.9)})},
 fond_volcan(c){seed=31;lighter(c,()=>{for(let i=0;i<230;i++){const x=R_(-2.5,2.5),y=R_(-.4,.5);glow(c,X(x),Y(y),R_(1.2,3.8),'255,120,40',R_(.2,.85))}glow(c,X(.45),Y(.268),150,'255,110,40',.42)});plane(c,-.72,.29,50,.05,'#0B0506');lighter(c,()=>glow(c,X(-.67),Y(.2935),8,'255,245,230',.9))},
 fond_valentin(c){const l=(x0,y0,x1,y1)=>{for(let i=0;i<6;i++)contrail(c,t=>{const s=Math.pow((t+i/960),1.7);return[X(x1+(x0-x1)*s),Y(y1+(y0-y1)*s+.02*Math.sin(s*3))]},2.2,13,.30)};l(-2.7,.02,.30,.235);l(-2.7,-.05,.42,.175);c.save();for(const[x,y]of[[.33,.237],[.45,.177]]){plane(c,x,y,46,.07,'#5A3350')}c.restore()},
});
