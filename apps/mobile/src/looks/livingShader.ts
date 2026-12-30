/**
 * Draws one of two backdrops in a page 320 wide.
 * T seconds, D dark, K 0 foam or 1 soap film, W how wide the view is, C the bubble's colour, B the dark page, M how strong the film is, how far down it is fullest and how much is left below that, S foam rooms (x, y, size).
 */
export const SHADER = `uniform float T;
uniform float D;
uniform float K;
uniform float W;
uniform vec3 M;
uniform vec3 C;
uniform vec3 B;
uniform vec3 S[9];
float h(vec2 p){
  p=fract(p*vec2(123.34,456.21));
  p+=dot(p,p+45.32);
  return fract(p.x*p.y);
}
float n(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);
}
float fb(vec2 p){
  return n(p)*.6+n(p*2.03+7.1)*.28+n(p*4.1+3.7)*.12;
}
vec2 eddy(vec2 u,vec2 c,float a){
  vec2 d=u-c;
  float t=a*exp(-dot(d,d)*5.),s=sin(t),k=cos(t);
  return c+vec2(d.x*k-d.y*s,d.x*s+d.y*k);
}
vec3 thin(float d){
  vec3 k=vec3(1./650.,1./540.,1./440.);
  vec3 s=sin(6.28318*1.33*d*k);
  return s*s;
}
vec3 pearl(float x){
  return .72+.28*cos(6.28318*(x+vec3(.0,.16,.42)))*vec3(1.,.55,.8);
}
vec4 main(vec2 at){
  vec2 p=at*320./W;
  vec3 base=mix(vec3(.965,.957,.969),B,D),o=base;
  if(K<.5){
    float a=1e5,b=1e5,e=1e5;
    for(int i=0;i<9;i++){
      float d=length(p-S[i].xy)-S[i].z;
      if(d<a){
        e=b;
        b=a;
        a=d;
      }
      else if(d<b){
        e=b;
        b=d;
      }
      else if(d<e)e=d;
    }
    float w=b-a,j=smoothstep(34.,0.,e-a),wd=1.5+7.*j*j;
    float line=1.-smoothstep(wd*.55,wd+1.4,w);
    float inner=exp(-w/24.);
    vec3 ir=pearl(fb(p/110.+T*.03)*1.5+p.y/520.+p.x/700.);
    o=mix(base,C,mix(.05,.10,D));
    o=mix(o,C,inner*mix(.20,.34,D));
    o=mix(o,mix(ir*.42+.06,ir*.62+.36,D),line*mix(.62,.86,D));
  }
  else{
    vec2 u=p/320.;
    float t=T*.4;
    // Slow eddies wind and unwind while the whole skin slides down.
    vec2 g=eddy(u,vec2(.28+.12*sin(t*.07),.55+.15*cos(t*.05)),1.5*sin(t*.13));
    g=eddy(g,vec2(.78+.1*cos(t*.06),1.35+.18*sin(t*.045)),-1.7*sin(t*.1+1.));
    g.y-=t*.022;
    vec2 q=vec2(fb(g*1.5+vec2(0,t*.03)),fb(g*1.7+vec2(4.2,-t*.024)));
    vec2 r=vec2(fb(g*1.3+2.4*q+t*.016),fb(g*1.2+2.1*q+8.));
    float th=110.+520.*u.y+620.*r.x+150.*r.y;
    vec3 f=thin(th);
    float lu=dot(f,vec3(.35,.4,.25));
    f=mix(vec3(lu),f,.34)*vec3(1.05,.96,1.1);
    float m=smoothstep(M.y,.1,u.y+.42*(r.y-.5));
    m=mix(M.z,1.,m)*M.x;
    o=mix(base,mix(mix(vec3(1),f,.5)*vec3(1.,.985,1.),f*vec3(.60,.50,.70),D),m*mix(.9,.85,D));
  }
  o+=(h(floor(at*3.)+fract(T))-.5)*.012;
  return vec4(o,1);
}`;

/** You sit in the middle room; its neighbours press in from every side. The walls keep to the edges, clear of the words. */
const ROOMS = [[160, 350, 6], [160, -158, -156], [-88, -18, -196], [422, 96, -206], [-166, 350, 16], [446, 350, -10], [-44, 740, -213], [390, 728, -206], [190, 864, -144]] as const;

/** Where the foam rooms are at a moment: each drifts and breathes a little, out of step with the rest. */
export function wallsAt(t: number): number[][] {
  'worklet';
  return ROOMS.map(([x, y, size], i) => [x + Math.sin(t * 0.45 + i * 1.9) * 5, y + Math.cos(t * 0.38 + i * 2.3) * 5, size + Math.sin(t * 0.6 + i) * 3]);
}
