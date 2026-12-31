// Short final, as seen from the flight deck at dusk: the runway ahead, the approach lights, the town all around. Metres, x right, z ahead.
// a point of light, from a small picture made once per colour: tens of thousands of them are drawn
const LAMPS={};const dot=(c,x,y,r,col,a=1,ry=r)=>{if(x<-r||x>W+r||y<-ry||y>H+ry)return;let s=LAMPS[col];if(!s){s=LAMPS[col]=document.createElement('canvas');s.width=s.height=128;const q=s.getContext('2d'),g=q.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.10,`rgba(255,255,255,.95)`);g.addColorStop(.20,`rgba(${col},.80)`);g.addColorStop(.42,`rgba(${col},.20)`);g.addColorStop(1,`rgba(${col},0)`);q.fillStyle=g;q.fillRect(0,0,128,128)}c.globalAlpha=Math.min(1,a);c.drawImage(s,x-r,y-ry,2*r,2*ry);c.globalAlpha=1};
const pool=(()=>{const P={};return(c,x,y,rx,ry,col,a)=>{if(x<-rx||x>W+rx||y<-ry||y>H+ry)return;let s=P[col];if(!s){s=P[col]=document.createElement('canvas');s.width=s.height=128;const q=s.getContext('2d'),g=q.createRadialGradient(64,64,0,64,64,64);for(let i=0;i<=12;i++){const t=i/12;g.addColorStop(t,`rgba(${col},${Math.pow(1-t,2.2)})`)}q.fillStyle=g;q.fillRect(0,0,128,128)}c.globalAlpha=Math.min(1,a);c.drawImage(s,x-rx,y-ry,2*rx,2*ry);c.globalAlpha=1}})();
const ILS={h:112,f:2.35,hz:.125,vx:.30,z0:830};
const PF=(x,y,z)=>[X(x/z*ILS.f+ILS.vx),Y((y-ILS.h)/z*ILS.f+ILS.hz)];
const river=z=>-1500-520*Math.sin(z*.00075+.6)-z*.10,RW=z=>120+z*.012;
SH.fond_finale=EVENING+`
float riv(float z){return -1500.-520.*sin(z*.00075+.6)-z*.10;}
void main(){vec2 u=(gl_FragCoord.xy-.5*R)/R.y;vec3 d=normalize(vec3(u.x-${ILS.vx},u.y-${ILS.hz},${ILS.f}));vec3 c;vec3 hazeC=vec3(.150,.085,.110)+vec3(.55,.21,.075)*exp(-pow((u.x-.2)*.62,2.));
 if(u.y>${ILS.hz}){vec3 e=normalize(vec3(d.x-.62-.05,d.y*1.02,d.z));c=dusk(e)*.92;float h=.004+.017*fbm(vec2(u.x*1.6+5.,2.))+.004*fbm(vec2(u.x*14.,8.));c=mix(c,hazeC*.50,smoothstep(.0015,-.0015,u.y-${ILS.hz}-h));}
 else{float z=-${ILS.h}.*${ILS.f}/(u.y-${ILS.hz}),x=(u.x-${ILS.vx})*z/${ILS.f};vec2 p=vec2(x,z);
  float f1=fbm(p*.0021),f2=fbm(p*.011+7.),f3=fbm(p*vec2(.05,.03));c=vec3(.0125,.0130,.0215)*(.45+.75*f1+.55*f2)*(.75+.5*f3);
  // the field: grass between the runway and the taxiways
  float ap=smoothstep(660.,760.,z)*smoothstep(5200.,4800.,z)*smoothstep(-460.,-400.,x)*smoothstep(1000.,930.,x);c=mix(c,vec3(.0085,.0125,.0125)*(.7+.6*f2),ap);
  float rw=abs(x-riv(z)),w=120.+z*.012;float e=fwidth(rw)+2.;float wt=smoothstep(w+e,w-e,rw+22.*(f2-.5));vec3 sk=dusk(normalize(vec3(d.x-.67,-d.y+.035+.02*(fbm(vec2(x*.02,z*.004))-.5),d.z)));c=mix(c,sk*.42,wt);
  c=mix(c,hazeC*.42,1.-exp(-max(z-1500.,0.)*.000135));}
 fin(c*.62,u);}`;
