// 모든 정점은 warp()를 지난다: 살이 밀리는 정도(field.zw) + 머리·귀·앞발·숨·골골 진동.
const WARP = `#version 300 es
precision highp float;
uniform sampler2D uField;           // xy = 털이 빗긴 방향과 세기, zw = 살 변위(px)
uniform vec2 uSize; uniform vec4 uView; // view: scale.xy, offset.zw
uniform vec4 uHead, uHeadMove; uniform vec2 uNeck, uNose; uniform float uRoll;
uniform vec4 uEar[2]; uniform vec2 uEarMove[2]; // x = 폭, y = 회전
uniform vec3 uPaw[2]; uniform vec2 uPawMove[2];
uniform vec4 uTail; uniform vec2 uTailMove; uniform vec4 uBump[4]; uniform float uBumpR; // 볼·미간: 중심 xy, 변위 zw
uniform vec4 uBody; uniform float uBreath, uPurr;
float fall(float d,float a,float b){ return 1.-smoothstep(a,b,d); }
vec2 rot(vec2 p,float a){ float c=cos(a),s=sin(a); return vec2(c*p.x-s*p.y,s*p.x+c*p.y); }
vec2 warp(vec2 p){
  vec2 q=p, o=p;
  for(int i=0;i<2;i++){
    vec2 b=uEar[i].xy, ax=uEar[i].zw-b; float L=length(ax); ax/=L;
    vec2 r=p-b; float t=dot(r,ax)/L, s=abs(ax.x*r.y-ax.y*r.x);
    float w=smoothstep(-.1,.75,t)*fall(t,1.05,1.7)*fall(s,uEarMove[i].x*.75,uEarMove[i].x*1.7);
    o+=(rot(r,uEarMove[i].y)-r)*w;
  }
  float d=length((q-uHead.xy)/uHead.zw), w=fall(d,.82,1.6);
  o+=(uHeadMove.xy+rot(q-uNeck,uRoll)-(q-uNeck))*w;
  o+=uHeadMove.zw*exp(-dot((q-uNose)/uHead.zw,(q-uNose)/uHead.zw)*3.5); // 코 쪽이 더 많이 움직여 입체감
  for(int i=0;i<2;i++) o+=uPawMove[i]*fall(length(q-uPaw[i].xy)/uPaw[i].z,.5,1.5);
  o+=uTailMove*fall(length((q-uTail.xy)/uTail.zw),.45,1.45);
  for(int i=0;i<4;i++){ vec2 r=(q-uBump[i].xy)/uBumpR; o+=uBump[i].zw*exp(-dot(r,r)); }
  vec2 bq=(q-uBody.xy)/uBody.zw; float bw=exp(-dot(bq,bq)*1.4);
  o+=(q-uBody.xy)*bw*uBreath + vec2(.25,1.)*uPurr*(bw+w*.6);
  o+=texture(uField,q/uSize).zw;
  vec2 e=min(q,uSize-q); float edge=smoothstep(0.,70.,min(e.x,e.y));
  return mix(q,o,edge);
}
vec4 place(vec2 p){ vec2 c=p*uView.xy+uView.zw; return vec4(c.x,-c.y,0.,1.); }
`;
const HAND = `uniform vec3 uHand[4]; uniform float uHandR;
float press(vec2 p){ float s=0.; for(int i=0;i<4;i++){ vec2 d=(p-uHand[i].xy)/uHandR; s+=uHand[i].z*exp(-dot(d,d)*1.3);} return min(s,1.); }
`;
const FADE = `uniform float uFade; // 사진 전체 보기일 때 위아래·양옆 가장자리를 배경에 녹인다
float fade(vec2 p){ vec2 e=min(p,uSize-p); return mix(1.,smoothstep(0.,60.,min(e.x,e.y)),uFade); }
`;
const PHOTO_VS = WARP + `in vec2 aP; out vec2 vP; void main(){ vP=aP*uSize; gl_Position=place(warp(vP)); }`;
const PHOTO_FS = `#version 300 es
precision highp float;
uniform sampler2D uPhoto,uField; uniform vec2 uSize; uniform vec4 uEye[2]; uniform vec4 uEyeB[2]; // B: 기울기, 감김, 동공 xy
uniform vec2 uGaze; uniform float uDilate; uniform vec4 uMouth; uniform float uSmile,uOpen,uAngry; // uSmile: -1 시무룩 .. 1 방긋
${HAND}${FADE}
in vec2 vP; out vec4 o;
vec2 rot(vec2 p,float a){ float c=cos(a),s=sin(a); return vec2(c*p.x-s*p.y,s*p.x+c*p.y); }
void main(){
  vec2 p=vP; float shade=1.;
  for(int i=0;i<2;i++){
    vec2 r=uEye[i].zw, q=rot(vP-uEye[i].xy,-uEyeB[i].x)/r;
    if(abs(q.x)>1.12||abs(q.y)>3.) continue;
    float x=q.x/1.12, c=uEyeB[i].y, a=sqrt(max(1.-x*x,0.))*1.06;
    float m=mix(.30,-.30,clamp(uSmile,0.,1.))*(1.-x*x); // 웃을 땐 ^ 모양으로 감긴다
    float cu=clamp(c+uAngry*.62*smoothstep(-.75,.9,i==0?x:-x),0.,1.), U=mix(-a,m,cu), D=mix(a,m,c), y=q.y;
    const float B=1.75;                          // 눈꺼풀이 되어 줄 눈썹 쪽 털의 두께
    if(q.y<U){ float top=-a-B; if(q.y>top) y=top+(q.y-top)*B/(U-top);
      if(q.y>-a) shade=mix(1.,.90-.5*smoothstep(U-.13,U,q.y)*smoothstep(0.,.7,a),smoothstep(-a,mix(-a,U,.5),q.y)*smoothstep(0.,.35,cu)*smoothstep(0.,.5,a)); }
    else if(q.y>D){ float bot=a+1.1; if(q.y<bot) y=bot-(bot-q.y)*1.1/(bot-D); shade=mix(1.,.62,(1.-smoothstep(0.,.16,q.y-D))*c*smoothstep(0.,.7,a)); }
    else {
      vec2 g=q-uGaze*max(1.-dot(q,q),0.);
      vec2 pc=rot(uEyeB[i].zw-uEye[i].xy,-uEyeB[i].x)/r, k=g-pc;
      g=pc+k*(1.-uDilate*exp(-dot(k,k)*2.6));
      q.x=g.x; y=g.y;
      shade=1.-.55*smoothstep(.05,.6,cu)*(1.-smoothstep(U,U+.55,vec2(0.,rot(vP-uEye[i].xy,-uEyeB[i].x).y/r.y).y)); // 눈꺼풀 그림자
    }
    p=uEye[i].xy+rot(vec2(q.x,y)*r,uEyeB[i].x);
  }
  // 입: 사진 속 입꼬리를 끌어올리거나 내리고, 야옹 할 때는 턱을 내려 입안을 그린다
  vec4 inside=vec4(0.); float line=0.; vec2 q=(vP-uMouth.xy)/uMouth.z;
  if(abs(q.x)<2.6&&abs(q.y)<3.4){
    float t=abs(q.x), y=q.y, fr=uMouth.w;
    float pull=(fr+.26)*max(uSmile,0.)-.22*max(-uSmile,0.);
    float dy=y+.1; y+=pull*smoothstep(.12,.95,t)*(1.-smoothstep(1.2,2.5,t))*exp(-dy*dy/1.1);
    float T=.04+fr*t*(1.-.5*t), W=.82, e=pow(max(1.-(q.x/W)*(q.x/W),0.),.68), D=T+uOpen*1.3*e;
    if(q.y>D&&q.y<3.4) y=3.4-(3.4-y)*(3.4-T)/(3.4-D);
    else if(q.y>T&&D>T+.01){
      float v=(q.y-T)/(D-T), Y=q.y-T, H=uOpen*1.3;
      vec3 k=mix(vec3(.30,.10,.11),vec3(.10,.025,.035),smoothstep(0.,.45,v));
      vec2 tq=vec2(q.x/.5,(Y-H*.86)/(H*.44+.001)); float td=length(tq);
      k=mix(k,mix(vec3(.80,.45,.46),vec3(.56,.25,.28),smoothstep(.1,1.,td))*(1.-.22*exp(-q.x*q.x*180.)),1.-smoothstep(.82,1.,td));
      float fx=abs(t-.40), fl=min(.36,H*.42)*(1.-fx/.085); k=mix(k,vec3(.93,.89,.82),smoothstep(0.,.03,fl-Y)*step(fx,.085));
      float lx=abs(t-.30), ll=min(.2,H*.24)*(1.-lx/.06); k=mix(k,vec3(.86,.80,.73),smoothstep(0.,.03,ll-(D-q.y))*step(lx,.06));
      float rim=min(Y,D-q.y); k*=mix(.55,1.,smoothstep(0.,.10,rim));
      inside=vec4(k*.86,smoothstep(0.,.05,rim));
    }
    if(D>T+.01) shade*=1.-.4*exp(-pow((q.y-D)/.09,2.))*step(D,q.y)*e;
    float arc=uSmile>0.?.62*t-.86*t*t:.42*t*t+.05, tip=smoothstep(1.12,.7,t);
    line=exp(-pow((q.y-arc)/mix(.035,.062,tip),2.))*tip*(uSmile>0.?uSmile*.78:-uSmile*.5)*(1.-smoothstep(.03,.15,uOpen));
    // 입꼬리 끝의 보조개
    line+=.35*max(uSmile,0.)*exp(-dot(vec2(t-1.04,q.y+.27),vec2(t-1.04,q.y+.27))*60.);
    p.y+=(y-q.y)*uMouth.z; // 눈꺼풀 계산 위에 더한다
  }
  vec3 c=textureGrad(uPhoto,p/uSize,dFdx(vP)/uSize,dFdy(vP)/uSize).rgb*shade;
  c*=mix(vec3(1.),vec3(.36,.24,.24),clamp(line,0.,1.)); c=mix(c,inside.rgb,inside.a);
  float m=min(length(texture(uField,vP/uSize).xy),1.);
  float f=fade(vP); o=vec4(c*(1.-.07*m)*(1.-.13*press(vP))*f,f);
}`;
// 털 한 가닥 = 뿌리에서 자라는 가는 띠. 쉴 때의 자리에서 사진을 입혀 두었기 때문에, 휘면 사진 속 털이 그대로 휘어진다.
const FUR_VS = WARP + `
in vec2 aP; in vec4 aRoot; in vec4 aRnd;     // root: x,y,각도,길이
uniform float uPx; uniform vec4 uMouth;
out vec2 vUV; out vec4 vS;
void main(){
  vec2 f=texture(uField,aRoot.xy/uSize).xy; float m=length(f);
  if(m<.025||length((aRoot.xy-uMouth.xy-vec2(0.,.3*uMouth.z))/uMouth.z)<1.5){ // 입가는 표정이 가려지지 않게 비워 둔다
    gl_Position=vec4(9.); return; }
  vec2 rest=vec2(cos(aRoot.z),sin(aRoot.z)), n=vec2(-rest.y,rest.x);
  float ang=atan(rest.x*f.y-rest.y*f.x,dot(rest,f))+(aRnd.x-.5)*.55*m;
  ang=clamp(ang,-2.5,2.5)*min(m*(.75+.5*aRnd.y),1.);
  float lift=min(abs(ang)/2.5,1.), L=aRoot.w*(1.-.22*lift), t=aP.y, w=max(aRnd.w,.7*uPx)*(1.-.75*t*t);
  vec2 b=aRoot.xy, d=rest;
  for(int i=0;i<6;i++){ float s=(float(i)+.5)/6.; d=rot(rest,ang*smoothstep(-.15,.75,s)); b+=d*L/6.*clamp(t*6.-float(i),0.,1.); }
  b+=vec2(-d.y,d.x)*w*aP.x;
  vUV=(aRoot.xy+rest*aRoot.w*t*.92+n*aP.x*w)/uSize;
  float sheen=dot(rot(rest,ang),normalize(vec2(-.45,-.9)));  // 왼쪽 위 창에서 오는 빛
  float s=lift*((aRnd.z-.5)*.42+sheen*.17)+m*(aRnd.z-.5)*.16-lift*.32*(1.-smoothstep(0.,.55,t));
  s*=mix(.22,1.,smoothstep(8.,45.,aRoot.w)); // 짧게 깎은 털은 그늘도 얕다
  vS=vec4(1.+s, smoothstep(.025,.2,m)*(1.-smoothstep(.55,1.,t))*smoothstep(0.,.12,t), aP.x, 0.);
  gl_Position=place(warp(b));
}`;
const FUR_FS = `#version 300 es
precision highp float;
uniform sampler2D uPhoto; uniform vec2 uSize; uniform float uPx; ${HAND}${FADE}
in vec2 vUV; in vec4 vS; out vec4 o;
void main(){ float a=clamp(vS.y*(1.-vS.z*vS.z)*.95,0.,1.)*fade(vUV*uSize); o=vec4(textureLod(uPhoto,vUV,max(log2(1.28*uPx),0.)).rgb*vS.x*(1.-.13*press(vUV*uSize))*a,a); }`;
