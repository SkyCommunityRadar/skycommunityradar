// Collections sold in euros (lib/premium): black marble with veins of rose gold, and a supersonic aircraft at the edge of space.
// The third one, the northern lights, is in gen.html.
Object.assign(SH,{
fond_obsidienne:`float fw(vec2 p){vec2 q=vec2(fbm(p+vec2(1.7,9.2)),fbm(p+vec2(8.3,2.8)));vec2 r=vec2(fbm(p+3.2*q+vec2(1.7,9.2)),fbm(p+3.2*q+vec2(8.3,2.8)));return fbm(p+2.6*r);}
// cracks: edges of broken pieces, each one with its own width, some of them closed
vec2 jag(vec2 p){return p+(vec2(fbm(p*1.3+3.),fbm(p*1.3+19.))-.5)*.75+(vec2(n(p*11.),n(p*11.+7.))-.5)*.05+(vec2(n(p*31.),n(p*31.+7.))-.5)*.016;}
float crack(vec2 p,float k,float open){vec2 i=floor(p),f=fract(p);vec2 mr=vec2(0),mc=vec2(0);float md=9.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y),r=g+h2(i+g+k)-f;float d=dot(r,r);if(d<md){md=d;mr=r;mc=g;}}
 float best=0.;for(int y=-2;y<3;y++)for(int x=-2;x<3;x++){vec2 g=mc+vec2(x,y),r=g+h2(i+g+k)-f;if(dot(mr-r,mr-r)<1e-5)continue;float d=dot(.5*(mr+r),normalize(r-mr));vec2 id=i+i+mc+g;float q=h1(id*.37+k);float w=q<open?mix(.0045,.030,pow(h1(id*.71+k+3.),2.6)):0.;if(w>0.)best=max(best,exp(-pow(d/w,2.)));}return best;}
float height(vec2 u){vec2 p=jag(u*mat2(.88,.47,-.47,.88)*vec2(.9,1.45)+vec2(3.3,1.7));return max(crack(p*1.05,5.,.62),.8*crack(p*2.3+4.,41.,.17));}
void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;float f=fw(u*.8+2.);
 vec3 c=mix(vec3(.0016,.0016,.0022),vec3(.012,.012,.0165),smoothstep(.36,.74,f));c+=vec3(.019,.0195,.025)*pow(smoothstep(.5,.86,fbm(u*vec2(1.1,2.2)+f*3.)),2.);
 vec2 p=jag(u*vec2(1.3,2.2)+9.);float sm=crack(p*1.6,77.,.4);c+=vec3(.05,.051,.06)*sm*.35;
 float e=1.3/R.y;float h=height(u);vec2 g=vec2(height(u+vec2(e,0))-h,height(u+vec2(0,e))-h);vec3 N=normalize(vec3(-g*1.9,1.));
 float sw=.5+.5*sin(u.x*1.35-u.y*1.4+fbm(u*1.2)*3.-T*2.0944);vec3 L=normalize(vec3(-.45,.7,.6));float df=max(0.,dot(N,L)),sp=pow(max(0.,dot(reflect(-L,N),vec3(0,0,1))),14.);
 vec3 au=mix(vec3(.12,.036,.022),vec3(.86,.37,.225),df*(.22+.95*sw));au+=vec3(1.5,1.02,.8)*sp*(.25+1.1*sw);au*=.86+.28*n(u*170.);
 float k=smoothstep(.2,.55,h);c=mix(c,au,k);c+=vec3(.5,.19,.1)*smoothstep(.0,.3,h)*(1.-k)*.10;
 float gl=exp(-pow((u.x*.8+u.y*1.5-.75)*1.3,2.))*.016;c+=vec3(.92,.95,1.)*gl;
 fin(c*1.25,u);}`,
fond_supersonique:`void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec2 C=vec2(.55,-5.62);float RR=5.4;float h=length(u-C)-RR;float ang=atan(u.x-C.x,u.y-C.y);float s=exp(-pow((ang-.13)*5.2,2.));
 vec3 c=vec3(.0015,.0022,.0075);c+=pow(stars(u,17.,.0009),vec3(1.7))*3.*smoothstep(.1,.42,h);c+=pow(stars(u+3.,55.,.016),vec3(1.6))*.4*smoothstep(.12,.45,h);
 vec3 sky=vec3(.05,.12,.36)*exp(-max(h,0.)*7.5)*(.6+.9*s);sky+=vec3(.16,.34,.72)*exp(-max(h,0.)*19.)*(.35+.9*s);sky+=mix(vec3(.55,.2,.09),vec3(1.5,.62,.2),s)*exp(-max(h,0.)*46.)*(.35+1.3*s);sky+=vec3(1.9,1.25,.7)*exp(-max(h,0.)*150.)*(.12+1.5*s);
 float g=smoothstep(.0016,-.0016,h);float dp=clamp(-h/.3,0.,1.);vec2 q=vec2(ang*26.,pow(max(-h,0.),.55)*11.);float cl=fbm(q*vec2(.8,1.3)+3.);float cl2=fbm(q*vec2(2.2,3.6)+9.);
 vec3 gr=mix(vec3(.022,.032,.075),vec3(.004,.007,.02),dp);gr+=mix(vec3(.75,.30,.13),vec3(.05,.075,.16),smoothstep(0.,.42,dp))*smoothstep(.42,.72,cl*.65+cl2*.35)*(.22+1.25*s)*(1.-.55*dp);gr+=vec3(1.3,.55,.2)*exp(h*60.)*(.1+.8*s);
 c=mix(c+sky,gr,g);vec2 S=C+(RR+.006)*vec2(sin(.13),cos(.13));float d=length((u-S)*vec2(.8,1.));c+=vec3(1.6,1.05,.62)*exp(-d*20.)*1.4+vec3(1.,.5,.22)*exp(-d*4.6)*.3;c+=vec3(1.,.72,.45)*exp(-abs(u.y-S.y)*130.)*exp(-abs(u.x-S.x)*2.1)*.5;
 fin(c,u);}`,
});
Object.assign(OVER,{
 fond_obsidienne(c){},
 fond_supersonique(c){}, // the aircraft is a layer: animees.js
});
// its burners alone, drawn behind it
const BURNERS=c=>{const x=.02,y=.07,rot=0,L=250;c.save();c.translate(X(x),Y(y));c.rotate(-rot);const k=L/100;c.scale(k,k);
  // the burners
  lighter(c,()=>{for(const oy of[1.6,3.3]){const g=c.createLinearGradient(-44,0,-150,0);g.addColorStop(0,'rgba(255,214,160,.95)');g.addColorStop(.1,'rgba(255,140,70,.55)');g.addColorStop(.35,'rgba(150,130,255,.22)');g.addColorStop(1,'rgba(120,150,255,0)');c.fillStyle=g;c.beginPath();c.moveTo(-43,oy-.8);c.quadraticCurveTo(-80,oy-1.9,-150,oy-.3);c.lineTo(-150,oy+.3);c.quadraticCurveTo(-80,oy+1.9,-43,oy+.8);c.fill();
    for(let i=0;i<7;i++){const g2=c.createRadialGradient(0,0,0,0,0,1);g2.addColorStop(0,`rgba(255,250,235,${.95-i*.12})`);g2.addColorStop(.4,`rgba(255,180,110,${.6-i*.075})`);g2.addColorStop(1,'rgba(160,120,255,0)');c.save();c.translate(-47-i*5.4,oy);c.scale(3-i*.18,1.25-i*.08);c.fillStyle=g2;c.beginPath();c.arc(0,0,1,0,7);c.fill();c.restore()}}});
  c.restore()};
