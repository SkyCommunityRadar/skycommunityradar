// Forests in the mist (FOREST, used by the seasons) and molten rock.
const FOREST=`
float px(){return 1.1/R.y;}
float cone(vec2 u,vec2 p,float h,float s){float t=(u.y-p.y)/h;if(t<-.05||t>1.02)return 0.;float N=11.+floor(h1(vec2(s,4.))*6.);float k=(1.-t)*N;float saw=fract(k);float w=h*(.20+.05*h1(vec2(s,7.)))*pow(max(1.-t,0.),.92)*(.50+.50*saw);w*=.80+.42*n(vec2(u.y*260./(h*14.+.4)+s*9.,s+step(p.x,u.x)*3.));w+=h*.004;return smoothstep(px(),-px(),abs(u.x-p.x+(n(vec2(u.y*40.,s))-.5)*h*.012)-w);}
float gnd(float x,float y0,float amp,float f,float s){return y0+amp*(fbm(vec2(x*f,s))-.5)*2.;}
// x: how much of the forest covers the point, y: height inside it (0 foot, 1 top), z: number of the tree
vec3 forest(vec2 u,float y0,float amp,float f,float s,float cell,float h){vec3 r=vec3(0);float b=gnd(u.x,y0,amp,f,s);r=vec3(smoothstep(px(),-px(),u.y-b),0.,0.);for(int row=0;row<2;row++){float c=cell*(row==0?1.:.73);float i=floor(u.x/c+float(row)*.37);for(int k=-3;k<4;k++){float j=i+float(k);float q=h1(vec2(j,s+float(row)*31.));if(q<.12)continue;float x=(j-float(row)*.37+.5+(h1(vec2(j,s+3.))-.5)*.9)*c;float hh=h*mix(.42,1.,pow(h1(vec2(j,s+6.)),1.4));float y=gnd(x,y0,amp,f,s)-hh*.08;float m=cone(u,vec2(x,y),hh,j+s);if(m>r.x){r=vec3(m,clamp((u.y-y)/hh,0.,1.),q);}}}return r;}
`;
Object.assign(SH,{
fond_volcan:`vec2 vor(vec2 p){vec2 i=floor(p),f=fract(p),mr=vec2(0),mc=vec2(0);float md=9.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y),r=g+h2(i+g)-f;float d=dot(r,r);if(d<md){md=d;mr=r;mc=g;}}float e=9.;for(int y=-2;y<3;y++)for(int x=-2;x<3;x++){vec2 g=mc+vec2(x,y),r=g+h2(i+g)-f;if(dot(mr-r,mr-r)>1e-5)e=min(e,dot(.5*(mr+r),normalize(r-mr)));}return vec2(e,h1(i+mc+3.));}
vec3 heat(float t){return vec3(2.6,.72,.10)*pow(t,1.35)+vec3(1.6,1.2,.45)*pow(t,4.5);}
void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;float hz=.085;vec3 c=mix(vec3(.17,.034,.014),vec3(.008,.004,.006),smoothstep(hz,.5,u.y));float sm=fbm(vec2(u.x*1.1,u.y*2.3)+vec2(fbm(u*2.+3.),1.)*1.2+T*.07);c*=.35+1.5*smoothstep(.3,.78,sm);c+=vec3(.95,.23,.05)*exp(-abs(u.y-hz)*9.)*(.10+.5*exp(-pow((u.x-.45)*1.1,2.)))*(.5+sm);
 // far slope, with rivers of lava
 float sl=hz+.02+.21*exp(-pow((u.x-.45)*1.25,2.))-.05*smoothstep(.0,.13,.13-abs(u.x-.45))+.035*(fbm(vec2(u.x*5.,2.))-.5);if(u.y<sl){vec3 a=vec3(.009,.005,.006)*(1.+2.*fbm(u*24.));vec2 q=vec2((u.x-.45)/(sl-u.y+.055)+ (fbm(u*9.)-.5)*1.1,u.y);float rv=exp(-pow(abs(fract(q.x*.62+.23)-.5)*13.,2.))*step(abs(q.x),2.3)*smoothstep(sl-.21,sl-.01,u.y)*(.5+.6*fbm(vec2(q.x*3.,u.y*30.)));a+=heat(rv*.8);a=mix(a,vec3(.20,.05,.022),smoothstep(sl,hz-.02,u.y)*.5);c=mix(c,a,smoothstep(px0(),-px0(),u.y-sl));}
 // crust that breaks, seen flat to the horizon
 if(u.y<hz){float z=.17/(hz-u.y+.012);vec2 p=vec2(u.x*z*1.15,z*1.7+1.);vec2 w=p+(vec2(fbm(p*1.7),fbm(p*1.7+9.))-.5)*1.0;vec2 a=vor(w*1.25),b=vor(w*3.6+7.);float riv=smoothstep(.52,.74,fbm(vec2(p.x*.55,p.y*.34)+vec2(6.,2.)));float f=fbm(p*9.+T*1.7);
  float hot=exp(-a.x*mix(30.,9.,riv))*mix(.62,1.,riv)+.42*exp(-b.x*26.)*(.08+.9*riv);hot*=.35+1.0*f;hot=clamp(hot,0.,1.);vec3 rock=vec3(.016,.012,.013)*(.5+2.1*pow(fbm(p*6.+a.y*9.),1.6))*(1.+1.1*smoothstep(.02,.2,a.x));rock+=vec3(.42,.075,.016)*exp(-a.x*7.)*(.10+.42*riv);
  vec3 g=rock+heat(hot)*(.30+.55*riv);g=mix(g,vec3(.17,.036,.014)*(.45+.8*exp(-pow((u.x-.45)*.9,2.))),exp(-(hz-u.y)*17.)*.8);c=mix(c,g,smoothstep(.0,.004,hz-u.y));}
 fin(c*.95,u);}`.replace('vec2 vor','float px0(){return 1.2/R.y;}\nvec2 vor'),
});
Object.assign(OVER,{
 fond_volcan(c){lighter(c,()=>{glow(c,X(.45),Y(.268),150,'255,110,40',.42)});lighter(c,()=>glow(c,X(-.67),Y(.2935),8,'255,245,230',.9))},
});