FINE.push('fond_finale');
const TOWN=(()=>{let done;return()=>{if(done)return done;seed=2611;const S=[],C=800,NX=26,NZ=15,at=(i,j)=>S[j*NX+i];
 for(let j=0;j<NZ;j++)for(let i=0;i<NX;i++)S.push({x:(i-NX/2+R_(.15,.85))*C,z:200+(j+R_(.15,.85))*C,a:R_(-.5,.5)+(rnd()<.3?.7:0),s:R_(82,135),d:rnd()<.13?.06:R_(.45,1),k:rnd()});
 const near=(x,z)=>{const i=Math.floor(x/C+NX/2),j=Math.floor((z-200)/C);let b=1e18,o=null;for(let q=j-1;q<j+2;q++)for(let p=i-1;p<i+2;p++)if(p>=0&&p<NX&&q>=0&&q<NZ){const s=at(p,q),e=(s.x-x)**2+(s.z-z)**2;if(e<b){b=e;o=s}}return o};
 const free=(x,z)=>!(z>680&&z<5250&&x>-480&&x<1040)&&!(z<900&&Math.abs(x)<58)&&Math.abs(x-river(z))>RW(z)+18;
 const L=[],WIN=[];for(const s of S){const ca=Math.cos(s.a),sa=Math.sin(s.a);for(const v of[0,1])for(let a=-700;a<=700;a+=s.s*(v?1.7:1)){const big=rnd()<.14,cut=R_(0,1)<.12;if(cut)continue;for(let b=-700;b<=700;b+=big?27:34){const p=v?a:b,q=v?b:a,x=s.x+p*ca-q*sa,z=s.z+p*sa+q*ca;if(z<330)continue;const sx=x/z*ILS.f+ILS.vx;if(sx<-2.6||sx>2.6)continue;const hide=rnd()>(big?.97:s.d);if(hide||!free(x,z)||near(x,z)!==s)continue;L.push([x,z,(big?1.35:1)*R_(.75,1.15),big?0:s.k<.62?0:s.k<.86?1:2])}}
  for(let i=0;i<620*s.d;i++){const x=s.x+R_(-600,600),z=s.z+R_(-600,600);if(z>330&&z<6500&&free(x,z)&&near(x,z)===s)WIN.push([x,R_(2,22)*(rnd()<.2?1.8:1),z,rnd()])}}
 return done={L,WIN,free}}})();
