export const particleVertex = /* glsl */ `
attribute float size;
attribute float alpha;
attribute vec3 tint;
varying vec3 c;
varying float a;
uniform float pixels;
#ifdef TREE_MOTION
attribute vec4 branch;
attribute float garland;
uniform float clock;
uniform float growth;
uniform float runner;
uniform float lamp;
uniform float viewerAngle;
uniform vec3 mouth;
uniform vec3 center;
const float PI=3.14159265;
const float TAU=6.2831853;
const float EMIT=11.7, PULL=15., PULL_END=17.58, ORBIT=18.05, BURST=21.05, FULL=26.6;
float ease(float lo,float hi,float t){
  float x=clamp((t-lo)/(hi-lo),0.,1.);
  return x*x*x*(10.+x*(-15.+6.*x));
}
vec4 treePoint(){
  float y=branch.x, theta=branch.y, radius=branch.z, delay=branch.w, phase=alpha;
  float settle=.65+.3*sin(phase+clock*2.6);
  float band=(y-runner)/.065;
  float brightness=1.9*garland*lamp*exp(-band*band);
  if(clock>=FULL){
    float angle=theta+clock*.095+viewerAngle;
    return vec4(center.x+cos(angle)*radius,.78+y*6.8,center.z+sin(angle)*radius,settle+brightness);
  }
  bool existing=phase<TAU*.44;
  bool closeOrbit=existing&&fract(phase*7.63+theta*14.73)<.57;
  if(clock<ORBIT&&!closeOrbit){
    float life=clock-EMIT-min(2.61,delay)*.77;
    if(life<=0.||clock>=PULL_END)return vec4(mouth,0.);
    float launch=PULL+.51+.98*(.5+.5*sin(phase*2.71+delay*5.));
    float emissionClock=min(clock,launch);
    float stream=(emissionClock-EMIT-min(2.61,delay)*.77)/3.62;
    float spin=stream*TAU*2.18-.7;
    float foot=ease(0.,.15,stream);
    float radius=foot*(.19+.91*sin(stream*PI*.72));
    float spreadAge=max(0.,emissionClock-PULL);
    float scatter=ease(0.,.53,spreadAge);
    float width=(.11+scatter*(.35+.56*abs(sin(theta*1.7+phase))))*foot;
    float drift=2.9*spreadAge;
    vec3 origin=vec3(cos(spin)*radius+sin(phase+drift)*width,
      stream*4.65+sin(theta+phase*2.+drift*.63)*width,
      sin(spin)*radius+cos(theta*2.3+phase+drift*.81)*width);
    float arrival=min(PULL_END,launch+.37+.58*(.5+.5*cos(theta*2.4+phase)));
    float pull=ease(launch,arrival,clock);
    return vec4(mouth+origin*(1.-pull),ease(0.,.23,life)*mix(.17,.28+.33*max(0.,sin(phase*3.+theta)),scatter)*(1.-ease(.93,1.,pull)));
  }

  float orbitLag=.35+1.56*(.5+.5*sin(theta*1.91+delay*2.53));
  float speed=1.1+.66*sin(delay*7.);
  float orbitAt=closeOrbit?PULL+.12:ORBIT;
  float orbitAngle=theta+phase*2.+(clock-orbitAt)*speed;
  float heightBand=fract(phase*4.7+delay*.61)*1.86-.93;
  float profile=sqrt(1.-heightBand*heightBand);
  float orbitRadius=(.23+1.88*(.5+.5*sin(phase*8.3+y*9.7)))*profile*(1.+.22*cos(orbitAngle*2.+phase));
  float orbitHeight=1.75+heightBand*1.54+.42*sin(orbitAngle+delay*3.)*profile;
  float cloud=.53+.24*sin(phase+clock*2.);
  if(clock<BURST){
    float spread=ease(PULL+.35,BURST-.25,clock);
    float localRadius=mix(.3+.37*orbitRadius,orbitRadius,spread);
    float localHeight=mix(mouth.y-.37+heightBand*.49+sin(orbitAngle)*.17,orbitHeight,spread);
    float fade=closeOrbit?ease(orbitAt+orbitLag*.55,orbitAt+orbitLag*.55+1.46,clock):ease(orbitAt+orbitLag,orbitAt+orbitLag+.75,clock);
    float radius=closeOrbit?localRadius:orbitRadius;
    float height=closeOrbit?localHeight:orbitHeight;
    return vec4(mouth.x+cos(orbitAngle)*radius,height,mouth.z+.78*sin(orbitAngle)*radius,existing?fade*cloud:0.);
  }

  float age=clock-BURST;
  float propulsion=1.-exp(-age*(1.9+.45*sin(phase*3.)));
  float launchRadius=existing?orbitRadius+propulsion*.72:propulsion*(.32+3.4*(.5+.5*sin(phase*6.2+y*13.1)));
  float launchY=existing?orbitHeight+propulsion*.68:max(.15,1.38+propulsion*(.85+6.3*sin(phase*2.89+delay)));
  float launchAngle=existing?orbitAngle-age*speed:theta*3.37+phase+BURST*.72;
  float turn=mod(theta+BURST*.095-launchAngle,TAU);
  float carry=(existing?speed-.095:.625)*.39*(1.-exp(-age/.39));
  float angle=launchAngle+age*.095+(TAU+turn+viewerAngle)*growth+carry*(1.-growth);
  float winding=sin(growth*PI);
  float r=mix(launchRadius,radius,growth)+winding*(.42+.5*(1.-y));
  float height=mix(launchY,.78+y*6.8,growth)+winding*.38*(1.-y);
  float depth=mix(existing?.78:1.,1.,growth);
  float burst=.26+.25*sin(phase*4.);
  float initial=existing?mix(cloud,burst,ease(0.,.65,age)):burst;
  float visible=existing?1.:ease(0.,.15,age);
  return vec4(center.x+cos(angle)*r,height,center.z+sin(angle)*r*depth,
    visible*(mix(initial,settle,growth)+brightness));
}
#endif
void main(){
  vec3 at=position;
  a=alpha;
  #ifdef TREE_MOTION
    vec4 value=treePoint();
    at=value.xyz;
    a=value.w;
    #ifdef FOLIAGE
      a=.62*ease(BURST+1.05+branch.x*.6,FULL,clock);
    #endif
    #ifdef HALO
      a*=.34;
    #endif
  #endif
  c=tint;
  if(a<.004){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
  vec4 view=modelViewMatrix*vec4(at,1.);
  gl_Position=projectionMatrix*view;
  gl_PointSize=clamp(size*pixels/max(1.,-view.z),1.,72.);
}
`;
