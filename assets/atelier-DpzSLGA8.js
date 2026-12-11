import{A as e,Cn as t,F as n,K as r,L as i,Mn as a,Nn as o,O as s,R as c,_ as l,_n as u,a as d,at as f,b as p,c as m,d as h,et as g,f as _,hn as v,ht as y,i as b,in as x,jn as S,l as C,mn as w,mt as T,nn as E,o as D,pn as O,q as k,st as ee,un as A,ut as j,vn as M,w as te,xt as N}from"./three.core-Dk8eChuX.js";var P=`
float atHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float atNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(atHash(i), atHash(i + vec3(1, 0, 0)), f.x), mix(atHash(i + vec3(0, 1, 0)), atHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(atHash(i + vec3(0, 0, 1)), atHash(i + vec3(1, 0, 1)), f.x), mix(atHash(i + vec3(0, 1, 1)), atHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float atFbm(vec3 p) {
  return 0.55 * atNoise(p) + 0.3 * atNoise(p * 2.03 + 7.1) + 0.15 * atNoise(p * 4.11 + 3.7);
}
`,F=`
uniform vec3 uEye;
uniform vec2 uPitch; // cos, sin
uniform vec2 uTan;   // tanH, tanV
vec3 atCam(vec3 w) {
  vec3 d = w - uEye;
  return vec3(d.x, d.y * uPitch.x + d.z * uPitch.y, d.y * uPitch.y - d.z * uPitch.x);
}
// top-left image coordinates of painter-camera point c (c.z > 0)
vec2 atUV(vec3 c) {
  return vec2(0.5 + c.x / (c.z * uTan.x) * 0.5, 0.5 - c.y / (c.z * uTan.y) * 0.5);
}
vec2 atTex(vec2 uvTop) { return vec2(uvTop.x, 1.0 - uvTop.y); }
`;function I(e){return{uEye:{value:e.eye.clone()},uPitch:{value:new S(e.cosP,e.sinP)},uTan:{value:new S(e.tanH,e.tanV)}}}function L(e=128){let t=new Uint8Array(e*e*4),n=0x9e3779b9,i=()=>(n^=n<<13,n^=n>>>17,n^=n<<5,(n>>>0)%1e4/1e4),a=new Float32Array(e*e);for(let e=0;e<a.length;e++)a[e]=i();let o=new Float32Array(e*e);for(let t=0;t<e;t++)for(let n=0;n<e;n++){let r=0;for(let i=-4;i<=4;i++)r+=a[t*e+(n+i+e)%e];o[t*e+n]=r/9}for(let n=0;n<e;n++)for(let r=0;r<e;r++){let a=o[(n-1+e)%e*e+r]*.25+o[n*e+r]*.5+o[(n+1)%e*e+r]*.25,s=Math.max(0,Math.min(255,Math.round(128+(a-.5)*3.2*255))),c=(n*e+r)*4;t[c]=s,t[c+1]=Math.round(i()*255),t[c+2]=s,t[c+3]=255}let s=new p(t,e,e,N);return s.wrapS=s.wrapT=x,s.magFilter=r,s.minFilter=k,s.generateMipmaps=!0,s.colorSpace=``,s.needsUpdate=!0,s}var R=`
uniform sampler2D uGrain;
uniform float uGrainAmp;
uniform float uGrainScale;
varying vec3 vAtW;
varying vec3 vAtN;
float atGrain() {
  vec3 n = abs(normalize(vAtN));
  n = n / (n.x + n.y + n.z);
  vec3 p = vAtW * uGrainScale;
  float g = texture2D(uGrain, p.zy).r * n.x + texture2D(uGrain, p.xz).r * n.y + texture2D(uGrain, p.xy).r * n.z;
  float b = texture2D(uGrain, p.xz * 0.13 + p.y * 0.07).g;
  return 1.0 + (g - 0.5) * uGrainAmp + (b - 0.5) * uGrainAmp * 0.5;
}
`;function z(e){e.vertexShader=e.vertexShader.replace(`#include <common>`,`#include <common>
varying vec3 vAtW;
varying vec3 vAtN;`).replace(`#include <begin_vertex>`,`#include <begin_vertex>
      {
        vec4 atw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          atw = instanceMatrix * atw;
        #endif
        vAtW = (modelMatrix * atw).xyz;
        vAtN = mat3(modelMatrix) * objectNormal;
      }`)}function B(e,t,n=.32,r=1.7){let i=new f({roughness:.92,metalness:0,...t});return i.onBeforeCompile=t=>{t.uniforms.uGrain=e.grain,t.uniforms.uGrainAmp={value:n},t.uniforms.uGrainScale={value:r},z(t),t.fragmentShader=t.fragmentShader.replace(`#include <common>`,`#include <common>
`+R).replace(`#include <color_fragment>`,`#include <color_fragment>
diffuseColor.rgb *= atGrain();`)},i.customProgramCacheKey=()=>`atelier-kit`,i}function V(e,t,n,r={value:t.clone()}){let i=new f({color:t,roughness:.9,metalness:0});return i.onBeforeCompile=t=>{t.uniforms.uGrain=e.grain,t.uniforms.uGrainAmp={value:.36},t.uniforms.uGrainScale={value:1.7},t.uniforms.uOrig=e.original,t.uniforms.uIdMap=e.idMap,t.uniforms.uBg=e.plate,t.uniforms.uRank=n,t.uniforms.uOwn=r,Object.assign(t.uniforms,e.painter),z(t),t.vertexShader=t.vertexShader.replace(`#include <common>`,`#include <common>
attribute float aPaint;
varying float vAtPaint;`).replace(`#include <begin_vertex>`,`#include <begin_vertex>
vAtPaint = aPaint;`),t.fragmentShader=t.fragmentShader.replace(`#include <common>`,`#include <common>
        ${R}
        ${F}
        uniform sampler2D uOrig;
        uniform sampler2D uIdMap;
        uniform sampler2D uBg;
        uniform float uRank;
        uniform vec3 uOwn;
        varying float vAtPaint;`).replace(`#include <color_fragment>`,`#include <color_fragment>
        vec3 atC = atCam(vAtW);
        vec2 atT = atTex(clamp(atUV(vec3(atC.xy, max(atC.z, 1e-3))), 0.0, 1.0));
        float atId = texture2D(uIdMap, atT).r * 255.0;
        float atHidden = (atId > 0.5 && atId < uRank - 0.5) ? 1.0 : 0.0;
        vec3 atPaint = texture2D(uOrig, atT).rgb;
        vec3 atToEye = normalize(uEye - vAtW);
        // geometric face normal, oriented by the shading normal
        vec3 atFn = normalize(cross(dFdx(vAtW), dFdy(vAtW)));
        atFn *= dot(atFn, vAtN) < 0.0 ? -1.0 : 1.0;
        float atFace = smoothstep(0.03, 0.16, dot(atFn, atToEye));
        float atObj = smoothstep(0.035, 0.09, length(sqrt(textureLod(uOrig, atT, 1.0).rgb) - sqrt(textureLod(uBg, atT, 1.0).rgb)));
        // 0 at the painter's eye (the opening keeps the original exactly), 1 once well off his line of sight
        float atOff = smoothstep(0.003, 0.04, 1.0 - dot(normalize(cameraPosition - vAtW), atToEye));
        float atFront = clamp(vAtPaint, 0.0, 1.0) * (1.0 - atHidden) * step(1e-3, atC.z) * mix(1.0, atFace * atObj, atOff);
        vec3 atSide = mix(diffuseColor.rgb, uOwn, 0.6) * atGrain();
        diffuseColor.rgb = mix(atSide, atPaint, atFront);`).replace(`#include <opaque_fragment>`,`float atLit = clamp(dot(outgoingLight, vec3(0.333)) / max(1e-3, dot(atPaint, vec3(0.333))), 0.35, 1.3);
        outgoingLight = mix(outgoingLight, atPaint * mix(1.0, atLit, 0.25), atFront * 0.9);
        #include <opaque_fragment>`)},i.customProgramCacheKey=()=>`atelier-relief`,i.fog=!1,i}function H(e,t){return new O({uniforms:{...e},vertexShader:re,fragmentShader:ie,side:2,fog:!1,lights:!1,defines:{ATELIER_ROLE:t}})}function ne(e,t){let n=e.filter(e=>!!e);if(!n.length||typeof document>`u`)return t;let r=document.createElement(`canvas`);r.width=64,r.height=128;let i=r.getContext(`2d`,{willReadFrequently:!0});if(!i)return t;let a=new Float32Array(128);for(let e of n){i.clearRect(0,0,64,128),i.drawImage(e,0,0,64,128);let t=i.getImageData(0,0,64,128).data,n=new Float32Array(384);for(let e=0;e<128;e++)for(let r=0;r<64;r++){let i=(e*64+r)*4;n[e*3]+=t[i]/255/64,n[e*3+1]+=t[i+1]/255/64,n[e*3+2]+=t[i+2]/255/64}for(let e=5;e<123;e++){let t=0;for(let r=0;r<3;r++){let i=0,a=0;for(let t=1;t<=5;t++)i+=n[(e-t)*3+r];for(let t=0;t<5;t++)a+=n[(e+t)*3+r];t+=((i-a)/5)**2}a[e]+=Math.sqrt(t)}}let o=32;for(let e=32;e<102;e++)a[e]>a[o]&&(o=e);let s=a[o];if(!(s>0))return t;let c=o;for(let e=o+1;e<=Math.min(101,o+15);e++)a[e]>=.6*s&&a[e]>=a[e-1]&&a[e]>=a[e+1]&&(c=e);return Math.min(.8,Math.max(.2,c/128))}var re=`
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`,ie=`
${P}
${F}
varying vec3 vW;
uniform sampler2D uPlate;
uniform sampler2D uIdMap;     // relief ranks over the original (top-left rows flipped like atTex)
uniform sampler2D uSideL;
uniform sampler2D uSideR;
uniform sampler2D uSideB;
uniform vec3 uHasSide;      // left, right, back
uniform float uHalfH;       // front horizontal half angle
uniform float uPitchRad;
uniform float uSideHz;      // row (top-left v) of the directional studies' own horizon
uniform float uHorizon;     // painted horizon row (top-left v)
uniform float uHorizonElev; // its elevation at the centre column (radians)
uniform vec3 uSkyZ;
uniform vec3 uSkyH;
uniform vec3 uSkyL;
uniform vec3 uFloorA;
uniform vec3 uFloorS;
uniform vec3 uGroundF;      // mean ground colour of the original
uniform vec3 uGroundL;
uniform vec3 uGroundR;
uniform vec3 uGroundB;
uniform float uKind;        // 0 outdoor, 1 canopy, 2 interior
uniform vec4 uSwatch;       // cleaned foreground region used as ground grain (u0, v0, u1, v1, top-left)
uniform vec2 uSwatchPeriod; // metres per swatch tile in x and z
uniform vec3 uSwatchMean;   // its mean colour (linear)
uniform float uSwatchAmp;   // grain contrast gain (lower for strongly patterned windows)
uniform float uRimR;        // radius where terrain meets the far wall
uniform sampler2D uSur;     // registered surround: the cleaned plate inside uSurRect, generated landscape around
uniform float uSurOn;
uniform vec4 uSurRect;      // the museum canvas inside the surround (left, top, right, bottom; top-left uv)

float tri(float x) { return 1.0 - abs(1.0 - mod(x, 2.0)); }

vec3 skyBase(float elev) {
  if (elev >= 0.0) return mix(uSkyH, uSkyZ, pow(clamp(elev / 1.45, 0.0, 1.0), 0.6));
  return mix(uSkyH, uSkyL, pow(clamp(-elev / 0.5, 0.0, 1.0), 0.7));
}

vec3 skyGrad(vec3 d, float elev) {
  vec3 c = skyBase(elev);
  if (uKind < 0.5) {
    // drifting cloud masses: broad, soft, strongest above the horizon band
    float n = atFbm(vec3(d.x * 2.6, d.y * 4.5, d.z * 2.6) + 11.0);
    float m = smoothstep(0.42, 0.78, n) * smoothstep(-0.02, 0.18, elev);
    c = mix(c, mix(uSkyH, vec3(1.0), 0.35) * 1.02, m * 0.45);
    c *= 0.95 + 0.06 * atNoise(d * 9.0) + 0.06 * atNoise(d * 31.0 + 2.0);
  } else if (uKind < 1.5) {
    // canopy: clumped leaf masses with sky holes overhead
    float n = atFbm(d * 7.0 + 3.0);
    float leaf = smoothstep(0.35, 0.6, n) * smoothstep(0.05, 0.4, elev);
    c = mix(c, uSkyZ * (0.55 + 0.5 * atNoise(d * 23.0)), leaf);
    c = mix(c, uSkyH * 1.15, (1.0 - leaf) * smoothstep(0.62, 0.8, n) * 0.6);
  } else {
    // interior: plaster mottling in world space
    c *= 0.93 + 0.14 * atFbm(vW * 1.3);
  }
  return c;
}

// plate content is sampled a little inside its edges: many originals carry a sliver of frame
const float INSET = 0.025;
// the directional studies are read as a slightly wider field than the original (painted, not metric)
const float STUDY_K = 1.1;
// how far below a view's own horizon its paint is used (fraction of image height); nearer
// ground belongs to the terrain's world-space paint and the authored objects standing on it
const float CROP_LOW = 0.07;

// set once in main(), where derivatives are defined: angular size of this fragment (radians)
// and the screen derivatives of its world x/z
float gPix;
vec2 gWx;
vec2 gWy;

vec3 lowFar() { return uKind > 1.5 ? uSkyL : mix(uSkyL, uGroundF, 0.4); }

// image point (top-left uv) and forward component of direction d in a pinhole view with
// heading (radians, + to the right of the painter's forward), pitch and half-tangents tn
vec3 viewUV(vec3 d, float heading, float pitch, vec2 tn) {
  float sh = sin(heading);
  float ch = cos(heading);
  float f = d.x * sh - d.z * ch;
  float r = d.x * ch + d.z * sh;
  float cp = cos(pitch);
  float sp = sin(pitch);
  float cz = f * cp + d.y * sp;
  float cy = d.y * cp - f * sp;
  float z = max(cz, 1e-3);
  return vec3(0.5 + r / (z * tn.x) * 0.5, 0.5 - cy / (z * tn.y) * 0.5, cz);
}

// mip level that keeps one texel per screen pixel for a view of half-tangent tanX
float viewLod(sampler2D tex, float tanX) {
  float texPerRad = float(textureSize(tex, 0).x) / (2.0 * tanX);
  return max(0.0, log2(max(gPix * texPerRad, 1e-4)));
}

const vec3 LUMA = vec3(0.3, 0.59, 0.11);

// Sky over a view's top edge: the view's own sky continues as flat, brushy cloud masses (its
// brightest top-band colour) and gaps (its mean sky colour), relaxing to the gradient sky (scene
// colours) toward the zenith. s: image heights above the top edge. Both colours come from five
// fixed points along the top band, skipping dark structure (a tree crown, boughs) and constant
// across the view, so nothing streaks or blots upward from the painting.
vec3 skyOver(sampler2D tex, vec3 d, float s, float elev, vec3 sky, bool study, out vec3 topMean) {
  float v0 = study ? 0.06 : INSET + 0.03;
  vec3 q[5];
  float lmax = 0.0;
  for (int i = 0; i < 5; i++) {
    q[i] = textureLod(tex, atTex(vec2(0.1 + 0.2 * float(i), v0)), 3.5).rgb;
    lmax = max(lmax, sqrt(dot(q[i], LUMA)));
  }
  vec3 mean = vec3(0.0);
  float n = 0.0;
  vec3 cloud = q[0];
  float lc = -1.0;
  for (int i = 0; i < 5; i++) {
    float l = sqrt(dot(q[i], LUMA));
    if (l < 0.6 * lmax) continue;
    mean += q[i];
    n += 1.0;
    if (l > lc) { lc = l; cloud = q[i]; }
  }
  mean /= max(n, 1.0);
  topMean = mean;
  vec3 ratio = clamp(mean / max(skyBase(elev), vec3(0.02)), vec3(0.5), vec3(2.0));
  float relax = smoothstep(0.3, 1.6, s);
  vec3 col = sky * mix(ratio, vec3(1.0), relax);
  if (uKind < 0.5 && relax < 1.0) {
    vec3 gap = max(mean - 0.35 * (cloud - mean), vec3(0.0));
    vec3 base = col / max(vec3(1e-3), 0.5 * (cloud + gap));
    float f = atFbm(vec3(d.x * 9.0, d.y * 20.0, d.z * 9.0) + 3.0) + 0.1 * atNoise(d * 47.0);
    col = mix(col, mix(gap, cloud, smoothstep(0.4, 0.66, f)) * base, 1.0 - relax);
  }
  return col;
}

// One directional study (or the cleaned plate) seen at its own heading. Outdoors only its
// distance band is used: sky above, the horizon and a bounded strip below it; the band is
// clamped below that strip so the study's near ground, rocks or figures never come in (that
// region belongs to the terrain's world-space paint and the authored objects on it).
vec3 viewPaint(sampler2D tex, vec3 d, float elev, float heading, float pitch, vec2 tn, float hz, float crop, bool study, vec3 sky) {
  vec3 p = viewUV(d, heading, pitch, tn);
  float lod = viewLod(tex, tn.x);
  float u = study ? clamp(tri(p.x), 0.003, 0.997) : INSET + (1.0 - 2.0 * INSET) * tri((p.x - INSET) / (1.0 - 2.0 * INSET));
  float v = p.y;
  float top = study ? 0.012 : INSET;
  if (uKind > 1.5) {
    // interiors: the study's walls, furnishings and ceiling as painted, full height
    vec3 c = textureLod(tex, atTex(vec2(u, clamp(v, top, 1.0 - top))), lod).rgb;
    c = mix(c, sky, smoothstep(0.0, 0.3, top - v));
    return mix(c, lowFar(), smoothstep(0.0, 0.3, v - 1.0 + top));
  }
  if (v < top) {
    vec3 tm;
    vec3 over = skyOver(tex, d, top - v, elev, sky, study, tm);
    if (study) return over;
    // above the plate: no copy of its rows, only the low-frequency colour of its own top band
    // (heavily softened, bounded) under the brushy cloud continuation, relaxing upward
    vec3 band = textureLod(tex, atTex(vec2(u, top + 0.05)), lod + 5.5).rgb;
    vec3 r = clamp(band / max(tm, vec3(0.02)), vec3(0.72), vec3(1.35));
    return over * mix(r, vec3(1.0), smoothstep(0.0, 0.35, top - v));
  }
  float low = min(hz + crop, 1.0 - top);
  float vb = min(v, low);
  float lb = lod + 2.0 * smoothstep(low - 0.02, low + 0.1, v);
  vec3 c = textureLod(tex, atTex(vec2(u, vb)), lb).rgb;
  if (!study) return c;
  // the study's top rows dissolve into the sky that continues above it
  if (v < top + 0.1) {
    float j = atNoise(d * 40.0) * 0.03;
    vec3 tm;
    c = mix(c, skyOver(tex, d, 0.0, elev, sky, true, tm), 1.0 - smoothstep(top, top + 0.07, v - j));
  }
  return c;
}

// view i: 0 front (cleaned plate), 1 right, 2 / -2 back, -1 left
vec3 viewAt(float i, vec3 d, float elev, vec3 sky, float studyPitch) {
  vec2 tn = uTan * STUDY_K;
  if (abs(i) > 1.5) {
    if (uHasSide.z > 0.5) return viewPaint(uSideB, d, elev, 3.14159265359, studyPitch, tn, uSideHz, CROP_LOW, true, sky);
  } else if (i > 0.5) {
    if (uHasSide.y > 0.5) return viewPaint(uSideR, d, elev, 1.57079632679, studyPitch, tn, uSideHz, CROP_LOW, true, sky);
  } else if (i < -0.5) {
    if (uHasSide.x > 0.5) return viewPaint(uSideL, d, elev, -1.57079632679, studyPitch, tn, uSideHz, CROP_LOW, true, sky);
  } else {
    if (uSurOn > 0.5) {
      // the registered surround is the front view, the canvas centred in it (same eye, same pitch)
      vec2 sz = uSurRect.zw - uSurRect.xy;
      return viewPaint(uSur, d, elev, 0.0, uPitchRad, uTan / sz, uSurRect.y + uHorizon * sz.y, CROP_LOW * sz.y, false, sky);
    }
    return viewPaint(uPlate, d, elev, 0.0, uPitchRad, uTan, uHorizon, CROP_LOW, false, sky);
  }
  // no study for this direction: the sky over the far ground colour
  return mix(sky, lowFar(), smoothstep(uHorizonElev + 0.02, uHorizonElev - 0.06, elev));
}

// Far field outside the frame: the original and its three directional studies, each drawn at
// its own heading with its own perspective (registered on the shared horizon), each continued
// a little past its edges by mirroring, and handed over halfway across the gap between two
// views with a brush-scale dissolve, so turning through a corner never crosses a hard seam.
vec3 farOut(vec3 d, float elev, float az) {
  vec3 sky = skyGrad(d, elev);
  float studyPitch = uKind > 1.5 ? uPitchRad : uHorizonElev - atan((1.0 - 2.0 * uSideHz) * uTan.y * STUDY_K);
  float hS = atan(uTan.x * STUDY_K);
  float q = 1.57079632679;
  float seg = clamp(floor(az / q), -2.0, 1.0);
  float cA = seg * q;
  // the front view's half width: the surround's when one is registered
  float fH = uSurOn > 0.5 ? atan(uTan.x / (uSurRect.z - uSurRect.x)) : uHalfH;
  float eA = cA + (seg == 0.0 ? fH : hS);
  float eB = cA + q - (seg == -1.0 ? fH : hS);
  float mid = 0.5 * (eA + eB);
  float gapH = max(0.06, 0.5 * (eB - eA));
  float j = (atFbm(d * 14.0 + 5.0) - 0.5) * gapH * 0.9;
  // where the plate's band next to this frame edge was mostly erased under reliefs (figures, a
  // hero tree), its mirror would show their inpainted smear: hand over to the study nearer the edge
  if ((seg == 0.0 || seg == -1.0) && uSurOn < 0.5) {
    float er = 0.0;
    for (int i = 0; i < 3; i++) {
      for (int k = 0; k < 3; k++) {
        float uu = 0.04 + 0.09 * float(i);
        vec2 e = vec2(seg == 0.0 ? 1.0 - uu : uu, (0.15 + 0.3 * float(k)) * uHorizon);
        er += step(0.5, texture(uIdMap, atTex(e)).r * 255.0);
      }
    }
    // and in any case the plate's mirror stays short: it would repeat whatever stands near the edge
    float shift = clamp(0.4 + er / 9.0 * 2.5, 0.0, 1.0);
    mid = mix(mid, seg == 0.0 ? eA + 0.3 * gapH : eB - 0.3 * gapH, shift);
    gapH *= mix(1.0, 0.45, shift);
    j *= mix(1.0, 0.45, shift);
  }
  float t = smoothstep(mid - 0.55 * gapH, mid + 0.55 * gapH, az + j);
  vec3 col = vec3(0.0);
  if (t < 0.999) col += viewAt(seg, d, elev, sky, studyPitch) * (1.0 - t);
  if (t > 0.001) col += viewAt(seg + 1.0, d, elev, sky, studyPitch) * t;
  return col;
}

// The painting's own foreground ground (cleaned) laid isotropically in world space, used
// only as a high-pass: brush-scale strokes survive, anything shaped (a stone, a flower
// clump) is removed by subtracting the same swatch three mip levels softer, so no prop tiles.
// Tiles are strips running across the line of sight (q.x), mirrored along their length and
// each shifted at random, so no mirror axis or tile edge lines up into a radial stripe; the
// only joins run along the strokes.
vec2 swatchT(vec2 q) {
  float row = floor(q.y);
  return vec2(tri(q.x + 2.0 * atHash(vec3(row, 4.1, 9.7))), q.y - row);
}
// q: swatch coordinates; jx, jy: their screen derivatives (from continuous world position, so a
// change of frame between neighbouring pixels never reads as a blurred line)
vec3 swatchAt(vec2 q, vec2 jx, vec2 jy, float blur) {
  vec2 t = swatchT(q);
  vec2 g = uSwatch.zw - uSwatch.xy;
  vec2 dx = jx * g * blur;
  vec2 dy = jy * g * blur;
  return textureGrad(uPlate, atTex(uSwatch.xy + g * t), vec2(dx.x, -dx.y), vec2(dy.x, -dy.y)).rgb;
}
vec3 swatchHi(vec2 q, vec2 jx, vec2 jy) {
  return swatchAt(q, jx, jy, 1.0) - swatchAt(q, jx, jy, 8.0) * 0.5 - textureLod(uPlate, atTex(uSwatch.xy + (uSwatch.zw - uSwatch.xy) * swatchT(q)), 4.0).rgb * 0.5;
}
vec3 swatchFrame(vec2 xz, vec2 wx, vec2 wy, float a, vec2 P, vec2 off) {
  mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a));
  return swatchHi(R * xz / P + off, R * wx / P, R * wy / P);
}
// Two fixed world frames (about 100 degrees apart, different periods) dissolved by broad world
// noise: patches of differently laid strokes, with no structure centred on the painter (no rings,
// no sectors), so the ground reads the same from anywhere on it.
vec3 swatch(vec2 xz) {
  vec2 P = uSwatchPeriod * 1.5;
  float w = smoothstep(0.32, 0.68, atNoise(vec3(xz * 0.11, 1.7)));
  vec3 s0 = vec3(0.0);
  vec3 s1 = vec3(0.0);
  if (w < 0.999) s0 = swatchFrame(xz, gWx, gWy, 0.4, P, vec2(0.0));
  if (w > 0.001) s1 = swatchFrame(xz, gWx, gWy, 2.2, P * 1.37, vec2(0.31, 0.57));
  return mix(s0, s1, w);
}

// boards running toward the back wall: per-board tone, staggered butt joints, soft seams, grain
float planks(vec2 xz) {
  float pw = 0.19;
  float ix = floor(xz.x / pw);
  float fx = fract(xz.x / pw);
  float len = 2.6;
  float shift = atHash(vec3(ix, 3.1, 7.7)) * len;
  float fz = fract((xz.y + shift) / len);
  float iz = floor((xz.y + shift) / len);
  float tone = atHash(vec3(ix, iz, 1.3));
  float seam = min(smoothstep(0.0, 0.06, fx), smoothstep(1.0, 0.94, fx)) * min(smoothstep(0.0, 0.012, fz), smoothstep(1.0, 0.988, fz));
  float streak = atNoise(vec3(xz.x * 38.0, xz.y * 1.3, ix));
  return (0.86 + 0.28 * tone) * (0.9 + 0.2 * streak) * mix(0.62, 1.0, seam);
}

// The far field in direction d from the painter's eye (c: the same point in painter-camera
// coordinates): the cleaned plate inside the frame, its edge feathered a little inside the frame
// line (past any sliver of frame) along a brushy, irregular line, over the continuous far function.
vec3 farField(vec3 d, vec3 c, float elev, float az) {
  vec3 col = farOut(d, elev, az);
  if (c.z > 1e-3) {
    vec2 uv = atUV(c);
    float e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    float jt = (atFbm(d * vec3(31.0, 63.0, 31.0) + 1.3) - 0.5) * 0.024;
    float w = smoothstep(0.006, 0.03, e + jt) * step(0.0, e);
    vec3 p = texture(uPlate, atTex(clamp(uv, 0.0, 1.0))).rgb;
    col = mix(col, p, w);
  }
  return col;
}

vec3 ground(vec3 c) {
  bool behind = c.z < 0.05;
  vec3 cm = vec3(c.xy, max(abs(c.z), 0.05));
  vec2 uv = atUV(cm);
  float hz = clamp(uHorizon, 0.0, 0.98) + 0.01;
  float outU = max(-uv.x, uv.x - 1.0);
  float outV = max(0.0, uv.y - 1.0);
  float outside = max(max(outU, 0.0), outV) + (behind ? 1.0 : 0.0);
  // the plate's edge on the ground: feathered inside the frame line along an irregular world-space line
  float jt = (atNoise(vec3(vW.xz * 0.45, 3.3)) - 0.5) * 0.03;
  float e = min(min(uv.x, 1.0 - uv.x), 1.0 - uv.y);
  float wf = behind ? 0.0 : smoothstep(0.008, 0.05, e + jt) * step(0.0, e);
  vec3 plate = texture(uPlate, atTex(clamp(uv, 0.0, 1.0))).rgb;
  // low frequencies past the frame: the nearest painted ground, clamped (never mirrored, so nothing
  // reflects) and heavily softened, or the surround's own ground where one is registered
  vec2 m = clamp(uv, vec2(INSET), vec2(1.0 - INSET));
  m.y = max(m.y, hz);
  vec3 low = textureLod(uPlate, atTex(m), 5.5 + (behind ? 1.0 : 0.0)).rgb;
  float k = smoothstep(0.0, 0.35, outside);
  if (uSurOn > 0.5 && !behind) {
    vec2 sz = uSurRect.zw - uSurRect.xy;
    vec2 s = uSurRect.xy + uv * sz;
    float ws = smoothstep(0.0, 0.12, min(min(s.x, 1.0 - s.x), min(s.y, 1.0 - s.y)));
    low = mix(low, textureLod(uSur, atTex(clamp(s, 0.0, 1.0)), 5.0).rgb, ws);
    k = min(k, 1.0 - ws);
  }
  // solid ground paint: broad, non-directional patches of the floor colours in world space,
  // tinted toward each directional study's own ground
  float az = atan(vW.x - uEye.x, -(vW.z - uEye.z));
  vec3 tint = uGroundF;
  tint = mix(tint, uGroundL, smoothstep(0.6, 1.4, -az) * (1.0 - smoothstep(2.2, 2.9, -az)));
  tint = mix(tint, uGroundR, smoothstep(0.6, 1.4, az) * (1.0 - smoothstep(2.2, 2.9, az)));
  tint = mix(tint, uGroundB, smoothstep(2.2, 2.9, abs(az)));
  float rake = atFbm(vec3(vW.x, 0.0, vW.z) * 0.09) * 0.6 + atNoise(vec3(vW.x * 0.5, 2.3, vW.z * 0.5)) * 0.4;
  vec3 floorC = mix(mix(uFloorA, tint, 0.45), uFloorS, smoothstep(0.3, 0.8, rake) * 0.75);
  low = mix(low, floorC, k);
  // high frequencies: the painting's own ground grain (or laid boards indoors), re-lit to the local low colour
  vec3 ratio;
  if (uKind > 1.5) {
    ratio = vec3(planks(vW.xz));
  } else {
    vec3 hi = swatch(vW.xz);
    ratio = 1.0 + clamp(hi / max(uSwatchMean, vec3(0.02)), vec3(-0.6), vec3(0.8)) * mix(0.5, 0.9, uSwatchAmp);
    ratio *= 0.92 + 0.16 * rake;
  }
  // grain is a near-field quality: fade it out with distance so it never aliases at the horizon
  float dist = length(vW.xz - uEye.xz);
  float far = smoothstep(25.0, 110.0, dist);
  vec3 col = low * mix(ratio, vec3(1.0), far);
  if (!behind && outside <= 0.0) col = mix(col, plate, wf);
  if (uKind < 1.5) {
    // Distant ground (just under the painted horizon, well out from the walk) is the far field
    // laid on the terrain: continuous across the frame edge into the surround or the studies, so
    // its sea, surf or meadow never ends in the edge of the painter's frustum; toward the rim the
    // ground takes the far wall's own colour so the two meet without a seam.
    vec3 d = normalize(vW - uEye);
    float elev = asin(clamp(d.y, -1.0, 1.0));
    float band = max(0.02, CROP_LOW * 2.6 * uTan.y);
    float rr = dist / uRimR;
    float rim = smoothstep(0.5, 1.0, rr);
    float fw = max(smoothstep(uHorizonElev - band, uHorizonElev - 0.3 * band, elev) * smoothstep(0.22, 0.42, rr), rim * rim);
    if (fw > 0.0) col = mix(col, farField(d, c, elev, atan(d.x, -d.z)), fw);
  }
  return col;
}

void main() {
  vec3 c = atCam(vW);
  vec3 col;
  gPix = 0.7 * length(fwidth(normalize(vW - uEye)));
  gWx = dFdx(vW.xz);
  gWy = dFdy(vW.xz);
#if ATELIER_ROLE == 0
  col = ground(c);
#else
  vec3 d = normalize(vW - uEye);
  col = farField(d, c, asin(clamp(d.y, -1.0, 1.0)), atan(d.x, -d.z));
#endif
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;function ae(e){let t=[0],n=0;for(;n<e;)n+=Math.max(.3,n*.055),t.push(Math.min(n,e));return t[t.length-1]!==e&&t.push(e),t}var U=160;function oe(e,t,n){let r=[0,n(0,0),0],i=[];for(let i=1;i<t;i++){let t=e[i];for(let e=0;e<U;e++){let i=e/U*Math.PI*2,a=t*Math.sin(i),o=-t*Math.cos(i);r.push(a,n(a,o),o)}}for(let e=0;e<U;e++)i.push(0,1+e,1+(e+1)%U);for(let e=1;e+1<t;e++){let t=1+(e-1)*U,n=t+U;for(let e=0;e<U;e++){let r=(e+1)%U;i.push(t+e,n+e,t+r,t+r,n+e,n+r)}}let a=new D;return a.setAttribute(`position`,new s(r,3)),a.setIndex(i),a.computeVertexNormals(),a.computeBoundingSphere(),a}function se(e,t,r,i,a){let o=new n;o.name=`atelier:environment`;let c=H(i,0),l=H(i,1),u=ae(t),d=new g(oe(u,u.length,r),c);d.name=`atelier:terrain`,d.receiveShadow=!1,o.add(d);let f=u.findIndex(e=>e>=a);f<0&&(f=u.length-1);let p=new g(oe(u,f+1,r),new w({opacity:.34,transparent:!0,depthWrite:!1,polygonOffset:!0,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));p.name=`atelier:ground-shadow`,p.renderOrder=2,p.receiveShadow=!0,o.add(p);let m=Math.min(Math.PI/180*60,Math.max(Math.PI/180*20,Math.max(e.rowElevation(0,0),e.rowElevation(0,e.halfH))+.14)),h=e.eye.y+t*Math.tan(m),_=t*.35,v=[];for(let e=0;e<=14;e++){let t=(e/14)**1.6;v.push((e,n)=>{let i=r(e,n);return[e,i+(h-i)*t,n]})}for(let e=1;e<=10;e++){let t=e/10*(Math.PI/2);v.push((e,n)=>{let r=Math.cos(t);return[e*r,h+_*Math.sin(t),n*r]})}let y=[];for(let e of v)for(let n=0;n<U;n++){let r=n/U*Math.PI*2;y.push(...e(t*Math.sin(r),-t*Math.cos(r),r))}let b=[];for(let e=0;e+1<v.length;e++)for(let t=0;t<U;t++){let n=(t+1)%U,r=e*U+t,i=e*U+n;b.push(r,i,r+U,i,i+U,r+U)}let x=new D;x.setAttribute(`position`,new s(y,3)),x.setIndex(b),x.computeBoundingSphere();let S=new g(x,l);return S.name=`atelier:far-field`,o.add(S),{group:o,shadowCatchers:[p]}}function ce(e,t,r){let i=new n;i.name=`atelier:room`;let a=H(r,0),o=H(r,1),{halfWidth:s,back:c,front:l,floorY:u,ceiling:d}=e,f=2*s,p=c+l,m=Math.min(140,Math.max(8,Math.ceil(f/.25))),h=Math.min(160,Math.max(8,Math.ceil(p/.25))),_=new T(f,p,m,h);_.rotateX(-Math.PI/2),_.translate(0,0,(l-c)/2);let v=_.getAttribute(`position`);for(let e=0;e<v.count;e++)v.setY(e,t(v.getX(e),v.getZ(e)));_.computeVertexNormals(),_.computeBoundingSphere();let y=new g(_,a);y.name=`atelier:floor`,i.add(y);let b=new g(_,new w({opacity:.3,transparent:!0,depthWrite:!1,polygonOffset:!0,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));b.name=`atelier:floor-shadow`,b.renderOrder=2,b.receiveShadow=!0,i.add(b),d-u;let x=u-.6,S=d-x,C=(e,t,n,r,a)=>{let s=new T(t,n,r,a),c=new g(s,o);return c.name=e,i.add(c),c};C(`atelier:back-wall`,f,S,8,8).position.set(0,x+S/2,-c);let E=C(`atelier:front-wall`,f,S,4,4);E.position.set(0,x+S/2,l),E.rotation.y=Math.PI;let D=C(`atelier:left-wall`,p,S,8,4);D.position.set(-s,x+S/2,(l-c)/2),D.rotation.y=Math.PI/2;let O=C(`atelier:right-wall`,p,S,8,4);O.position.set(s,x+S/2,(l-c)/2),O.rotation.y=-Math.PI/2;let k=C(`atelier:ceiling`,f,p,8,8);return k.rotation.x=Math.PI/2,k.position.set(0,d,(l-c)/2),{group:i,shadowCatchers:[b]}}function W(e,t=!1){let n=e[0].index!==null,r=new Set(Object.keys(e[0].attributes)),i=new Set(Object.keys(e[0].morphAttributes)),a={},o={},s=e[0].morphTargetsRelative,c=new D;c.morphTargetsRelative=s;let l=0;for(let u=0;u<e.length;++u){let d=e[u],f=0,p=0;if(n!==(d.index!==null))return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. All geometries must have compatible attributes; make sure index attribute exists among all geometries, or in none of them.`),null;for(let e in d.attributes){if(!r.has(e))return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. All geometries must have compatible attributes; make sure "`+e+`" attribute exists among all geometries, or in none of them.`),null;a[e]===void 0&&(a[e]=[]),a[e].push(d.attributes[e]),f++}if(f!==r.size)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. Make sure all geometries have the same number of attributes.`),null;if(s!==d.morphTargetsRelative)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. .morphTargetsRelative must be consistent throughout all geometries.`),null;for(let t in d.morphAttributes){if(!i.has(t))return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`.  .morphAttributes must be consistent throughout all geometries.`),null;if(d.morphAttributes[t].length!==e[0].morphAttributes[t].length)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. All geometries must have the same number of morph targets for the "`+t+`" morph attribute.`),null;o[t]===void 0&&(o[t]=[]),o[t].push(d.morphAttributes[t]),p++}if(p!==i.size)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. Make sure all geometries have the same number of morph attributes.`),null;if(t){let e;if(n)e=d.index.count;else if(d.attributes.position!==void 0)e=d.attributes.position.count;else return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. The geometry must have either an index or a position attribute`),null;c.addGroup(l,e,u),l+=e}}if(n){let t=0,n=[];for(let r=0;r<e.length;++r){let i=e[r].index;for(let e=0;e<i.count;++e)n.push(i.getX(e)+t);t+=e[r].attributes.position.count}c.setIndex(n)}for(let e in a){let t=le(a[e]);if(!t)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the `+e+` attribute.`),null;c.setAttribute(e,t)}for(let e in o){let t=o[e][0].length;if(t!==0){c.morphAttributes=c.morphAttributes||{},c.morphAttributes[e]=[];for(let n=0;n<t;++n){let t=[];for(let r=0;r<o[e].length;++r)t.push(o[e][r][n]);let r=le(t);if(!r)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the `+e+` morphAttribute.`),null;c.morphAttributes[e].push(r)}}}return c}function le(e){let t,n,r,i=-1,a=0;for(let o=0;o<e.length;++o){let s=e[o];if(t===void 0&&(t=s.array.constructor),t!==s.array.constructor)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.array must be of consistent array types across matching attributes.`),null;if(n===void 0&&(n=s.itemSize),n!==s.itemSize)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.itemSize must be consistent across matching attributes.`),null;if(r===void 0&&(r=s.normalized),r!==s.normalized)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.normalized must be consistent across matching attributes.`),null;if(i===-1&&(i=s.gpuType),i!==s.gpuType)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.gpuType must be consistent across matching attributes.`),null;a+=s.count*n}let o=new t(a),s=new d(o,n,r),c=0;for(let t=0;t<e.length;++t){let r=e[t];if(r.isInterleavedBufferAttribute){let e=c/n;for(let t=0,i=r.count;t<i;t++)for(let i=0;i<n;i++){let n=r.getComponent(t,i);s.setComponent(t+e,i,n)}}else o.set(r.array,c);c+=r.count*n}return i!==void 0&&(s.gpuType=i),s}function ue(e,t=1e-4){t=Math.max(t,2**-52);let n={},r=e.getIndex(),i=e.getAttribute(`position`),a=r?r.count:i.count,o=0,s=Object.keys(e.attributes),c=[],l=new Map,u=[],d=[`getX`,`getY`,`getZ`,`getW`],f=t*.5,p=10**Math.log10(1/t),m=f*p;for(let t=0;t<a;t++){let i=r?r.getX(t):t,a=``;for(let t=0,n=s.length;t<n;t++){let n=s[t],r=e.getAttribute(n),o=r.itemSize;for(let e=0;e<o;e++)a+=`${Math.trunc(r[d[e]](i)*p+m)},`}a in n?u.push(n[a]):(c.push(i),n[a]=o,u.push(o),o++)}let h=e.clone();for(let t in e.attributes)h.setAttribute(t,de(e.attributes[t],c,l));for(let t in e.morphAttributes)h.morphAttributes[t]=e.morphAttributes[t].map(e=>de(e,c,l));return h.setIndex(u),h}function de(e,t,n=new Map){let r=e.isInterleavedBufferAttribute,i=r?e.data:e,a=r?i.stride:e.itemSize,o=r?n.get(i):void 0;if(o===void 0){let s=new i.array.constructor(t.length*a);for(let e=0;e<t.length;e++)for(let n=0;n<a;n++)s[e*a+n]=i.array[t[e]*a+n];o=r?new i.constructor(s,a,i.meshPerAttribute):new e.constructor(s,e.itemSize,e.normalized,e.meshPerAttribute),o.setUsage(i.usage),r&&n.set(i,o)}let s=r?new e.constructor(o,e.itemSize,e.offset,e.normalized):o;return s.name=e.name,r||(s.gpuType=e.gpuType),s}var fe=new a(0,1,0),pe=class{shared;unitBox=new b(1,1,1);unitSphere=new u(1,28,18);mats=new Map;limbGeos=new Map;owned=new Set;constructor(e){this.shared=e,this.owned.add(this.unitBox).add(this.unitSphere)}material(e,t={}){let n=B(this.shared,{color:new _(e),...t});return this.owned.add(n),n}shared_(e,t=``){let n=e+t,r=this.mats.get(n);return r||(r=t===`vc`?B(this.shared,{color:0xffffff,vertexColors:!0},.3):t===`needle`?B(this.shared,{color:0xffffff,vertexColors:!0,roughness:1,side:2},.7,7.5):t===`vc2`?B(this.shared,{color:0xffffff,vertexColors:!0,side:2},.3):B(this.shared,{color:new _(e)}),this.mats.set(n,r),this.owned.add(r)),r}mesh(e,t,n,r){let i=new g(t,this.shared_(n));return i.name=e,i.castShadow=!0,i.receiveShadow=!0,r.add(i),i}box(e,t,n,r,i){let a=this.mesh(e,this.unitBox,r,i);return a.position.set(...t),a.scale.set(Math.max(1e-4,n[0]),Math.max(1e-4,n[1]),Math.max(1e-4,n[2])),a}ellipsoid(e,t,n,r,i){let a=this.mesh(e,this.unitSphere,r,i);return a.position.set(...t),a.scale.set(Math.max(1e-4,n[0]),Math.max(1e-4,n[1]),Math.max(1e-4,n[2])),a}limb(e,t,n,r,i,o,s){let c=new a(...t),u=new a(...n).clone().sub(c),d=Math.max(1e-4,u.length()),f=Math.max(1e-4,r),p=Math.round(Math.max(0,i)/f*20)/20,m=p.toFixed(2),h=this.limbGeos.get(m);h||(h=new l(p,1,1,12,3),h.translate(0,.5,0),this.limbGeos.set(m,h),this.owned.add(h));let g=this.mesh(e,h,o,s);return g.position.copy(c),g.quaternion.setFromUnitVectors(fe,u.divideScalar(d)),g.scale.set(f,d,f),g}dispose(){for(let e of this.owned)e.dispose();this.owned.clear(),this.mats.clear(),this.limbGeos.clear()}};function G(e,t,n,r,i,a=7){let o=n.clone().sub(t),s=o.length();if(s<1e-4)return;let c=new l(Math.max(.002,i),Math.max(.003,r),s,a,1,!1);c.translate(0,s/2,0),c.applyQuaternion(new y().setFromUnitVectors(fe,o.divideScalar(s))),c.translate(t.x,t.y,t.z),e.push(c)}function me(e){let t=0x6a09e667^e.length;for(let n=0;n<e.length;n++)t=Math.imul(t^e.charCodeAt(n),0xcc9e2d51),t=t<<13|t>>>19;let n=t>>>0;return()=>{n=n+0x6d2b79f5>>>0;let e=n;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296}}var K=new _;function q(e,t,r,i,a,o,s,c){let l=new n;l.name=t,l.position.set(r,a,i);let u=new _(s),d=Math.hypot(r,i),f=d<28?1:Math.max(.16,(28/d)**1.4),p={kit:e,ground:a,rand:me(t+c),wood:[],leaves:[],fronds:[],leaf:u,far:f},m=Math.max(.5,o),h=.03*m+.04;switch(c){case`pine`:Ee(p,m);break;case`cypress`:h=.022*m+.04,De(p,m);break;case`bare`:Oe(p,m);break;case`palm`:h=.018*m+.1,ke(p,m);break;default:be(p,m)}let g=`#`+(c===`bare`?new _(s):he(u)).getHexString();return p.wood.length&&ge(l,t+`:wood`,p.wood,e.shared_(g),!1),p.leaves.length&&ge(l,t+`:foliage`,p.leaves,e.shared_(``,c===`pine`?`needle`:c===`broadleaf`||c===`cypress`?`vc2`:`vc`),!0),p.fronds.length&&ge(l,t+`:fronds`,p.fronds,e.shared_(``,`vc2`),!0),l.userData.trunkRadius=h,l}function he(e){let t={h:0,s:0,l:0};return e.getHSL(t),new _().setHSL(.07+(t.h-.07)*.15,.22,.07+t.l*.25)}function ge(e,t,n,r,i){let a=n.map(e=>{let t=e.index?e:ue(e);for(let e of Object.keys(t.attributes))e!==`position`&&e!==`normal`&&e!==`uv`&&!(i&&e===`color`)&&t.deleteAttribute(e);return t.getAttribute(`uv`)||t.setAttribute(`uv`,new d(new Float32Array(t.getAttribute(`position`).count*2),2)),t}),o=W(a,!1);for(let e of n)e.dispose();for(let e of a)e.dispose();if(!o)return;o.computeBoundingSphere();let s=new g(o,r);s.name=t,s.castShadow=!0,s.receiveShadow=!0,e.add(s)}function J(e,t,n,r,i,o=2,s=.22){let l=new c(1,o);l.deleteAttribute(`uv`),l.deleteAttribute(`normal`);let u=ue(l);l.dispose();let f=u.getAttribute(`position`),p=new Float32Array(f.count*3),m=new a,h=e.rand()*100;for(let o=0;o<f.count;o++){m.fromBufferAttribute(f,o);let c=Q(m.x*1.7+h,m.y*1.7,m.z*1.7)*.7+Q(m.x*4.1,m.y*4.1+h,m.z*4.1)*.3,l=1+(c-.5)*2*s,u=new a(m.x*n.x*l,m.y*n.y*l,m.z*n.z*l).add(t);f.setXYZ(o,u.x,u.y,u.z);let d=m.y*.5+.5,g=Math.min(1,u.clone().sub(r).length()/Math.max(.01,i)),_=.5+.38*d+.28*g+(c-.5)*.3;K.copy(e.leaf).multiplyScalar(_);let v={h:0,s:0,l:0};K.getHSL(v),K.setHSL(v.h+(c-.5)*.03+(d-.5)*.015,Math.min(1,v.s*(.9+.2*d)),v.l),p[o*3]=K.r,p[o*3+1]=K.g,p[o*3+2]=K.b}u.setAttribute(`color`,new d(p,3)),u.computeVertexNormals(),e.leaves.push(u)}function _e(e,t=1){let n=typeof matchMedia==`function`&&matchMedia(`(pointer: coarse)`).matches;return Math.max(.12,Math.min(1,Math.max(.5,e/10))*(n?.65:1)*t)}function ve(e,t,n,r,i,o,s,c){let l=e.rand,u=l()<.5?6:7,d=new a().crossVectors(r,Math.abs(r.y)>.92?Ce.set(1,0,0):Y).normalize(),f=new a().crossVectors(r,d),p=t.count,m=l()*Math.PI*2,h=-.03*(o-.6)+(l()-.5)*.03,g=(o-.6)*.12+(l()-.5)*.06,_=(a,o,s)=>{t.pos.push(a.x,a.y,a.z),we.copy(a).sub(n).multiplyScalar(s/i).add(r).normalize(),t.nor.push(we.x,we.y,we.z),K.copy(e.leaf).multiplyScalar(o),K.offsetHSL(h,g,0),t.col.push(K.r,K.g,K.b)};_(n.clone().addScaledVector(r,i*.14),o*.86,0);for(let e=0;e<2*u;e++){let t=m+(e+(l()-.5)*.5)/(2*u)*Math.PI*2,a=e%2==0,p=i*(a?.85+l()*.3:.55+l()*.2),h=Math.cos(t)*p,g=Math.sin(t)*p*s;_(n.clone().addScaledVector(d,h).addScaledVector(f,g).addScaledVector(r,-.2*p-(l()-.5)*.12*i).add(Se.set(0,-c*p*(.6+.6*l()),0)),o*(a?.92+.3*l():.8+.1*l()),.55)}for(let e=0;e<2*u;e++)t.idx.push(p,p+1+e,p+1+(e+1)%(2*u))}function ye(e,t,n,r,i,o,s=1){let c=e.rand,l=new a,u=new a,d=new a,f=new a,p=(e,t)=>{for(let r=0;r<n.length;r++){if(r===t)continue;let i=n[r];if(f.copy(e).sub(i.c),(f.x/i.r.x)**2+(f.y/i.r.y)**2+(f.z/i.r.z)**2<.55)return!0}return!1};n.forEach((n,a)=>{let m=(n.r.x+n.r.y+n.r.z)/3,h=m*.25*s/Math.sqrt(Math.max(.12,o)),g=Math.round(6.5*(m/h)**2),_=c()*60,v=c()*60;for(let o=0;o<g;o++){let s=1-2*(o+.5)/g,m=o*2.39996+_+(c()-.5)*.9,y=Math.sqrt(1-s*s);if(l.set(Math.cos(m)*y,s,Math.sin(m)*y),l.y<-.2&&c()<.4+.4*-l.y)continue;let b=Q(l.x*1.9+v,l.y*1.9,l.z*1.9+a);if(b<.4)continue;let x=.68+.55*(Q(l.x*2.6+_,l.y*2.6+a,l.z*2.6)-.5)+.25*(b-.5)+(c()-.5)*.14;if(u.set(n.c.x+l.x*n.r.x*x,n.c.y+l.y*n.r.y*x,n.c.z+l.z*n.r.z*x),p(u,a))continue;f.copy(u).sub(r);let S=Math.min(1.2,Math.sqrt((f.x/i.x)**2+(f.z/i.z)**2+(f.y/i.y)**2)),C=Math.max(-1,Math.min(1,f.y/i.y));d.copy(l).multiplyScalar(.6).addScaledVector(f.normalize(),.4),d.x+=(c()-.5)*.5,d.y+=.25+(c()-.5)*.4,d.z+=(c()-.5)*.5,d.normalize();let w=.55+.25*(C*.5+.5)+.22*Math.min(1,S)+.18*(l.y*.5+.5)+(c()-.5)*.24;c()<.08&&l.y>-.1&&(w*=1.25);let T=h*(.75+c()*.5)*(l.y<-.3?.8:1);ve(e,t,u,d,T,Math.max(.25,w),.85+c()*.3,.12+c()*.15)}let y=Math.max(2,Math.round(7*o));for(let r=0;r<y;r++){l.set(c()-.5,c()-.35,c()-.5).normalize();let r=.25+c()*.3;u.set(n.c.x+l.x*n.r.x*r,n.c.y+l.y*n.r.y*r,n.c.z+l.z*n.r.z*r),d.copy(l).add(Se.set(0,.3,0)).normalize(),ve(e,t,u,d,h*(1.3+c()*.4),.32+c()*.12,1,.1)}})}function be(e,t){let n=e.rand,r=_e(t,e.far),i=new xe,o=new xe,s=new a((n()-.5)*.08*t,t*(.3+n()*.07),(n()-.5)*.08*t),c=.03*t+.04,l=s.clone().multiplyScalar(.5).add(new a((n()-.5)*.03*t,0,(n()-.5)*.03*t));G(e.wood,new a(0,-.2,0),l,c*1.15,c*.9,9),G(e.wood,l,s,c*.9,c*.72,9);let u=new a(s.x,t*(.6+n()*.04),s.z),d=new a(t*(.34+n()*.06),t*(.3+n()*.05),t*(.34+n()*.06)),f=(e,t,n)=>new a(Math.cos(e)*Math.sin(t)*d.x,Math.cos(t)*d.y,Math.sin(e)*Math.sin(t)*d.z).multiplyScalar(n).add(u),p=3+Math.floor(n()*3),m=[];for(let r=0;r<p;r++){let i=r/p*Math.PI*2+(n()-.5)*.9,o=f(i,.8+n()*.4,.42+n()*.14),l=s.clone().lerp(o,.5).add(new a(0,-.03*t,0));G(e.wood,s.clone().add(new a(0,-c,0)),l,c*.62,c*.48,7),G(e.wood,l,o,c*.48,c*.34,6),m.push({az:i,p:o})}let h=[],g=Math.round(9+4*r+n()*2),_=n()*6.28;for(let e=0;e<g;e++){let o=(e+.5)/g,s=Math.acos(1-1.62*o)+(n()-.5)*.25,l=f(_+e*2.39996+(n()-.5)*.5,s,.52+n()*.2),u=t*(.15+n()*.06)*(s>1.6?.85:1);h.push({c:l,r:new a(u*(1+n()*.2),u*(.78+n()*.18),u*(1+n()*.2))});let d=m[0],p=1/0;for(let e of m){let t=e.p.distanceToSquared(l);t<p&&(p=t,d=e)}let v=d.p.clone().lerp(l,.8);X(i,d.p,v,c*.28,c*.12,5);let y=2+Math.round(n()*2*r);for(let e=0;e<y;e++){let e=new a(n()-.5,n()*.7-.2,n()-.5).normalize();X(i,v,v.clone().addScaledVector(e,u*(.55+n()*.35)),c*.11,.006,3)}}ye(e,o,h,u,d,r),e.wood.push(i.geometry(!1)),e.leaves.push(o.geometry(!0))}var xe=class{pos=[];col=[];idx=[];nor=[];get count(){return this.pos.length/3}geometry(e){let t=new D;return t.setAttribute(`position`,new s(this.pos,3)),e&&t.setAttribute(`color`,new s(this.col,3)),t.setAttribute(`uv`,new d(new Float32Array(this.count*2),2)),t.setIndex(this.idx),this.nor.length===this.pos.length?t.setAttribute(`normal`,new s(this.nor,3)):t.computeVertexNormals(),t}},Y=new a(0,1,0),Se=new a,Ce=new a,we=new a;function X(e,t,n,r,i,o){let s=Se.copy(n).sub(t);if(s.lengthSq()<1e-10)return;s.normalize();let c=Math.abs(s.y)>.9?Ce.set(1,0,0):Ce.copy(Y),l=we.crossVectors(s,c).normalize(),u=new a().crossVectors(s,l),d=e.count;for(let[a,s]of[[t,r],[n,i]])for(let t=0;t<o;t++){let n=t/o*Math.PI*2,r=Math.cos(n)*s,i=Math.sin(n)*s;e.pos.push(a.x+l.x*r+u.x*i,a.y+l.y*r+u.y*i,a.z+l.z*r+u.z*i)}for(let t=0;t<o;t++){let n=(t+1)%o;e.idx.push(d+t,d+n,d+o+t,d+n,d+o+n,d+o+t)}}function Te(e,t,n,r,i,o,s,c,l){let u=e.rand,d=[-1,-.3,.3,1],f=d.length,p=t.count,m=u()*50,h=(u()-.5)*.9,g=[];for(let l=0;l<4;l++){let p=l/3,_=r+(i-r)*p,v=n(_),y=n(Math.min(1,_+.04)).sub(n(Math.max(0,_-.04))).normalize(),b=h+(p-.5)*.5,x=new a().crossVectors(y,Y).normalize().applyAxisAngle(y,b),S=Y.clone().applyAxisAngle(y,b),C=.7+.6*Q(p*3.1+m,m,.5),w=o*Math.sin(Math.PI*Math.min(1,p*.82+.12))**.7*C*(l===3?.25:1);for(let n=0;n<f;n++){let r=d[n],i=Math.abs(r)===1,a=i?l%2?1.05+.3*u():.45+.25*u():1,o=r*w*a,f=w*.24*(1-r*r)-s*Math.abs(r)**1.6*w*(.8+.5*u())-(i?u()*.15*w:0)+(u()-.5)*.22*w,m=v.clone().addScaledVector(x,o).addScaledVector(S,f).addScaledVector(y,(u()-.5)*.14*w);t.pos.push(m.x,m.y,m.z);let h=(.34+.3*p)*(.75+.25*Math.abs(r))*c.tone*(.85+.3*u())*(.93+.14*c.up),_=0;(i||l===3)&&p>.35&&u()<.3&&(h*=1.4,_=.025),K.copy(e.leaf).multiplyScalar(h),_&&K.offsetHSL(_,-.05,0),t.col.push(K.r,K.g,K.b),i&&l>0&&l<3&&g.push({p:m,side:x.clone().multiplyScalar(r),s:p})}}for(let e=0;e+1<4;e++)for(let n=0;n+1<f;n++){let r=p+e*f+n,i=r+f;t.idx.push(r,r+1,i,r+1,i+1,i)}let _=Math.round(g.length*(.2+.25*l));for(let n=0;n<_;n++){let n=g[Math.floor(u()*g.length)],r=o*(.25+u()*.4)*(1.2-c.up*.6),i=o*(.1+u()*.07),s=new a().crossVectors(Y,n.side).normalize(),l=n.p,d=l.clone().add(new a(0,-r*.5,0)).addScaledVector(n.side,r*.12),f=l.clone().add(new a(0,-r,0)).addScaledVector(n.side,r*.2),p=t.count;for(let[n,r,a]of[[l,i,.62],[d,i*.6,.72]])for(let i of[-1,1]){let o=n.clone().addScaledVector(s,i*r);t.pos.push(o.x,o.y,o.z),K.copy(e.leaf).multiplyScalar(a*c.tone),t.col.push(K.r,K.g,K.b)}for(let n of[-1,1]){let o=f.clone().addScaledVector(s,n*i*.35).add(new a(0,n*r*.08*u(),0));t.pos.push(o.x,o.y,o.z),K.copy(e.leaf).multiplyScalar((u()<.3?.95:.6)*c.tone),t.col.push(K.r,K.g,K.b)}t.idx.push(p,p+1,p+2,p+1,p+3,p+2,p+2,p+3,p+4,p+3,p+5,p+4)}}function Ee(e,t){let n=e.rand,r=new xe,i=new xe,o=.025*t+.05,s=typeof matchMedia==`function`&&matchMedia(`(pointer: coarse)`).matches,c=Math.min(1,Math.max(.55,t/13))*(s?.7:1),l=new a((n()-.5)*.04*t,0,(n()-.5)*.04*t),u=[];for(let e=0;e<=4;e++){let n=e/4;u.push(new a(l.x*Math.sin(n*2.6),-.2+n*(t*.99+.2),l.z*Math.sin(n*2.6)))}let d=e=>{let n=Math.min(1,Math.max(0,(e+.2)/(t*.99+.2)))*4,r=Math.min(3,Math.floor(n));return u[r].clone().lerp(u[r+1],n-r)},f=e=>Math.max(.01,o*(1-.92*Math.min(1,Math.max(0,e/t))));for(let e=0;e<4;e++)X(r,u[e],u[e+1],f(u[e].y),f(u[e+1].y),e<2?8:6);let p=n()*Math.PI*2,m=t*(.2+n()*.12),h=t*.93,g=2+Math.floor(n()*4);for(let e=0;e<g;e++){let e=t*.07+n()*(m-t*.07),i=n()*Math.PI*2,o=new a(Math.cos(i),-.15-n()*.35,Math.sin(i)).normalize(),s=d(e),c=t*(.06+n()*.08),l=s.clone().addScaledVector(o,c*.55);X(r,s,l,.005*t+.012,.003*t+.005,4);for(let e of[-1,1]){let i=o.clone().applyAxisAngle(Y,e*(.35+n()*.4));i.y-=.1+n()*.25,X(r,l,l.clone().addScaledVector(i.normalize(),c*(.35+n()*.3)),.003*t+.005,.002,3)}}let _=Math.round(Math.min(14,6+t*.6)*(.75+.25*c)),v=n()*Math.PI*2;for(let s=0;s<_;s++){let l=(s+.5+(n()-.5)*.7)/_;if(s>0&&s<_-2&&n()<.12)continue;let u=Math.min(.98,Math.max(0,l**.9)),f=d(m+(h-m)*u),g=u>.82?2+Math.floor(n()*2):4+Math.floor(n()*3);v+=2.39996+(n()-.5)*.6;for(let s=0;s<g;s++){if(n()<.13)continue;let l=v+s/g*Math.PI*2+(n()-.5)*.9,d=1+.28*Math.cos(l-p),m=t*.21*(1-u)**.8*d*(.72+n()*.45)+.2,h=(.25+.45*(1-u))*(.8+n()*.4),_=.12+.25*u,y=new a(Math.cos(l),0,Math.sin(l)),b=e=>f.clone().addScaledVector(y,m*e).add(new a(0,m*(_*e-(_+h)*e*e),0)),x=m>1.6?3:2,S=.005*t+.012,C=f.clone().addScaledVector(y,-o*.3);for(let e=1;e<=x;e++){let t=b(e/x);X(r,C,t,S*(1-(e-1)/x)+.003,S*(1-e/x)+.002,3),C=t}let w=Math.min(.5,.14+m*.14)*(.8+n()*.4),T={up:u,tone:.85+n()*.3},E=new a(-y.z,0,y.x),D=Math.max(1,Math.min(3,Math.round(m/.85)));for(let t=0;t<D;t++){let r=Math.min(.75,1.5/(D+1)),o=.16+(.84-r)*(D===1?.5:t/(D-1))+(n()-.5)*.06,s=(t%2?1:-1)*w*(.15+n()*.25);Te(e,i,e=>b(e).addScaledVector(E,s*Math.min(1,(e-o)*4+.3)).add(new a(0,-w*.1*t,0)),Math.max(.05,o),Math.min(1,o+r),w*(.7+.15*t/D),.6+h,{up:u,tone:T.tone*(.9+.2*n())},c)}if(m>1.4&&n()<.55*c){let t=b(.35+n()*.2),o=(n()<.5?-1:1)*(.5+n()*.35),s=y.clone().applyAxisAngle(Y,o),l=m*(.38+n()*.2),d=e=>t.clone().addScaledVector(s,l*e).add(new a(0,-l*(h+.15)*e*e,0));X(r,t,d(1),S*.45+.002,.002,3),Te(e,i,d,.1,1,w*.6,.6+h,{up:u,tone:T.tone*.92},c)}}}{let r=m+t*.04,a=t*.9,o=i.count,s=n()*40;for(let o=0;o<=12;o++){let c=o/12,l=r+(a-r)*c,u=d(l),f=Math.sin(Math.PI*Math.min(1,c*.85+0))**.6*(1-.75*c);for(let r=0;r<10;r++){let a=r/10*Math.PI*2+c*1.3,o=.55+.75*Q(Math.cos(a)*1.4+s,c*6,Math.sin(a)*1.4),d=r%2?1:.55+.25*n(),m=t*.075*f*o*d*(1+.25*Math.cos(a-p))+.04;i.pos.push(u.x+Math.cos(a)*m,l-m*.25,u.z+Math.sin(a)*m),K.copy(e.leaf).multiplyScalar(.2+.12*o+.06*c),i.col.push(K.r,K.g,K.b)}}for(let e=0;e<12;e++)for(let t=0;t<10;t++){let n=o+e*10+t,r=o+e*10+(t+1)%10;i.idx.push(n,r,n+10,r,r+10,n+10)}}e.wood.push(r.geometry(!1)),e.leaves.push(i.geometry(!0))}function De(e,t){let n=e.rand,r=_e(t,e.far),i=.022*t+.04;G(e.wood,new a(0,-.2,0),new a(0,t*.3,0),i,i*.6,8);let o=new xe,s=t*.06,c=t-s,l=t*(.12+n()*.03),u=n()*50,d=(n()-.5)*t*.025,f=e=>Math.sin(Math.PI*Math.min(1,e*.9+.1))**.7*(1-.5*e)+.02,p=e=>new a(Math.sin(e*3+u)*t*.012+d*e*e,s+e*c,0);{let t=o.count;for(let t=0;t<=14;t++){let r=t/14,i=p(r*.97);for(let t=0;t<9;t++){let a=t/9*Math.PI*2+r*2,s=t%2?1:.7+.2*n(),c=l*.62*f(r)*s*(.8+.4*Q(Math.cos(a)+u,r*5,Math.sin(a)));o.pos.push(i.x+Math.cos(a)*c,i.y,i.z+Math.sin(a)*c),o.nor.push(Math.cos(a)*.8,.6,Math.sin(a)*.8),K.copy(e.leaf).multiplyScalar(.26+.1*r+.06*n()),K.offsetHSL(.02,-.05,0),o.col.push(K.r,K.g,K.b)}}for(let e=0;e<14;e++)for(let n=0;n<9;n++){let r=t+e*9+n,i=t+e*9+(n+1)%9;o.idx.push(r,r+9,i,i,r+9,i+9)}}let m=e,h=l*.34/Math.sqrt(Math.max(.12,r)),g=Math.round(t*l*3.2/(h*h)*1.15),_=new a,v=new a;for(let e=0;e<g;e++){let t=((e+n())/g)**.92;if(t>.985)continue;let r=e*2.39996+(n()-.5)*.6,i=Q(Math.cos(r-t*4)*1.3+u,Math.sin(r-t*4)*1.3,t*2.2);if(i<.38)continue;let a=p(t),s=l*f(t)*(.72+.5*(i-.5)+(n()-.5)*.15);_.set(a.x+Math.cos(r)*s,a.y,a.z+Math.sin(r)*s),v.set(Math.cos(r),.35+n()*.2,Math.sin(r)).normalize();let c=.5+.22*(.5+.5*Math.cos(r-.7))+.18*t+.35*(i-.4)+(n()-.5)*.2;ve(m,o,_,v,h*(.7+n()*.45)*(.55+.45*f(t)/f(.35)),Math.max(.3,c),1.3+n()*.4,-.06)}e.leaves.push(o.geometry(!0))}function Oe(e,t){let n=e.rand,r=.03*t+.04,i=new a((n()-.5)*.06*t,t*.38,(n()-.5)*.06*t);G(e.wood,new a(0,-.2,0),i,r*1.15,r*.7,9);let o=(t,r,i,s,c)=>{let l=t.clone().addScaledVector(r,i);if(G(e.wood,t.clone().addScaledVector(r,-s*.4),l,s,s*.6,c>1?6:4),c===0)return;let u=c>1?3:2+Math.floor(n()*2);for(let e=0;e<u;e++){let e=n()*Math.PI*2,t=r.clone().multiplyScalar(.8).add(new a(Math.cos(e)*.6,.15+n()*.25,Math.sin(e)*.6)).normalize();o(l,t,i*(.6+n()*.15),s*.58,c-1)}},s=3+Math.floor(n()*2);for(let e=0;e<s;e++){let c=e/s*Math.PI*2+n();o(i,new a(Math.cos(c)*.55,.8,Math.sin(c)*.55).normalize(),t*.22,r*.55,3)}}function ke(e,t){let n=e.rand,r=.018*t+.1,i=new a((n()-.5)*.5,0,(n()-.5)*.5).multiplyScalar(t*.25),o=new a(0,-.2,0);for(let n=1;n<=9;n++){let s=n/9,c=new a(i.x*s*s,t*.92*s,i.z*s*s);G(e.wood,o,c,r*(1-.3*(s-1/9)),r*(1-.3*s),9),o=c}let s=o,c=9+Math.floor(n()*3);for(let r=0;r<c;r++){let i=r/c*Math.PI*2+n()*.3,a=t*(.32+n()*.1),o=.5+n()*.4;e.fronds.push(Ae(e,s,i,a,o))}let l=s.clone();J(e,s.clone().add(new a(0,-.05*t,0)),new a(r*1.6,r*1.4,r*1.6),l,r*2,1,.3)}function Ae(e,t,n,r,i){let o=[],c=[],l=[],u=new a(Math.cos(n),0,Math.sin(n)),d=new a(-u.z,0,u.x);for(let n=0;n<=14;n++){let s=n/14,l=u.clone().multiplyScalar(r*s),f=r*(i*s-(i+.6)*s*s),p=t.clone().add(l).add(new a(0,f,0)),m=r*.16*Math.sin(Math.PI*Math.min(1,s*1.1))*(n%2?1:.55),h=new a(0,-m*.5,0);for(let t of[-1,0,1]){let n=p.clone().addScaledVector(d,t*m).add(t===0?new a:h);o.push(n.x,n.y,n.z),K.copy(e.leaf).multiplyScalar(t===0?.7:.95+.1*s),c.push(K.r,K.g,K.b)}}for(let e=0;e<14;e++){let t=e*3,n=t+3;l.push(t,n,t+1,t+1,n,n+1,t+1,n+1,t+2,t+2,n+1,n+2)}let f=new D;return f.setAttribute(`position`,new s(o,3)),f.setAttribute(`color`,new s(c,3)),f.setIndex(l),f.computeVertexNormals(),f}function Z(e,t,n){let r=Math.sin(e*127.1+t*311.7+n*74.7)*43758.5453;return r-Math.floor(r)}function Q(e,t,n){let r=Math.floor(e),i=Math.floor(t),a=Math.floor(n),o=e=>e*e*(3-2*e),s=o(e-r),c=o(t-i),l=o(n-a),u=(e,t,n)=>e+(t-e)*n;return u(u(u(Z(r,i,a),Z(r+1,i,a),s),u(Z(r,i+1,a),Z(r+1,i+1,a),s),c),u(u(Z(r,i,a+1),Z(r+1,i,a+1),s),u(Z(r,i+1,a+1),Z(r+1,i+1,a+1),s),c),l)}var $=.25,je=class{range;bounded;circles=[];rects=[];hulls=[];room=null;constructor(e,t){this.range=e,this.bounded=t}block(e,t,n){let r=Math.max(0,n)+$;this.circles.push({x:e,z:t,r2:r*r})}rectBlock(e,t,n,r){this.rects.push([Math.min(e,n)-$,Math.min(t,r)-$,Math.max(e,n)+$,Math.max(t,r)+$])}hullBlock(e){if(e.length<3){for(let[t,n]of e)this.block(t,n,.1);return}let t=1/0,n=-1/0,r=1/0,i=-1/0;for(let[a,o]of e)t=Math.min(t,a),n=Math.max(n,a),r=Math.min(r,o),i=Math.max(i,o);this.hulls.push({pts:e,minX:t-$,maxX:n+$,minZ:r-$,maxZ:i+$})}canStand(e,t){if(!Number.isFinite(e)||!Number.isFinite(t)||e*e+t*t>this.range*this.range)return!1;let n=this.room;if(n&&(e<n[0]+.25||e>n[2]-.25||t<n[1]+.25||t>n[3]-.25))return!1;for(let n of this.circles){let r=e-n.x,i=t-n.z;if(r*r+i*i<n.r2)return!1}for(let n of this.rects)if(e>n[0]&&e<n[2]&&t>n[1]&&t<n[3])return!1;for(let n of this.hulls)if(!(e<n.minX||e>n.maxX||t<n.minZ||t>n.maxZ)&&Me(n.pts,e,t)<.25)return!1;return!(this.bounded&&!this.bounded(e,t))}};function Me(e,t,n){let r=!0,i=1/0;for(let a=0,o=e.length-1;a<e.length;o=a++){let[s,c]=e[o],[l,u]=e[a],d=l-s,f=u-c;d*(n-c)-f*(t-s)<0&&(r=!1);let p=d*d+f*f,m=p>0?Math.max(0,Math.min(1,((t-s)*d+(n-c)*f)/p)):0;i=Math.min(i,Math.hypot(s+d*m-t,c+f*m-n))}return r?0:i}var Ne=Math.PI/180,Pe=class{fovDeg;pitchDeg;aspect;eye;cosP;sinP;tanV;tanH;halfH;constructor(e,t,n,r){this.fovDeg=t,this.pitchDeg=n,this.aspect=r,this.eye=new a(0,e,0),this.cosP=Math.cos(n*Ne),this.sinP=Math.sin(n*Ne),this.tanV=Math.tan(t*Ne/2),this.tanH=this.tanV*r,this.halfH=Math.atan(this.tanH)}ray(e,t,n=new a){let r=(2*e-1)*this.tanH,i=(1-2*t)*this.tanV;return n.set(r,i*this.cosP+this.sinP,i*this.sinP-this.cosP)}pixel(e,t,n,r=new a){let i=this.ray(e,t,r),o=Math.max(1e-4,-i.z);return i.multiplyScalar(n/o).add(this.eye)}alongRay(e,t,n=new a){let r=Math.max(1e-4,-e.z);return n.copy(e).sub(this.eye).multiplyScalar(t/r).add(this.eye)}toCamera(e,t=new a){let n=e.x-this.eye.x,r=e.y-this.eye.y,i=e.z-this.eye.z;return t.set(n,r*this.cosP+i*this.sinP,r*this.sinP-i*this.cosP)}project(e){let t=this.toCamera(e,Fe);return t.z<=1e-6?null:{u:.5+t.x/(t.z*this.tanH)/2,v:.5-t.y/(t.z*this.tanV)/2}}rowElevation(e,t){let n=Math.max(-80*Ne,Math.min(80*Ne,t)),r=(1-2*e)*this.tanV,i=r*this.sinP-this.cosP,a=Math.tan(n)*-i,o=r*this.cosP+this.sinP;return Math.atan2(o,Math.hypot(a,i))}},Fe=new a;function Ie(e,t,n,r,i,a=!1){let o=r.length;if(o<3)return;let s=new Float64Array(o),c=new Float64Array(o),l=1/0,u=-1/0;for(let e=0;e<o;e++)s[e]=r[e][0]*t,c[e]=r[e][1]*n,l=Math.min(l,c[e]),u=Math.max(u,c[e]);let d=Math.max(0,Math.floor(l-.5)),f=Math.min(n-1,Math.ceil(u-.5)),p=[];for(let r=d;r<=f;r++){let l=r+.5;p.length=0;for(let e=0,t=o-1;e<o;t=e++){let n=c[t],r=c[e];(n<=l&&r>l||r<=l&&n>l)&&p.push(s[t]+(l-n)/(r-n)*(s[e]-s[t]))}if(p.length<2)continue;p.sort((e,t)=>e-t);let u=(a?n-1-r:r)*t;for(let n=0;n+1<p.length;n+=2){let r=Math.max(0,Math.ceil(p[n]-.5)),a=Math.min(t-1,Math.floor(p[n+1]-.5));for(let t=r;t<=a;t++)e[u+t]=i}}}function Le(e,t,n,r){if(r<=0)return;let i=new Int32Array(t*n);for(let t=0;t<i.length;t++)i[t]=e[t]?0:1048576;for(let e=0;e<n;e++)for(let n=0;n<t;n++){let r=e*t+n,a=i[r];a!==0&&(n>0&&(a=Math.min(a,i[r-1]+3)),e>0&&(a=Math.min(a,i[r-t]+3),n>0&&(a=Math.min(a,i[r-t-1]+4)),n<t-1&&(a=Math.min(a,i[r-t+1]+4))),i[r]=a)}for(let e=n-1;e>=0;e--)for(let r=t-1;r>=0;r--){let a=e*t+r,o=i[a];o!==0&&(r<t-1&&(o=Math.min(o,i[a+1]+3)),e<n-1&&(o=Math.min(o,i[a+t]+3),r<t-1&&(o=Math.min(o,i[a+t+1]+4)),r>0&&(o=Math.min(o,i[a+t-1]+4))),i[a]=o)}let a=r*3;for(let t=0;t<i.length;t++)i[t]<=a&&(e[t]=1)}function Re(e,t,n,r,i,a){let o=Math.max(0,Math.min(n,Math.round(i)));We(e,t,r,0,o,a??null,a?null:Be(e,t,r,0,o)),We(e,t,r,o,n,a??null,a?null:Be(e,t,r,o,n))}var ze=8;function Be(e,t,n,r,i){let a=Math.ceil(t/ze),o=Math.max(1,Math.ceil((i-r)/ze)),s=new Float32Array(a*o*3),c=new Float32Array(a*o);for(let o=r;o<i;o++){let i=((o-r)/ze|0)*a;for(let r=0;r<t;r++){let a=o*t+r;if(n[a])continue;let l=i+(r/ze|0);c[l]++,s[l*3]+=e[a*4],s[l*3+1]+=e[a*4+1],s[l*3+2]+=e[a*4+2]}}for(let e=0;e<c.length;e++)c[e]>0?(s[e*3]/=c[e],s[e*3+1]/=c[e],s[e*3+2]/=c[e]):s[e*3]=-1;return{r0:r,bw:a,bh:o,c:s}}function Ve(e,t,n,r,i){let a=Math.min(e.bw-1,Math.max(0,(t+.5)/ze-.5)),o=Math.min(e.bh-1,Math.max(0,(n-e.r0+.5)/ze-.5)),s=Math.floor(a),c=Math.floor(o),l=a-s,u=o-c,d=Math.min(e.bw-1,s+1),f=Math.min(e.bh-1,c+1),p=0,m=0,h=(t,n,i)=>{let a=n*e.bw+t;i<=0||e.c[a*3]<0||(p+=e.c[a*3+r]*i,m+=i)};return h(s,c,(1-l)*(1-u)),h(d,c,l*(1-u)),h(s,f,(1-l)*u),h(d,f,l*u),m>0?p/m:i}function He(e){let t=[e];for(;t[t.length-1].w>1||t[t.length-1].h>1;){let e=t[t.length-1],n=Math.max(1,Math.ceil(e.w/2)),r=Math.max(1,Math.ceil(e.h/2)),i={w:n,h:r,c:new Float32Array(n*r*3),a:new Float32Array(n*r)};for(let t=0;t<e.h;t++)for(let r=0;r<e.w;r++){let a=t*e.w+r,o=(t>>1)*n+(r>>1);i.a[o]+=e.a[a],i.c[o*3]+=e.c[a*3],i.c[o*3+1]+=e.c[a*3+1],i.c[o*3+2]+=e.c[a*3+2]}for(let e=0;e<n*r;e++){let t=i.a[e];t>1&&(i.c[e*3]/=t,i.c[e*3+1]/=t,i.c[e*3+2]/=t,i.a[e]=1)}t.push(i)}let n=null,r=null;for(let e=t.length-1;e>=0;e--){let i=t[e],a=new Float32Array(i.w*i.h*3);for(let e=0;e<i.h;e++)for(let t=0;t<i.w;t++){let o=e*i.w+t,s=1-i.a[o];if(a[o*3]=i.c[o*3],a[o*3+1]=i.c[o*3+1],a[o*3+2]=i.c[o*3+2],!r||!n||s<=0)continue;let c=Math.min(r.w-1,Math.max(0,(t+.5)/2-.5)),l=Math.min(r.h-1,Math.max(0,(e+.5)/2-.5)),u=Math.floor(c),d=Math.floor(l),f=c-u,p=l-d,m=Math.min(r.w-1,u+1),h=Math.min(r.h-1,d+1);for(let e=0;e<3;e++){let t=n[(d*r.w+u)*3+e],i=n[(d*r.w+m)*3+e],c=n[(h*r.w+u)*3+e],l=n[(h*r.w+m)*3+e];a[o*3+e]+=s*((t*(1-f)+i*f)*(1-p)+(c*(1-f)+l*f)*p)}}n=a,r=i}return n}function Ue(e,t,n,r){return He({w:n,h:r,c:e,a:t})}function We(e,t,n,r,i,a,o){if(i-r<1)return;let s=t,c=-1,l=i,u=r-1;for(let e=r;e<i;e++){let r=e*t;for(let i=0;i<t;i++)n[r+i]&&(i<s&&(s=i),i>c&&(c=i),e<l&&(l=e),e>u&&(u=e))}if(c<0)return;let d=Math.round(24+.25*Math.max(c-s,u-l)),f=Math.max(0,s-d),p=Math.min(t-1,c+d),m=Math.max(r,l-d),h=Math.min(i-1,u+d),g=p-f+1,_=h-m+1,v={w:g,h:_,c:new Float32Array(g*_*3),a:new Float32Array(g*_)},y=0;for(let r=0;r<_;r++)for(let i=0;i<g;i++){let o=(r+m)*t+(i+f),s=r*g+i;if(!n[o]){y++,v.a[s]=1;for(let t=0;t<3;t++)v.c[s*3+t]=e[o*4+t]-(a?a[o*4+t]:0)}}if(y===0)return;let b=He(v);if(a){for(let n=0;n<_;n++)for(let r=0;r<g;r++){let i=n*g+r;if(v.a[i]>0)continue;let o=(n+m)*t+(r+f);for(let t=0;t<3;t++)e[o*4+t]=a[o*4+t]+b[i*3+t]}return}let x=Math.max(16,Math.round(Math.max(t,i-r,600)/48)),S=e.length/4/t,C=(e,a)=>e>=0&&e<t&&a>=r&&a<i&&a<S&&!n[a*t+e],w=Math.ceil(g/x),T=Math.ceil(_/x),E=new Int32Array(w*T),D=new Int32Array(w*T),O=new Uint8Array(w*T),k=[];for(let e=1;e<=14;e++)k.push([e,0],[-e,0]),e<=6&&k.push([0,-e],[0,e],[e,-e],[-e,e],[e,e],[-e,-e]);k.sort((e,t)=>Math.hypot(e[0],e[1]*1.3)-Math.hypot(t[0],t[1]*1.3));for(let e=0;e<T;e++)for(let t=0;t<w;t++){let n=e*w+t,r=f+t*x,i=m+e*x,a=(t*7+e*13)%4;for(let e=0;e<k.length;e++){let[t,o]=k[e<4?(e+a)%4:e],s=t*x,c=o*x,l=0;for(let e=0;e<5;e++)for(let t=0;t<5;t++)C(r+s+((t+.5)*x/5|0),i+c+((e+.5)*x/5|0))&&l++;if(l>=22){E[n]=s,D[n]=c,O[n]=1;break}}}let ee=o,A=[0,0,0];for(let n=0;n<_;n++)for(let r=0;r<g;r++){let i=n*g+r;if(v.a[i]>0)continue;let a=r+f,o=n+m,s=o*t+a,c=Math.min(w-1,Math.max(0,(r+.5)/x-.5)),l=Math.min(T-1,Math.max(0,(n+.5)/x-.5)),u=Math.floor(c),d=Math.floor(l),p=c-u,h=l-d;A[0]=A[1]=A[2]=0;let _=0;for(let n=0;n<4;n++){let r=Math.min(w-1,u+(n&1)),i=Math.min(T-1,d+(n>>1)),s=(n&1?p:1-p)*(n>>1?h:1-h),c=i*w+r;if(s<=0||!O[c])continue;let l=a+E[c],f=o+D[c];if(!C(l,f))continue;let m=(f*t+l)*4;for(let t=0;t<3;t++)A[t]+=(e[m+t]-Ve(ee,l,f,t,e[m+t]))*s;_+=s}if(_>0)for(let e=0;e<3;e++)A[e]/=_;let y=.3*A[0]+.59*A[1]+.11*A[2],S=.8*Math.min(1,_*1.5)/(1+(y/26)**2);for(let t=0;t<3;t++)e[s*4+t]=b[i*3+t]+Math.max(-36,Math.min(36,A[t]*S))}}function Ge(e,t,n,r,i,a,o=1){let s=0,c=0,l=0,u=0;for(let d=r;d<a;d+=o)for(let r=n;r<i;r+=o){let n=(d*t+r)*4;s+=e[n],c+=e[n+1],l+=e[n+2],u++}return u=Math.max(1,u),[s/u,c/u,l/u]}function Ke(e,t){let{depth:n,thickness:r,shape:i}=t,o=t.outline.map(([t,r])=>e.pixel(t,r,n)).map(e=>[e.x,e.y]);if(o=qe(o),o.length<3)return null;Je(o)<0&&o.reverse();let s=Math.abs(Je(o)),c=Ye(o);if(s<1e-6)return null;let l=Math.max(Math.sqrt(s/260),c/520,.004),u=Math.max(l*.75,c/420);l=Math.max(l,u/.9);let f=Xe(o,u),p=f.length,m=[],h=[];for(let[e,t]of f)m.push(e),h.push(t);let g=1/0,_=1/0,y=-1/0,b=-1/0;for(let[e,t]of o)g=Math.min(g,e),y=Math.max(y,e),_=Math.min(_,t),b=Math.max(b,t);let x=l*.866,C=0;for(let e=_+x*.5;e<b;e+=x,C++)for(let t=g+(C%2?l*.5:l*.25);t<y;t+=l){let n=t+($e(t,e)-.5)*l*.08,r=e+($e(e,t)-.5)*l*.08;Ze(o,n,r)&&(Qe(f,n,r)<l*.45||(m.push(n),h.push(r)))}let w=m.length,T=tt(m,h).filter(e=>{let t=(m[e[0]]+m[e[1]]+m[e[2]])/3,n=(h[e[0]]+h[e[1]]+h[e[2]])/3;return Ze(o,t,n)});T.length===0&&(T=v.triangulateShape(f.map(([e,t])=>new S(e,t)),[]).map(e=>[e[0],e[1],e[2]]));let E=new Float64Array(w),O=0;for(let e=p;e<w;e++)E[e]=Qe(f,m[e],h[e]),O=Math.max(O,E[e]);O=Math.max(O,l*.5);let k=i===`hard`?Math.min(O*.5,Math.max(.01,r*.12)):Math.min(O,r*(i===`cloth`?.8:i===`foliage`?.7:.6)),ee=2*Math.PI/(r*2.2+.15),A=1/Math.max(l*3,r*.6),j=(e,t)=>{if(e<p)return 0;let n=Math.min(1,E[e]/Math.max(1e-6,k)),r=i===`hard`?1-(1-n)*(1-n):Math.sqrt(1-(1-n)*(1-n));return i===`cloth`?r*=1+(t?.28:.18)*Math.sin(m[e]*ee+.7*Math.sin(h[e]*1.3*ee)+(t?1.7:0)):i===`foliage`&&(r*=.68+.64*et(m[e]*A+(t?5.3:0),h[e]*A)),r},M=Math.min(1,Math.max(0,t.front)),te=w-p,N=new Float32Array((w+te)*3),P=new Float32Array(w+te),F=new a,I=new a;for(let t=0;t<w;t++)I.set(m[t],h[t],-n),e.alongRay(I,n-r*M*j(t,!1),F),N.set([F.x,F.y,F.z],t*3),P[t]=1;for(let t=p;t<w;t++){I.set(m[t],h[t],-n),e.alongRay(I,n+r*(1-M)*j(t,!0),F);let i=w+(t-p);N.set([F.x,F.y,F.z],i*3),P[i]=0}let L=e=>e<p?e:w+(e-p),R=[];for(let[e,t,n]of T){let[r,i,a]=(m[t]-m[e])*(h[n]-h[e])-(h[t]-h[e])*(m[n]-m[e])>0?[e,t,n]:[e,n,t];R.push(r,i,a),R.push(L(r),L(a),L(i))}let z=new D;return z.setAttribute(`position`,new d(N,3)),z.setAttribute(`aPaint`,new d(P,1)),z.setIndex(R),z.computeVertexNormals(),z.computeBoundingBox(),z.computeBoundingSphere(),z}function qe(e){let t=[];for(let n of e){let e=t[t.length-1];(!e||Math.hypot(n[0]-e[0],n[1]-e[1])>1e-7)&&t.push(n)}if(t.length>1){let e=t[0],n=t[t.length-1];Math.hypot(e[0]-n[0],e[1]-n[1])<1e-7&&t.pop()}return t}function Je(e){let t=0;for(let n=0,r=e.length-1;n<e.length;r=n++)t+=e[r][0]*e[n][1]-e[n][0]*e[r][1];return t/2}function Ye(e){let t=0;for(let n=0,r=e.length-1;n<e.length;r=n++)t+=Math.hypot(e[n][0]-e[r][0],e[n][1]-e[r][1]);return t}function Xe(e,t){let n=[];for(let r=0;r<e.length;r++){let i=e[r],a=e[(r+1)%e.length],o=Math.hypot(a[0]-i[0],a[1]-i[1]),s=Math.max(1,Math.round(o/t));for(let e=0;e<s;e++){let t=e/s;n.push([i[0]+(a[0]-i[0])*t,i[1]+(a[1]-i[1])*t])}}return n}function Ze(e,t,n){let r=!1;for(let i=0,a=e.length-1;i<e.length;a=i++){let[o,s]=e[i],[c,l]=e[a];s>n!=l>n&&t<(c-o)*(n-s)/(l-s)+o&&(r=!r)}return r}function Qe(e,t,n){let r=1/0;for(let i=0,a=e.length-1;i<e.length;a=i++){let[o,s]=e[a],[c,l]=e[i],u=c-o,d=l-s,f=u*u+d*d,p=f>0?((t-o)*u+(n-s)*d)/f:0;p=Math.max(0,Math.min(1,p));let m=o+u*p-t,h=s+d*p-n;r=Math.min(r,m*m+h*h)}return Math.sqrt(r)}function $e(e,t){let n=Math.sin(e*127.1+t*311.7)*43758.5453;return n-Math.floor(n)}function et(e,t){let n=Math.floor(e),r=Math.floor(t),i=e-n,a=t-r;i=i*i*(3-2*i),a=a*a*(3-2*a);let o=$e(n,r),s=$e(n+1,r),c=$e(n,r+1),l=$e(n+1,r+1);return(o*(1-i)+s*i)*(1-a)+(c*(1-i)+l*i)*a}function tt(e,t){let n=e.length;if(n<3)return[];let r=1/0,i=1/0,a=-1/0,o=-1/0;for(let s=0;s<n;s++)r=Math.min(r,e[s]),a=Math.max(a,e[s]),i=Math.min(i,t[s]),o=Math.max(o,t[s]);let s=Math.max(a-r,o-i)||1,c=(r+a)/2,l=(i+o)/2,u=e.slice(),d=t.slice();u.push(c-20*s,c,c+20*s),d.push(l-s,l+20*s,l-s);let f=(e,t,n)=>{let r=u[e],i=d[e],a=u[t],o=d[t],s=u[n],c=d[n],l=2*(r*(o-c)+a*(c-i)+s*(i-o));if(Math.abs(l)<1e-18)return{a:e,b:t,c:n,cx:0,cy:0,r2:1/0};let f=r*r+i*i,p=a*a+o*o,m=s*s+c*c,h=(f*(o-c)+p*(c-i)+m*(i-o))/l,g=(f*(s-a)+p*(r-s)+m*(a-r))/l;return{a:e,b:t,c:n,cx:h,cy:g,r2:(r-h)**2+(i-g)**2}},p=[f(n,n+1,n+2)],m=new Map,h=(e,t)=>e<t?e*(n+3)+t:t*(n+3)+e;for(let e=0;e<n;e++){let t=u[e],n=d[e],r=[],i=[];for(let e of p){let a=t-e.cx,o=n-e.cy;a*a+o*o<=e.r2*(1+1e-12)?i.push(e):r.push(e)}m.clear();for(let e of i)for(let[t,n]of[[e.a,e.b],[e.b,e.c],[e.c,e.a]]){let e=h(t,n);m.set(e,(m.get(e)??0)+1)}for(let t of i)for(let[n,i]of[[t.a,t.b],[t.b,t.c],[t.c,t.a]])m.get(h(n,i))===1&&r.push(f(n,i,e));p=r}let g=[];for(let e of p)e.a<n&&e.b<n&&e.c<n&&g.push([e.a,e.b,e.c]);return g}function nt(e){let t=e.slice().sort((e,t)=>e[0]-t[0]||e[1]-t[1]);if(t.length<3)return t.slice();let n=(e,t,n)=>(t[0]-e[0])*(n[1]-e[1])-(t[1]-e[1])*(n[0]-e[0]),r=[];for(let e of t){for(;r.length>=2&&n(r[r.length-2],r[r.length-1],e)<=0;)r.pop();r.push(e)}let i=[];for(let e=t.length-1;e>=0;e--){let r=t[e];for(;i.length>=2&&n(i[i.length-2],i[i.length-1],r)<=0;)i.pop();i.push(r)}return i.pop(),r.pop(),r.concat(i)}var rt={moonwatchers:[.18,.2441667,.82,.755],"snap-the-whip":[.18,.3041667,.82,.695],trouville:[.18,.3216667,.82,.6775],calves:[.18,.2425,.82,.7566667],"childs-bath":[.2891667,.18,.7108333,.82],"dutch-arbor":[.225,.18,.7741667,.82],"grande-jatte":[.18,.285,.82,.7141667],knitting:[.18,.2341667,.82,.765],"lion-repast":[.18,.275,.82,.725],oxbow:[.18,.2816667,.82,.7175],"sainte-victoire":[.18,.2433333,.82,.7558333],seashore:[.2466667,.18,.7525,.82],"villeneuve-bridge":[.18,.2575,.82,.7416667],"winter-boulevard":[.18,.2416667,.82,.7575]};function it(e){let t=rt[e];return!t||t.length!==4||!(t[2]>t[0])||!(t[3]>t[1])?null:[t[0],t[1],t[2],t[3]]}function at(e,t){let n=document.createElement(`canvas`);return n.width=e,n.height=t,n.getContext(`2d`,{willReadFrequently:!0})}function ot(e,t,n,r){let i=at(n,r);if(!i)return null;let a=e.naturalWidth,o=e.naturalHeight;return i.imageSmoothingQuality=`high`,i.drawImage(e,t[0]*a,t[1]*o,(t[2]-t[0])*a,(t[3]-t[1])*o,0,0,n,r),i.getImageData(0,0,n,r).data}var st=(e,t,n)=>{let r=Math.min(1,Math.max(0,(n-e)/(t-e)));return r*r*(3-2*r)};function ct(e,t,n,r=1536){let i=Math.max(256,Math.min(r,e.naturalWidth,e.naturalHeight)),a=at(i,i);if(!a)return null;a.imageSmoothingQuality=`high`,a.drawImage(e,0,0,i,i);let o=a.getImageData(0,0,i,i),s=o.data,c=t[0]*i,l=t[1]*i,u=(t[2]-t[0])*i,d=(t[3]-t[1])*i;a.drawImage(n,c,l,u,d);let f=a.getImageData(0,0,i,i).data,p=Math.ceil(i/8),m=new Float32Array(p*p*3),h=new Float32Array(p*p),g=(e,t)=>{let n=(e+.5-c)/u,r=(t+.5-l)/d;return Math.min(n,1-n,r,1-r)},_=Math.max(0,Math.floor(l)),v=Math.min(i,Math.ceil(l+d)),y=Math.max(0,Math.floor(c)),b=Math.min(i,Math.ceil(c+u));for(let e=_;e<v;e++)for(let t=y;t<b;t++){if(g(t,e)<.04)continue;let n=(e*i+t)*4,r=(e/8|0)*p+(t/8|0);h[r]+=1/64,m[r*3]+=(f[n]-s[n])/64,m[r*3+1]+=(f[n+1]-s[n+1])/64,m[r*3+2]+=(f[n+2]-s[n+2])/64}let x=Ue(m,h,p,p);for(let e=0;e<i;e++){let t=Math.min(p-1,Math.max(0,(e+.5)/8-.5)),n=Math.floor(t),r=t-n,a=Math.min(p-1,n+1),o=Math.max(l-e,e-(l+d),0)/i;for(let t=0;t<i;t++){let l=(e*i+t)*4,d=st(.012,.035,g(t,e));if(d>=1){s[l]=f[l],s[l+1]=f[l+1],s[l+2]=f[l+2];continue}let m=Math.min(p-1,Math.max(0,(t+.5)/8-.5)),h=Math.floor(m),_=m-h,v=Math.min(p-1,h+1),y=Math.max(c-t,t-(c+u),0)/i,b=1-st(0,.22,Math.hypot(y,o));for(let e=0;e<3;e++){let t=(x[(n*p+h)*3+e]*(1-_)+x[(n*p+v)*3+e]*_)*(1-r)+(x[(a*p+h)*3+e]*(1-_)+x[(a*p+v)*3+e]*_)*r,i=s[l+e]+t*b;s[l+e]=i+(f[l+e]-i)*d}}}return a.putImageData(o,0,0),a.canvas}var lt=Math.PI/180;function ut(e,t){let n=`${`./`.endsWith(`/`)?`./`:`.//`}art/${e}/${t}`;return typeof document<`u`?new URL(n,document.baseURI).href:n}function dt(e){let t=new Image;return t.decoding=`async`,t.src=e,t.decode().then(()=>t)}function ft(e,t=8){let n=e instanceof HTMLCanvasElement?new m(e):new M(e);return n.colorSpace=A,n.wrapS=n.wrapT=h,n.minFilter=k,n.magFilter=r,n.generateMipmaps=!0,n.anisotropy=t,n.needsUpdate=!0,n}function pt(e){return new _().setRGB(e[0]/255,e[1]/255,e[2]/255,A)}function mt(e){let t=document.createElement(`canvas`);t.width=48,t.height=32;let n=t.getContext(`2d`,{willReadFrequently:!0});return n?(n.drawImage(e,0,0,48,32),pt(Ge(n.getImageData(0,0,48,32).data,48,0,21,48,32))):new _(.5,.5,.5)}function ht(e,t,n){let r=Math.min(1,192/Math.max(e.naturalWidth,e.naturalHeight)),i=Math.max(1,Math.round(e.naturalWidth*r)),a=Math.max(1,Math.round(e.naturalHeight*r)),o=document.createElement(`canvas`);o.width=i,o.height=a;let s=o.getContext(`2d`,{willReadFrequently:!0});if(!s)return;s.drawImage(e,0,0,i,a);let c=s.getImageData(0,0,i,a).data;s.drawImage(t,0,0,i,a);let l=s.getImageData(0,0,i,a).data,u=new Uint8Array(i*a);for(let e of n){u.fill(0),Ie(u,i,a,e.outline,1);let t=[0,0,0,0,0,0,0,0];for(let e=0;e<u.length;e++){if(!u[e])continue;let n=(Math.abs(c[e*4]-l[e*4])+Math.abs(c[e*4+1]-l[e*4+1])+Math.abs(c[e*4+2]-l[e*4+2])>36?4:0)+.05;t[0]+=c[e*4]*n,t[1]+=c[e*4+1]*n,t[2]+=c[e*4+2]*n,t[3]+=n}t[3]>0&&e.own.value.copy(pt([t[0]/t[3],t[1]/t[3],t[2]/t[3]]))}}var gt=(e,t,n)=>{let r=Math.min(1,Math.max(0,(n-e)/(t-e)));return r*r*(3-2*r)};function _t(e){return t=>vt(t,e)}async function vt(r,s){let c=s.kind===`interior`,l=it(s.id),[u,d,...f]=await Promise.all([dt(ut(s.id,`original.jpg`)),l?dt(ut(s.id,`surround.webp`)).catch(()=>null):Promise.resolve(null),...[`left`,`right`,`back`].map(e=>dt(ut(s.id,`${e}.webp`)).catch(()=>null))]),m=u.naturalWidth,h=u.naturalHeight,v=m/h,y=(e,t)=>{let n=s.height?s.height(e,t):0;return Number.isFinite(n)?n:0},b=y(0,0),x=b+s.eye,S=new Pe(x,s.fov,s.pitch,v),C=Math.max(.5,s.range),w=Math.min(1,Math.max(0,s.horizon)),T=c?Math.max(4,s.backWall??s.depth):Math.min(1800,Math.max(C*2+20,s.depth)),D=e=>Math.max(-1.4,Math.min(1.4,S.rowElevation(w,e))),O=T*.7;if(!c){let e=T;for(let t of[-S.halfH,0,S.halfH]){let n=D(t);for(let r=C;r<T;r+=Math.max(.5,r*.02)){let i=r*Math.sin(t),a=-r*Math.cos(t);if(Math.atan2(y(i,a)-x,r)>=n){e=Math.min(e,r);break}}}O=Math.min(T*.9,Math.max(C*1.15+2,Math.min(.75*e,T*.7)))}let k=(e,t)=>{let n=y(e,t);if(c)return n;let r=Math.hypot(e,t);if(r<=O)return n;let i=gt(O,T,Math.min(r,T)),a=Math.atan2(n-x,r),o=Math.max(-1.45,Math.min(1.45,a+(D(Math.atan2(e,-t))-a)*i));return x+r*Math.tan(o)},A=null;if(c){let e=T,t=e*S.tanH/Math.max(.2,S.cosP),n=Math.max(1.2,s.roomHalfWidth??t),r=Math.max(1.2,Math.min(C,e*.6)),i=S.pixel(.5,0,e).y;A={halfWidth:n,back:e,front:r,floorY:b,ceiling:b+(s.ceiling??Math.min(9,Math.max(2.6,i-b)))}}let M=ft(u,8),N=L(),P={grain:{value:N},painter:I(S),original:{value:M},idMap:{value:null},plate:{value:null}},F=new pe(P),R=new je(C,s.bounded);A&&(R.room=[-A.halfWidth,-A.back,A.halfWidth,A.front]);let z=new n;z.name=`atelier:${s.id}`,r.add(z);let B={},H=[],re=[],ie=[M,N],ae=Math.max(4,Math.round(.006*Math.max(m,h))),U=(e,t)=>{let n=S.ray(e,t).normalize(),r=S.eye,i=e=>new a(r.x+n.x*e,r.y+n.y*e,r.z+n.z*e),o=e=>{let t=i(e);return t.y<=k(t.x,t.z)},s=Math.hypot(n.x,n.z),c=A?Math.min(n.z<0?A.back/-n.z:1/0,n.z>0?A.front/n.z:1/0,n.x===0?1/0:A.halfWidth/Math.abs(n.x)):T/Math.max(1e-6,s),l=0,u=.02;for(;u<=c;){if(o(u)){let e=l,t=u;for(let n=0;n<28;n++){let n=(e+t)/2;o(n)?t=n:e=n}let n=i(t);return n.y=k(n.x,n.z),n}if(l=u,u=Math.min(c+1e-9,u+Math.max(.02,u*.02)),l>=c)break}let d=i(Math.min(c,1e6));if(!A){let e=Math.atan2(n.x,-n.z);d.set(T*Math.sin(e),0,-T*Math.cos(e))}return d.y=k(d.x,d.z),d},oe={scene:z,material:e=>F.material(e),pixel:(e,t,n)=>S.pixel(e,t,n),fromGround:U,mark(e,t,n){let r=new j;r.name=`landmark:${e}`,t.updateWorldMatrix(!0,!1),r.position.copy(t.worldToLocal(n.clone())),t.add(r),B[e]=r},group(e){let t=new n;return t.name=e,z.add(t),t},box:(e,t,n,r,i)=>F.box(e,t,n,r,i??z),ellipsoid:(e,t,n,r,i)=>F.ellipsoid(e,t,n,r,i??z),limb:(e,t,n,r,i,a,o)=>F.limb(e,t,n,r,i,a,o??z),block:(e,t,n)=>R.block(e,t,n),rectBlock:(e,t,n,r)=>R.rectBlock(e,t,n,r),relief(e){let t=e.shape??`rounded`,r=e.relief??{rounded:.4,hard:.08,cloth:.35,foliage:.45}[t],i=new n;i.name=e.name,z.add(i);let a=e.outline.map(([e,t])=>[e,t]);H.push({outline:a,pad:ae});let o=Ke(S,{outline:a,depth:Math.max(.05,e.depth),thickness:Math.max(.005,e.thickness),shape:t,front:r});if(!o)return console.warn(`atelier: relief "${e.name}" has a degenerate outline`),i;let s={value:0},c={value:new _(e.color)};re.push({depth:e.depth,rank:s,outline:a,own:c});let l=new g(o,V(P,new _(e.color),s,c));if(l.name=`${e.name}:volume`,l.castShadow=!0,l.receiveShadow=!0,i.add(l),e.base!==!1){let e=o.getAttribute(`position`),t=[];for(let n=0;n<e.count;n++){let r=e.getX(n),i=e.getZ(n);e.getY(n)<k(r,i)+1.7&&t.push([r,i])}t.length&&R.hullBlock(nt(t))}return i},path(e,t,n,r){bt(z,F,e,t,n,r,k)},tree(e,t,n,r,i,a=`broadleaf`){let o=q(F,e,t,n,k(t,n),r,i,a);return z.add(o),R.block(t,n,o.userData.trunkRadius??.2),o},erase(e,t){H.push({outline:e.map(([e,t])=>[e,t]),pad:t??ae})},ground:k,size:{width:m,height:h,aspect:v},eye:S.eye.clone(),project:e=>S.project(e),original:M},W=r.background,le=r.fog,ue=()=>{r.remove(z),r.background=W,r.fog=le;let e=new Set,t=new Set;z.traverse(n=>{let r=n;if(r.geometry&&e.add(r.geometry),r.material)for(let e of Array.isArray(r.material)?r.material:[r.material])t.add(e);let i=n;i.isDirectionalLight&&i.shadow.dispose()});for(let t of e)t.dispose();for(let e of t)e.dispose();for(let e of ie)e.dispose();F.dispose()};try{await s.build(oe);let n=document.createElement(`canvas`);n.width=m,n.height=h;let g=n.getContext(`2d`,{willReadFrequently:!0});if(!g)throw Error(`atelier: 2D canvas unavailable`);g.drawImage(u,0,0);let v=g.getImageData(0,0,m,h),y=null;if(H.length){y=new Uint8Array(m*h);let e=new Map;for(let t of H)e.set(t.pad,[...e.get(t.pad)??[],t.outline]);for(let[t,n]of e){let e=new Uint8Array(m*h);for(let t of n)Ie(e,m,h,t,1);Le(e,m,h,t);for(let t=0;t<e.length;t++)e[t]&&(y[t]=1)}let t=d&&l?ot(d,l,m,h):null;Re(v.data,m,h,y,w*h,t),g.putImageData(v,0,0)}let x=ft(n,8);ie.push(x),P.plate.value=x,re.length&&ht(u,n,re);let O=null;if(d&&l){let e=ct(d,l,n);e&&(O=ft(e,4),ie.push(O))}let j=re.slice().sort((e,t)=>e.depth-t.depth);j.forEach((e,t)=>e.rank.value=Math.min(255,t+1));let M=Math.min(1,512/Math.max(m,h)),N=Math.max(1,Math.round(m*M)),F=Math.max(1,Math.round(h*M)),I=new Uint8Array(N*F);for(let e=j.length-1;e>=0;e--)Ie(I,N,F,j[e].outline,j[e].rank.value,!0);let L=new p(I,N,F,E,t);L.unpackAlignment=1,L.magFilter=ee,L.minFilter=ee,L.colorSpace=``,L.needsUpdate=!0,P.idMap.value=L,ie.push(L);let R=Math.round(w*h),B=pt(Ge(v.data,m,0,Math.min(h-1,R),m,h,3)),V=f.map(e=>e?ft(e,4):null);for(let e of V)e&&ie.push(e);let ae=f.map(e=>e?mt(e):B.clone()),W=s.sky.map(e=>new _(e)),le=new _(s.floor[0]),ue=new _(s.floor[1]),de={...P.painter,uPlate:{value:x},uIdMap:P.idMap,uSideL:{value:V[0]??x},uSideR:{value:V[1]??x},uSideB:{value:V[2]??x},uHasSide:{value:new a(+!!V[0],+!!V[1],+!!V[2])},uHalfH:{value:S.halfH},uPitchRad:{value:s.pitch*lt},uSideHz:{value:c?w:ne(f,w)},uHorizon:{value:w},uHorizonElev:{value:D(0)},uSkyZ:{value:W[0]},uSkyH:{value:W[1]},uSkyL:{value:W[2]},uFloorA:{value:le},uFloorS:{value:ue},uGroundF:{value:B},uGroundL:{value:ae[0]},uGroundR:{value:ae[1]},uGroundB:{value:ae[2]},uKind:{value:s.kind===`outdoor`?0:s.kind===`canopy`?1:2},...yt(v.data,y,m,h,w,S,U),uRimR:{value:T},uSur:{value:O??x},uSurOn:{value:+!!O},uSurRect:{value:new o(...l??[0,0,1,1])}},fe=Math.min(70,C+14),pe=A?ce(A,k,de):se(S,T,k,de,fe);z.add(pe.group);let G=new i(W[1].clone().lerp(new _(1,1,1),.35),le.clone(),c?2.1:1.8);G.name=`atelier:fill`,z.add(G);let me=new a(...s.cast??[.45,.8,.35]);me.lengthSq()<1e-9&&me.set(.45,.8,.35),me.normalize();let K=new te(new _(1,.97,.9).lerp(W[1],.15),c?1.5:2.1);K.name=`atelier:key`;let q=A?Math.max(A.halfWidth,A.back,A.front)+1:fe,he=new a(0,b,A?(A.front-A.back)/2:-Math.min(C,q)*.25);K.position.copy(he).addScaledVector(me,q*2.5),K.target.position.copy(he),K.castShadow=!0;let ge=typeof matchMedia==`function`&&matchMedia(`(pointer: coarse)`).matches;K.shadow.mapSize.setScalar(ge?1024:2048);let J=K.shadow.camera;J.left=-q,J.right=q,J.top=q,J.bottom=-q,J.near=.5,J.far=q*5,K.shadow.bias=-4e-4,K.shadow.normalBias=.03,z.add(K,K.target),r.background=W[1].clone(),r.fog=c?null:new e(W[1].clone(),Math.max(40,C*2.5),Math.max(220,T*2.2)),z.updateMatrixWorld(!0)}catch(e){throw ue(),e}return{start:{position:[0,x,0],yaw:0,pitch:s.pitch,fov:s.fov,aspect:v},canStand:(e,t)=>R.canStand(e,t),groundY:(e,t)=>y(e,t),landmarks:B,dispose:ue}}function yt(e,t,n,r,i,a,s){let c=Math.min(.94,i+.3*(1-i)),l=Math.max(.04,Math.min(.22,.975-c)),u=.3,d={u0:.04,v0:Math.max(c,.975-l),score:1/0,std:.1},f=Math.max(2,Math.round(Math.max(n,r)/300));for(let i=c;i+l<=.976;i+=Math.max(.02,l/3))for(let a=.03;a+u<=.971;a+=.05){let o=Math.round(a*n),s=Math.round((a+u)*n),c=Math.round(i*r),p=Math.min(r,Math.round((i+l)*r)),m=0,h=0,g=0,_=0,v=0;for(let r=c;r<p;r+=f)for(let i=o;i<s;i+=f){let a=r*n+i;m++,t&&t[a]&&h++;let o=a*4,c=(.3*e[o]+.59*e[o+1]+.11*e[o+2])/255;if(g+=c,_+=c*c,i+f<s){let t=o+f*4;v+=Math.abs(c-(.3*e[t]+.59*e[t+1]+.11*e[t+2])/255)}}if(!m)continue;let y=g/m,b=Math.sqrt(Math.max(0,_/m-y*y)),x=h/m*4+b*2+v/m*.5+(.976-(i+l))*.3;x<d.score&&(d={u0:a,v0:i,score:x,std:b})}let p=d.u0,m=d.u0+u,h=d.v0,g=Math.min(.976,d.v0+l),_=s((p+m)/2,(h+g)/2),v=Math.max(.5,Math.hypot(_.x-a.eye.x,_.z-a.eye.z)),y=Math.max(1.5,Math.min(40,2*a.tanH*v*(m-p))),b=Math.max(.5,y*((g-h)*r/((m-p)*n))),x=pt(Ge(e,n,Math.round(p*n),Math.round(h*r),Math.round(m*n),Math.round(g*r),2));return{uSwatch:{value:new o(p,h,m,g)},uSwatchPeriod:{value:new S(y,b)},uSwatchMean:{value:x},uSwatchAmp:{value:Math.max(.25,Math.min(1,.09/Math.max(.001,d.std)))}}}function bt(e,t,n,r,i,o,c){if(r.length<2)return;let l=new C(r.map(([e,t])=>new a(e,0,t)),!1,`centripetal`),u=l.getLength(),d=Math.max(2,Math.ceil(u/.3)),f=[-1,-.6,0,.6,1],p=[0,1,1,1,0],m=[],h=[],_=[],v=new a,y=new a;for(let e=0;e<=d;e++){let t=e/d;l.getPointAt(t,v),l.getTangentAt(t,y);let n=-y.z,r=y.x,a=Math.hypot(n,r)||1;for(let e=0;e<f.length;e++){let o=1+.12*Math.sin(t*u*1.7+e*2.1),s=f[e]*i*.5*o/a,l=v.x+n*s,d=v.z+r*s;m.push(l,c(l,d)+.025,d);let g=.9+.1*Math.sin(l*3.1+d*2.3);h.push(g,g,g,p[e])}}let b=f.length;for(let e=0;e<d;e++)for(let t=0;t+1<b;t++){let n=e*b+t,r=n+b;_.push(n,n+1,r,n+1,r+1,r)}let x=new D;x.setAttribute(`position`,new s(m,3)),x.setAttribute(`color`,new s(h,4)),x.setIndex(_),x.computeVertexNormals(),x.computeBoundingSphere();let S=t.material(o);S.vertexColors=!0,S.transparent=!0,S.depthWrite=!1,S.polygonOffset=!0,S.polygonOffsetFactor=-2,S.polygonOffsetUnits=-2;let w=new g(x,S);w.name=n,w.receiveShadow=!0,w.renderOrder=1,e.add(w)}export{_t as t};