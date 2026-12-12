import{B as e,Bn as t,Cn as n,Ct as r,Dn as i,E as a,Jn as o,N as s,Nn as c,Q as l,R as u,S as d,V as f,Xn as p,Yn as m,Z as h,a as g,at as _,bn as v,bt as y,c as b,dn as x,f as S,ft as C,ht as w,i as T,j as E,kn as D,kt as O,o as k,p as A,pn as j,r as M,u as N,ut as P,wn as F,y as I}from"./three.core-iJ5s3d8z.js";var L=`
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
`,R=`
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
`;function ee(e){return{uEye:{value:e.eye.clone()},uPitch:{value:new o(e.cosP,e.sinP)},uTan:{value:new o(e.tanH,e.tanV)}}}function te(e=128){let t=new Uint8Array(e*e*4),n=0x9e3779b9,r=()=>(n^=n<<13,n^=n>>>17,n^=n<<5,(n>>>0)%1e4/1e4),i=new Float32Array(e*e);for(let e=0;e<i.length;e++)i[e]=r();let a=new Float32Array(e*e);for(let t=0;t<e;t++)for(let n=0;n<e;n++){let r=0;for(let a=-4;a<=4;a++)r+=i[t*e+(n+a+e)%e];a[t*e+n]=r/9}for(let n=0;n<e;n++)for(let i=0;i<e;i++){let o=a[(n-1+e)%e*e+i]*.25+a[n*e+i]*.5+a[(n+1)%e*e+i]*.25,s=Math.max(0,Math.min(255,Math.round(128+(o-.5)*3.2*255))),c=(n*e+i)*4;t[c]=s,t[c+1]=Math.round(r()*255),t[c+2]=s,t[c+3]=255}let o=new d(t,e,e,O);return o.wrapS=o.wrapT=j,o.magFilter=h,o.minFilter=l,o.generateMipmaps=!0,o.colorSpace=``,o.needsUpdate=!0,o}var z=`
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
`;function B(e){e.vertexShader=e.vertexShader.replace(`#include <common>`,`#include <common>
varying vec3 vAtW;
varying vec3 vAtN;`).replace(`#include <begin_vertex>`,`#include <begin_vertex>
      {
        vec4 atw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          atw = instanceMatrix * atw;
        #endif
        vAtW = (modelMatrix * atw).xyz;
        vAtN = mat3(modelMatrix) * objectNormal;
      }`)}function V(e,t,n=.32,r=1.7){let i=new P({roughness:.92,metalness:0,...t});return i.onBeforeCompile=t=>{t.uniforms.uGrain=e.grain,t.uniforms.uGrainAmp={value:n},t.uniforms.uGrainScale={value:r},B(t),t.fragmentShader=t.fragmentShader.replace(`#include <common>`,`#include <common>
`+z).replace(`#include <color_fragment>`,`#include <color_fragment>
diffuseColor.rgb *= atGrain();`)},i.customProgramCacheKey=()=>`atelier-kit`,i}function ne(e,t,n,r={value:t.clone()}){let i=new P({color:t,roughness:.9,metalness:0});return i.onBeforeCompile=t=>{t.uniforms.uGrain=e.grain,t.uniforms.uGrainAmp={value:.36},t.uniforms.uGrainScale={value:1.7},t.uniforms.uOrig=e.original,t.uniforms.uIdMap=e.idMap,t.uniforms.uBg=e.plate,t.uniforms.uRank=n,t.uniforms.uOwn=r,Object.assign(t.uniforms,e.painter),B(t),t.vertexShader=t.vertexShader.replace(`#include <common>`,`#include <common>
attribute float aPaint;
varying float vAtPaint;`).replace(`#include <begin_vertex>`,`#include <begin_vertex>
vAtPaint = aPaint;`),t.fragmentShader=t.fragmentShader.replace(`#include <common>`,`#include <common>
        ${z}
        ${R}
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
        vec2 atUv = atUV(vec3(atC.xy, max(atC.z, 1e-3)));
        float atIn = smoothstep(0.0, 0.012, min(min(atUv.x, 1.0 - atUv.x), min(atUv.y, 1.0 - atUv.y)));
        float atFront = clamp(vAtPaint, 0.0, 1.0) * (1.0 - atHidden) * step(1e-3, atC.z) * atIn * mix(1.0, atFace * atObj, atOff);
        vec3 atSide = mix(diffuseColor.rgb, uOwn, 0.6) * atGrain();
        diffuseColor.rgb = mix(atSide, atPaint, atFront);`).replace(`#include <opaque_fragment>`,`float atLit = clamp(dot(outgoingLight, vec3(0.333)) / max(1e-3, dot(atPaint, vec3(0.333))), 0.35, 1.3);
        outgoingLight = mix(outgoingLight, atPaint * mix(1.0, atLit, 0.25), atFront * 0.9);
        #include <opaque_fragment>`)},i.customProgramCacheKey=()=>`atelier-relief`,i.fog=!1,i}function H(e,t){return new n({uniforms:{...e},vertexShader:ie,fragmentShader:ae,side:2,fog:!1,lights:!1,defines:{ATELIER_ROLE:t}})}function re(e,t){let n=e.filter(e=>!!e);if(!n.length||typeof document>`u`)return t;let r=document.createElement(`canvas`);r.width=64,r.height=128;let i=r.getContext(`2d`,{willReadFrequently:!0});if(!i)return t;let a=new Float32Array(128);for(let e of n){i.clearRect(0,0,64,128),i.drawImage(e,0,0,64,128);let t=i.getImageData(0,0,64,128).data,n=new Float32Array(384);for(let e=0;e<128;e++)for(let r=0;r<64;r++){let i=(e*64+r)*4;n[e*3]+=t[i]/255/64,n[e*3+1]+=t[i+1]/255/64,n[e*3+2]+=t[i+2]/255/64}for(let e=5;e<123;e++){let t=0;for(let r=0;r<3;r++){let i=0,a=0;for(let t=1;t<=5;t++)i+=n[(e-t)*3+r];for(let t=0;t<5;t++)a+=n[(e+t)*3+r];t+=((i-a)/5)**2}a[e]+=Math.sqrt(t)}}let o=32;for(let e=32;e<102;e++)a[e]>a[o]&&(o=e);let s=a[o];if(!(s>0))return t;let c=o;for(let e=o+1;e<=Math.min(101,o+15);e++)a[e]>=.6*s&&a[e]>=a[e-1]&&a[e]>=a[e+1]&&(c=e);return Math.min(.8,Math.max(.2,c/128))}var ie=`
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`,ae=`
${L}
${R}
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
// "continuity" (AtelierSpec.continuity, off unless a world asks for it): one sky for every direction
// off the canvas, a sloped hand-over between the front range and the side studies, and no second
// copy of the painting's own pale range in a study
uniform float uEnvOn;
uniform vec3 uEnvCloud;     // sunlit cloud
uniform vec3 uEnvShade;     // cloud in shade
uniform vec2 uEnvClear;     // left, right study: width (from the edge next to the front view) cleared of a repeated range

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

// Continuity sky: a function of direction only, so it has no edge, corner or pole anywhere. The
// scene's gradient under a deck of soft cloud laid on a plane overhead (banks flatten toward the
// horizon, as painted, and pass through the zenith without converging).
vec3 envSky(vec3 d, float elev) {
  vec3 c = skyBase(elev);
  if (elev > 0.0) c = mix(uSkyH, uSkyZ, pow(clamp(elev / 1.2, 0.0, 1.0), 0.55));
  vec2 p = d.xz / (max(d.y, 0.0) + 0.3) * 3.9;
  vec2 warp = vec2(atFbm(vec3(p * 0.5, 2.7)), atFbm(vec3(p * 0.5, 8.3))) - 0.5;
  vec3 q = vec3(p + warp * 1.5, 6.1);
  float n = atFbm(q);
  float fine = atFbm(q * 3.1 + 1.9) + 0.5 * atNoise(q * 9.7 + 4.4) - 0.75;
  float thin = mix(1.0, 0.8, smoothstep(0.5, 1.35, elev));
  float m = smoothstep(0.53, 0.63, n + 0.14 * fine) * smoothstep(0.015, 0.14, elev) * thin;
  float lit = smoothstep(0.5, 0.72, n + 0.3 * fine);
  c = mix(c, mix(uEnvShade, uEnvCloud, lit), m * 0.82);
  return c * (0.965 + 0.04 * atNoise(d * 13.0) + 0.03 * atNoise(d * 41.0 + 2.0));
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
  if (uEnvOn > 0.5) {
    // continuity: the same sky over every view, so no view's own continuation shows its outline
    topMean = vec3(1.0);
    return sky;
  }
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
  // the top rows of the plate (or surround) dissolve, along a brushy line, into a sky continuation
  // that holds only the low-frequency colour of its own top band (no copied rows) and relaxes upward
  // (a surround's top is far above the canvas; a plate's own top is the canvas edge: keep it short)
  float DT = uSurOn > 0.5 ? 0.07 : 0.032;
  if (uEnvOn > 0.5) DT *= 1.8;
  float jt = (atFbm(d * vec3(23.0, 9.0, 23.0) + 4.2) - 0.5) * DT * 0.7;
  if (!study && v < top + DT + 0.03) {
    vec3 tm;
    vec3 over = skyOver(tex, d, max(top - v, 0.0), elev, sky, false, tm);
    vec3 band = textureLod(tex, atTex(vec2(u, top + 0.06)), lod + 7.0).rgb;
    vec3 r = clamp(band / max(tm, vec3(0.02)), vec3(0.85), vec3(1.18));
    if (uEnvOn < 0.5) over *= mix(r, vec3(1.0), smoothstep(0.0, 0.3, top - v));
    float k = smoothstep(top - 0.01, top + DT, v + jt);
    if (k <= 0.0) return over;
    vec3 c0 = textureLod(tex, atTex(vec2(u, max(v, top))), lod).rgb;
    return mix(over, c0, k);
  }
  if (v < top) {
    vec3 tm;
    return skyOver(tex, d, top - v, elev, sky, study, tm);
  }
  float low = min(hz + crop, 1.0 - top);
  float vb = min(v, low);
  float lb = lod + 2.0 * smoothstep(low - 0.02, low + 0.1, v);
  vec3 c = textureLod(tex, atTex(vec2(u, vb)), lb).rgb;
  if (!study) return c;
  if (uEnvOn > 0.5) {
    // continuity: beside the front view a study may repeat the painting's own snow range. Its pale,
    // cool paint above the study's horizon band (snow, blue rock, the sky between) gives way to the
    // continuous sky; green and dark paint (trees, wooded foothills) and warm cloud stay as painted.
    float cl = heading > 0.0 ? uEnvClear.y : uEnvClear.x;
    float ue = heading > 0.0 ? u : 1.0 - u;
    if (cl > 0.0 && abs(heading) < 2.0 && ue < cl * 1.15) {
      vec3 k = textureLod(tex, atTex(vec2(u, vb)), lb + 1.6).rgb;
      float key = smoothstep(0.82, 0.97, k.b / max(k.g, 1e-3)) * smoothstep(0.05, 0.12, dot(k, LUMA));
      float jv = (atFbm(d * vec3(17.0, 29.0, 17.0) + 8.4) - 0.5) * 0.06;
      float region = (1.0 - smoothstep(cl * 0.78, cl * 1.15, ue + jv)) * (1.0 - smoothstep(hz - 0.15, hz - 0.045, v + jv));
      // the haze the range stood in stays as a breath of horizon light under the cleared sky
      vec3 open = mix(sky, uSkyH, 0.35 * smoothstep(hz - 0.3, hz - 0.08, v));
      c = mix(c, open, key * region);
    }
    // the study's top rows dissolve, wider and along a brushy line, into the same sky
    if (v < top + 0.2) {
      float j = (atFbm(d * vec3(19.0, 11.0, 19.0) + 6.6) - 0.5) * 0.1;
      c = mix(c, sky, 1.0 - smoothstep(top, top + 0.14, v + j));
    }
    return c;
  }
  // the study's top rows dissolve into the sky that continues above it
  if (v < top + 0.1) {
    float j = atNoise(d * 40.0) * 0.03;
    vec3 tm;
    c = mix(c, skyOver(tex, d, 0.0, elev, sky, true, tm), 1.0 - smoothstep(top, top + 0.07, v - j));
  }
  return c;
}

// Continuity: from a little inside the front view's edge outward, its range is read with rising
// vertical scale about the horizon, so the near mountains and woods run down to the horizon as a
// long flank (the mirrored continuation past the edge is lower again, never a twin). Only the land
// is read this way (envLand): where the read has risen into the view's sky, or lands on its sky's
// cool or cloud-bright paint, the continuous sky stands instead of a compressed one.
// The view's outer margin gives its sky up a little before the sinking starts (clear of the canvas
// corners), so no wide-angle stretch of painted cloud is left standing beside the range.
// open: x = risen clear above the range, y = how far the margin's sky has given way
vec3 envSink(vec3 d, float elev, float fH, out vec2 open) {
  open = vec2(0.0);
  float az = atan(d.x, -d.z);
  float x = smoothstep(fH - 0.1, fH + 0.5, abs(az));
  if (elev <= uHorizonElev) return d;
  open.y = smoothstep(max(uHalfH + 0.085, fH - 0.14), max(uHalfH + 0.2, fH - 0.02), abs(az));
  if (x <= 0.0) return d;
  float e2 = min(uHorizonElev + (elev - uHorizonElev) * (1.0 + 3.2 * x), 1.5);
  float jo = (atFbm(d * vec3(21.0, 13.0, 21.0) + 2.6) - 0.5) * 0.1;
  open.x = smoothstep(0.0, 0.1, x) * smoothstep(0.38, 0.54, e2 - uHorizonElev + jo);
  return vec3(sin(az) * cos(e2), sin(e2), -cos(az) * cos(e2));
}
vec3 envLand(vec3 c, vec3 sky, vec2 open) {
  if (open.y <= 0.0) return c;
  float l = dot(c, LUMA);
  float key = max(smoothstep(0.82, 0.97, c.b / max(c.g, 1e-3)) * smoothstep(0.05, 0.12, l), smoothstep(0.42, 0.6, l));
  return mix(c, sky, max(open.x, open.y * key));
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
      vec2 open = vec2(0.0);
      if (uEnvOn > 0.5) d = envSink(d, elev, atan(uTan.x / sz.x), open);
      if (open.x >= 1.0) return sky;
      return envLand(viewPaint(uSur, d, elev, 0.0, uPitchRad, uTan / sz, uSurRect.y + uHorizon * sz.y, CROP_LOW * sz.y, false, sky), sky, open);
    }
    vec2 open = vec2(0.0);
    if (uEnvOn > 0.5) d = envSink(d, elev, uHalfH, open);
    if (open.x >= 1.0) return sky;
    return envLand(viewPaint(uPlate, d, elev, 0.0, uPitchRad, uTan, uHorizon, CROP_LOW, false, sky), sky, open);
  }
  // no study for this direction: the sky over the far ground colour
  return mix(sky, lowFar(), smoothstep(uHorizonElev + 0.02, uHorizonElev - 0.06, elev));
}

// Far field outside the frame: the original and its three directional studies, each drawn at
// its own heading with its own perspective (registered on the shared horizon), each continued
// a little past its edges by mirroring, and handed over halfway across the gap between two
// views with a brush-scale dissolve, so turning through a corner never crosses a hard seam.
vec3 farOut(vec3 d, float elev, float az) {
  vec3 sky = uEnvOn > 0.5 ? envSky(d, elev) : skyGrad(d, elev);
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
  if (uEnvOn > 0.5 && (seg == 0.0 || seg == -1.0)) {
    // continuity: the front range does not stop on a meridian. Its hand-over to the side study leans
    // away from the canvas as it comes down, an uneven line from just clear of the canvas at the
    // crests to well past the front view's own edge at the foot, over the sinking flank (envSink);
    // in the open sky above the range it widens into a broad dissolve.
    float sgn = seg == 0.0 ? 1.0 : -1.0;
    float h = clamp((elev - uHorizonElev) / 0.55, 0.0, 1.0);
    float foot = fH + 0.42;
    float crest = max(uHalfH + 0.11, fH - 0.11);
    float a = mix(foot, crest, h);
    a += ((atNoise(vec3(elev * 9.0, sgn * 5.0, 0.3)) - 0.5) * 0.1 + (atNoise(vec3(elev * 33.0, sgn * 9.0, 4.1)) - 0.5) * 0.035) * (1.0 - h * h);
    mid = sgn * a;
    gapH = 0.05 + 0.22 * smoothstep(0.5, 0.8, elev);
    j = (atFbm(d * 14.0 + 5.0) - 0.5) * gapH * 0.9 + (atNoise(d * 61.0 + 2.0) - 0.5) * 0.012;
  }
  float t = smoothstep(mid - 0.55 * gapH, mid + 0.55 * gapH, az + j);
  vec3 col = vec3(0.0);
  if (t < 0.999) col += viewAt(seg, d, elev, sky, studyPitch) * (1.0 - t);
  if (t > 0.001) col += viewAt(seg + 1.0, d, elev, sky, studyPitch) * t;
  if (uEnvOn > 0.5 && uKind < 0.5) {
    // above the canvas every view gives way to the one sky on a level, cloud-broken line, well
    // before any view's own top edge or corner can show (the canvas itself is laid over this)
    float e0 = uPitchRad + atan(uTan.y) + 0.035;
    float je = (atFbm(vec3(d.x * 5.0, d.y * 3.0, d.z * 5.0) + 9.3) - 0.5) * 0.2 + (atNoise(d * 27.0 + 1.1) - 0.5) * 0.03;
    col = mix(col, sky, smoothstep(e0, e0 + 0.2, elev + je));
  }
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
    // with a registered surround the trim clears slivers of frame and primed margins (the surround
    // carries on there, colour-matched); without one only the narrowest sliver is given up
    vec2 trim = uSurOn > 0.5 ? vec2(0.03, 0.058) : vec2(0.006, 0.03);
    float w = smoothstep(trim.x, trim.y, e + jt) * step(0.0, e);
    // at the top the far function is the same plate dissolving into its sky continuation: let it lead
    if (uSurOn < 0.5) w *= smoothstep(0.0, 0.045, uv.y + jt);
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
  float surW = 0.0;
  vec3 surC = vec3(0.0);
  if (uSurOn > 0.5 && !behind) {
    vec2 sz = uSurRect.zw - uSurRect.xy;
    vec2 s = uSurRect.xy + uv * sz;
    float ws = smoothstep(0.0, 0.12, min(min(s.x, 1.0 - s.x), min(s.y, 1.0 - s.y)));
    low = mix(low, textureLod(uSur, atTex(clamp(s, 0.0, 1.0)), 5.0).rgb, ws);
    k = min(k, 1.0 - ws);
    // seen from (near) the painter's eye the surround's own ground continues the painting past
    // its frame (tall phones); once the walk moves away it gives way to world-space ground paint,
    // so no picture is left lying on the terrain
    float near = 1.0 - smoothstep(0.35, 2.2, length(cameraPosition - uEye));
    surW = ws * near;
    if (surW > 0.0) surC = texture(uSur, atTex(clamp(s, 0.0, 1.0))).rgb;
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
  col = mix(col, surC, surW);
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
`;function U(e){let t=[0],n=0;for(;n<e;)n+=Math.max(.3,n*.055),t.push(Math.min(n,e));return t[t.length-1]!==e&&t.push(e),t}var W=160;function oe(e,t,n){let r=[0,n(0,0),0],i=[];for(let i=1;i<t;i++){let t=e[i];for(let e=0;e<W;e++){let i=e/W*Math.PI*2,a=t*Math.sin(i),o=-t*Math.cos(i);r.push(a,n(a,o),o)}}for(let e=0;e<W;e++)i.push(0,1+e,1+(e+1)%W);for(let e=1;e+1<t;e++){let t=1+(e-1)*W,n=t+W;for(let e=0;e<W;e++){let r=(e+1)%W;i.push(t+e,n+e,t+r,t+r,n+e,n+r)}}let a=new k;return a.setAttribute(`position`,new E(r,3)),a.setIndex(i),a.computeVertexNormals(),a.computeBoundingSphere(),a}function se(e,t,n,r,i){let a=new u;a.name=`atelier:environment`;let o=H(r,0),s=H(r,1),c=U(t),l=new _(oe(c,c.length,n),o);l.name=`atelier:terrain`,l.receiveShadow=!1,a.add(l);let d=c.findIndex(e=>e>=i);d<0&&(d=c.length-1);let f=new _(oe(c,d+1,n),new F({opacity:.34,transparent:!0,depthWrite:!1,polygonOffset:!0,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));f.name=`atelier:ground-shadow`,f.renderOrder=2,f.receiveShadow=!0,a.add(f);let p=Math.min(Math.PI/180*60,Math.max(Math.PI/180*20,Math.max(e.rowElevation(0,0),e.rowElevation(0,e.halfH))+.14)),m=e.eye.y+t*Math.tan(p),h=t*.35,g=[];for(let e=0;e<=14;e++){let t=(e/14)**1.6;g.push((e,r)=>{let i=n(e,r);return[e,i+(m-i)*t,r]})}for(let e=1;e<=10;e++){let t=e/10*(Math.PI/2);g.push((e,n)=>{let r=Math.cos(t);return[e*r,m+h*Math.sin(t),n*r]})}let v=[];for(let e of g)for(let n=0;n<W;n++){let r=n/W*Math.PI*2;v.push(...e(t*Math.sin(r),-t*Math.cos(r),r))}let y=[];for(let e=0;e+1<g.length;e++)for(let t=0;t<W;t++){let n=(t+1)%W,r=e*W+t,i=e*W+n;y.push(r,i,r+W,i,i+W,r+W)}let b=new k;b.setAttribute(`position`,new E(v,3)),b.setIndex(y),b.computeBoundingSphere();let x=new _(b,s);return x.name=`atelier:far-field`,a.add(x),{group:a,shadowCatchers:[f]}}function ce(e,t,n){let r=new u;r.name=`atelier:room`;let i=H(n,0),a=H(n,1),{halfWidth:o,back:s,front:c,floorY:l,ceiling:d}=e,f=2*o,p=s+c,m=Math.min(140,Math.max(8,Math.ceil(f/.25))),h=Math.min(160,Math.max(8,Math.ceil(p/.25))),g=new y(f,p,m,h);g.rotateX(-Math.PI/2),g.translate(0,0,(c-s)/2);let v=g.getAttribute(`position`);for(let e=0;e<v.count;e++)v.setY(e,t(v.getX(e),v.getZ(e)));g.computeVertexNormals(),g.computeBoundingSphere();let b=new _(g,i);b.name=`atelier:floor`,r.add(b);let x=new _(g,new F({opacity:.3,transparent:!0,depthWrite:!1,polygonOffset:!0,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));x.name=`atelier:floor-shadow`,x.renderOrder=2,x.receiveShadow=!0,r.add(x),d-l;let S=l-.6,C=d-S,w=(e,t,n,i,o)=>{let s=new y(t,n,i,o),c=new _(s,a);return c.name=e,r.add(c),c};w(`atelier:back-wall`,f,C,8,8).position.set(0,S+C/2,-s);let T=w(`atelier:front-wall`,f,C,4,4);T.position.set(0,S+C/2,c),T.rotation.y=Math.PI;let E=w(`atelier:left-wall`,p,C,8,4);E.position.set(-o,S+C/2,(c-s)/2),E.rotation.y=Math.PI/2;let D=w(`atelier:right-wall`,p,C,8,4);D.position.set(o,S+C/2,(c-s)/2),D.rotation.y=-Math.PI/2;let O=w(`atelier:ceiling`,f,p,8,8);return O.rotation.x=Math.PI/2,O.position.set(0,d,(c-s)/2),{group:r,shadowCatchers:[x]}}function le(e,t=!1){let n=e[0].index!==null,r=new Set(Object.keys(e[0].attributes)),i=new Set(Object.keys(e[0].morphAttributes)),a={},o={},s=e[0].morphTargetsRelative,c=new k;c.morphTargetsRelative=s;let l=0;for(let u=0;u<e.length;++u){let d=e[u],f=0,p=0;if(n!==(d.index!==null))return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. All geometries must have compatible attributes; make sure index attribute exists among all geometries, or in none of them.`),null;for(let e in d.attributes){if(!r.has(e))return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. All geometries must have compatible attributes; make sure "`+e+`" attribute exists among all geometries, or in none of them.`),null;a[e]===void 0&&(a[e]=[]),a[e].push(d.attributes[e]),f++}if(f!==r.size)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. Make sure all geometries have the same number of attributes.`),null;if(s!==d.morphTargetsRelative)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. .morphTargetsRelative must be consistent throughout all geometries.`),null;for(let t in d.morphAttributes){if(!i.has(t))return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`.  .morphAttributes must be consistent throughout all geometries.`),null;if(d.morphAttributes[t].length!==e[0].morphAttributes[t].length)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. All geometries must have the same number of morph targets for the "`+t+`" morph attribute.`),null;o[t]===void 0&&(o[t]=[]),o[t].push(d.morphAttributes[t]),p++}if(p!==i.size)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. Make sure all geometries have the same number of morph attributes.`),null;if(t){let e;if(n)e=d.index.count;else if(d.attributes.position!==void 0)e=d.attributes.position.count;else return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. The geometry must have either an index or a position attribute`),null;c.addGroup(l,e,u),l+=e}}if(n){let t=0,n=[];for(let r=0;r<e.length;++r){let i=e[r].index;for(let e=0;e<i.count;++e)n.push(i.getX(e)+t);t+=e[r].attributes.position.count}c.setIndex(n)}for(let e in a){let t=G(a[e]);if(!t)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the `+e+` attribute.`),null;c.setAttribute(e,t)}for(let e in o){let t=o[e][0].length;if(t!==0){c.morphAttributes=c.morphAttributes||{},c.morphAttributes[e]=[];for(let n=0;n<t;++n){let t=[];for(let r=0;r<o[e].length;++r)t.push(o[e][r][n]);let r=G(t);if(!r)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the `+e+` morphAttribute.`),null;c.morphAttributes[e].push(r)}}}return c}function G(e){let t,n,r,i=-1,a=0;for(let o=0;o<e.length;++o){let s=e[o];if(t===void 0&&(t=s.array.constructor),t!==s.array.constructor)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.array must be of consistent array types across matching attributes.`),null;if(n===void 0&&(n=s.itemSize),n!==s.itemSize)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.itemSize must be consistent across matching attributes.`),null;if(r===void 0&&(r=s.normalized),r!==s.normalized)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.normalized must be consistent across matching attributes.`),null;if(i===-1&&(i=s.gpuType),i!==s.gpuType)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.gpuType must be consistent across matching attributes.`),null;a+=s.count*n}let o=new t(a),s=new g(o,n,r),c=0;for(let t=0;t<e.length;++t){let r=e[t];if(r.isInterleavedBufferAttribute){let e=c/n;for(let t=0,i=r.count;t<i;t++)for(let i=0;i<n;i++){let n=r.getComponent(t,i);s.setComponent(t+e,i,n)}}else o.set(r.array,c);c+=r.count*n}return i!==void 0&&(s.gpuType=i),s}function ue(e,t=1e-4){t=Math.max(t,2**-52);let n={},r=e.getIndex(),i=e.getAttribute(`position`),a=r?r.count:i.count,o=0,s=Object.keys(e.attributes),c=[],l=new Map,u=[],d=[`getX`,`getY`,`getZ`,`getW`],f=t*.5,p=10**Math.log10(1/t),m=f*p;for(let t=0;t<a;t++){let i=r?r.getX(t):t,a=``;for(let t=0,n=s.length;t<n;t++){let n=s[t],r=e.getAttribute(n),o=r.itemSize;for(let e=0;e<o;e++)a+=`${Math.trunc(r[d[e]](i)*p+m)},`}a in n?u.push(n[a]):(c.push(i),n[a]=o,u.push(o),o++)}let h=e.clone();for(let t in e.attributes)h.setAttribute(t,de(e.attributes[t],c,l));for(let t in e.morphAttributes)h.morphAttributes[t]=e.morphAttributes[t].map(e=>de(e,c,l));return h.setIndex(u),h}function de(e,t,n=new Map){let r=e.isInterleavedBufferAttribute,i=r?e.data:e,a=r?i.stride:e.itemSize,o=r?n.get(i):void 0;if(o===void 0){let s=new i.array.constructor(t.length*a);for(let e=0;e<t.length;e++)for(let n=0;n<a;n++)s[e*a+n]=i.array[t[e]*a+n];o=r?new i.constructor(s,a,i.meshPerAttribute):new e.constructor(s,e.itemSize,e.normalized,e.meshPerAttribute),o.setUsage(i.usage),r&&n.set(i,o)}let s=r?new e.constructor(o,e.itemSize,e.offset,e.normalized):o;return s.name=e.name,r||(s.gpuType=e.gpuType),s}var fe=new m(0,1,0),pe=class{shared;unitBox=new T(1,1,1);unitSphere=new D(1,28,18);mats=new Map;limbGeos=new Map;owned=new Set;constructor(e){this.shared=e,this.owned.add(this.unitBox).add(this.unitSphere)}material(e,t={}){let n=V(this.shared,{color:new A(e),...t});return this.owned.add(n),n}shared_(e,t=``){let n=e+t,r=this.mats.get(n);return r||(r=t===`vc`?V(this.shared,{color:0xffffff,vertexColors:!0},.3):t===`needle`?V(this.shared,{color:0xffffff,vertexColors:!0,roughness:1,side:2},.7,7.5):t===`vc2`?V(this.shared,{color:0xffffff,vertexColors:!0,side:2},.3):V(this.shared,{color:new A(e)}),this.mats.set(n,r),this.owned.add(r)),r}mesh(e,t,n,r){let i=new _(t,this.shared_(n));return i.name=e,i.castShadow=!0,i.receiveShadow=!0,r.add(i),i}box(e,t,n,r,i){let a=this.mesh(e,this.unitBox,r,i);return a.position.set(...t),a.scale.set(Math.max(1e-4,n[0]),Math.max(1e-4,n[1]),Math.max(1e-4,n[2])),a}ellipsoid(e,t,n,r,i){let a=this.mesh(e,this.unitSphere,r,i);return a.position.set(...t),a.scale.set(Math.max(1e-4,n[0]),Math.max(1e-4,n[1]),Math.max(1e-4,n[2])),a}limb(e,t,n,r,i,a,o){let s=new m(...t),c=new m(...n).clone().sub(s),l=Math.max(1e-4,c.length()),u=Math.max(1e-4,r),d=Math.round(Math.max(0,i)/u*20)/20,f=d.toFixed(2),p=this.limbGeos.get(f);p||(p=new I(d,1,1,12,3),p.translate(0,.5,0),this.limbGeos.set(f,p),this.owned.add(p));let h=this.mesh(e,p,a,o);return h.position.copy(s),h.quaternion.setFromUnitVectors(fe,c.divideScalar(l)),h.scale.set(u,l,u),h}dispose(){for(let e of this.owned)e.dispose();this.owned.clear(),this.mats.clear(),this.limbGeos.clear()}};function K(e,t,n,i,a,o=7){let s=n.clone().sub(t),c=s.length();if(c<1e-4)return;let l=new I(Math.max(.002,a),Math.max(.003,i),c,o,1,!1);l.translate(0,c/2,0),l.applyQuaternion(new r().setFromUnitVectors(fe,s.divideScalar(c))),l.translate(t.x,t.y,t.z),e.push(l)}function me(e){let t=0x6a09e667^e.length;for(let n=0;n<e.length;n++)t=Math.imul(t^e.charCodeAt(n),0xcc9e2d51),t=t<<13|t>>>19;let n=t>>>0;return()=>{n=n+0x6d2b79f5>>>0;let e=n;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296}}var q=new A;function J(e,t,n,r,i,a,o,s){let c=new u;c.name=t,c.position.set(n,i,r);let l=new A(o),d=Math.hypot(n,r),f=d<28?1:Math.max(.16,(28/d)**1.4),p={kit:e,ground:i,rand:me(t+s),wood:[],leaves:[],fronds:[],leaf:l,far:f},m=Math.max(.5,a),h=.03*m+.04;switch(s){case`pine`:Oe(p,m);break;case`cypress`:h=.022*m+.04,ke(p,m);break;case`bare`:Ae(p,m);break;case`palm`:h=.018*m+.1,je(p,m);break;default:ye(p,m)}let g=`#`+(s===`bare`?new A(o):Y(l)).getHexString();return p.wood.length&&he(c,t+`:wood`,p.wood,e.shared_(g),!1),p.leaves.length&&he(c,t+`:foliage`,p.leaves,e.shared_(``,s===`pine`?`needle`:s===`broadleaf`||s===`cypress`?`vc2`:`vc`),!0),p.fronds.length&&he(c,t+`:fronds`,p.fronds,e.shared_(``,`vc2`),!0),c.userData.trunkRadius=h,c}function Y(e){let t={h:0,s:0,l:0};return e.getHSL(t),new A().setHSL(.07+(t.h-.07)*.15,.22,.07+t.l*.25)}function he(e,t,n,r,i){let a=n.map(e=>{let t=e.index?e:ue(e);for(let e of Object.keys(t.attributes))e!==`position`&&e!==`normal`&&e!==`uv`&&!(i&&e===`color`)&&t.deleteAttribute(e);return t.getAttribute(`uv`)||t.setAttribute(`uv`,new g(new Float32Array(t.getAttribute(`position`).count*2),2)),t}),o=le(a,!1);for(let e of n)e.dispose();for(let e of a)e.dispose();if(!o)return;o.computeBoundingSphere();let s=new _(o,r);s.name=t,s.castShadow=!0,s.receiveShadow=!0,e.add(s)}function ge(e,t,n,r,i,a=2,o=.22){let s=new f(1,a);s.deleteAttribute(`uv`),s.deleteAttribute(`normal`);let c=ue(s);s.dispose();let l=c.getAttribute(`position`),u=new Float32Array(l.count*3),d=new m,p=e.rand()*100;for(let a=0;a<l.count;a++){d.fromBufferAttribute(l,a);let s=Q(d.x*1.7+p,d.y*1.7,d.z*1.7)*.7+Q(d.x*4.1,d.y*4.1+p,d.z*4.1)*.3,c=1+(s-.5)*2*o,f=new m(d.x*n.x*c,d.y*n.y*c,d.z*n.z*c).add(t);l.setXYZ(a,f.x,f.y,f.z);let h=d.y*.5+.5,g=Math.min(1,f.clone().sub(r).length()/Math.max(.01,i)),_=.5+.38*h+.28*g+(s-.5)*.3;q.copy(e.leaf).multiplyScalar(_);let v={h:0,s:0,l:0};q.getHSL(v),q.setHSL(v.h+(s-.5)*.03+(h-.5)*.015,Math.min(1,v.s*(.9+.2*h)),v.l),u[a*3]=q.r,u[a*3+1]=q.g,u[a*3+2]=q.b}c.setAttribute(`color`,new g(u,3)),c.computeVertexNormals(),e.leaves.push(c)}function X(e,t=1){let n=typeof matchMedia==`function`&&matchMedia(`(pointer: coarse)`).matches;return Math.max(.12,Math.min(1,Math.max(.5,e/10))*(n?.65:1)*t)}function _e(e,t,n,r,i,a,o,s){let c=e.rand,l=c()<.5?6:7,u=new m().crossVectors(r,Math.abs(r.y)>.92?we.set(1,0,0):Se).normalize(),d=new m().crossVectors(r,u),f=t.count,p=c()*Math.PI*2,h=-.03*(a-.6)+(c()-.5)*.03,g=(a-.6)*.12+(c()-.5)*.06,_=(a,o,s)=>{t.pos.push(a.x,a.y,a.z),Te.copy(a).sub(n).multiplyScalar(s/i).add(r).normalize(),t.nor.push(Te.x,Te.y,Te.z),q.copy(e.leaf).multiplyScalar(o),q.offsetHSL(h,g,0),t.col.push(q.r,q.g,q.b)};_(n.clone().addScaledVector(r,i*.14),a*.86,0);for(let e=0;e<2*l;e++){let t=p+(e+(c()-.5)*.5)/(2*l)*Math.PI*2,f=e%2==0,m=i*(f?.85+c()*.3:.55+c()*.2),h=Math.cos(t)*m,g=Math.sin(t)*m*o;_(n.clone().addScaledVector(u,h).addScaledVector(d,g).addScaledVector(r,-.2*m-(c()-.5)*.12*i).add(Ce.set(0,-s*m*(.6+.6*c()),0)),a*(f?.92+.3*c():.8+.1*c()),.55)}for(let e=0;e<2*l;e++)t.idx.push(f,f+1+e,f+1+(e+1)%(2*l))}function ve(e,t,n,r,i,a,o=1){let s=e.rand,c=new m,l=new m,u=new m,d=new m,f=(e,t)=>{for(let r=0;r<n.length;r++){if(r===t)continue;let i=n[r];if(d.copy(e).sub(i.c),(d.x/i.r.x)**2+(d.y/i.r.y)**2+(d.z/i.r.z)**2<.55)return!0}return!1};n.forEach((n,p)=>{let m=(n.r.x+n.r.y+n.r.z)/3,h=m*.25*o/Math.sqrt(Math.max(.12,a)),g=Math.round(6.5*(m/h)**2),_=s()*60,v=s()*60;for(let a=0;a<g;a++){let o=1-2*(a+.5)/g,m=a*2.39996+_+(s()-.5)*.9,y=Math.sqrt(1-o*o);if(c.set(Math.cos(m)*y,o,Math.sin(m)*y),c.y<-.2&&s()<.4+.4*-c.y)continue;let b=Q(c.x*1.9+v,c.y*1.9,c.z*1.9+p);if(b<.4)continue;let x=.68+.55*(Q(c.x*2.6+_,c.y*2.6+p,c.z*2.6)-.5)+.25*(b-.5)+(s()-.5)*.14;if(l.set(n.c.x+c.x*n.r.x*x,n.c.y+c.y*n.r.y*x,n.c.z+c.z*n.r.z*x),f(l,p))continue;d.copy(l).sub(r);let S=Math.min(1.2,Math.sqrt((d.x/i.x)**2+(d.z/i.z)**2+(d.y/i.y)**2)),C=Math.max(-1,Math.min(1,d.y/i.y));u.copy(c).multiplyScalar(.6).addScaledVector(d.normalize(),.4),u.x+=(s()-.5)*.5,u.y+=.25+(s()-.5)*.4,u.z+=(s()-.5)*.5,u.normalize();let w=.55+.25*(C*.5+.5)+.22*Math.min(1,S)+.18*(c.y*.5+.5)+(s()-.5)*.24;s()<.08&&c.y>-.1&&(w*=1.25);let T=h*(.75+s()*.5)*(c.y<-.3?.8:1);_e(e,t,l,u,T,Math.max(.25,w),.85+s()*.3,.12+s()*.15)}let y=Math.max(2,Math.round(7*a));for(let r=0;r<y;r++){c.set(s()-.5,s()-.35,s()-.5).normalize();let r=.25+s()*.3;l.set(n.c.x+c.x*n.r.x*r,n.c.y+c.y*n.r.y*r,n.c.z+c.z*n.r.z*r),u.copy(c).add(Ce.set(0,.3,0)).normalize(),_e(e,t,l,u,h*(1.3+s()*.4),.32+s()*.12,1,.1)}})}function ye(e,t){let n=e.rand,r=X(t,e.far),i=new xe,a=new xe,o=new m((n()-.5)*.08*t,t*(.3+n()*.07),(n()-.5)*.08*t),s=.03*t+.04,c=o.clone().multiplyScalar(.5).add(new m((n()-.5)*.03*t,0,(n()-.5)*.03*t));K(e.wood,new m(0,-.2,0),c,s*1.15,s*.9,9),K(e.wood,c,o,s*.9,s*.72,9);let l=new m(o.x,t*(.6+n()*.04),o.z),u=new m(t*(.34+n()*.06),t*(.3+n()*.05),t*(.34+n()*.06)),d=(e,t,n)=>new m(Math.cos(e)*Math.sin(t)*u.x,Math.cos(t)*u.y,Math.sin(e)*Math.sin(t)*u.z).multiplyScalar(n).add(l),f=3+Math.floor(n()*3),p=[];for(let r=0;r<f;r++){let i=r/f*Math.PI*2+(n()-.5)*.9,a=d(i,.8+n()*.4,.42+n()*.14),c=o.clone().lerp(a,.5).add(new m(0,-.03*t,0));K(e.wood,o.clone().add(new m(0,-s,0)),c,s*.62,s*.48,7),K(e.wood,c,a,s*.48,s*.34,6),p.push({az:i,p:a})}let h=[],g=Math.round(9+4*r+n()*2),_=n()*6.28;for(let e=0;e<g;e++){let a=(e+.5)/g,o=Math.acos(1-1.62*a)+(n()-.5)*.25,c=d(_+e*2.39996+(n()-.5)*.5,o,.52+n()*.2),l=t*(.15+n()*.06)*(o>1.6?.85:1);h.push({c,r:new m(l*(1+n()*.2),l*(.78+n()*.18),l*(1+n()*.2))});let u=p[0],f=1/0;for(let e of p){let t=e.p.distanceToSquared(c);t<f&&(f=t,u=e)}let v=u.p.clone().lerp(c,.8);Ee(i,u.p,v,s*.28,s*.12,5);let y=2+Math.round(n()*2*r);for(let e=0;e<y;e++){let e=new m(n()-.5,n()*.7-.2,n()-.5).normalize();Ee(i,v,v.clone().addScaledVector(e,l*(.55+n()*.35)),s*.11,.006,3)}}ve(e,a,h,l,u,r),e.wood.push(i.geometry(!1)),e.leaves.push(a.geometry(!0))}function be(e,t,n,r=1){let i={rand:me(n),leaf:new A(t)},a=e.map(e=>({c:new m(...e.center),r:new m(...e.radius)})),o=new M;for(let e of a)o.expandByPoint(e.c.clone().add(e.r)).expandByPoint(e.c.clone().sub(e.r));let s=o.getCenter(new m),c=o.getSize(new m).multiplyScalar(.5),l=new xe;return ve(i,l,a,s,c,X(c.y*3),r),l.geometry(!0)}var xe=class{pos=[];col=[];idx=[];nor=[];get count(){return this.pos.length/3}geometry(e){let t=new k;return t.setAttribute(`position`,new E(this.pos,3)),e&&t.setAttribute(`color`,new E(this.col,3)),t.setAttribute(`uv`,new g(new Float32Array(this.count*2),2)),t.setIndex(this.idx),this.nor.length===this.pos.length?t.setAttribute(`normal`,new E(this.nor,3)):t.computeVertexNormals(),t}},Se=new m(0,1,0),Ce=new m,we=new m,Te=new m;function Ee(e,t,n,r,i,a){let o=Ce.copy(n).sub(t);if(o.lengthSq()<1e-10)return;o.normalize();let s=Math.abs(o.y)>.9?we.set(1,0,0):we.copy(Se),c=Te.crossVectors(o,s).normalize(),l=new m().crossVectors(o,c),u=e.count;for(let[o,s]of[[t,r],[n,i]])for(let t=0;t<a;t++){let n=t/a*Math.PI*2,r=Math.cos(n)*s,i=Math.sin(n)*s;e.pos.push(o.x+c.x*r+l.x*i,o.y+c.y*r+l.y*i,o.z+c.z*r+l.z*i)}for(let t=0;t<a;t++){let n=(t+1)%a;e.idx.push(u+t,u+n,u+a+t,u+n,u+a+n,u+a+t)}}function De(e,t,n,r,i,a,o,s,c){let l=e.rand,u=[-1,-.3,.3,1],d=u.length,f=t.count,p=l()*50,h=(l()-.5)*.9,g=[];for(let c=0;c<4;c++){let f=c/3,_=r+(i-r)*f,v=n(_),y=n(Math.min(1,_+.04)).sub(n(Math.max(0,_-.04))).normalize(),b=h+(f-.5)*.5,x=new m().crossVectors(y,Se).normalize().applyAxisAngle(y,b),S=Se.clone().applyAxisAngle(y,b),C=.7+.6*Q(f*3.1+p,p,.5),w=a*Math.sin(Math.PI*Math.min(1,f*.82+.12))**.7*C*(c===3?.25:1);for(let n=0;n<d;n++){let r=u[n],i=Math.abs(r)===1,a=i?c%2?1.05+.3*l():.45+.25*l():1,d=r*w*a,p=w*.24*(1-r*r)-o*Math.abs(r)**1.6*w*(.8+.5*l())-(i?l()*.15*w:0)+(l()-.5)*.22*w,m=v.clone().addScaledVector(x,d).addScaledVector(S,p).addScaledVector(y,(l()-.5)*.14*w);t.pos.push(m.x,m.y,m.z);let h=(.34+.3*f)*(.75+.25*Math.abs(r))*s.tone*(.85+.3*l())*(.93+.14*s.up),_=0;(i||c===3)&&f>.35&&l()<.3&&(h*=1.4,_=.025),q.copy(e.leaf).multiplyScalar(h),_&&q.offsetHSL(_,-.05,0),t.col.push(q.r,q.g,q.b),i&&c>0&&c<3&&g.push({p:m,side:x.clone().multiplyScalar(r),s:f})}}for(let e=0;e+1<4;e++)for(let n=0;n+1<d;n++){let r=f+e*d+n,i=r+d;t.idx.push(r,r+1,i,r+1,i+1,i)}let _=Math.round(g.length*(.2+.25*c));for(let n=0;n<_;n++){let n=g[Math.floor(l()*g.length)],r=a*(.25+l()*.4)*(1.2-s.up*.6),i=a*(.1+l()*.07),o=new m().crossVectors(Se,n.side).normalize(),c=n.p,u=c.clone().add(new m(0,-r*.5,0)).addScaledVector(n.side,r*.12),d=c.clone().add(new m(0,-r,0)).addScaledVector(n.side,r*.2),f=t.count;for(let[n,r,a]of[[c,i,.62],[u,i*.6,.72]])for(let i of[-1,1]){let c=n.clone().addScaledVector(o,i*r);t.pos.push(c.x,c.y,c.z),q.copy(e.leaf).multiplyScalar(a*s.tone),t.col.push(q.r,q.g,q.b)}for(let n of[-1,1]){let a=d.clone().addScaledVector(o,n*i*.35).add(new m(0,n*r*.08*l(),0));t.pos.push(a.x,a.y,a.z),q.copy(e.leaf).multiplyScalar((l()<.3?.95:.6)*s.tone),t.col.push(q.r,q.g,q.b)}t.idx.push(f,f+1,f+2,f+1,f+3,f+2,f+2,f+3,f+4,f+3,f+5,f+4)}}function Oe(e,t){let n=e.rand,r=new xe,i=new xe,a=.025*t+.05,o=typeof matchMedia==`function`&&matchMedia(`(pointer: coarse)`).matches,s=Math.min(1,Math.max(.55,t/13))*(o?.7:1),c=new m((n()-.5)*.04*t,0,(n()-.5)*.04*t),l=[];for(let e=0;e<=4;e++){let n=e/4;l.push(new m(c.x*Math.sin(n*2.6),-.2+n*(t*.99+.2),c.z*Math.sin(n*2.6)))}let u=e=>{let n=Math.min(1,Math.max(0,(e+.2)/(t*.99+.2)))*4,r=Math.min(3,Math.floor(n));return l[r].clone().lerp(l[r+1],n-r)},d=e=>Math.max(.01,a*(1-.92*Math.min(1,Math.max(0,e/t))));for(let e=0;e<4;e++)Ee(r,l[e],l[e+1],d(l[e].y),d(l[e+1].y),e<2?8:6);let f=n()*Math.PI*2,p=t*(.2+n()*.12),h=t*.93,g=2+Math.floor(n()*4);for(let e=0;e<g;e++){let e=t*.07+n()*(p-t*.07),i=n()*Math.PI*2,a=new m(Math.cos(i),-.15-n()*.35,Math.sin(i)).normalize(),o=u(e),s=t*(.06+n()*.08),c=o.clone().addScaledVector(a,s*.55);Ee(r,o,c,.005*t+.012,.003*t+.005,4);for(let e of[-1,1]){let i=a.clone().applyAxisAngle(Se,e*(.35+n()*.4));i.y-=.1+n()*.25,Ee(r,c,c.clone().addScaledVector(i.normalize(),s*(.35+n()*.3)),.003*t+.005,.002,3)}}let _=Math.round(Math.min(14,6+t*.6)*(.75+.25*s)),v=n()*Math.PI*2;for(let o=0;o<_;o++){let c=(o+.5+(n()-.5)*.7)/_;if(o>0&&o<_-2&&n()<.12)continue;let l=Math.min(.98,Math.max(0,c**.9)),d=u(p+(h-p)*l),g=l>.82?2+Math.floor(n()*2):4+Math.floor(n()*3);v+=2.39996+(n()-.5)*.6;for(let o=0;o<g;o++){if(n()<.13)continue;let c=v+o/g*Math.PI*2+(n()-.5)*.9,u=1+.28*Math.cos(c-f),p=t*.21*(1-l)**.8*u*(.72+n()*.45)+.2,h=(.25+.45*(1-l))*(.8+n()*.4),_=.12+.25*l,y=new m(Math.cos(c),0,Math.sin(c)),b=e=>d.clone().addScaledVector(y,p*e).add(new m(0,p*(_*e-(_+h)*e*e),0)),x=p>1.6?3:2,S=.005*t+.012,C=d.clone().addScaledVector(y,-a*.3);for(let e=1;e<=x;e++){let t=b(e/x);Ee(r,C,t,S*(1-(e-1)/x)+.003,S*(1-e/x)+.002,3),C=t}let w=Math.min(.5,.14+p*.14)*(.8+n()*.4),T={up:l,tone:.85+n()*.3},E=new m(-y.z,0,y.x),D=Math.max(1,Math.min(3,Math.round(p/.85)));for(let t=0;t<D;t++){let r=Math.min(.75,1.5/(D+1)),a=.16+(.84-r)*(D===1?.5:t/(D-1))+(n()-.5)*.06,o=(t%2?1:-1)*w*(.15+n()*.25);De(e,i,e=>b(e).addScaledVector(E,o*Math.min(1,(e-a)*4+.3)).add(new m(0,-w*.1*t,0)),Math.max(.05,a),Math.min(1,a+r),w*(.7+.15*t/D),.6+h,{up:l,tone:T.tone*(.9+.2*n())},s)}if(p>1.4&&n()<.55*s){let t=b(.35+n()*.2),a=(n()<.5?-1:1)*(.5+n()*.35),o=y.clone().applyAxisAngle(Se,a),c=p*(.38+n()*.2),u=e=>t.clone().addScaledVector(o,c*e).add(new m(0,-c*(h+.15)*e*e,0));Ee(r,t,u(1),S*.45+.002,.002,3),De(e,i,u,.1,1,w*.6,.6+h,{up:l,tone:T.tone*.92},s)}}}{let r=p+t*.04,a=t*.9,o=i.count,s=n()*40;for(let o=0;o<=12;o++){let c=o/12,l=r+(a-r)*c,d=u(l),p=Math.sin(Math.PI*Math.min(1,c*.85+0))**.6*(1-.75*c);for(let r=0;r<10;r++){let a=r/10*Math.PI*2+c*1.3,o=.55+.75*Q(Math.cos(a)*1.4+s,c*6,Math.sin(a)*1.4),u=r%2?1:.55+.25*n(),m=t*.075*p*o*u*(1+.25*Math.cos(a-f))+.04;i.pos.push(d.x+Math.cos(a)*m,l-m*.25,d.z+Math.sin(a)*m),q.copy(e.leaf).multiplyScalar(.2+.12*o+.06*c),i.col.push(q.r,q.g,q.b)}}for(let e=0;e<12;e++)for(let t=0;t<10;t++){let n=o+e*10+t,r=o+e*10+(t+1)%10;i.idx.push(n,r,n+10,r,r+10,n+10)}}e.wood.push(r.geometry(!1)),e.leaves.push(i.geometry(!0))}function ke(e,t){let n=e.rand,r=X(t,e.far),i=.022*t+.04;K(e.wood,new m(0,-.2,0),new m(0,t*.3,0),i,i*.6,8);let a=new xe,o=t*.06,s=t-o,c=t*(.12+n()*.03),l=n()*50,u=(n()-.5)*t*.025,d=e=>Math.sin(Math.PI*Math.min(1,e*.9+.1))**.7*(1-.5*e)+.02,f=e=>new m(Math.sin(e*3+l)*t*.012+u*e*e,o+e*s,0);{let t=a.count;for(let t=0;t<=14;t++){let r=t/14,i=f(r*.97);for(let t=0;t<9;t++){let o=t/9*Math.PI*2+r*2,s=t%2?1:.7+.2*n(),u=c*.62*d(r)*s*(.8+.4*Q(Math.cos(o)+l,r*5,Math.sin(o)));a.pos.push(i.x+Math.cos(o)*u,i.y,i.z+Math.sin(o)*u),a.nor.push(Math.cos(o)*.8,.6,Math.sin(o)*.8),q.copy(e.leaf).multiplyScalar(.26+.1*r+.06*n()),q.offsetHSL(.02,-.05,0),a.col.push(q.r,q.g,q.b)}}for(let e=0;e<14;e++)for(let n=0;n<9;n++){let r=t+e*9+n,i=t+e*9+(n+1)%9;a.idx.push(r,r+9,i,i,r+9,i+9)}}let p=e,h=c*.34/Math.sqrt(Math.max(.12,r)),g=Math.round(t*c*3.2/(h*h)*1.15),_=new m,v=new m;for(let e=0;e<g;e++){let t=((e+n())/g)**.92;if(t>.985)continue;let r=e*2.39996+(n()-.5)*.6,i=Q(Math.cos(r-t*4)*1.3+l,Math.sin(r-t*4)*1.3,t*2.2);if(i<.38)continue;let o=f(t),s=c*d(t)*(.72+.5*(i-.5)+(n()-.5)*.15);_.set(o.x+Math.cos(r)*s,o.y,o.z+Math.sin(r)*s),v.set(Math.cos(r),.35+n()*.2,Math.sin(r)).normalize();let u=.5+.22*(.5+.5*Math.cos(r-.7))+.18*t+.35*(i-.4)+(n()-.5)*.2;_e(p,a,_,v,h*(.7+n()*.45)*(.55+.45*d(t)/d(.35)),Math.max(.3,u),1.3+n()*.4,-.06)}e.leaves.push(a.geometry(!0))}function Ae(e,t){let n=e.rand,r=.03*t+.04,i=new m((n()-.5)*.06*t,t*.38,(n()-.5)*.06*t);K(e.wood,new m(0,-.2,0),i,r*1.15,r*.7,9);let a=(t,r,i,o,s)=>{let c=t.clone().addScaledVector(r,i);if(K(e.wood,t.clone().addScaledVector(r,-o*.4),c,o,o*.6,s>1?6:4),s===0)return;let l=s>1?3:2+Math.floor(n()*2);for(let e=0;e<l;e++){let e=n()*Math.PI*2,t=r.clone().multiplyScalar(.8).add(new m(Math.cos(e)*.6,.15+n()*.25,Math.sin(e)*.6)).normalize();a(c,t,i*(.6+n()*.15),o*.58,s-1)}},o=3+Math.floor(n()*2);for(let e=0;e<o;e++){let s=e/o*Math.PI*2+n();a(i,new m(Math.cos(s)*.55,.8,Math.sin(s)*.55).normalize(),t*.22,r*.55,3)}}function je(e,t){let n=e.rand,r=.018*t+.1,i=new m((n()-.5)*.5,0,(n()-.5)*.5).multiplyScalar(t*.25),a=new m(0,-.2,0);for(let n=1;n<=9;n++){let o=n/9,s=new m(i.x*o*o,t*.92*o,i.z*o*o);K(e.wood,a,s,r*(1-.3*(o-1/9)),r*(1-.3*o),9),a=s}let o=a,s=9+Math.floor(n()*3);for(let r=0;r<s;r++){let i=r/s*Math.PI*2+n()*.3,a=t*(.32+n()*.1),c=.5+n()*.4;e.fronds.push(Me(e,o,i,a,c))}let c=o.clone();ge(e,o.clone().add(new m(0,-.05*t,0)),new m(r*1.6,r*1.4,r*1.6),c,r*2,1,.3)}function Me(e,t,n,r,i){let a=[],o=[],s=[],c=new m(Math.cos(n),0,Math.sin(n)),l=new m(-c.z,0,c.x);for(let n=0;n<=14;n++){let s=n/14,u=c.clone().multiplyScalar(r*s),d=r*(i*s-(i+.6)*s*s),f=t.clone().add(u).add(new m(0,d,0)),p=r*.16*Math.sin(Math.PI*Math.min(1,s*1.1))*(n%2?1:.55),h=new m(0,-p*.5,0);for(let t of[-1,0,1]){let n=f.clone().addScaledVector(l,t*p).add(t===0?new m:h);a.push(n.x,n.y,n.z),q.copy(e.leaf).multiplyScalar(t===0?.7:.95+.1*s),o.push(q.r,q.g,q.b)}}for(let e=0;e<14;e++){let t=e*3,n=t+3;s.push(t,n,t+1,t+1,n,n+1,t+1,n+1,t+2,t+2,n+1,n+2)}let u=new k;return u.setAttribute(`position`,new E(a,3)),u.setAttribute(`color`,new E(o,3)),u.setIndex(s),u.computeVertexNormals(),u}function Z(e,t,n){let r=Math.sin(e*127.1+t*311.7+n*74.7)*43758.5453;return r-Math.floor(r)}function Q(e,t,n){let r=Math.floor(e),i=Math.floor(t),a=Math.floor(n),o=e=>e*e*(3-2*e),s=o(e-r),c=o(t-i),l=o(n-a),u=(e,t,n)=>e+(t-e)*n;return u(u(u(Z(r,i,a),Z(r+1,i,a),s),u(Z(r,i+1,a),Z(r+1,i+1,a),s),c),u(u(Z(r,i,a+1),Z(r+1,i,a+1),s),u(Z(r,i+1,a+1),Z(r+1,i+1,a+1),s),c),l)}var $=.25,Ne=class{range;bounded;circles=[];rects=[];hulls=[];room=null;constructor(e,t){this.range=e,this.bounded=t}block(e,t,n){let r=Math.max(0,n)+$;this.circles.push({x:e,z:t,r2:r*r})}rectBlock(e,t,n,r){this.rects.push([Math.min(e,n)-$,Math.min(t,r)-$,Math.max(e,n)+$,Math.max(t,r)+$])}hullBlock(e){if(e.length<3){for(let[t,n]of e)this.block(t,n,.1);return}let t=1/0,n=-1/0,r=1/0,i=-1/0;for(let[a,o]of e)t=Math.min(t,a),n=Math.max(n,a),r=Math.min(r,o),i=Math.max(i,o);this.hulls.push({pts:e,minX:t-$,maxX:n+$,minZ:r-$,maxZ:i+$})}canStand(e,t){if(!Number.isFinite(e)||!Number.isFinite(t)||e*e+t*t>this.range*this.range)return!1;let n=this.room;if(n&&(e<n[0]+.25||e>n[2]-.25||t<n[1]+.25||t>n[3]-.25))return!1;for(let n of this.circles){let r=e-n.x,i=t-n.z;if(r*r+i*i<n.r2)return!1}for(let n of this.rects)if(e>n[0]&&e<n[2]&&t>n[1]&&t<n[3])return!1;for(let n of this.hulls)if(!(e<n.minX||e>n.maxX||t<n.minZ||t>n.maxZ)&&Pe(n.pts,e,t)<.25)return!1;return!(this.bounded&&!this.bounded(e,t))}};function Pe(e,t,n){let r=!0,i=1/0;for(let a=0,o=e.length-1;a<e.length;o=a++){let[s,c]=e[o],[l,u]=e[a],d=l-s,f=u-c;d*(n-c)-f*(t-s)<0&&(r=!1);let p=d*d+f*f,m=p>0?Math.max(0,Math.min(1,((t-s)*d+(n-c)*f)/p)):0;i=Math.min(i,Math.hypot(s+d*m-t,c+f*m-n))}return r?0:i}var Fe=Math.PI/180,Ie=class{fovDeg;pitchDeg;aspect;eye;cosP;sinP;tanV;tanH;halfH;constructor(e,t,n,r){this.fovDeg=t,this.pitchDeg=n,this.aspect=r,this.eye=new m(0,e,0),this.cosP=Math.cos(n*Fe),this.sinP=Math.sin(n*Fe),this.tanV=Math.tan(t*Fe/2),this.tanH=this.tanV*r,this.halfH=Math.atan(this.tanH)}ray(e,t,n=new m){let r=(2*e-1)*this.tanH,i=(1-2*t)*this.tanV;return n.set(r,i*this.cosP+this.sinP,i*this.sinP-this.cosP)}pixel(e,t,n,r=new m){let i=this.ray(e,t,r),a=Math.max(1e-4,-i.z);return i.multiplyScalar(n/a).add(this.eye)}alongRay(e,t,n=new m){let r=Math.max(1e-4,-e.z);return n.copy(e).sub(this.eye).multiplyScalar(t/r).add(this.eye)}toCamera(e,t=new m){let n=e.x-this.eye.x,r=e.y-this.eye.y,i=e.z-this.eye.z;return t.set(n,r*this.cosP+i*this.sinP,r*this.sinP-i*this.cosP)}project(e){let t=this.toCamera(e,Le);return t.z<=1e-6?null:{u:.5+t.x/(t.z*this.tanH)/2,v:.5-t.y/(t.z*this.tanV)/2}}rowElevation(e,t){let n=Math.max(-80*Fe,Math.min(80*Fe,t)),r=(1-2*e)*this.tanV,i=r*this.sinP-this.cosP,a=Math.tan(n)*-i,o=r*this.cosP+this.sinP;return Math.atan2(o,Math.hypot(a,i))}},Le=new m;function Re(e,t,n,r,i,a=!1){let o=r.length;if(o<3)return;let s=new Float64Array(o),c=new Float64Array(o),l=1/0,u=-1/0;for(let e=0;e<o;e++)s[e]=r[e][0]*t,c[e]=r[e][1]*n,l=Math.min(l,c[e]),u=Math.max(u,c[e]);let d=Math.max(0,Math.floor(l-.5)),f=Math.min(n-1,Math.ceil(u-.5)),p=[];for(let r=d;r<=f;r++){let l=r+.5;p.length=0;for(let e=0,t=o-1;e<o;t=e++){let n=c[t],r=c[e];(n<=l&&r>l||r<=l&&n>l)&&p.push(s[t]+(l-n)/(r-n)*(s[e]-s[t]))}if(p.length<2)continue;p.sort((e,t)=>e-t);let u=(a?n-1-r:r)*t;for(let n=0;n+1<p.length;n+=2){let r=Math.max(0,Math.ceil(p[n]-.5)),a=Math.min(t-1,Math.floor(p[n+1]-.5));for(let t=r;t<=a;t++)e[u+t]=i}}}function ze(e,t,n,r){if(r<=0)return;let i=new Int32Array(t*n);for(let t=0;t<i.length;t++)i[t]=e[t]?0:1048576;for(let e=0;e<n;e++)for(let n=0;n<t;n++){let r=e*t+n,a=i[r];a!==0&&(n>0&&(a=Math.min(a,i[r-1]+3)),e>0&&(a=Math.min(a,i[r-t]+3),n>0&&(a=Math.min(a,i[r-t-1]+4)),n<t-1&&(a=Math.min(a,i[r-t+1]+4))),i[r]=a)}for(let e=n-1;e>=0;e--)for(let r=t-1;r>=0;r--){let a=e*t+r,o=i[a];o!==0&&(r<t-1&&(o=Math.min(o,i[a+1]+3)),e<n-1&&(o=Math.min(o,i[a+t]+3),r<t-1&&(o=Math.min(o,i[a+t+1]+4)),r>0&&(o=Math.min(o,i[a+t-1]+4))),i[a]=o)}let a=r*3;for(let t=0;t<i.length;t++)i[t]<=a&&(e[t]=1)}function Be(e,t,n,r,i,a){let o=Math.max(0,Math.min(n,Math.round(i))),s=a?e.slice():e;if(Je(s,t,r,0,o,We(s,t,r,0,o)),Je(s,t,r,o,n,We(s,t,r,o,n)),!a)return;let c=Math.max(6,Math.round(.03*Math.max(t,n)));He(e,s,t,r,0,o,a,c),He(e,s,t,r,o,n,a,c)}function Ve(e,t,n,r,i,a){let o=new Float32Array(e.length),s=a?r:n,c=a?n:r;for(let r=0;r<s;r++)for(let s=0;s<t;s++){let l=e=>(a?r*n+e:e*n+r)*t+s,u=0;for(let t=0;t<Math.min(c,i+1);t++)u+=e[l(t)];for(let t=0;t<c;t++)o[l(t)]=u,t+i+1<c&&(u+=e[l(t+i+1)]),t-i>=0&&(u-=e[l(t-i)])}return o}function He(e,t,n,r,i,a,o,s){let c=n,l=-1,u=a,d=i-1;for(let e=i;e<a;e++)for(let t=0;t<n;t++)r[e*n+t]&&(t<c&&(c=t),t>l&&(l=t),e<u&&(u=e),e>d&&(d=e));if(l<0)return;let f=Math.max(0,c-6),p=Math.min(n-1,l+6),m=Math.max(i,u-6),h=Math.min(a-1,d+6),g=p-f+1,_=h-m+1,v=g*_,y=new Float32Array(v*3),b=new Float32Array(v);for(let t=0;t<_;t++)for(let i=0;i<g;i++){let a=(t+m)*n+(i+f);if(r[a])continue;let s=t*g+i;b[s]=1;for(let t=0;t<3;t++)y[s*3+t]=Math.max(-26,Math.min(26,e[a*4+t]-o[a*4+t]))}let x=(e,t,n)=>Ve(e,t,g,_,4,n),S=x(x(y,3,!0),3,!1),C=x(x(b,1,!0),1,!1),w=new Float32Array(v*3),T=new Float32Array(v),E=new Float32Array(v).fill(1e9),D=(e,t,n)=>{let r=1/n,i=C[t]>0?1/C[t]:0;w[e*3]+=r*S[t*3]*i,w[e*3+1]+=r*S[t*3+1]*i,w[e*3+2]+=r*S[t*3+2]*i,T[e]+=r,n<E[e]&&(E[e]=n)};for(let e=0;e<_;e++){let t=-1;for(let n=0;n<g;n++){let r=e*g+n;b[r]?t=n:t>=0&&D(r,e*g+t,n-t)}t=-1;for(let n=g-1;n>=0;n--){let r=e*g+n;b[r]?t=n:t>=0&&D(r,e*g+t,t-n)}}for(let e=0;e<g;e++){let t=-1;for(let n=0;n<_;n++){let r=n*g+e;b[r]?t=n:t>=0&&D(r,t*g+e,n-t)}t=-1;for(let n=_-1;n>=0;n--){let r=n*g+e;b[r]?t=n:t>=0&&D(r,t*g+e,t-n)}}let O=new Float32Array(v*3),k=new Float32Array(v).fill(1);for(let e=0;e<v;e++){let t=b[e]?C[e]>0?1/C[e]:0:T[e]>0?1/T[e]:0,n=b[e]?S:w;for(let r=0;r<3;r++)O[e*3+r]=n[e*3+r]*t}let A=Math.max(4,Math.round(s/2)),j=(e,t)=>{let n=e;for(let e of[!0,!1,!0,!1])n=Ve(n,t,g,_,A,e);return n},M=j(O,3),N=j(k,1);for(let r=0;r<_;r++)for(let i=0;i<g;i++){let a=r*g+i;if(b[a])continue;let c=(r+m)*n+(i+f),l=Math.min(1,Math.max(0,E[a]/s)),u=l*l*(3-2*l);for(let n=0;n<3;n++){let r=o[c*4+n]+M[a*3+n]/N[a];e[c*4+n]=t[c*4+n]+(r-t[c*4+n])*u}}}var Ue=8;function We(e,t,n,r,i){let a=Math.ceil(t/Ue),o=Math.max(1,Math.ceil((i-r)/Ue)),s=new Float32Array(a*o*3),c=new Float32Array(a*o);for(let o=r;o<i;o++){let i=((o-r)/Ue|0)*a;for(let r=0;r<t;r++){let a=o*t+r;if(n[a])continue;let l=i+(r/Ue|0);c[l]++,s[l*3]+=e[a*4],s[l*3+1]+=e[a*4+1],s[l*3+2]+=e[a*4+2]}}for(let e=0;e<c.length;e++)c[e]>0?(s[e*3]/=c[e],s[e*3+1]/=c[e],s[e*3+2]/=c[e]):s[e*3]=-1;return{r0:r,bw:a,bh:o,c:s}}function Ge(e,t,n,r,i){let a=Math.min(e.bw-1,Math.max(0,(t+.5)/Ue-.5)),o=Math.min(e.bh-1,Math.max(0,(n-e.r0+.5)/Ue-.5)),s=Math.floor(a),c=Math.floor(o),l=a-s,u=o-c,d=Math.min(e.bw-1,s+1),f=Math.min(e.bh-1,c+1),p=0,m=0,h=(t,n,i)=>{let a=n*e.bw+t;i<=0||e.c[a*3]<0||(p+=e.c[a*3+r]*i,m+=i)};return h(s,c,(1-l)*(1-u)),h(d,c,l*(1-u)),h(s,f,(1-l)*u),h(d,f,l*u),m>0?p/m:i}function Ke(e){let t=[e];for(;t[t.length-1].w>1||t[t.length-1].h>1;){let e=t[t.length-1],n=Math.max(1,Math.ceil(e.w/2)),r=Math.max(1,Math.ceil(e.h/2)),i={w:n,h:r,c:new Float32Array(n*r*3),a:new Float32Array(n*r)};for(let t=0;t<e.h;t++)for(let r=0;r<e.w;r++){let a=t*e.w+r,o=(t>>1)*n+(r>>1);i.a[o]+=e.a[a],i.c[o*3]+=e.c[a*3],i.c[o*3+1]+=e.c[a*3+1],i.c[o*3+2]+=e.c[a*3+2]}for(let e=0;e<n*r;e++){let t=i.a[e];t>1&&(i.c[e*3]/=t,i.c[e*3+1]/=t,i.c[e*3+2]/=t,i.a[e]=1)}t.push(i)}let n=null,r=null;for(let e=t.length-1;e>=0;e--){let i=t[e],a=new Float32Array(i.w*i.h*3);for(let e=0;e<i.h;e++)for(let t=0;t<i.w;t++){let o=e*i.w+t,s=1-i.a[o];if(a[o*3]=i.c[o*3],a[o*3+1]=i.c[o*3+1],a[o*3+2]=i.c[o*3+2],!r||!n||s<=0)continue;let c=Math.min(r.w-1,Math.max(0,(t+.5)/2-.5)),l=Math.min(r.h-1,Math.max(0,(e+.5)/2-.5)),u=Math.floor(c),d=Math.floor(l),f=c-u,p=l-d,m=Math.min(r.w-1,u+1),h=Math.min(r.h-1,d+1);for(let e=0;e<3;e++){let t=n[(d*r.w+u)*3+e],i=n[(d*r.w+m)*3+e],c=n[(h*r.w+u)*3+e],l=n[(h*r.w+m)*3+e];a[o*3+e]+=s*((t*(1-f)+i*f)*(1-p)+(c*(1-f)+l*f)*p)}}n=a,r=i}return n}function qe(e,t,n,r){return Ke({w:n,h:r,c:e,a:t})}function Je(e,t,n,r,i,a){if(i-r<1)return;let o=t,s=-1,c=i,l=r-1;for(let e=r;e<i;e++){let r=e*t;for(let i=0;i<t;i++)n[r+i]&&(i<o&&(o=i),i>s&&(s=i),e<c&&(c=e),e>l&&(l=e))}if(s<0)return;let u=Math.round(24+.25*Math.max(s-o,l-c)),d=Math.max(0,o-u),f=Math.min(t-1,s+u),p=Math.max(r,c-u),m=Math.min(i-1,l+u),h=f-d+1,g=m-p+1,_={w:h,h:g,c:new Float32Array(h*g*3),a:new Float32Array(h*g)},v=0;for(let r=0;r<g;r++)for(let i=0;i<h;i++){let a=(r+p)*t+(i+d),o=r*h+i;if(!n[a]){v++,_.a[o]=1;for(let t=0;t<3;t++)_.c[o*3+t]=e[a*4+t]}}if(v===0)return;let y=Ke(_),b=Math.max(16,Math.round(Math.max(t,i-r,600)/48)),x=e.length/4/t,S=(e,a)=>e>=0&&e<t&&a>=r&&a<i&&a<x&&!n[a*t+e],C=Math.ceil(h/b),w=Math.ceil(g/b),T=new Int32Array(C*w),E=new Int32Array(C*w),D=new Uint8Array(C*w),O=[];for(let e=1;e<=14;e++)O.push([e,0],[-e,0]),e<=6&&O.push([0,-e],[0,e],[e,-e],[-e,e],[e,e],[-e,-e]);O.sort((e,t)=>Math.hypot(e[0],e[1]*1.3)-Math.hypot(t[0],t[1]*1.3));for(let e=0;e<w;e++)for(let t=0;t<C;t++){let n=e*C+t,r=d+t*b,i=p+e*b,a=(t*7+e*13)%4;for(let e=0;e<O.length;e++){let[t,o]=O[e<4?(e+a)%4:e],s=t*b,c=o*b,l=0;for(let e=0;e<5;e++)for(let t=0;t<5;t++)S(r+s+((t+.5)*b/5|0),i+c+((e+.5)*b/5|0))&&l++;if(l>=22){T[n]=s,E[n]=c,D[n]=1;break}}}let k=a,A=[0,0,0];for(let n=0;n<g;n++)for(let r=0;r<h;r++){let i=n*h+r;if(_.a[i]>0)continue;let a=r+d,o=n+p,s=o*t+a,c=Math.min(C-1,Math.max(0,(r+.5)/b-.5)),l=Math.min(w-1,Math.max(0,(n+.5)/b-.5)),u=Math.floor(c),f=Math.floor(l),m=c-u,g=l-f;A[0]=A[1]=A[2]=0;let v=0;for(let n=0;n<4;n++){let r=Math.min(C-1,u+(n&1)),i=Math.min(w-1,f+(n>>1)),s=(n&1?m:1-m)*(n>>1?g:1-g),c=i*C+r;if(s<=0||!D[c])continue;let l=a+T[c],d=o+E[c];if(!S(l,d))continue;let p=(d*t+l)*4;for(let t=0;t<3;t++)A[t]+=(e[p+t]-Ge(k,l,d,t,e[p+t]))*s;v+=s}if(v>0)for(let e=0;e<3;e++)A[e]/=v;let x=.3*A[0]+.59*A[1]+.11*A[2],O=.8*Math.min(1,v*1.5)/(1+(x/26)**2);for(let t=0;t<3;t++)e[s*4+t]=y[i*3+t]+Math.max(-36,Math.min(36,A[t]*O))}}function Ye(e,t,n,r,i,a,o=1){let s=0,c=0,l=0,u=0;for(let d=r;d<a;d+=o)for(let r=n;r<i;r+=o){let n=(d*t+r)*4;s+=e[n],c+=e[n+1],l+=e[n+2],u++}return u=Math.max(1,u),[s/u,c/u,l/u]}function Xe(e,t){let{depth:n,thickness:r,shape:a}=t,s=t.outline.map(([t,r])=>e.pixel(t,r,n)).map(e=>[e.x,e.y]);if(s=Ze(s),s.length<3)return null;Qe(s)<0&&s.reverse();let c=Math.abs(Qe(s)),l=$e(s);if(c<1e-6)return null;let u=Math.max(Math.sqrt(c/260),l/520,.004),d=Math.max(u*.75,l/420);u=Math.max(u,d/.9);let f=et(s,d),p=f.length,h=[],_=[];for(let[e,t]of f)h.push(e),_.push(t);let v=1/0,y=1/0,b=-1/0,x=-1/0;for(let[e,t]of s)v=Math.min(v,e),b=Math.max(b,e),y=Math.min(y,t),x=Math.max(x,t);let S=u*.866,C=0;for(let e=y+S*.5;e<x;e+=S,C++)for(let t=v+(C%2?u*.5:u*.25);t<b;t+=u){let n=t+(rt(t,e)-.5)*u*.08,r=e+(rt(e,t)-.5)*u*.08;tt(s,n,r)&&(nt(f,n,r)<u*.45||(h.push(n),_.push(r)))}let w=h.length,T=at(h,_).filter(e=>{let t=(h[e[0]]+h[e[1]]+h[e[2]])/3,n=(_[e[0]]+_[e[1]]+_[e[2]])/3;return tt(s,t,n)});T.length===0&&(T=i.triangulateShape(f.map(([e,t])=>new o(e,t)),[]).map(e=>[e[0],e[1],e[2]]));let E=new Float64Array(w),D=0;for(let e=p;e<w;e++)E[e]=nt(f,h[e],_[e]),D=Math.max(D,E[e]);D=Math.max(D,u*.5);let O=a===`hard`?Math.min(D*.5,Math.max(.01,r*.12)):Math.min(D,r*(a===`cloth`?.8:a===`foliage`?.7:.6)),A=2*Math.PI/(r*2.2+.15),j=1/Math.max(u*3,r*.6),M=(e,t)=>{if(e<p)return 0;let n=Math.min(1,E[e]/Math.max(1e-6,O)),r=a===`hard`?1-(1-n)*(1-n):Math.sqrt(1-(1-n)*(1-n));return a===`cloth`?r*=1+(t?.28:.18)*Math.sin(h[e]*A+.7*Math.sin(_[e]*1.3*A)+(t?1.7:0)):a===`foliage`&&(r*=.68+.64*it(h[e]*j+(t?5.3:0),_[e]*j)),r},N=Math.min(1,Math.max(0,t.front)),P=w-p,F=new Float32Array((w+P)*3),I=new Float32Array(w+P),L=new m,R=new m;for(let t=0;t<w;t++)R.set(h[t],_[t],-n),e.alongRay(R,n-r*N*M(t,!1),L),F.set([L.x,L.y,L.z],t*3),I[t]=1;for(let t=p;t<w;t++){R.set(h[t],_[t],-n),e.alongRay(R,n+r*(1-N)*M(t,!0),L);let i=w+(t-p);F.set([L.x,L.y,L.z],i*3),I[i]=0}let ee=e=>e<p?e:w+(e-p),te=[];for(let[e,t,n]of T){let[r,i,a]=(h[t]-h[e])*(_[n]-_[e])-(_[t]-_[e])*(h[n]-h[e])>0?[e,t,n]:[e,n,t];te.push(r,i,a),te.push(ee(r),ee(a),ee(i))}let z=new k;return z.setAttribute(`position`,new g(F,3)),z.setAttribute(`aPaint`,new g(I,1)),z.setIndex(te),z.computeVertexNormals(),z.computeBoundingBox(),z.computeBoundingSphere(),z}function Ze(e){let t=[];for(let n of e){let e=t[t.length-1];(!e||Math.hypot(n[0]-e[0],n[1]-e[1])>1e-7)&&t.push(n)}if(t.length>1){let e=t[0],n=t[t.length-1];Math.hypot(e[0]-n[0],e[1]-n[1])<1e-7&&t.pop()}return t}function Qe(e){let t=0;for(let n=0,r=e.length-1;n<e.length;r=n++)t+=e[r][0]*e[n][1]-e[n][0]*e[r][1];return t/2}function $e(e){let t=0;for(let n=0,r=e.length-1;n<e.length;r=n++)t+=Math.hypot(e[n][0]-e[r][0],e[n][1]-e[r][1]);return t}function et(e,t){let n=[];for(let r=0;r<e.length;r++){let i=e[r],a=e[(r+1)%e.length],o=Math.hypot(a[0]-i[0],a[1]-i[1]),s=Math.max(1,Math.round(o/t));for(let e=0;e<s;e++){let t=e/s;n.push([i[0]+(a[0]-i[0])*t,i[1]+(a[1]-i[1])*t])}}return n}function tt(e,t,n){let r=!1;for(let i=0,a=e.length-1;i<e.length;a=i++){let[o,s]=e[i],[c,l]=e[a];s>n!=l>n&&t<(c-o)*(n-s)/(l-s)+o&&(r=!r)}return r}function nt(e,t,n){let r=1/0;for(let i=0,a=e.length-1;i<e.length;a=i++){let[o,s]=e[a],[c,l]=e[i],u=c-o,d=l-s,f=u*u+d*d,p=f>0?((t-o)*u+(n-s)*d)/f:0;p=Math.max(0,Math.min(1,p));let m=o+u*p-t,h=s+d*p-n;r=Math.min(r,m*m+h*h)}return Math.sqrt(r)}function rt(e,t){let n=Math.sin(e*127.1+t*311.7)*43758.5453;return n-Math.floor(n)}function it(e,t){let n=Math.floor(e),r=Math.floor(t),i=e-n,a=t-r;i=i*i*(3-2*i),a=a*a*(3-2*a);let o=rt(n,r),s=rt(n+1,r),c=rt(n,r+1),l=rt(n+1,r+1);return(o*(1-i)+s*i)*(1-a)+(c*(1-i)+l*i)*a}function at(e,t){let n=e.length;if(n<3)return[];let r=1/0,i=1/0,a=-1/0,o=-1/0;for(let s=0;s<n;s++)r=Math.min(r,e[s]),a=Math.max(a,e[s]),i=Math.min(i,t[s]),o=Math.max(o,t[s]);let s=Math.max(a-r,o-i)||1,c=(r+a)/2,l=(i+o)/2,u=e.slice(),d=t.slice();u.push(c-20*s,c,c+20*s),d.push(l-s,l+20*s,l-s);let f=(e,t,n)=>{let r=u[e],i=d[e],a=u[t],o=d[t],s=u[n],c=d[n],l=2*(r*(o-c)+a*(c-i)+s*(i-o));if(Math.abs(l)<1e-18)return{a:e,b:t,c:n,cx:0,cy:0,r2:1/0};let f=r*r+i*i,p=a*a+o*o,m=s*s+c*c,h=(f*(o-c)+p*(c-i)+m*(i-o))/l,g=(f*(s-a)+p*(r-s)+m*(a-r))/l;return{a:e,b:t,c:n,cx:h,cy:g,r2:(r-h)**2+(i-g)**2}},p=[f(n,n+1,n+2)],m=new Map,h=(e,t)=>e<t?e*(n+3)+t:t*(n+3)+e;for(let e=0;e<n;e++){let t=u[e],n=d[e],r=[],i=[];for(let e of p){let a=t-e.cx,o=n-e.cy;a*a+o*o<=e.r2*(1+1e-12)?i.push(e):r.push(e)}m.clear();for(let e of i)for(let[t,n]of[[e.a,e.b],[e.b,e.c],[e.c,e.a]]){let e=h(t,n);m.set(e,(m.get(e)??0)+1)}for(let t of i)for(let[n,i]of[[t.a,t.b],[t.b,t.c],[t.c,t.a]])m.get(h(n,i))===1&&r.push(f(n,i,e));p=r}let g=[];for(let e of p)e.a<n&&e.b<n&&e.c<n&&g.push([e.a,e.b,e.c]);return g}function ot(e){let t=e.slice().sort((e,t)=>e[0]-t[0]||e[1]-t[1]);if(t.length<3)return t.slice();let n=(e,t,n)=>(t[0]-e[0])*(n[1]-e[1])-(t[1]-e[1])*(n[0]-e[0]),r=[];for(let e of t){for(;r.length>=2&&n(r[r.length-2],r[r.length-1],e)<=0;)r.pop();r.push(e)}let i=[];for(let e=t.length-1;e>=0;e--){let r=t[e];for(;i.length>=2&&n(i[i.length-2],i[i.length-1],r)<=0;)i.pop();i.push(r)}return i.pop(),r.pop(),r.concat(i)}var st={andes:[.18,.325,.82,.6741667],salisbury:[.18,.2483333,.82,.7508333],moonwatchers:[.18,.2441667,.82,.755],"snap-the-whip":[.18,.3041667,.82,.695],trouville:[.18,.3216667,.82,.6775],calves:[.18,.2425,.82,.7566667],"childs-bath":[.2891667,.18,.7108333,.82],"dutch-arbor":[.225,.18,.7741667,.82],"grande-jatte":[.18,.285,.82,.7141667],knitting:[.18,.2341667,.82,.765],"landers-peak":[.18,.3083333,.82,.6916667],"lion-repast":[.18,.275,.82,.725],oxbow:[.18,.2816667,.82,.7175],"sainte-victoire":[.18,.2433333,.82,.7558333],seashore:[.2466667,.18,.7525,.82],"villeneuve-bridge":[.18,.2575,.82,.7416667],"winter-boulevard":[.18,.2416667,.82,.7575],socrates:[.006,.207,.986,.861],"madame-x":[.36,.461,.639,.996],vanitas:[.02,.24,.98,.88],govardhan:[.2825,.18,.7166667,.82],"song-lark":[.255,.366,.745,.999]},ct={"grande-jatte":{u:[[.18,.14]],v:[[.373,.255]]},"landers-peak":{v:[[.347,.24],[.586,.595]]},calves:{v:[[.314,.205],[.381,.325]]},"childs-bath":{u:[[.449,.445],[.69,.86]],v:[[.39,.325]]},"dutch-arbor":{u:[[.329,.235]]},"lion-repast":{v:[[.414,.31],[.567,.58]]},moonwatchers:{u:[[.765,.85]],v:[[.556,.6]]},oxbow:{u:[[.564,.6],[.77,.87]],v:[[.52,.46],[.575,.555]]},"sainte-victoire":{u:[[.353,.215]],v:[[.356,.27],[.497,.465]]},andes:{u:[[.292,.169],[.572,.625]],v:[[.375,.185],[.569,.525]]},salisbury:{v:[[.633,.63]]},seashore:{u:[[.51,.5]],v:[[.311,.206]]},"snap-the-whip":{v:[[.49,.465]]},trouville:{v:[[.571,.55]]},"villeneuve-bridge":{u:[[.769,.85]],v:[[.4367,.34],[.6182,.6]]},"winter-boulevard":{u:[[.385,.255]],v:[[.396,.305],[.536,.535]]}};function lt(e){if(!e||e.length===0)return null;let t=[[0,0],...e,[1,1]];for(let e=1;e<t.length;e++)if(!(t[e][0]>t[e-1][0])||!(t[e][1]>t[e-1][1]))return null;return e=>{let n=Math.min(1,Math.max(0,e)),r=1;for(;r<t.length-1&&n>t[r][0];)r++;let[i,a]=t[r-1],[o,s]=t[r];return a+(n-i)/(o-i)*(s-a)}}var ut=e=>e;function dt(e){let t=Object.prototype.hasOwnProperty.call(ct,e)?ct[e]:void 0,n=lt(t?.u),r=lt(t?.v);return n||r?{u:n??ut,v:r??ut}:null}var ft=new WeakMap;function pt(e){if(ft.has(e))return ft.get(e)??null;let t=/\/art\/([^/?#]+)\/surround\.webp(?:[?#]|$)/.exec(e.currentSrc||e.src),n=null;if(t)try{n=dt(decodeURIComponent(t[1]))}catch{n=null}return ft.set(e,n),n}function mt(e,t,n,r,i){let a=new Int32Array(e+1),o=[],s=[],c=e=>Math.min(i-1,Math.max(0,e)),l=r(t)*i;for(let u=0;u<e;u++){let d=r(t+(n-t)*(u+1)/e)*i,f=Math.min(l,d),p=Math.max(l,d);if(p-f>=1)for(let e=Math.floor(f);e<Math.ceil(p);e++){let t=Math.min(p,e+1)-Math.max(f,e);t>1e-6&&(o.push(c(e)),s.push(t/(p-f)))}else{let e=(f+p)/2-.5,t=Math.floor(e),n=e-t;o.push(c(t),c(t+1)),s.push(1-n,n)}a[u+1]=o.length,l=d}return{off:a,idx:Int32Array.from(o),w:Float32Array.from(s)}}function ht(e,t,n,r,i){let a=pt(t),o=t.naturalWidth,s=t.naturalHeight;if(!a){e.drawImage(t,n[0]*o,n[1]*s,(n[2]-n[0])*o,(n[3]-n[1])*s,0,0,r,i);return}let c=document.createElement(`canvas`);c.width=o,c.height=s;let l=c.getContext(`2d`,{willReadFrequently:!0});if(!l){e.drawImage(t,n[0]*o,n[1]*s,(n[2]-n[0])*o,(n[3]-n[1])*s,0,0,r,i);return}l.drawImage(t,0,0);let u=l.getImageData(0,0,o,s).data,d=mt(r,n[0],n[2],a.u,o),f=mt(i,n[1],n[3],a.v,s),p=s,m=0;for(let e=0;e<f.idx.length;e++)p=Math.min(p,f.idx[e]),m=Math.max(m,f.idx[e]);let h=m-p+1,g=new Float32Array(r*h*3);for(let e=0;e<h;e++){let t=(p+e)*o*4,n=e*r*3;for(let e=0;e<r;e++){let r=0,i=0,a=0;for(let n=d.off[e];n<d.off[e+1];n++){let e=t+d.idx[n]*4,o=d.w[n];r+=u[e]*o,i+=u[e+1]*o,a+=u[e+2]*o}g[n+e*3]=r,g[n+e*3+1]=i,g[n+e*3+2]=a}}let _=e.createImageData(r,i),v=_.data;for(let e=0;e<i;e++)for(let t=0;t<r;t++){let n=0,i=0,a=0;for(let o=f.off[e];o<f.off[e+1];o++){let e=((f.idx[o]-p)*r+t)*3,s=f.w[o];n+=g[e]*s,i+=g[e+1]*s,a+=g[e+2]*s}let o=(e*r+t)*4;v[o]=n,v[o+1]=i,v[o+2]=a,v[o+3]=255}e.putImageData(_,0,0)}function gt(e){let t=st[e];return!t||t.length!==4||!(t[2]>t[0])||!(t[3]>t[1])?null:[t[0],t[1],t[2],t[3]]}function _t(e,t){let n=document.createElement(`canvas`);return n.width=e,n.height=t,n.getContext(`2d`,{willReadFrequently:!0})}function vt(e,t,n,r){let i=_t(n,r);return i?(i.imageSmoothingQuality=`high`,ht(i,e,t,n,r),i.getImageData(0,0,n,r).data):null}function yt(e,t,n){let r=(e,t)=>{let n=Math.sin(e*127.1+t*311.7)*43758.5453;return n-Math.floor(n)},i=e/n,a=t/n,o=Math.floor(i),s=Math.floor(a),c=i-o,l=a-s;return c=c*c*(3-2*c),l=l*l*(3-2*l),(r(o,s)*(1-c)+r(o+1,s)*c)*(1-l)+(r(o,s+1)*(1-c)+r(o+1,s+1)*c)*l}var bt=[.028,.06],xt=(e,t,n)=>{let r=Math.min(1,Math.max(0,(n-e)/(t-e)));return r*r*(3-2*r)};function St(e,t,n,r=1536){let i=Math.max(256,Math.min(r,e.naturalWidth,e.naturalHeight)),a=_t(i,i);if(!a)return null;a.imageSmoothingQuality=`high`,ht(a,e,[0,0,1,1],i,i);let o=a.getImageData(0,0,i,i),s=o.data,c=t[0]*i,l=t[1]*i,u=(t[2]-t[0])*i,d=(t[3]-t[1])*i;a.drawImage(n,c,l,u,d);let f=a.getImageData(0,0,i,i).data,p=Math.ceil(i/8),m=new Float32Array(p*p*3),h=new Float32Array(p*p),g=(e,t)=>{let n=(e+.5-c)/u,r=(t+.5-l)/d;return Math.min(n,1-n,r,1-r)},_=Math.max(0,Math.floor(l)),v=Math.min(i,Math.ceil(l+d)),y=Math.max(0,Math.floor(c)),b=Math.min(i,Math.ceil(c+u));for(let e=_;e<v;e++)for(let t=y;t<b;t++){if(g(t,e)<bt[1])continue;let n=(e*i+t)*4,r=(e/8|0)*p+(t/8|0);h[r]+=1/64,m[r*3]+=(f[n]-s[n])/64,m[r*3+1]+=(f[n+1]-s[n+1])/64,m[r*3+2]+=(f[n+2]-s[n+2])/64}let x=qe(m,h,p,p);for(let e=0;e<i;e++){let t=Math.min(p-1,Math.max(0,(e+.5)/8-.5)),n=Math.floor(t),r=t-n,a=Math.min(p-1,n+1),o=Math.max(l-e,e-(l+d),0)/i;for(let t=0;t<i;t++){let l=(e*i+t)*4,d=g(t,e),m=d>-.01&&d<.08?(yt(t,e,.012*i)-.5)*.03+(yt(t+91,e+37,.004*i)-.5)*.012:0,h=xt(bt[0],bt[1],d+m);if(h>=1){s[l]=f[l],s[l+1]=f[l+1],s[l+2]=f[l+2];continue}let _=Math.min(p-1,Math.max(0,(t+.5)/8-.5)),v=Math.floor(_),y=_-v,b=Math.min(p-1,v+1),S=Math.max(c-t,t-(c+u),0)/i,C=1-xt(0,.22,Math.hypot(S,o));for(let e=0;e<3;e++){let t=(x[(n*p+v)*3+e]*(1-y)+x[(n*p+b)*3+e]*y)*(1-r)+(x[(a*p+v)*3+e]*(1-y)+x[(a*p+b)*3+e]*y)*r,i=s[l+e]+t*C;s[l+e]=i+(f[l+e]-i)*h}}}return a.putImageData(o,0,0),a.canvas}function Ct(e,t,n,r,i,a,o){let s=Math.min(1,480/Math.max(i,a)),c=Math.max(16,Math.round(i*s)),l=Math.max(16,Math.round(a*s)),u=Math.ceil(l*.04),d=_t(c,l),f=_t(c,l+2*u);if(!d||!f)return t;d.drawImage(n,0,0,c,l);let p=t[3]-t[1];ht(f,e,[t[0],t[1]-u/l*p,t[2],t[3]+u/l*p],c,l+2*u);let m=e=>{let t=new Float32Array(e.length/4);for(let n=0;n<t.length;n++)t[n]=.3*e[n*4]+.59*e[n*4+1]+.11*e[n*4+2];return t},h=m(d.getImageData(0,0,c,l).data),g=m(f.getImageData(0,0,c,l+2*u).data),_=Math.max(u+1,Math.round((o-.18)*l)),v=Math.min(l-u-2,Math.round((o+.18)*l));if(v-_<8)return t;let y=new Float32Array(v-_),b=new Float32Array((v-_)*(2*u+1));for(let e=_;e<v;e++){let t=0,n=0,o=new Float32Array(2*u+1);for(let s=Math.round(c*.04);s<Math.round(c*.96);s++){let d=Math.min(a-1,Math.round((e+.5)/l*a)),f=Math.min(i-1,Math.round((s+.5)/c*i));if(!(r&&(r[d*i+f]||r[Math.max(0,d-2)*i+f]||r[Math.min(a-1,d+2)*i+f]))){t++,n+=h[(e+1)*c+s]-h[(e-1)*c+s];for(let t=-u;t<=u;t++){let n=e+u+t;o[t+u]+=g[(n+1)*c+s]-g[(n-1)*c+s]}}}if(t){y[e-_]=n/t;for(let n=0;n<=2*u;n++)b[(e-_)*(2*u+1)+n]=o[n]/t}}let x=e=>{let t=v-_,n=0,r=0;for(let i=0;i<t;i++)n+=y[i],r+=b[i*(2*u+1)+e+u];n/=t,r/=t;let i=0,a=0,o=0;for(let s=0;s<t;s++){let t=y[s]-n,c=b[s*(2*u+1)+e+u]-r;i+=t*c,a+=t*t,o+=c*c}return a>0&&o>0?i/Math.sqrt(a*o):0},S=x(0),C=S,w=0;for(let e=-u;e<=u;e++){let t=x(e);t>C&&(C=t,w=e)}if(!(C>.35&&C>S+.08))return t;let T=w/l*p;return[t[0],t[1]+T,t[2],t[3]+T]}var wt=Math.PI/180;function Tt(e,t){let n=`${`./`.endsWith(`/`)?`./`:`.//`}art/${e}/${t}`;return typeof document<`u`?new URL(n,document.baseURI).href:n}function Et(e){let t=new Image;return t.decoding=`async`,t.src=e,t.decode().then(()=>t)}function Dt(e,t=8){let n=e instanceof HTMLCanvasElement?new b(e):new c(e);return n.colorSpace=v,n.wrapS=n.wrapT=S,n.minFilter=l,n.magFilter=h,n.generateMipmaps=!0,n.anisotropy=t,n.needsUpdate=!0,n}function Ot(e){return new A().setRGB(e[0]/255,e[1]/255,e[2]/255,v)}function kt(e){let t=document.createElement(`canvas`);t.width=48,t.height=32;let n=t.getContext(`2d`,{willReadFrequently:!0});return n?(n.drawImage(e,0,0,48,32),Ot(Ye(n.getImageData(0,0,48,32).data,48,0,21,48,32))):new A(.5,.5,.5)}function At(e,t,n){let r=Math.min(1,192/Math.max(e.naturalWidth,e.naturalHeight)),i=Math.max(1,Math.round(e.naturalWidth*r)),a=Math.max(1,Math.round(e.naturalHeight*r)),o=document.createElement(`canvas`);o.width=i,o.height=a;let s=o.getContext(`2d`,{willReadFrequently:!0});if(!s)return;s.drawImage(e,0,0,i,a);let c=s.getImageData(0,0,i,a).data;s.drawImage(t,0,0,i,a);let l=s.getImageData(0,0,i,a).data,u=new Uint8Array(i*a);for(let e of n){u.fill(0),Re(u,i,a,e.outline,1);let t=[0,0,0,0,0,0,0,0];for(let e=0;e<u.length;e++){if(!u[e])continue;let n=(Math.abs(c[e*4]-l[e*4])+Math.abs(c[e*4+1]-l[e*4+1])+Math.abs(c[e*4+2]-l[e*4+2])>36?4:0)+.05;t[0]+=c[e*4]*n,t[1]+=c[e*4+1]*n,t[2]+=c[e*4+2]*n,t[3]+=n}t[3]>0&&e.own.value.copy(Ot([t[0]/t[3],t[1]/t[3],t[2]/t[3]]))}}var jt=(e,t,n)=>{let r=Math.min(1,Math.max(0,(n-e)/(t-e)));return r*r*(3-2*r)};function Mt(e){return t=>Nt(t,e)}async function Nt(n,r){let i=r.kind===`interior`,c=gt(r.id),[l,f,...h]=await Promise.all([Et(Tt(r.id,`original.jpg`)),c?Et(Tt(r.id,`surround.webp`)).catch(()=>null):Promise.resolve(null),...[`left`,`right`,`back`].map(e=>Et(Tt(r.id,`${e}.webp`)).catch(()=>null))]),g=l.naturalWidth,v=l.naturalHeight,y=g/v,b=(e,t)=>{let n=r.height?r.height(e,t):0;return Number.isFinite(n)?n:0},S=b(0,0),T=S+r.eye,E=new Ie(T,r.fov,r.pitch,y),D=Math.max(.5,r.range),O=Math.min(1,Math.max(0,r.horizon)),k=i?Math.max(4,r.backWall??r.depth):Math.min(1800,Math.max(D*2+20,r.depth)),j=e=>Math.max(-1.4,Math.min(1.4,E.rowElevation(O,e))),M=k*.7;if(!i){let e=k;for(let t of[-E.halfH,0,E.halfH]){let n=j(t);for(let r=D;r<k;r+=Math.max(.5,r*.02)){let i=r*Math.sin(t),a=-r*Math.cos(t);if(Math.atan2(b(i,a)-T,r)>=n){e=Math.min(e,r);break}}}M=Math.min(k*.9,Math.max(D*1.15+2,Math.min(.75*e,k*.7)))}let N=(e,t)=>{let n=b(e,t);if(i)return n;let r=Math.hypot(e,t);if(r<=M)return n;let a=jt(M,k,Math.min(r,k)),o=Math.atan2(n-T,r),s=Math.max(-1.45,Math.min(1.45,o+(j(Math.atan2(e,-t))-o)*a));return T+r*Math.tan(s)},P=null;if(i){let e=k,t=e*E.tanH/Math.max(.2,E.cosP),n=Math.max(1.2,r.roomHalfWidth??t),i=Math.max(1.2,Math.min(D,e*.6)),a=E.pixel(.5,0,e).y;P={halfWidth:n,back:e,front:i,floorY:S,ceiling:S+(r.ceiling??Math.min(9,Math.max(2.6,a-S)))}}let F=Dt(l,8),I=te(),L={grain:{value:I},painter:ee(E),original:{value:F},idMap:{value:null},plate:{value:null}},R=new pe(L),z=new Ne(D,r.bounded);P&&(z.room=[-P.halfWidth,-P.back,P.halfWidth,P.front]);let B=new u;B.name=`atelier:${r.id}`,n.add(B);let V={},H=[],ie=[],ae=[F,I],U=Math.max(4,Math.round(.006*Math.max(g,v))),W=(e,t)=>{let n=E.ray(e,t).normalize(),r=E.eye,i=e=>new m(r.x+n.x*e,r.y+n.y*e,r.z+n.z*e),a=e=>{let t=i(e);return t.y<=N(t.x,t.z)},o=Math.hypot(n.x,n.z),s=P?Math.min(n.z<0?P.back/-n.z:1/0,n.z>0?P.front/n.z:1/0,n.x===0?1/0:P.halfWidth/Math.abs(n.x)):k/Math.max(1e-6,o),c=0,l=.02;for(;l<=s;){if(a(l)){let e=c,t=l;for(let n=0;n<28;n++){let n=(e+t)/2;a(n)?t=n:e=n}let n=i(t);return n.y=N(n.x,n.z),n}if(c=l,l=Math.min(s+1e-9,l+Math.max(.02,l*.02)),c>=s)break}let u=i(Math.min(s,1e6));if(!P){let e=Math.atan2(n.x,-n.z);u.set(k*Math.sin(e),0,-k*Math.cos(e))}return u.y=N(u.x,u.z),u},oe={scene:B,material:e=>R.material(e),pixel:(e,t,n)=>E.pixel(e,t,n),fromGround:W,mark(e,t,n){let r=new w;r.name=`landmark:${e}`,t.updateWorldMatrix(!0,!1),r.position.copy(t.worldToLocal(n.clone())),t.add(r),V[e]=r},group(e){let t=new u;return t.name=e,B.add(t),t},box:(e,t,n,r,i)=>R.box(e,t,n,r,i??B),ellipsoid:(e,t,n,r,i)=>R.ellipsoid(e,t,n,r,i??B),limb:(e,t,n,r,i,a,o)=>R.limb(e,t,n,r,i,a,o??B),block:(e,t,n)=>z.block(e,t,n),rectBlock:(e,t,n,r)=>z.rectBlock(e,t,n,r),relief(e){let t=e.shape??`rounded`,n=e.relief??{rounded:.4,hard:.08,cloth:.35,foliage:.45}[t],r=new u;r.name=e.name,B.add(r);let i=e.outline.map(([e,t])=>[e,t]);H.push({outline:i,pad:U});let a=Xe(E,{outline:i,depth:Math.max(.05,e.depth),thickness:Math.max(.005,e.thickness),shape:t,front:n});if(!a)return console.warn(`atelier: relief "${e.name}" has a degenerate outline`),r;let o={value:0},s={value:new A(e.color)};ie.push({depth:e.depth,rank:o,outline:i,own:s});let c=new _(a,ne(L,new A(e.color),o,s));if(c.name=`${e.name}:volume`,c.castShadow=!0,c.receiveShadow=!0,r.add(c),e.base!==!1){let e=a.getAttribute(`position`),t=[];for(let n=0;n<e.count;n++){let r=e.getX(n),i=e.getZ(n);e.getY(n)<N(r,i)+1.7&&t.push([r,i])}t.length&&z.hullBlock(ot(t))}return r},path(e,t,n,r){Ft(B,R,e,t,n,r,N)},tree(e,t,n,r,i,a=`broadleaf`){let o=J(R,e,t,n,N(t,n),r,i,a);return B.add(o),z.block(t,n,o.userData.trunkRadius??.2),o},erase(e,t){H.push({outline:e.map(([e,t])=>[e,t]),pad:t??U})},ground:N,size:{width:g,height:v,aspect:y},eye:E.eye.clone(),project:e=>E.project(e),original:F},le=n.background,G=n.fog,ue=()=>{n.remove(B),n.background=le,n.fog=G;let e=new Set,t=new Set;B.traverse(n=>{let r=n;if(r.geometry&&e.add(r.geometry),r.material)for(let e of Array.isArray(r.material)?r.material:[r.material])t.add(e);let i=n;i.isDirectionalLight&&i.shadow.dispose()});for(let t of e)t.dispose();for(let e of t)e.dispose();for(let e of ae)e.dispose();R.dispose()};try{await r.build(oe);let u=document.createElement(`canvas`);u.width=g,u.height=v;let _=u.getContext(`2d`,{willReadFrequently:!0});if(!_)throw Error(`atelier: 2D canvas unavailable`);_.drawImage(l,0,0);let y=_.getImageData(0,0,g,v),b=null;if(H.length){b=new Uint8Array(g*v);let e=new Map;for(let t of H)e.set(t.pad,[...e.get(t.pad)??[],t.outline]);for(let[t,n]of e){let e=new Uint8Array(g*v);for(let t of n)Re(e,g,v,t,1);ze(e,g,v,t);for(let t=0;t<e.length;t++)e[t]&&(b[t]=1)}}let w=f&&c?Ct(f,c,l,b,g,v,O):null;if(b){let e=f&&w?vt(f,w,g,v):null;Be(y.data,g,v,b,O*v,e),_.putImageData(y,0,0)}let T=Dt(u,8);ae.push(T),L.plate.value=T,ie.length&&At(l,u,ie);let M=null;if(f&&w){let e=St(f,w,u);e&&(M=Dt(e,4),ae.push(M))}f=null;let F=ie.slice().sort((e,t)=>e.depth-t.depth);F.forEach((e,t)=>e.rank.value=Math.min(255,t+1));let I=Math.min(1,512/Math.max(g,v)),R=Math.max(1,Math.round(g*I)),ee=Math.max(1,Math.round(v*I)),te=new Uint8Array(R*ee);for(let e=F.length-1;e>=0;e--)Re(te,R,ee,F[e].outline,F[e].rank.value,!0);let z=new d(te,R,ee,x,t);z.unpackAlignment=1,z.magFilter=C,z.minFilter=C,z.colorSpace=``,z.needsUpdate=!0,L.idMap.value=z,ae.push(z);let V=Math.round(O*v),ne=Ot(Ye(y.data,g,0,Math.min(v-1,V),g,v,3)),U=h.map(e=>e?Dt(e,4):null);for(let e of U)e&&ae.push(e);let le=h.map(e=>e?kt(e):ne.clone()),G=r.sky.map(e=>new A(e)),ue=new A(r.floor[0]),de=new A(r.floor[1]),fe={...L.painter,uPlate:{value:T},uIdMap:L.idMap,uSideL:{value:U[0]??T},uSideR:{value:U[1]??T},uSideB:{value:U[2]??T},uHasSide:{value:new m(+!!U[0],+!!U[1],+!!U[2])},uHalfH:{value:E.halfH},uPitchRad:{value:r.pitch*wt},uSideHz:{value:i?O:re(h,O)},uHorizon:{value:O},uHorizonElev:{value:j(0)},uSkyZ:{value:G[0]},uSkyH:{value:G[1]},uSkyL:{value:G[2]},uFloorA:{value:ue},uFloorS:{value:de},uGroundF:{value:ne},uGroundL:{value:le[0]},uGroundR:{value:le[1]},uGroundB:{value:le[2]},uKind:{value:r.kind===`outdoor`?0:r.kind===`canopy`?1:2},...Pt(y.data,b,g,v,O,E,W),uRimR:{value:k},uSur:{value:M??T},uSurOn:{value:+!!M},uSurRect:{value:new p(...w??[0,0,1,1])},uEnvOn:{value:r.continuity&&r.kind===`outdoor`?1:0},uEnvCloud:{value:new A(r.continuity?.cloud??`#ffffff`)},uEnvShade:{value:new A(r.continuity?.shade??`#ffffff`)},uEnvClear:{value:new o(...r.continuity?.clearRange??[0,0])}},pe=Math.min(70,D+14),K=P?ce(P,N,fe):se(E,k,N,fe,pe);B.add(K.group);let me=new e(G[1].clone().lerp(new A(1,1,1),.35),ue.clone(),i?2.1:1.8);me.name=`atelier:fill`,B.add(me);let q=new m(...r.cast??[.45,.8,.35]);q.lengthSq()<1e-9&&q.set(.45,.8,.35),q.normalize();let J=new a(new A(1,.97,.9).lerp(G[1],.15),i?1.5:2.1);J.name=`atelier:key`;let Y=P?Math.max(P.halfWidth,P.back,P.front)+1:pe,he=new m(0,S,P?(P.front-P.back)/2:-Math.min(D,Y)*.25);J.position.copy(he).addScaledVector(q,Y*2.5),J.target.position.copy(he),J.castShadow=!0;let ge=typeof matchMedia==`function`&&matchMedia(`(pointer: coarse)`).matches;J.shadow.mapSize.setScalar(ge?1024:2048);let X=J.shadow.camera;X.left=-Y,X.right=Y,X.top=Y,X.bottom=-Y,X.near=.5,X.far=Y*5,J.shadow.bias=-4e-4,J.shadow.normalBias=.03,B.add(J,J.target),n.background=G[1].clone(),n.fog=i?null:new s(G[1].clone(),Math.max(40,D*2.5),Math.max(220,k*2.2)),B.updateMatrixWorld(!0)}catch(e){throw ue(),e}return{start:{position:[0,T,0],yaw:0,pitch:r.pitch,fov:r.fov,aspect:y},canStand:(e,t)=>z.canStand(e,t),groundY:(e,t)=>b(e,t),landmarks:V,dispose:ue}}function Pt(e,t,n,r,i,a,s){let c=Math.min(.94,i+.3*(1-i)),l=Math.max(.04,Math.min(.22,.975-c)),u=.3,d={u0:.04,v0:Math.max(c,.975-l),score:1/0,std:.1},f=Math.max(2,Math.round(Math.max(n,r)/300));for(let i=c;i+l<=.976;i+=Math.max(.02,l/3))for(let a=.03;a+u<=.971;a+=.05){let o=Math.round(a*n),s=Math.round((a+u)*n),c=Math.round(i*r),p=Math.min(r,Math.round((i+l)*r)),m=0,h=0,g=0,_=0,v=0;for(let r=c;r<p;r+=f)for(let i=o;i<s;i+=f){let a=r*n+i;m++,t&&t[a]&&h++;let o=a*4,c=(.3*e[o]+.59*e[o+1]+.11*e[o+2])/255;if(g+=c,_+=c*c,i+f<s){let t=o+f*4;v+=Math.abs(c-(.3*e[t]+.59*e[t+1]+.11*e[t+2])/255)}}if(!m)continue;let y=g/m,b=Math.sqrt(Math.max(0,_/m-y*y)),x=h/m*4+b*2+v/m*.5+(.976-(i+l))*.3;x<d.score&&(d={u0:a,v0:i,score:x,std:b})}let m=d.u0,h=d.u0+u,g=d.v0,_=Math.min(.976,d.v0+l),v=s((m+h)/2,(g+_)/2),y=Math.max(.5,Math.hypot(v.x-a.eye.x,v.z-a.eye.z)),b=Math.max(1.5,Math.min(40,2*a.tanH*y*(h-m))),x=Math.max(.5,b*((_-g)*r/((h-m)*n))),S=Ot(Ye(e,n,Math.round(m*n),Math.round(g*r),Math.round(h*n),Math.round(_*r),2));return{uSwatch:{value:new p(m,g,h,_)},uSwatchPeriod:{value:new o(b,x)},uSwatchMean:{value:S},uSwatchAmp:{value:Math.max(.25,Math.min(1,.09/Math.max(.001,d.std)))}}}function Ft(e,t,n,r,i,a,o){if(r.length<2)return;let s=new N(r.map(([e,t])=>new m(e,0,t)),!1,`centripetal`),c=s.getLength(),l=Math.max(2,Math.ceil(c/.3)),u=[-1,-.6,0,.6,1],d=[0,1,1,1,0],f=[],p=[],h=[],g=new m,v=new m;for(let e=0;e<=l;e++){let t=e/l;s.getPointAt(t,g),s.getTangentAt(t,v);let n=-v.z,r=v.x,a=Math.hypot(n,r)||1;for(let e=0;e<u.length;e++){let s=1+.12*Math.sin(t*c*1.7+e*2.1),l=u[e]*i*.5*s/a,m=g.x+n*l,h=g.z+r*l;f.push(m,o(m,h)+.025,h);let _=.9+.1*Math.sin(m*3.1+h*2.3);p.push(_,_,_,d[e])}}let y=u.length;for(let e=0;e<l;e++)for(let t=0;t+1<y;t++){let n=e*y+t,r=n+y;h.push(n,n+1,r,n+1,r+1,r)}let b=new k;b.setAttribute(`position`,new E(f,3)),b.setAttribute(`color`,new E(p,4)),b.setIndex(h),b.computeVertexNormals(),b.computeBoundingSphere();let x=t.material(a);x.vertexColors=!0,x.transparent=!0,x.depthWrite=!1,x.polygonOffset=!0,x.polygonOffsetFactor=-2,x.polygonOffsetUnits=-2;let S=new _(b,x);S.name=n,S.receiveShadow=!0,S.renderOrder=1,e.add(S)}export{tt as a,Be as c,ue as d,at as i,be as l,Mt as n,ze as o,ot as r,Re as s,Tt as t,le as u};