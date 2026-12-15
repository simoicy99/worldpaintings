import{$r as e,A as t,E as n,Hn as r,Lt as i,O as a,Qt as o,Rn as s,U as c,Wi as l,Wr as u,ar as d,ct as f,ft as p,j as m,mr as h,no as g,pa as _,qt as v,ro as y,ta as b}from"./three.core-DYovrwfO.js";var x=`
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
`,S=`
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
`;function C(e){return{uEye:{value:e.eye.clone()},uPitch:{value:new g(e.cosP,e.sinP)},uTan:{value:new g(e.tanH,e.tanV)}}}function w(t=128){let n=new Uint8Array(t*t*4),i=0x9e3779b9,a=()=>(i^=i<<13,i^=i>>>17,i^=i<<5,(i>>>0)%1e4/1e4),o=new Float32Array(t*t);for(let e=0;e<o.length;e++)o[e]=a();let c=new Float32Array(t*t);for(let e=0;e<t;e++)for(let n=0;n<t;n++){let r=0;for(let i=-4;i<=4;i++)r+=o[e*t+(n+i+t)%t];c[e*t+n]=r/9}for(let e=0;e<t;e++)for(let r=0;r<t;r++){let i=c[(e-1+t)%t*t+r]*.25+c[e*t+r]*.5+c[(e+1)%t*t+r]*.25,o=Math.max(0,Math.min(255,Math.round(128+(i-.5)*3.2*255))),s=(e*t+r)*4;n[s]=o,n[s+1]=Math.round(a()*255),n[s+2]=o,n[s+3]=255}let u=new p(n,t,t,e);return u.wrapS=u.wrapT=l,u.magFilter=s,u.minFilter=r,u.generateMipmaps=!0,u.colorSpace=``,u.needsUpdate=!0,u}var T=`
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
`;function E(e){e.vertexShader=e.vertexShader.replace(`#include <common>`,`#include <common>
varying vec3 vAtW;
varying vec3 vAtN;`).replace(`#include <begin_vertex>`,`#include <begin_vertex>
      {
        vec4 atw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          atw = instanceMatrix * atw;
        #endif
        vAtW = (modelMatrix * atw).xyz;
        vAtN = mat3(modelMatrix) * objectNormal;
      }`)}function D(e,t,n=.32,r=1.7){let i=new h({roughness:.92,metalness:0,...t});return i.onBeforeCompile=t=>{t.uniforms.uGrain=e.grain,t.uniforms.uGrainAmp={value:n},t.uniforms.uGrainScale={value:r},E(t),t.fragmentShader=t.fragmentShader.replace(`#include <common>`,`#include <common>
`+T).replace(`#include <color_fragment>`,`#include <color_fragment>
diffuseColor.rgb *= atGrain();`)},i.customProgramCacheKey=()=>`atelier-kit`,i}var ee=`
uniform vec3 uBins[16];
uniform float uCloth;
varying float vBand;`,te=`
        float atBt = clamp(vBand, 0.0, 1.0) * 15.0;
        int atBi = int(min(floor(atBt), 14.0));
        vec3 atCl = mix(uBins[atBi], uBins[atBi + 1], atBt - float(atBi));
        float atVar = atFbm(vAtW * vec3(2.2, 0.9, 2.2) + 3.0) - 0.5;
        float atFold = smoothstep(0.6, 0.82, atNoise(vAtW * vec3(7.0, 2.2, 7.0) + 5.0));
        atCl *= 1.0 + 0.12 * atVar - 0.08 * atFold;
        atSide = mix(atSide, atCl * atGrain(), uCloth * atOff * 0.9);`;function O(e,t,n,r={value:t.clone()},i){let a=new h({color:t,roughness:.9,metalness:0});return a.onBeforeCompile=t=>{t.uniforms.uGrain=e.grain,t.uniforms.uGrainAmp={value:.36},t.uniforms.uGrainScale={value:1.7},t.uniforms.uOrig=e.original,t.uniforms.uIdMap=e.idMap,t.uniforms.uBg=e.plate,t.uniforms.uRank=n,t.uniforms.uOwn=r,i&&(t.uniforms.uBins=i.bins,t.uniforms.uCloth=i.on),Object.assign(t.uniforms,e.painter),E(t),t.vertexShader=t.vertexShader.replace(`#include <common>`,`#include <common>\nattribute float aPaint;\nvarying float vAtPaint;${i?`
attribute float aBand;
varying float vBand;`:``}`).replace(`#include <begin_vertex>`,`#include <begin_vertex>\nvAtPaint = aPaint;${i?` vBand = aBand;`:``}`),t.fragmentShader=t.fragmentShader.replace(`#include <common>`,`#include <common>
        ${T}
        ${S}
        ${i?x+ee:``}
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
        vec3 atSide = mix(diffuseColor.rgb, uOwn, 0.6) * atGrain();${i?te:``}
        diffuseColor.rgb = mix(atSide, atPaint, atFront);`).replace(`#include <opaque_fragment>`,`float atLit = clamp(dot(outgoingLight, vec3(0.333)) / max(1e-3, dot(atPaint, vec3(0.333))), 0.35, 1.3);
        outgoingLight = mix(outgoingLight, atPaint * mix(1.0, atLit, 0.25), atFront * 0.9);
        #include <opaque_fragment>`)},a.customProgramCacheKey=()=>i?`atelier-relief-cloth`:`atelier-relief`,a.fog=!1,a}function k(e,t,n){let r={ATELIER_ROLE:t};return n&&(r.ATELIER_LANDSCAPE=1),new b({uniforms:{...e},vertexShader:ie,fragmentShader:n?A.replace(ne,()=>n):A,side:2,fog:!1,lights:!1,defines:r})}var ne=`// @landscape-hook`;function re(e,t){let n=e.filter(e=>!!e);if(!n.length||typeof document>`u`)return t;let r=document.createElement(`canvas`);r.width=64,r.height=128;let i=r.getContext(`2d`,{willReadFrequently:!0});if(!i)return t;let a=new Float32Array(128);for(let e of n){i.clearRect(0,0,64,128),i.drawImage(e,0,0,64,128);let t=i.getImageData(0,0,64,128).data,n=new Float32Array(384);for(let e=0;e<128;e++)for(let r=0;r<64;r++){let i=(e*64+r)*4;n[e*3]+=t[i]/255/64,n[e*3+1]+=t[i+1]/255/64,n[e*3+2]+=t[i+2]/255/64}for(let e=5;e<123;e++){let t=0;for(let r=0;r<3;r++){let i=0,a=0;for(let t=1;t<=5;t++)i+=n[(e-t)*3+r];for(let t=0;t<5;t++)a+=n[(e+t)*3+r];t+=((i-a)/5)**2}a[e]+=Math.sqrt(t)}}let o=32;for(let e=32;e<102;e++)a[e]>a[o]&&(o=e);let s=a[o];if(!(s>0))return t;let c=o;for(let e=o+1;e<=Math.min(101,o+15);e++)a[e]>=.6*s&&a[e]>=a[e-1]&&a[e]>=a[e+1]&&(c=e);return Math.min(.8,Math.max(.2,c/128))}var ie=`
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`,A=`
${x}
${S}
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

// ---------------------------------------------------------------------------------------------
// Painted sky (src/atelier/sky.ts, baked by tools/sky/bake_skies.py from the painting's own open
// sky): one surface by direction from the painter's eye, so it is fixed in the world, has no seam,
// sector or corner and a regular zenith. Three layers:
//  - colour: the world's measured horizon, upper-sky and zenith colours by elevation, with authored
//    glows (a sunrise, gas light), calibrated toward the canvas's own sky along its top and side
//    edges so the two meet in colour, relaxing with angular distance from the canvas;
//  - weather: a tile quilted from the painting's (and its studies') genuine sky, laid on a cloud
//    deck so its masses foreshorten into flat banks toward the horizon and pass through the zenith
//    unchanged, at the canvas's own mark scale where the deck meets the canvas;
//  - pigment (divisionist worlds): juxtaposed dots of the sky's measured palette at the measured
//    dot size, constant in angle, drawn on cells of direction space (no pole, no seam).
// Each view (the plate or surround and the three studies) keeps only its land: where the bake keyed
// it as open sky, this one sky stands instead, so no view's own sky, hue or outline shows.
uniform float uSkyOn;
uniform float uStormEdge;  // AtelierSpec.stormEdge: the storm's top dissolves gradually into the painted sky
uniform float uCanopyEdge;  // AtelierSpec.canopyEdge: tall crowns break through the top edge of the views
uniform sampler2D uSkyTile;
uniform sampler2D uSkyKey;     // 2 x 3 cells: [canvas, left], [right, back], [surround, -]
uniform sampler2D uSkyEdge;    // 32 x 3: the canvas's own sky along its top, left and right edges (a: confidence)
uniform vec3 uSkyHz;
uniform vec3 uSkyUp;
uniform vec3 uSkyZen;
uniform vec3 uSkyTileMean;
uniform vec4 uSkyDeck;         // deck height, tile scale, cloud amount, horizon haze
uniform vec2 uSkyRot;
uniform float uSkySigma;       // angular reach of the canvas calibration (radians)
uniform vec4 uSkyDot;          // cell (radians), amount, dot radius (cells), warm share inside a glow
uniform vec4 uSkyPal[6];       // pigment offsets (sRGB units) and cumulative weight
uniform vec3 uSkyWarm;
uniform vec3 uGlowF[4];
uniform vec3 uGlowE[4];
uniform vec4 uGlowW[4];        // half width (az), half height (elev), amount
uniform vec3 uGlowC[4];

// screen derivatives of the eye direction, set once in main()
vec3 gDx;
vec3 gDy;

vec3 skyField(vec3 d, float elev, out float glow) {
  float e = max(elev, 0.0);
  vec3 c = e < 0.5 ? mix(uSkyHz, uSkyUp, pow(e / 0.5, 0.85)) : mix(uSkyUp, uSkyZen, smoothstep(0.0, 1.0, (e - 0.5) / 1.0708));
  glow = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 w = uGlowW[i];
    if (w.z <= 0.0) continue;
    vec3 f = uGlowF[i];
    vec3 ea = uGlowE[i];
    float ax = atan(dot(d, ea), dot(d, f)) / w.x;
    float ay = (asin(clamp(dot(d, cross(ea, f)), -1.0, 1.0))) / w.y;
    float g = exp(-ax * ax - ay * ay) * w.z;
    c = mix(c, uGlowC[i], g);
    glow = max(glow, g);
  }
  return c;
}

// the painter's ray through image point uv (top-left), in world directions
vec3 skyCanvasDir(vec2 uv) {
  vec3 c = vec3((2.0 * uv.x - 1.0) * uTan.x, (1.0 - 2.0 * uv.y) * uTan.y, 1.0);
  return normalize(vec3(c.x, c.y * uPitch.x + c.z * uPitch.y, c.y * uPitch.y - c.z * uPitch.x));
}

// colour ratio that brings the sky to the canvas's own sky where it meets the canvas
vec3 skyCalib(vec3 d) {
  vec3 c = vec3(d.x, d.y * uPitch.x + d.z * uPitch.y, d.y * uPitch.y - d.z * uPitch.x);
  if (c.z < 0.06) return vec3(1.0);
  vec2 uv = atUV(c);
  float ox = max(max(-uv.x, uv.x - 1.0), 0.0);
  float oy = max(-uv.y, 0.0);
  float dist = length(vec2(ox * 2.0 * uTan.x, oy * 2.0 * uTan.y));
  if (dist > 3.0 * uSkySigma) return vec3(1.0);
  vec2 uc = clamp(uv, 0.0, 1.0);
  float st = uv.y;
  float ss = min(uv.x, 1.0 - uv.x);
  float wt = smoothstep(-0.04, 0.04, ss - st);
  float side = uv.x < 0.5 ? 1.5 : 2.5;
  vec4 top = texture(uSkyEdge, vec2(uc.x, 0.5 / 3.0));
  vec4 sd = texture(uSkyEdge, vec2(uc.y, side / 3.0));
  vec4 e = mix(sd, top, wt);
  float w = e.a * exp(-(dist * dist) / (uSkySigma * uSkySigma));
  if (w <= 0.002) return vec3(1.0);
  vec2 ue = mix(vec2(uv.x < 0.5 ? 0.08 : 0.92, uc.y), vec2(uc.x, 0.09), wt);
  vec3 de = skyCanvasDir(ue);
  float g;
  vec3 fe = skyField(de, asin(clamp(de.y, -1.0, 1.0)), g);
  return mix(vec3(1.0), clamp(e.rgb / max(fe, vec3(1e-4)), vec3(0.3), vec3(3.0)), w);
}

// the quilted sky tile on a cloud deck overhead, as a colour ratio about its mean
vec3 skyCloud(vec3 d, float elev) {
  float y = max(d.y, 0.0) + uSkyDeck.x;
  vec2 p = d.xz / y;
  float up = d.y > 0.0 ? 1.0 : 0.0;
  vec2 jx = (gDx.xz - p * gDx.y * up) / y;
  vec2 jy = (gDy.xz - p * gDy.y * up) / y;
  mat2 R = mat2(uSkyRot.x, uSkyRot.y, -uSkyRot.y, uSkyRot.x);
  float K = uSkyDeck.y;
  vec3 t = textureGrad(uSkyTile, R * p * K, R * jx * K, R * jy * K).rgb;
  vec3 r = t / max(uSkyTileMean, vec3(1e-4));
  float a = uSkyDeck.z * smoothstep(-0.004, 0.03 + 0.22 * uSkyDeck.w, elev);
  return mix(vec3(1.0), r, a);
}

// divisionist pigment: the topmost of the dots that can reach this direction (8 cells of a jittered
// grid in direction space), its colour an offset from the sky's measured palette, gas-lit warm dots
// more frequent inside a glow; the optical mean stays the sky colour beneath
vec3 skyDots(vec3 d, vec3 base, float glow) {
  float cell = uSkyDot.x;
  float fade = 1.0 - smoothstep(0.55, 1.2, gPix / cell);
  if (fade <= 0.0 || uSkyDot.y <= 0.0) return base;
  vec3 q = d / cell;
  vec3 i0 = floor(q - 0.5);
  float bz = -1.0;
  float cov = 0.0;
  float pick = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 cc = i0 + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
    float h1 = atHash(cc);
    float h2 = atHash(cc + 19.19);
    float h3 = atHash(cc + 47.3);
    float h4 = atHash(cc + 83.7);
    vec3 ctr = cc + 0.5 + (vec3(h1, h2, h3) - 0.5) * 0.5;
    vec3 v = q - ctr;
    v -= d * dot(v, d);
    float rad = uSkyDot.z * (0.78 + 0.44 * h4);
    float r = length(v) / rad;
    float aa = gPix / (cell * rad);
    float cv = 1.0 - smoothstep(1.0 - 0.12 - aa, 1.0 + aa, r);
    float z = fract(h1 * 13.7 + h4 * 3.1);
    if (cv > 0.02 && z > bz) {
      bz = z;
      cov = cv;
      pick = fract(h2 * 7.31 + h3 * 2.17);
    }
  }
  vec3 off = uSkyPal[5].rgb;
  for (int i = 5; i >= 0; i--) if (pick <= uSkyPal[i].w) off = uSkyPal[i].rgb;
  if (fract(pick * 5.3 + 0.21) < glow * uSkyDot.w) off = uSkyWarm;
  vec3 s = pow(max(base, vec3(0.0)), vec3(1.0 / 2.2)) + off * uSkyDot.y * cov * fade;
  return pow(max(s, vec3(0.0)), vec3(2.2));
}

vec3 paintedSky(vec3 d, float elev) {
  float glow;
  vec3 c = skyField(d, elev, glow);
  c *= skyCalib(d);
  c *= skyCloud(d, elev);
  return skyDots(d, c, glow);
}

// open sky of view slot (0 canvas, 1 left, 2 right, 3 back, 4 surround) at its image point uv
float skyKey(float slot, vec2 uv) {
  vec2 cellRC = slot < 0.5 ? vec2(0.0, 0.0) : slot < 1.5 ? vec2(0.0, 1.0) : slot < 2.5 ? vec2(1.0, 0.0) : slot < 3.5 ? vec2(1.0, 1.0) : vec2(2.0, 0.0);
  const float e = 0.6 / 128.0;
  vec2 q = clamp(uv, 0.0, 1.0) * (1.0 - 2.0 * e) + e;
  return texture(uSkyKey, vec2((cellRC.y + q.x) / 2.0, 1.0 - (cellRC.x + q.y) / 3.0)).r;
}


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

// Where a canopy breaks through the top edge of a view (image height from the top, top-left origin):
// broad lobes and gaps from d at 6 and 24 cycles, crown scallops at 97 and twig-sized notches at 300.
// Stretched in d.y so the line wanders mostly across the view; continuous in d across the wrap.
float canopyLine(vec3 d) {
  float f = 0.50 * atNoise(vec3(d.x * 6.0, d.y * 1.2, d.z * 6.0) + 0.5)
    + 0.32 * atNoise(vec3(d.x * 24.0, d.y * 3.0, d.z * 24.0) + 2.5)
    + 0.18 * atNoise(vec3(d.x * 97.0, d.y * 9.0, d.z * 97.0) + 4.5)
    + 0.04 * atNoise(vec3(d.x * 300.0, d.y * 20.0, d.z * 300.0) + 6.5);
  return mix(-0.14, 0.19, clamp(f, 0.0, 1.0));
}

// One directional study (or the cleaned plate) seen at its own heading. Outdoors only its
// distance band is used: sky above, the horizon and a bounded strip below it; the band is
// clamped below that strip so the study's near ground, rocks or figures never come in (that
// region belongs to the terrain's world-space paint and the authored objects on it).
vec3 viewPaint(sampler2D tex, vec3 d, float elev, float heading, float pitch, vec2 tn, float hz, float crop, bool study, vec3 sky, float slot) {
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
  if (uSkyOn > 0.5) {
    // painted sky: the view contributes only its land; its open sky (as keyed by the bake), the
    // rows over its top edge and anything behind its camera (no projective mirror) are the one sky
    if (p.z < 0.05) return sky;
    float jt = (atFbm(d * vec3(23.0, 9.0, 23.0) + 4.2) - 0.5) * 0.022;
    if (uCanopyEdge > 0.5 && (study || abs(slot - 4.0) < 0.5) && v < 0.26) {
      // opt-in canopy: above the top edge the crown's last rows are continued by folding the source
      // back down (row top + (top - v) * 1.1, never a repeated top row) with a sideways curl; the
      // source moves only above the top, so the view's centre is untouched. Open sky, as keyed by the
      // bake, shows between leaf tips, and holes in the leaf mass gather within .025 of the edge.
      if (v < -0.16) return sky;
      float past = clamp((top - v) / 0.06, 0.0, 1.0);
      float wu = (atFbm(d * vec3(60.0, 20.0, 60.0) + 2.0) - 0.5) * 0.075 * past;
      float wv = ((atNoise(d * vec3(45.0, 15.0, 45.0) + 6.0) - 0.5) * 0.02
        + (atNoise(d * vec3(160.0, 50.0, 160.0) + 1.3) - 0.5) * 0.02) * past;
      float srcV = v < top ? top + (top - v) * 1.1 + wv : v;
      vec2 cuv = vec2(clamp(u + wu, 0.003, 0.997), clamp(srcV, top, 1.0 - top));
      float cl = canopyLine(d) + (atFbm(d * vec3(45.0, 15.0, 45.0) + 6.0) - 0.5) * 0.012
        + (atNoise(d * vec3(260.0, 80.0, 260.0) + 3.7) - 0.5) * 0.012;
      float fe = mix(0.012, 0.02, atNoise(d * 150.0 + 8.0));
      float hole = smoothstep(0.62, 0.82, atNoise(d * vec3(180.0, 60.0, 180.0) + 9.0))
        * (1.0 - smoothstep(0.0, 0.025, abs(v - cl)));
      float crown = smoothstep(cl - fe, cl + fe, v) * (1.0 - hole);
      vec3 cK = textureLod(tex, atTex(cuv), lod).rgb;
      float openK = skyKey(slot, cuv);
      return mix(cK, sky, max(openK, 1.0 - crown));
    }
    float topOpen = 1.0 - smoothstep(top, top + (study ? 0.05 : 0.03), v + jt);
    if (topOpen >= 1.0) return sky;
    float lowS = min(hz + crop, 1.0 - top);
    float vbS = min(v, lowS);
    vec3 cS = textureLod(tex, atTex(vec2(u, vbS)), lod + 2.0 * smoothstep(lowS - 0.02, lowS + 0.1, v)).rgb;
    float open = skyKey(slot, vec2(u, max(vbS, top)));
    return mix(cS, sky, max(open, topOpen));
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
    if (uHasSide.z > 0.5) return viewPaint(uSideB, d, elev, 3.14159265359, studyPitch, tn, uSideHz, CROP_LOW, true, sky, 3.0);
  } else if (i > 0.5) {
    if (uHasSide.y > 0.5) return viewPaint(uSideR, d, elev, 1.57079632679, studyPitch, tn, uSideHz, CROP_LOW, true, sky, 2.0);
  } else if (i < -0.5) {
    if (uHasSide.x > 0.5) return viewPaint(uSideL, d, elev, -1.57079632679, studyPitch, tn, uSideHz, CROP_LOW, true, sky, 1.0);
  } else {
    if (uSurOn > 0.5) {
      // the registered surround is the front view, the canvas centred in it (same eye, same pitch)
      vec2 sz = uSurRect.zw - uSurRect.xy;
      vec2 open = vec2(0.0);
      if (uEnvOn > 0.5) d = envSink(d, elev, atan(uTan.x / sz.x), open);
      if (open.x >= 1.0) return sky;
      return envLand(viewPaint(uSur, d, elev, 0.0, uPitchRad, uTan / sz, uSurRect.y + uHorizon * sz.y, CROP_LOW * sz.y, false, sky, 4.0), sky, open);
    }
    vec2 open = vec2(0.0);
    if (uEnvOn > 0.5) d = envSink(d, elev, uHalfH, open);
    if (open.x >= 1.0) return sky;
    return envLand(viewPaint(uPlate, d, elev, 0.0, uPitchRad, uTan, uHorizon, CROP_LOW, false, sky, 0.0), sky, open);
  }
  // no study for this direction: the sky over the far ground colour
  return mix(sky, lowFar(), smoothstep(uHorizonElev + 0.02, uHorizonElev - 0.06, elev));
}

// Far field outside the frame: the original and its three directional studies, each drawn at
// its own heading with its own perspective (registered on the shared horizon), each continued
// a little past its edges by mirroring, and handed over halfway across the gap between two
// views with a brush-scale dissolve, so turning through a corner never crosses a hard seam.
vec3 farOut(vec3 d, float elev, float az) {
  vec3 sky = uSkyOn > 0.5 ? paintedSky(d, elev) : uEnvOn > 0.5 ? envSky(d, elev) : skyGrad(d, elev);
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
  if (uEnvOn > 0.5 && uKind < 0.5 && uSkyOn < 0.5) {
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
    vec2 trim = uSurOn > 0.5 ? vec2(0.03, 0.058) : uSkyOn > 0.5 ? vec2(0.012, 0.038) : vec2(0.006, 0.03);
    float w = smoothstep(trim.x, trim.y, e + jt) * step(0.0, e);
    // at the top the far function is the same plate dissolving into its sky continuation: let it lead
    // (painted sky: clear of the sliver of frame many originals carry along their top edge)
    if (uSurOn < 0.5) w *= uSkyOn > 0.5 ? smoothstep(0.014, 0.06, uv.y + jt) : smoothstep(0.0, 0.045, uv.y + jt);
    // the storm (Oxbow, uStormEdge): a gradual dissolve over the top 1%..23% of the view, its edge
    // cloud-shaped and streaked by horizontal wind, so the dark rain runs into the sky without a rule
    if (uStormEdge > 0.5) {
      float cloud = (atFbm(d * vec3(7.0, 11.0, 7.0) + 5.7) - 0.5) * 0.06;
      float wind = (atNoise(d * vec3(2.0, 38.0, 2.0) + 3.3) - 0.5) * 0.012;
      w *= smoothstep(0.01, 0.23, uv.y + cloud + wind);
    }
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

// @landscape-hook
void main() {
  vec3 c = atCam(vW);
  vec3 col;
  vec3 dEye = normalize(vW - uEye);
  gDx = dFdx(dEye);
  gDy = dFdy(dEye);
  gPix = 0.7 * length(fwidth(dEye));
  gWx = dFdx(vW.xz);
  gWy = dFdy(vW.xz);
#ifdef ATELIER_LANDSCAPE
  col = landscape(c, dEye);
#elif ATELIER_ROLE == 0
  col = ground(c);
#else
  vec3 d = normalize(vW - uEye);
  col = farField(d, c, asin(clamp(d.y, -1.0, 1.0)), atan(d.x, -d.z));
#endif
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;function j(e,t=!1){let n=e[0].index!==null,r=new Set(Object.keys(e[0].attributes)),i=new Set(Object.keys(e[0].morphAttributes)),a={},o={},s=e[0].morphTargetsRelative,c=new m;c.morphTargetsRelative=s;let l=0;for(let u=0;u<e.length;++u){let d=e[u],f=0,p=0;if(n!==(d.index!==null))return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. All geometries must have compatible attributes; make sure index attribute exists among all geometries, or in none of them.`),null;for(let e in d.attributes){if(!r.has(e))return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. All geometries must have compatible attributes; make sure "`+e+`" attribute exists among all geometries, or in none of them.`),null;a[e]===void 0&&(a[e]=[]),a[e].push(d.attributes[e]),f++}if(f!==r.size)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. Make sure all geometries have the same number of attributes.`),null;if(s!==d.morphTargetsRelative)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. .morphTargetsRelative must be consistent throughout all geometries.`),null;for(let t in d.morphAttributes){if(!i.has(t))return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`.  .morphAttributes must be consistent throughout all geometries.`),null;if(d.morphAttributes[t].length!==e[0].morphAttributes[t].length)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. All geometries must have the same number of morph targets for the "`+t+`" morph attribute.`),null;o[t]===void 0&&(o[t]=[]),o[t].push(d.morphAttributes[t]),p++}if(p!==i.size)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. Make sure all geometries have the same number of morph attributes.`),null;if(t){let e;if(n)e=d.index.count;else if(d.attributes.position!==void 0)e=d.attributes.position.count;else return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. The geometry must have either an index or a position attribute`),null;c.addGroup(l,e,u),l+=e}}if(n){let t=0,n=[];for(let r=0;r<e.length;++r){let i=e[r].index;for(let e=0;e<i.count;++e)n.push(i.getX(e)+t);t+=e[r].attributes.position.count}c.setIndex(n)}for(let e in a){let t=M(a[e]);if(!t)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the `+e+` attribute.`),null;c.setAttribute(e,t)}for(let e in o){let t=o[e][0].length;if(t!==0){c.morphAttributes=c.morphAttributes||{},c.morphAttributes[e]=[];for(let n=0;n<t;++n){let t=[];for(let r=0;r<o[e].length;++r)t.push(o[e][r][n]);let r=M(t);if(!r)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the `+e+` morphAttribute.`),null;c.morphAttributes[e].push(r)}}}return c}function M(e){let n,r,i,a=-1,o=0;for(let t=0;t<e.length;++t){let s=e[t];if(n===void 0&&(n=s.array.constructor),n!==s.array.constructor)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.array must be of consistent array types across matching attributes.`),null;if(r===void 0&&(r=s.itemSize),r!==s.itemSize)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.itemSize must be consistent across matching attributes.`),null;if(i===void 0&&(i=s.normalized),i!==s.normalized)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.normalized must be consistent across matching attributes.`),null;if(a===-1&&(a=s.gpuType),a!==s.gpuType)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.gpuType must be consistent across matching attributes.`),null;o+=s.count*r}let s=new n(o),c=new t(s,r,i),l=0;for(let t=0;t<e.length;++t){let n=e[t];if(n.isInterleavedBufferAttribute){let e=l/r;for(let t=0,i=n.count;t<i;t++)for(let i=0;i<r;i++){let r=n.getComponent(t,i);c.setComponent(t+e,i,r)}}else s.set(n.array,l);l+=n.count*r}return a!==void 0&&(c.gpuType=a),c}function N(e,t=1e-4){t=Math.max(t,2**-52);let n={},r=e.getIndex(),i=e.getAttribute(`position`),a=r?r.count:i.count,o=0,s=Object.keys(e.attributes),c=[],l=new Map,u=[],d=[`getX`,`getY`,`getZ`,`getW`],f=t*.5,p=10**Math.log10(1/t),m=f*p;for(let t=0;t<a;t++){let i=r?r.getX(t):t,a=``;for(let t=0,n=s.length;t<n;t++){let n=s[t],r=e.getAttribute(n),o=r.itemSize;for(let e=0;e<o;e++)a+=`${Math.trunc(r[d[e]](i)*p+m)},`}a in n?u.push(n[a]):(c.push(i),n[a]=o,u.push(o),o++)}let h=e.clone();for(let t in e.attributes)h.setAttribute(t,P(e.attributes[t],c,l));for(let t in e.morphAttributes)h.morphAttributes[t]=e.morphAttributes[t].map(e=>P(e,c,l));return h.setIndex(u),h}function P(e,t,n=new Map){let r=e.isInterleavedBufferAttribute,i=r?e.data:e,a=r?i.stride:e.itemSize,o=r?n.get(i):void 0;if(o===void 0){let s=new i.array.constructor(t.length*a);for(let e=0;e<t.length;e++)for(let n=0;n<a;n++)s[e*a+n]=i.array[t[e]*a+n];o=r?new i.constructor(s,a,i.meshPerAttribute):new e.constructor(s,e.itemSize,e.normalized,e.meshPerAttribute),o.setUsage(i.usage),r&&n.set(i,o)}let s=r?new e.constructor(o,e.itemSize,e.offset,e.normalized):o;return s.name=e.name,r||(s.gpuType=e.gpuType),s}var F=new y(0,1,0),ae=class{shared;unitBox=new a(1,1,1);unitSphere=new _(1,28,18);mats=new Map;limbGeos=new Map;owned=new Set;constructor(e){this.shared=e,this.owned.add(this.unitBox).add(this.unitSphere)}material(e,t={}){let n=D(this.shared,{color:new c(e),...t});return this.owned.add(n),n}shared_(e,t=``){let n=e+t,r=this.mats.get(n);return r||(r=t===`vc`?D(this.shared,{color:0xffffff,vertexColors:!0},.3):t===`needle`?D(this.shared,{color:0xffffff,vertexColors:!0,roughness:1,side:2},.7,7.5):t===`vc2`?D(this.shared,{color:0xffffff,vertexColors:!0,side:2},.3):D(this.shared,{color:new c(e)}),this.mats.set(n,r),this.owned.add(r)),r}mesh(e,t,n,r){let i=new d(t,this.shared_(n));return i.name=e,i.castShadow=!0,i.receiveShadow=!0,r.add(i),i}box(e,t,n,r,i){let a=this.mesh(e,this.unitBox,r,i);return a.position.set(...t),a.scale.set(Math.max(1e-4,n[0]),Math.max(1e-4,n[1]),Math.max(1e-4,n[2])),a}ellipsoid(e,t,n,r,i){let a=this.mesh(e,this.unitSphere,r,i);return a.position.set(...t),a.scale.set(Math.max(1e-4,n[0]),Math.max(1e-4,n[1]),Math.max(1e-4,n[2])),a}limb(e,t,n,r,i,a,o){let s=new y(...t),c=new y(...n).clone().sub(s),l=Math.max(1e-4,c.length()),u=Math.max(1e-4,r),d=Math.round(Math.max(0,i)/u*20)/20,p=d.toFixed(2),m=this.limbGeos.get(p);m||(m=new f(d,1,1,12,3),m.translate(0,.5,0),this.limbGeos.set(p,m),this.owned.add(m));let h=this.mesh(e,m,a,o);return h.position.copy(s),h.quaternion.setFromUnitVectors(F,c.divideScalar(l)),h.scale.set(u,l,u),h}dispose(){for(let e of this.owned)e.dispose();this.owned.clear(),this.mats.clear(),this.limbGeos.clear()}};function I(e,t,n,r,i,a=7){let o=n.clone().sub(t),s=o.length();if(s<1e-4)return;let c=new f(Math.max(.002,i),Math.max(.003,r),s,a,1,!1);c.translate(0,s/2,0),c.applyQuaternion(new u().setFromUnitVectors(F,o.divideScalar(s))),c.translate(t.x,t.y,t.z),e.push(c)}function L(e){let t=0x6a09e667^e.length;for(let n=0;n<e.length;n++)t=Math.imul(t^e.charCodeAt(n),0xcc9e2d51),t=t<<13|t>>>19;let n=t>>>0;return()=>{n=n+0x6d2b79f5>>>0;let e=n;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296}}var R=new c;function z(e,t,n,r,i,a,o,s){let l=new v;l.name=t,l.position.set(n,i,r);let u=new c(o),d=Math.hypot(n,r),f=d<28?1:Math.max(.16,(28/d)**1.4),p={kit:e,ground:i,rand:L(t+s),wood:[],leaves:[],fronds:[],leaf:u,far:f},m=Math.max(.5,a),h=.03*m+.04;switch(s){case`pine`:le(p,m);break;case`cypress`:h=.022*m+.04,ue(p,m);break;case`bare`:de(p,m);break;case`palm`:h=.018*m+.1,fe(p,m);break;default:se(p,m)}let g=`#`+(s===`bare`?new c(o):B(u)).getHexString();return p.wood.length&&V(l,t+`:wood`,p.wood,e.shared_(g),!1),p.leaves.length&&V(l,t+`:foliage`,p.leaves,e.shared_(``,s===`pine`?`needle`:s===`broadleaf`||s===`cypress`?`vc2`:`vc`),!0),p.fronds.length&&V(l,t+`:fronds`,p.fronds,e.shared_(``,`vc2`),!0),l.userData.trunkRadius=h,l}function B(e){let t={h:0,s:0,l:0};return e.getHSL(t),new c().setHSL(.07+(t.h-.07)*.15,.22,.07+t.l*.25)}function V(e,n,r,i,a){let o=r.map(e=>{let n=e.index?e:N(e);for(let e of Object.keys(n.attributes))e!==`position`&&e!==`normal`&&e!==`uv`&&!(a&&e===`color`)&&n.deleteAttribute(e);return n.getAttribute(`uv`)||n.setAttribute(`uv`,new t(new Float32Array(n.getAttribute(`position`).count*2),2)),n}),s=j(o,!1);for(let e of r)e.dispose();for(let e of o)e.dispose();if(!s)return;s.computeBoundingSphere();let c=new d(s,i);c.name=n,c.castShadow=!0,c.receiveShadow=!0,e.add(c)}function oe(e,n,r,i,a,s=2,c=.22){let l=new o(1,s);l.deleteAttribute(`uv`),l.deleteAttribute(`normal`);let u=N(l);l.dispose();let d=u.getAttribute(`position`),f=new Float32Array(d.count*3),p=new y,m=e.rand()*100;for(let t=0;t<d.count;t++){p.fromBufferAttribute(d,t);let o=$(p.x*1.7+m,p.y*1.7,p.z*1.7)*.7+$(p.x*4.1,p.y*4.1+m,p.z*4.1)*.3,s=1+(o-.5)*2*c,l=new y(p.x*r.x*s,p.y*r.y*s,p.z*r.z*s).add(n);d.setXYZ(t,l.x,l.y,l.z);let u=p.y*.5+.5,h=Math.min(1,l.clone().sub(i).length()/Math.max(.01,a)),g=.5+.38*u+.28*h+(o-.5)*.3;R.copy(e.leaf).multiplyScalar(g);let _={h:0,s:0,l:0};R.getHSL(_),R.setHSL(_.h+(o-.5)*.03+(u-.5)*.015,Math.min(1,_.s*(.9+.2*u)),_.l),f[t*3]=R.r,f[t*3+1]=R.g,f[t*3+2]=R.b}u.setAttribute(`color`,new t(f,3)),u.computeVertexNormals(),e.leaves.push(u)}function H(e,t=1){let n=typeof matchMedia==`function`&&matchMedia(`(pointer: coarse)`).matches;return Math.max(.12,Math.min(1,Math.max(.5,e/10))*(n?.65:1)*t)}function U(e,t,n,r,i,a,o,s){let c=e.rand,l=c()<.5?6:7,u=new y().crossVectors(r,Math.abs(r.y)>.92?J.set(1,0,0):K).normalize(),d=new y().crossVectors(r,u),f=t.count,p=c()*Math.PI*2,m=-.03*(a-.6)+(c()-.5)*.03,h=(a-.6)*.12+(c()-.5)*.06,g=(a,o,s)=>{t.pos.push(a.x,a.y,a.z),Y.copy(a).sub(n).multiplyScalar(s/i).add(r).normalize(),t.nor.push(Y.x,Y.y,Y.z),R.copy(e.leaf).multiplyScalar(o),R.offsetHSL(m,h,0),t.col.push(R.r,R.g,R.b)};g(n.clone().addScaledVector(r,i*.14),a*.86,0);for(let e=0;e<2*l;e++){let t=p+(e+(c()-.5)*.5)/(2*l)*Math.PI*2,f=e%2==0,m=i*(f?.85+c()*.3:.55+c()*.2),h=Math.cos(t)*m,_=Math.sin(t)*m*o;g(n.clone().addScaledVector(u,h).addScaledVector(d,_).addScaledVector(r,-.2*m-(c()-.5)*.12*i).add(q.set(0,-s*m*(.6+.6*c()),0)),a*(f?.92+.3*c():.8+.1*c()),.55)}for(let e=0;e<2*l;e++)t.idx.push(f,f+1+e,f+1+(e+1)%(2*l))}function W(e,t,n,r,i,a,o=1){let s=e.rand,c=new y,l=new y,u=new y,d=new y,f=(e,t)=>{for(let r=0;r<n.length;r++){if(r===t)continue;let i=n[r];if(d.copy(e).sub(i.c),(d.x/i.r.x)**2+(d.y/i.r.y)**2+(d.z/i.r.z)**2<.55)return!0}return!1};n.forEach((n,p)=>{let m=(n.r.x+n.r.y+n.r.z)/3,h=m*.25*o/Math.sqrt(Math.max(.12,a)),g=Math.round(6.5*(m/h)**2),_=s()*60,v=s()*60;for(let a=0;a<g;a++){let o=1-2*(a+.5)/g,m=a*2.39996+_+(s()-.5)*.9,y=Math.sqrt(1-o*o);if(c.set(Math.cos(m)*y,o,Math.sin(m)*y),c.y<-.2&&s()<.4+.4*-c.y)continue;let b=$(c.x*1.9+v,c.y*1.9,c.z*1.9+p);if(b<.4)continue;let x=.68+.55*($(c.x*2.6+_,c.y*2.6+p,c.z*2.6)-.5)+.25*(b-.5)+(s()-.5)*.14;if(l.set(n.c.x+c.x*n.r.x*x,n.c.y+c.y*n.r.y*x,n.c.z+c.z*n.r.z*x),f(l,p))continue;d.copy(l).sub(r);let S=Math.min(1.2,Math.sqrt((d.x/i.x)**2+(d.z/i.z)**2+(d.y/i.y)**2)),C=Math.max(-1,Math.min(1,d.y/i.y));u.copy(c).multiplyScalar(.6).addScaledVector(d.normalize(),.4),u.x+=(s()-.5)*.5,u.y+=.25+(s()-.5)*.4,u.z+=(s()-.5)*.5,u.normalize();let w=.55+.25*(C*.5+.5)+.22*Math.min(1,S)+.18*(c.y*.5+.5)+(s()-.5)*.24;s()<.08&&c.y>-.1&&(w*=1.25);let T=h*(.75+s()*.5)*(c.y<-.3?.8:1);U(e,t,l,u,T,Math.max(.25,w),.85+s()*.3,.12+s()*.15)}let y=Math.max(2,Math.round(7*a));for(let r=0;r<y;r++){c.set(s()-.5,s()-.35,s()-.5).normalize();let r=.25+s()*.3;l.set(n.c.x+c.x*n.r.x*r,n.c.y+c.y*n.r.y*r,n.c.z+c.z*n.r.z*r),u.copy(c).add(q.set(0,.3,0)).normalize(),U(e,t,l,u,h*(1.3+s()*.4),.32+s()*.12,1,.1)}})}function se(e,t){let n=e.rand,r=H(t,e.far),i=new G,a=new G,o=new y((n()-.5)*.08*t,t*(.3+n()*.07),(n()-.5)*.08*t),s=.03*t+.04,c=o.clone().multiplyScalar(.5).add(new y((n()-.5)*.03*t,0,(n()-.5)*.03*t));I(e.wood,new y(0,-.2,0),c,s*1.15,s*.9,9),I(e.wood,c,o,s*.9,s*.72,9);let l=new y(o.x,t*(.6+n()*.04),o.z),u=new y(t*(.34+n()*.06),t*(.3+n()*.05),t*(.34+n()*.06)),d=(e,t,n)=>new y(Math.cos(e)*Math.sin(t)*u.x,Math.cos(t)*u.y,Math.sin(e)*Math.sin(t)*u.z).multiplyScalar(n).add(l),f=3+Math.floor(n()*3),p=[];for(let r=0;r<f;r++){let i=r/f*Math.PI*2+(n()-.5)*.9,a=d(i,.8+n()*.4,.42+n()*.14),c=o.clone().lerp(a,.5).add(new y(0,-.03*t,0));I(e.wood,o.clone().add(new y(0,-s,0)),c,s*.62,s*.48,7),I(e.wood,c,a,s*.48,s*.34,6),p.push({az:i,p:a})}let m=[],h=Math.round(9+4*r+n()*2),g=n()*6.28;for(let e=0;e<h;e++){let a=(e+.5)/h,o=Math.acos(1-1.62*a)+(n()-.5)*.25,c=d(g+e*2.39996+(n()-.5)*.5,o,.52+n()*.2),l=t*(.15+n()*.06)*(o>1.6?.85:1);m.push({c,r:new y(l*(1+n()*.2),l*(.78+n()*.18),l*(1+n()*.2))});let u=p[0],f=1/0;for(let e of p){let t=e.p.distanceToSquared(c);t<f&&(f=t,u=e)}let _=u.p.clone().lerp(c,.8);X(i,u.p,_,s*.28,s*.12,5);let v=2+Math.round(n()*2*r);for(let e=0;e<v;e++){let e=new y(n()-.5,n()*.7-.2,n()-.5).normalize();X(i,_,_.clone().addScaledVector(e,l*(.55+n()*.35)),s*.11,.006,3)}}W(e,a,m,l,u,r),e.wood.push(i.geometry(!1)),e.leaves.push(a.geometry(!0))}function ce(e,t,r,i=1){let a={rand:L(r),leaf:new c(t)},o=e.map(e=>({c:new y(...e.center),r:new y(...e.radius)})),s=new n;for(let e of o)s.expandByPoint(e.c.clone().add(e.r)).expandByPoint(e.c.clone().sub(e.r));let l=s.getCenter(new y),u=s.getSize(new y).multiplyScalar(.5),d=new G;return W(a,d,o,l,u,H(u.y*3),i),d.geometry(!0)}var G=class{pos=[];col=[];idx=[];nor=[];get count(){return this.pos.length/3}geometry(e){let n=new m;return n.setAttribute(`position`,new i(this.pos,3)),e&&n.setAttribute(`color`,new i(this.col,3)),n.setAttribute(`uv`,new t(new Float32Array(this.count*2),2)),n.setIndex(this.idx),this.nor.length===this.pos.length?n.setAttribute(`normal`,new i(this.nor,3)):n.computeVertexNormals(),n}},K=new y(0,1,0),q=new y,J=new y,Y=new y;function X(e,t,n,r,i,a){let o=q.copy(n).sub(t);if(o.lengthSq()<1e-10)return;o.normalize();let s=Math.abs(o.y)>.9?J.set(1,0,0):J.copy(K),c=Y.crossVectors(o,s).normalize(),l=new y().crossVectors(o,c),u=e.count;for(let[o,s]of[[t,r],[n,i]])for(let t=0;t<a;t++){let n=t/a*Math.PI*2,r=Math.cos(n)*s,i=Math.sin(n)*s;e.pos.push(o.x+c.x*r+l.x*i,o.y+c.y*r+l.y*i,o.z+c.z*r+l.z*i)}for(let t=0;t<a;t++){let n=(t+1)%a;e.idx.push(u+t,u+n,u+a+t,u+n,u+a+n,u+a+t)}}function Z(e,t,n,r,i,a,o,s,c){let l=e.rand,u=[-1,-.3,.3,1],d=u.length,f=t.count,p=l()*50,m=(l()-.5)*.9,h=[];for(let c=0;c<4;c++){let f=c/3,g=r+(i-r)*f,_=n(g),v=n(Math.min(1,g+.04)).sub(n(Math.max(0,g-.04))).normalize(),b=m+(f-.5)*.5,x=new y().crossVectors(v,K).normalize().applyAxisAngle(v,b),S=K.clone().applyAxisAngle(v,b),C=.7+.6*$(f*3.1+p,p,.5),w=a*Math.sin(Math.PI*Math.min(1,f*.82+.12))**.7*C*(c===3?.25:1);for(let n=0;n<d;n++){let r=u[n],i=Math.abs(r)===1,a=i?c%2?1.05+.3*l():.45+.25*l():1,d=r*w*a,p=w*.24*(1-r*r)-o*Math.abs(r)**1.6*w*(.8+.5*l())-(i?l()*.15*w:0)+(l()-.5)*.22*w,m=_.clone().addScaledVector(x,d).addScaledVector(S,p).addScaledVector(v,(l()-.5)*.14*w);t.pos.push(m.x,m.y,m.z);let g=(.34+.3*f)*(.75+.25*Math.abs(r))*s.tone*(.85+.3*l())*(.93+.14*s.up),y=0;(i||c===3)&&f>.35&&l()<.3&&(g*=1.4,y=.025),R.copy(e.leaf).multiplyScalar(g),y&&R.offsetHSL(y,-.05,0),t.col.push(R.r,R.g,R.b),i&&c>0&&c<3&&h.push({p:m,side:x.clone().multiplyScalar(r),s:f})}}for(let e=0;e+1<4;e++)for(let n=0;n+1<d;n++){let r=f+e*d+n,i=r+d;t.idx.push(r,r+1,i,r+1,i+1,i)}let g=Math.round(h.length*(.2+.25*c));for(let n=0;n<g;n++){let n=h[Math.floor(l()*h.length)],r=a*(.25+l()*.4)*(1.2-s.up*.6),i=a*(.1+l()*.07),o=new y().crossVectors(K,n.side).normalize(),c=n.p,u=c.clone().add(new y(0,-r*.5,0)).addScaledVector(n.side,r*.12),d=c.clone().add(new y(0,-r,0)).addScaledVector(n.side,r*.2),f=t.count;for(let[n,r,a]of[[c,i,.62],[u,i*.6,.72]])for(let i of[-1,1]){let c=n.clone().addScaledVector(o,i*r);t.pos.push(c.x,c.y,c.z),R.copy(e.leaf).multiplyScalar(a*s.tone),t.col.push(R.r,R.g,R.b)}for(let n of[-1,1]){let a=d.clone().addScaledVector(o,n*i*.35).add(new y(0,n*r*.08*l(),0));t.pos.push(a.x,a.y,a.z),R.copy(e.leaf).multiplyScalar((l()<.3?.95:.6)*s.tone),t.col.push(R.r,R.g,R.b)}t.idx.push(f,f+1,f+2,f+1,f+3,f+2,f+2,f+3,f+4,f+3,f+5,f+4)}}function le(e,t){let n=e.rand,r=new G,i=new G,a=.025*t+.05,o=typeof matchMedia==`function`&&matchMedia(`(pointer: coarse)`).matches,s=Math.min(1,Math.max(.55,t/13))*(o?.7:1),c=new y((n()-.5)*.04*t,0,(n()-.5)*.04*t),l=[];for(let e=0;e<=4;e++){let n=e/4;l.push(new y(c.x*Math.sin(n*2.6),-.2+n*(t*.99+.2),c.z*Math.sin(n*2.6)))}let u=e=>{let n=Math.min(1,Math.max(0,(e+.2)/(t*.99+.2)))*4,r=Math.min(3,Math.floor(n));return l[r].clone().lerp(l[r+1],n-r)},d=e=>Math.max(.01,a*(1-.92*Math.min(1,Math.max(0,e/t))));for(let e=0;e<4;e++)X(r,l[e],l[e+1],d(l[e].y),d(l[e+1].y),e<2?8:6);let f=n()*Math.PI*2,p=t*(.2+n()*.12),m=t*.93,h=2+Math.floor(n()*4);for(let e=0;e<h;e++){let e=t*.07+n()*(p-t*.07),i=n()*Math.PI*2,a=new y(Math.cos(i),-.15-n()*.35,Math.sin(i)).normalize(),o=u(e),s=t*(.06+n()*.08),c=o.clone().addScaledVector(a,s*.55);X(r,o,c,.005*t+.012,.003*t+.005,4);for(let e of[-1,1]){let i=a.clone().applyAxisAngle(K,e*(.35+n()*.4));i.y-=.1+n()*.25,X(r,c,c.clone().addScaledVector(i.normalize(),s*(.35+n()*.3)),.003*t+.005,.002,3)}}let g=Math.round(Math.min(14,6+t*.6)*(.75+.25*s)),_=n()*Math.PI*2;for(let o=0;o<g;o++){let c=(o+.5+(n()-.5)*.7)/g;if(o>0&&o<g-2&&n()<.12)continue;let l=Math.min(.98,Math.max(0,c**.9)),d=u(p+(m-p)*l),h=l>.82?2+Math.floor(n()*2):4+Math.floor(n()*3);_+=2.39996+(n()-.5)*.6;for(let o=0;o<h;o++){if(n()<.13)continue;let c=_+o/h*Math.PI*2+(n()-.5)*.9,u=1+.28*Math.cos(c-f),p=t*.21*(1-l)**.8*u*(.72+n()*.45)+.2,m=(.25+.45*(1-l))*(.8+n()*.4),g=.12+.25*l,v=new y(Math.cos(c),0,Math.sin(c)),b=e=>d.clone().addScaledVector(v,p*e).add(new y(0,p*(g*e-(g+m)*e*e),0)),x=p>1.6?3:2,S=.005*t+.012,C=d.clone().addScaledVector(v,-a*.3);for(let e=1;e<=x;e++){let t=b(e/x);X(r,C,t,S*(1-(e-1)/x)+.003,S*(1-e/x)+.002,3),C=t}let w=Math.min(.5,.14+p*.14)*(.8+n()*.4),T={up:l,tone:.85+n()*.3},E=new y(-v.z,0,v.x),D=Math.max(1,Math.min(3,Math.round(p/.85)));for(let t=0;t<D;t++){let r=Math.min(.75,1.5/(D+1)),a=.16+(.84-r)*(D===1?.5:t/(D-1))+(n()-.5)*.06,o=(t%2?1:-1)*w*(.15+n()*.25);Z(e,i,e=>b(e).addScaledVector(E,o*Math.min(1,(e-a)*4+.3)).add(new y(0,-w*.1*t,0)),Math.max(.05,a),Math.min(1,a+r),w*(.7+.15*t/D),.6+m,{up:l,tone:T.tone*(.9+.2*n())},s)}if(p>1.4&&n()<.55*s){let t=b(.35+n()*.2),a=(n()<.5?-1:1)*(.5+n()*.35),o=v.clone().applyAxisAngle(K,a),c=p*(.38+n()*.2),u=e=>t.clone().addScaledVector(o,c*e).add(new y(0,-c*(m+.15)*e*e,0));X(r,t,u(1),S*.45+.002,.002,3),Z(e,i,u,.1,1,w*.6,.6+m,{up:l,tone:T.tone*.92},s)}}}{let r=p+t*.04,a=t*.9,o=i.count,s=n()*40;for(let o=0;o<=12;o++){let c=o/12,l=r+(a-r)*c,d=u(l),p=Math.sin(Math.PI*Math.min(1,c*.85+0))**.6*(1-.75*c);for(let r=0;r<10;r++){let a=r/10*Math.PI*2+c*1.3,o=.55+.75*$(Math.cos(a)*1.4+s,c*6,Math.sin(a)*1.4),u=r%2?1:.55+.25*n(),m=t*.075*p*o*u*(1+.25*Math.cos(a-f))+.04;i.pos.push(d.x+Math.cos(a)*m,l-m*.25,d.z+Math.sin(a)*m),R.copy(e.leaf).multiplyScalar(.2+.12*o+.06*c),i.col.push(R.r,R.g,R.b)}}for(let e=0;e<12;e++)for(let t=0;t<10;t++){let n=o+e*10+t,r=o+e*10+(t+1)%10;i.idx.push(n,r,n+10,r,r+10,n+10)}}e.wood.push(r.geometry(!1)),e.leaves.push(i.geometry(!0))}function ue(e,t){let n=e.rand,r=H(t,e.far),i=.022*t+.04;I(e.wood,new y(0,-.2,0),new y(0,t*.3,0),i,i*.6,8);let a=new G,o=t*.06,s=t-o,c=t*(.12+n()*.03),l=n()*50,u=(n()-.5)*t*.025,d=e=>Math.sin(Math.PI*Math.min(1,e*.9+.1))**.7*(1-.5*e)+.02,f=e=>new y(Math.sin(e*3+l)*t*.012+u*e*e,o+e*s,0);{let t=a.count;for(let t=0;t<=14;t++){let r=t/14,i=f(r*.97);for(let t=0;t<9;t++){let o=t/9*Math.PI*2+r*2,s=t%2?1:.7+.2*n(),u=c*.62*d(r)*s*(.8+.4*$(Math.cos(o)+l,r*5,Math.sin(o)));a.pos.push(i.x+Math.cos(o)*u,i.y,i.z+Math.sin(o)*u),a.nor.push(Math.cos(o)*.8,.6,Math.sin(o)*.8),R.copy(e.leaf).multiplyScalar(.26+.1*r+.06*n()),R.offsetHSL(.02,-.05,0),a.col.push(R.r,R.g,R.b)}}for(let e=0;e<14;e++)for(let n=0;n<9;n++){let r=t+e*9+n,i=t+e*9+(n+1)%9;a.idx.push(r,r+9,i,i,r+9,i+9)}}let p=e,m=c*.34/Math.sqrt(Math.max(.12,r)),h=Math.round(t*c*3.2/(m*m)*1.15),g=new y,_=new y;for(let e=0;e<h;e++){let t=((e+n())/h)**.92;if(t>.985)continue;let r=e*2.39996+(n()-.5)*.6,i=$(Math.cos(r-t*4)*1.3+l,Math.sin(r-t*4)*1.3,t*2.2);if(i<.38)continue;let o=f(t),s=c*d(t)*(.72+.5*(i-.5)+(n()-.5)*.15);g.set(o.x+Math.cos(r)*s,o.y,o.z+Math.sin(r)*s),_.set(Math.cos(r),.35+n()*.2,Math.sin(r)).normalize();let u=.5+.22*(.5+.5*Math.cos(r-.7))+.18*t+.35*(i-.4)+(n()-.5)*.2;U(p,a,g,_,m*(.7+n()*.45)*(.55+.45*d(t)/d(.35)),Math.max(.3,u),1.3+n()*.4,-.06)}e.leaves.push(a.geometry(!0))}function de(e,t){let n=e.rand,r=.03*t+.04,i=new y((n()-.5)*.06*t,t*.38,(n()-.5)*.06*t);I(e.wood,new y(0,-.2,0),i,r*1.15,r*.7,9);let a=(t,r,i,o,s)=>{let c=t.clone().addScaledVector(r,i);if(I(e.wood,t.clone().addScaledVector(r,-o*.4),c,o,o*.6,s>1?6:4),s===0)return;let l=s>1?3:2+Math.floor(n()*2);for(let e=0;e<l;e++){let e=n()*Math.PI*2,t=r.clone().multiplyScalar(.8).add(new y(Math.cos(e)*.6,.15+n()*.25,Math.sin(e)*.6)).normalize();a(c,t,i*(.6+n()*.15),o*.58,s-1)}},o=3+Math.floor(n()*2);for(let e=0;e<o;e++){let s=e/o*Math.PI*2+n();a(i,new y(Math.cos(s)*.55,.8,Math.sin(s)*.55).normalize(),t*.22,r*.55,3)}}function fe(e,t){let n=e.rand,r=.018*t+.1,i=new y((n()-.5)*.5,0,(n()-.5)*.5).multiplyScalar(t*.25),a=new y(0,-.2,0);for(let n=1;n<=9;n++){let o=n/9,s=new y(i.x*o*o,t*.92*o,i.z*o*o);I(e.wood,a,s,r*(1-.3*(o-1/9)),r*(1-.3*o),9),a=s}let o=a,s=9+Math.floor(n()*3);for(let r=0;r<s;r++){let i=r/s*Math.PI*2+n()*.3,a=t*(.32+n()*.1),c=.5+n()*.4;e.fronds.push(pe(e,o,i,a,c))}let c=o.clone();oe(e,o.clone().add(new y(0,-.05*t,0)),new y(r*1.6,r*1.4,r*1.6),c,r*2,1,.3)}function pe(e,t,n,r,a){let o=[],s=[],c=[],l=new y(Math.cos(n),0,Math.sin(n)),u=new y(-l.z,0,l.x);for(let n=0;n<=14;n++){let i=n/14,c=l.clone().multiplyScalar(r*i),d=r*(a*i-(a+.6)*i*i),f=t.clone().add(c).add(new y(0,d,0)),p=r*.16*Math.sin(Math.PI*Math.min(1,i*1.1))*(n%2?1:.55),m=new y(0,-p*.5,0);for(let t of[-1,0,1]){let n=f.clone().addScaledVector(u,t*p).add(t===0?new y:m);o.push(n.x,n.y,n.z),R.copy(e.leaf).multiplyScalar(t===0?.7:.95+.1*i),s.push(R.r,R.g,R.b)}}for(let e=0;e<14;e++){let t=e*3,n=t+3;c.push(t,n,t+1,t+1,n,n+1,t+1,n+1,t+2,t+2,n+1,n+2)}let d=new m;return d.setAttribute(`position`,new i(o,3)),d.setAttribute(`color`,new i(s,3)),d.setIndex(c),d.computeVertexNormals(),d}function Q(e,t,n){let r=Math.sin(e*127.1+t*311.7+n*74.7)*43758.5453;return r-Math.floor(r)}function $(e,t,n){let r=Math.floor(e),i=Math.floor(t),a=Math.floor(n),o=e=>e*e*(3-2*e),s=o(e-r),c=o(t-i),l=o(n-a),u=(e,t,n)=>e+(t-e)*n;return u(u(u(Q(r,i,a),Q(r+1,i,a),s),u(Q(r,i+1,a),Q(r+1,i+1,a),s),c),u(u(Q(r,i,a+1),Q(r+1,i,a+1),s),u(Q(r,i+1,a+1),Q(r+1,i+1,a+1),s),c),l)}export{N as a,w as c,re as d,j as i,C as l,ce as n,x as o,ae as r,k as s,z as t,O as u};