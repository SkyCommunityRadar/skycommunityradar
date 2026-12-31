import { AURORA } from "./aurora";
import { ECLIPSE } from "./eclipse";
import { FRAMES } from "./frames";
import { OBSIDIAN } from "./obsidian";
import { SUPERSONIC } from "./supersonic";

/** `still`: what does not move, computed once (textures A, B, C). `soft`: a pass at half size before each picture (F), for what is blurred
 *  by nature; `mesh`: ribbons of light added to it, real surfaces bent by their own vertex shader. `live`: the picture itself. `fine`: the soft part is computed at full size. In all of them u goes from -2.5 to 2.5 across the whole stage and from -0.5 to 0.5 upwards. */
export type Scene = { still?: string[]; soft?: string; mesh?: { vertex: string; fragment: string; points: number; copies: number }; live: string; fine?: boolean };
export const SCENES: Record<string, Scene> = { fond_aurore: AURORA, fond_eclipse: ECLIPSE, fond_obsidienne: OBSIDIAN, fond_supersonique: SUPERSONIC, ...FRAMES };

export const COMMON = `#version 300 es
precision highp float;precision highp sampler2D;out vec4 o;uniform vec2 R,O,V;uniform float T;uniform vec4 P;uniform sampler2D A,B,C,F,N;
#define UV(p) (((p)*R.y+.5*R-O)/V)
vec2 here(){return (gl_FragCoord.xy+O-.5*R)/R.y;}
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec2 h2(vec2 p){return vec2(h1(p),h1(p+17.17));}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<7;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
float ridge(vec2 p){float a=.5,s=0.;for(int i=0;i<7;i++){s+=a*(1.-abs(2.*n(p)-1.));p=p*2.03+7.7;a*=.5;}return s;}
// the same, read in a small picture: ten times cheaper, for what is computed sixty times a second
float tn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return textureLod(N,(i+f+.5)/256.,0.).r;}
float tf(vec2 p,int k){float a=.5,s=0.;for(int i=0;i<k;i++){s+=a*tn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
vec3 stars(vec2 p,float dens,float sz){vec3 c=vec3(0);vec2 g=p*dens,i=floor(g);for(int x=-1;x<2;x++)for(int y=-1;y<2;y++){vec2 q=i+vec2(x,y);vec2 r=h2(q);float m=pow(h1(q+9.),7.);float d=length(g-q-r);float b=m*exp(-d*d/(sz*(.4+m)));vec3 t=mix(vec3(1.,.82,.66),vec3(.68,.82,1.),h1(q+3.));c+=b*t;}return c;}
float mtn(float x,float base,float amp,float f,float s){return base+amp*(ridge(vec2(x*f,s))-.5);}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void fin(vec3 c){c=pow(aces(max(c,0.)),vec3(1./2.2));c+=(h1(gl_FragCoord.xy)-.5)/200.;o=vec4(c,1.);}
// for a frame: a piece that hides what is behind it (cover), and light added over it
void ring(vec3 solid,float cover,vec3 light){vec3 c=pow(aces(max(solid*cover+light,0.)),vec3(1./2.2));c=max(c-.012,0.)*1.012;o=vec4(c,max(cover,max(c.r,max(c.g,c.b))));}
`;