const CONCORDE=c=>{const x=.02,y=.07,rot=0,L=250;c.save();c.translate(X(x),Y(y));c.rotate(-rot);const k=L/100;c.scale(k,k);
  // delta wing seen from the side, a little from above
  const body=new Path2D('M50 1.6C44 .2 36 -1.6 28 -2.5C22 -3.2 10 -3.4 -8 -3.2C-24 -3 -38 -1.8 -52 .5C-46 1.6 -36 2.5 -20 2.9C0 3.4 22 3.4 32 2.8C39 2.4 45 2.2 50 1.6Z');
  const fin=new Path2D('M-22 -3C-28 -6 -33 -10.6 -37.5 -15.6L-43.5 -15.6C-42.6 -10 -42.6 -5 -43 -1.2Z');
  const wing=new Path2D('M20 1.6C8 2.4 -4 5 -16 9.6C-24 12.6 -30 14.6 -36 16.2L-41 16C-40 11 -41 5.4 -43 1.6Z');const far=new Path2D('M10 -1.6C0 -3 -12 -4.6 -26 -7.6L-32 -7.5C-32 -5 -33 -3 -34 -1.6Z');
  const met=(p,a,b,t0,t1)=>{const g=c.createLinearGradient(0,t0,0,t1);g.addColorStop(0,a);g.addColorStop(1,b);c.fillStyle=g;c.fill(p)};
  met(far,'#2A355A','#121A32',-7.6,-1.6);met(fin,'#EEF2FF','#8A98C2',-15.6,-1);met(body,'#FFFFFF','#5A678F',-3.4,3.2);
  {const g=c.createLinearGradient(20,0,-42,14);g.addColorStop(0,'#F4D9C2');g.addColorStop(.30,'#AEB8D6');g.addColorStop(1,'#4D5A84');c.fillStyle=g;c.fill(wing)}
  c.strokeStyle='rgba(255,196,140,.95)';c.lineWidth=.42;c.stroke(new Path2D('M20 1.6C8 2.4 -4 5 -16 9.6C-24 12.6 -30 14.6 -36 16.2'));c.strokeStyle='rgba(196,214,255,.75)';c.lineWidth=.26;c.stroke(new Path2D('M46 .7C38 -1.2 30 -2.6 22 -3C10 -3.4 -4 -3.3 -20 -3'));
  c.fillStyle='#33406A';for(let i=0;i<23;i++){c.beginPath();c.ellipse(24-i*2.1,-1.1,.34,.42,0,0,7);c.fill()}c.fill(new Path2D('M35.6 -1.1L32 -1.9L31 -1L34.6 -.4Z'));
  c.fillStyle='#222B45';for(const oy of[1.2,3])c.fill(new Path2D(`M-24 ${oy-.6}H-43.4V${oy+1.1}H-24Z`));c.strokeStyle='rgba(22,30,54,.55)';c.lineWidth=.25;c.stroke(new Path2D('M-22 11.6L-41 7.4M-10 7.4L-42 4.4'));
  c.restore()};