const TONES=['255,150,62','255,206,146','206,224,255'];
const ROADS=[[t=>[t,560+t*.10+50*Math.sin(t*.0026)],-1500,1500],[t=>[-560-t*.22+90*Math.sin(t*.0012),t],420,9000],[t=>[1180+t*.13-110*Math.sin(t*.0011),t],420,9000]];
OVER.fond_finale=c=>{const{L,WIN,free}=TOWN(),k=z=>ILS.f*H/z;const quad=(p,f)=>{c.fillStyle=f;c.beginPath();p.forEach(([x,z],i)=>i?c.lineTo(...PF(x,0,z)):c.moveTo(...PF(x,0,z)));c.closePath();c.fill()};
 lighter(c,()=>{for(const[x,z,b,t]of L){const[px,py]=PF(x,0,z),s=k(z);pool(c,px,py,34*s,Math.max(1.4,34*s*ILS.h/z),TONES[t],.15*b*Math.min(1,Math.pow(2000/z,1.6)))}});
 // the runway: worn asphalt, paint, tyre marks
 const Z=ILS.z0,E=Z+3000,hw=27;quad([[-60,Z-70],[60,Z-70],[60,E+60],[-60,E+60]],'rgba(13,15,20,.55)');{const[,a]=PF(0,0,Z),[,b]=PF(0,0,E),g=c.createLinearGradient(0,a,0,b);g.addColorStop(0,'#1B1C23');g.addColorStop(1,'#3A2C33');quad([[-hw,Z-60],[hw,Z-60],[hw,E],[-hw,E]],g)}
 const paint='rgba(214,214,222,.62)';for(const s of[-1,1]){quad([[s*hw*.93,Z],[s*hw*.97,Z],[s*hw*.97,E],[s*hw*.93,E]],paint);for(let i=0;i<6;i++){const a=s*(3+i*3.1);quad([[a,Z+8],[a+s*1.8,Z+8],[a+s*1.8,Z+44],[a,Z+44]],paint)}quad([[s*7,Z+400],[s*14,Z+400],[s*14,Z+460],[s*7,Z+460]],paint);for(const[d,n]of[[150,3],[300,2],[600,2],[750,1]])for(let i=0;i<n;i++)quad([[s*(8+i*3),Z+d],[s*(9.8+i*3),Z+d],[s*(9.8+i*3),Z+d+23],[s*(8+i*3),Z+d+23]],paint)}
 for(let z=Z+130;z<E-60;z+=60)quad([[-.5,z],[.5,z],[.5,z+30],[-.5,z+30]],paint);
 lighter(c,()=>{const lamp=(x,z,r,col,a=1,y=0)=>{const[px,py]=PF(x,y,z),s=k(z);dot(c,px,py,Math.max(1.5,r*s*2.2+1.1),col,a)};
  // windows, then the street lamps
  for(const[x,y,z,q]of WIN){const[px,py]=PF(x,y,z),s=k(z);dot(c,px,py,Math.max(1.0,1.5*s+.5),q<.7?'255,190,120':q<.9?'255,226,190':'196,220,255',.16+.5*q*q)}
  for(const[x,z,b,t]of L){const[px,py]=PF(x,8,z),s=k(z);dot(c,px,py,Math.max(1.5,2.5*s+1.5)*b,TONES[t],Math.min(1,(.34+.50*Math.sqrt(s))*Math.min(1,.10+Math.pow(1700/z,1.05))))}
  // main roads: lamps on both sides, traffic between
  seed=88;for(const[f,a,b]of ROADS){let[lx,lz]=f(a);for(let t=a;t<b;t+=3){const[x,z]=f(t),l=Math.hypot(x-lx,z-lz);if(z<330)continue;if(l>=30||t===a){const nx=(z-lz)/(l||1),nz=-(x-lx)/(l||1);for(const s of[-1,1]){const p=x+nx*13*s,q=z+nz*13*s;if(q>330&&(free(p,q)||z<700&&Math.abs(x)<58)){const[px,py]=PF(p,10,q),s2=k(q);pool(c,...PF(p,0,q),40*s2,Math.max(1.5,40*s2*ILS.h/q),'255,164,84',.24*Math.min(1,1800/q));dot(c,px,py,3.1*s2+1.7,'255,176,96',Math.min(.95,2600/q))}
      for(let i=0;i<2;i++)if(rnd()<.62){const e=R_(2.5,8.5),w=R_(0,28),X0=lx+(x-lx)*w/l+nx*e*s,Z0=lz+(z-lz)*w/l+nz*e*s;if(free(X0,Z0)||Z0<700){const[px,py]=PF(X0,1,Z0);dot(c,px,py,1.9*k(Z0)+1.1,s>0?'255,58,40':'255,244,220',Math.min(.9,2200/Z0))}}}lx=x;lz=z}}}
  // the airport on the right: taxiway, apron under its masts
  for(let z=Z;z<E;z+=38)for(const x of[176,212])lamp(x,z,1.2,'70,120,255',.85);for(let z=Z;z<E;z+=30)lamp(194,z,1,'80,255,150',.6);for(let i=0;i<7;i++)for(let x=34;x<176;x+=22)for(const e of[-14,14])lamp(x,Z+90+i*520+e,1.1,'70,120,255',.8);
  for(let i=0;i<13;i++){const z=1300+i*175,x=430+(i%2)*330;const[px,py]=PF(x,0,z),s=k(z);pool(c,px,py,150*s,150*s*ILS.h/z*1.25,'255,204,142',.50);for(const e of[-5,0,5])lamp(x+e,z,2.1,'255,236,206',1,26)}
  for(let i=0;i<70;i++){const z=1250+i*32;for(let y=3;y<15;y+=4)if(rnd()<.8)lamp(905,z,1.5,'255,206,140',.75,y)}
  // the runway, lit
  {const[a,b]=PF(0,0,Z+500);pool(c,a,b-6,250,52,'255,222,176',.22)}
  for(let z=Z;z<=E;z+=50)for(const s of[-1,1])lamp(s*(hw+1),z,z>E-600?1.25:1.35,z>E-600?'255,186,92':'255,240,210',1);
  for(let z=Z+30;z<E;z+=30)lamp(0,z,.62,z>E-300?'255,70,50':'255,244,224',.75);for(let z=Z+30;z<Z+900;z+=60)for(const s of[-1,1])for(const x of[9,10.8,12.6])lamp(s*x,z,.62,'255,244,224',.8);
  for(let x=-hw;x<=hw;x+=3)lamp(x,Z-3,.95,'70,255,140',1);for(let x=-hw;x<=hw;x+=5)lamp(x,E+2,1.1,'255,60,46',1);
  [0,1,2,3].forEach(i=>{lamp(-hw-15-i*9,Z+300,2.7,i<2?'255,60,44':'255,250,240',1)});
  // approach lights: a bar every 30 m, wider at 300 m, red on the sides near the threshold
  for(let d=30;d<=600;d+=30){const z=Z-d;if(z<240)break;for(let i=-2;i<=2;i++)lamp(i*1.1,z,.78,'255,240,214',1);if(d===300)for(const s of[-1,1])for(let x=5;x<=15;x+=1.7)lamp(s*x,z,.78,'255,240,214',1);if(d<=270)for(const s of[-1,1])for(const x of[9,10.2,11.4])lamp(s*x,z,.70,'255,64,48',1);if(d>=300&&d%60===0){lamp(0,z,2.3,'226,238,255',.9)}}
  // the haze takes the light of the town
  {pool(c,X(.2),Y(ILS.hz-.010),1500,26,'255,140,84',.20);pool(c,X(ILS.vx),Y(ILS.hz-.05),420,46,'255,196,140',.16)}});
 {const g=c.createLinearGradient(0,Y(-.18),0,H);g.addColorStop(0,'rgba(6,6,14,0)');g.addColorStop(1,'rgba(6,6,14,.42)');c.fillStyle=g;c.fillRect(0,0,W,H)}};
