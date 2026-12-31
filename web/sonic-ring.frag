// Bolt Space chrome ring. Precision is prepended by SonicRing.jsx
// (highp where the GPU supports it, mediump otherwise).
// Brand colours: #c62e2e red, #1b46c2 blue, #040a1f edge, #c8d7ff ice.
uniform vec2 uRes;uniform vec2 uMouse;uniform vec2 uCenter;
uniform vec4 uPhase;uniform float uPulse;
uniform float uScale;uniform float uRingAlpha;uniform float uSamples;uniform float uSpacesOpen;
#define PI 3.14159265359
#define TAU 6.28318530718
const vec3 RED=vec3(0.776,0.180,0.180);   // #c62e2e
const vec3 BLUE=vec3(0.106,0.275,0.761);  // #1b46c2
const vec3 EDGE=vec3(0.016,0.039,0.122);  // #040a1f
const vec3 ICE=vec3(0.784,0.843,1.0);     // #c8d7ff

vec2 profile(float ang,float mAng,float mInf){
  float pull=1.0+0.032*mInf*pow(max(cos(ang-mAng),0.0001),3.0);
  float w1=sin(ang*12.0+uPhase.x)*cos(ang*4.0-uPhase.y);
  float w2=sin(ang*24.0-uPhase.z)*0.35;
  float env=0.62+0.38*sin(ang*3.0+uPhase.w);
  // Smooth the metal beneath the moving red sweep.
  float a=mod(ang-uPulse+PI,TAU)-PI;
  float calm=1.0-0.7*exp(-a*a*14.0);
  float amp=mix(0.068,0.036,uSpacesOpen);
  return vec2((0.965+amp*calm*(w1+w2)*env)*pull,clamp(0.5+0.5*w1*calm,0.0,1.0));
}
float height(float r,float ang,float innerR,float baseR,float mAng,float mInf){
  vec2 pr=profile(ang,mAng,mInf);
  float u=clamp((r-innerR)/max(baseR*pr.x-innerR,0.001),0.0,1.0);
  return pow(max(sin(u*PI),0.0001),0.68)*(1.0+0.28*pr.y*smoothstep(0.35,0.92,u));
}
// Studio environment built only from the brand palette: deep navy floor,
// brand blue walls, ice-blue softboxes, a red bounce card.
vec3 studio(vec3 R,float sweep){
  float y=R.y,x=R.x;
  vec3 env=mix(EDGE,BLUE*1.3,smoothstep(-0.55,0.05,y));
  env=mix(env,mix(BLUE,ICE,0.58),smoothstep(0.08,0.55,y));
  env=mix(env,EDGE*0.8,(1.0-smoothstep(0.0,0.2,abs(y+0.05)))*0.92);
  float box=smoothstep(0.3,0.72,y)*(1.0-smoothstep(0.12,0.8,abs(x)));
  env=mix(env,mix(ICE,BLUE,0.12)*1.06,box*0.92);
  // red softbox strip on the left: paints red streaks into the chrome
  float strip=(1.0-smoothstep(0.06,0.2,abs(x+0.58)))*smoothstep(-0.35,0.25,y);
  env=mix(env,RED*1.08,strip*0.62);
  float rim=(1.0-smoothstep(-0.78,-0.32,y))*smoothstep(0.10,0.65,-x);
  env=mix(env,mix(BLUE,ICE,0.45),rim*0.55);
  float bounce=(1.0-smoothstep(-0.75,-0.12,y))*smoothstep(0.05,0.70,x);
  env=mix(env,RED,bounce*0.7);
  env=mix(env,RED,sweep*0.92);
  return env;
}
vec4 shade(vec2 fc){
  vec2 st=fc/uRes;
  float aspect=uRes.x/max(uRes.y,1.0);
  vec2 uv=(st-(uCenter-uMouse*vec2(0.014,0.016)))*vec2(aspect,1.0);
  float r=length(uv);
  float baseR=min(aspect*0.44,0.39)*uScale;
  float ang=atan(uv.y,uv.x);
  float mAng=atan(-uMouse.y,uMouse.x+1e-5);
  float mInf=clamp(length(uMouse)*2.2,0.0,1.0);
  vec2 pr=profile(ang,mAng,mInf);
  float outerR=baseR*pr.x,innerR=baseR*0.855;
  float aa=1.0/max(uRes.y,1.0);
  float mask=(1.0-smoothstep(outerR-aa,outerR+aa,r))*smoothstep(innerR-aa,innerR+max(0.0025,2.0*aa),r);

  // The red sweep travels along the chrome band.
  float along=mod(ang-uPulse+PI,TAU)-PI;
  float bandScreen=max(baseR*(0.965-0.855),0.001);
  float X=along*baseR*0.91/bandScreen;
  float soft=max(0.006,aa/bandScreen*1.1);
  if(mask<=0.0)return vec4(0.0);
  vec3 col=vec3(0.0);
  if(mask>0.0){

    float eps=max(0.0012,aa*1.5);
    float hC=height(r,ang,innerR,baseR,mAng,mInf);
    float hX=height(length(uv+vec2(eps,0.0)),atan(uv.y,uv.x+eps),innerR,baseR,mAng,mInf);
    float hY=height(length(uv+vec2(0.0,eps)),atan(uv.y+eps,uv.x),innerR,baseR,mAng,mInf);
    vec3 N=normalize(vec3(-vec2(hX-hC,hY-hC)/eps*0.036,1.0));
    vec3 V=normalize(vec3(-uv*0.45,1.0));
    vec3 R=reflect(-V,N);

    col=studio(R,0.0);
    float fres=pow(max(1.0-max(N.z,0.0),0.0001),2.4);
    col=mix(col,mix(ICE,BLUE,0.3),fres*0.32);
    float spec=pow(max(dot(R,normalize(vec3(-0.35,0.75,0.55))),0.0),48.0);
    col+=ICE*spec*0.35;
    float peak=max(max(col.r,col.g),col.b);
    col=mix(col,col*vec3(0.86,0.92,1.0),smoothstep(0.7,1.0,peak));

    float red=0.0;
    if(along>-3.0&&along<0.1){
      // Three shallow points across the band's width, with no separate emblem.
      float across=clamp((r-innerR)/max(outerR-innerR,aa),0.0,1.0);
      float tooth=fract(3.0*across);
      float point=min(tooth/0.72,(1.0-tooth)/0.28);
      float edge=0.14*(point-0.5);
      float trail=1.0-smoothstep(-soft,soft,X-edge);
      float behind=max(-along-0.02,0.0);
      float fade=exp(-behind*0.8)*(1.0-smoothstep(1.5,2.7,behind));
      red=trail*fade;
    }
    float lum=dot(col,vec3(0.3,0.5,0.2));
    vec3 redMetal=RED*mix(0.42,1.12,smoothstep(0.06,0.8,lum));
    redMetal+=vec3(0.9,0.93,1.0)*spec*0.18;
    col=mix(col,redMetal,red);
  }
  return vec4(clamp(col,0.0,1.0),mask*uRingAlpha);
}
void main(){
  if(uSamples>1.5){
    vec4 s0=shade(gl_FragCoord.xy+vec2(-0.125,-0.375));
    vec4 s1=shade(gl_FragCoord.xy+vec2(0.375,-0.125));
    vec4 s2=shade(gl_FragCoord.xy+vec2(0.125,0.375));
    vec4 s3=shade(gl_FragCoord.xy+vec2(-0.375,0.125));
    vec3 pm=s0.rgb*s0.a+s1.rgb*s1.a+s2.rgb*s2.a+s3.rgb*s3.a;
    float a=s0.a+s1.a+s2.a+s3.a;
    gl_FragColor=vec4(a>0.0?pm/a:vec3(0.0),a*0.25);
  }else gl_FragColor=shade(gl_FragCoord.xy);
}
