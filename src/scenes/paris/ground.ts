import * as THREE from 'three';
import { CAL, PAL, ROAD_Y, TILES, rgb, toPixel } from './calib';
import { Geo } from './geo';
import { type P2, SIDEWALKS, edgeNormal, offsetPoly } from './layout';
import { type PaintExtra, paintMaterial } from './paint';
import type { Textures } from './assets';

/**
 * Wet setts and flagstones.
 *  - inside the canvas: the painter's own stones (cleaned plate) and, under the
 *    removed figures, his low-frequency colour carrying authored stone detail;
 *  - everywhere else: a sett / flag tile made from the same colours;
 *    The road's setts are not one repeated tile: they are laid in irregular patches,
 *    each with its own start, turn, gauge and tone, so no grid forms at any angle;
 *  - wetness, pools, runs and the broad light across the street are functions of world
 *    position (procedural noise), never of the tile;
 *  - on top: a planar reflection of the real scene, broken by the stones and by
 *    the interrupted pools, drawn into streaks and growing toward grazing angles like the canvas.
 */
const GROUND_DECL = /* glsl */ `
uniform sampler2D uTile;
uniform sampler2D uGPlate;
uniform sampler2D uGLow;
uniform sampler2D uRefl;
uniform vec4 uGBox;
uniform vec4 uTileP;     // cos, sin, 1/size, wet gain
uniform vec3 uTileMean;
uniform vec3 uTint;
uniform mat4 uReflM;
uniform vec4 uReflP;     // on, plane lift, strength, pool amount
uniform vec4 uVar;       // laid in patches (0/1), patch size m, joint wetness, damp darkening
uniform vec3 uSkyRefl;
float gWet = 0.0;
float gPool = 0.0;
float gSmear = 0.0;
float gOwn = 0.0;      // how far this fragment is the world's own wet road rather than the painter's rendering of it
vec2 gJit = vec2(0.0);
float gHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec2 gHash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
float gNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float gFbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * gNoise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(7.3, 2.9);
    a *= 0.5;
  }
  return s / 0.9375;
}
// one paver's patch of setts: its own start in the tile, a small turn of the courses, its own gauge and tone
vec3 gPatch(vec2 guv, vec2 cell, vec2 dx, vec2 dy) {
  vec2 h = gHash2(cell);
  float a = (h.x - 0.5) * 0.3;
  float sc = 0.88 + 0.26 * h.y;
  float c = cos(a);
  float s = sin(a);
  mat2 r = mat2(c, s, -s, c) * sc;
  vec2 o = gHash2(cell + 41.7) * 9.0;
  vec3 t = textureGrad(uTile, r * guv + o, r * dx, r * dy).rgb;
  float tone = gHash(cell + 3.7);
  return t * (0.93 + 0.14 * tone) * (1.0 + (gHash(cell + 11.3) - 0.5) * vec3(0.05, 0.0, -0.05));
}
`;
const GROUND_BEFORE = /* glsl */ `
{
  vec2 g = vWP.xz;
  vec2 guv = vec2(uTileP.x * g.x - uTileP.y * g.y, uTileP.y * g.x + uTileP.x * g.y) * uTileP.z;
  vec3 tile;
  if (uVar.x > 0.5) {
    // the setts are laid in irregular patches a few metres across (triangle grid, edges pushed about by
    // noise); where patches meet, the prouder stone wins, so the joint between two gangs is a stone edge
    vec2 gdx = dFdx(guv);
    vec2 gdy = dFdy(guv);
    vec2 st = (g + 1.1 * (vec2(gNoise(g * 0.55), gNoise(g * 0.55 + 23.0)) - 0.5) + 0.35 * (vec2(gNoise(g * 2.1 + 5.0), gNoise(g * 2.1 + 71.0)) - 0.5)) / uVar.y;
    vec2 sk = vec2(st.x - 0.57735027 * st.y, 1.15470054 * st.y);
    vec2 bid = floor(sk);
    vec3 bc = vec3(fract(sk), 0.0);
    bc.z = 1.0 - bc.x - bc.y;
    float fl = step(0.0, -bc.z);
    float sg = 2.0 * fl - 1.0;
    vec3 w = vec3(-bc.z * sg, fl - bc.y * sg, fl - bc.x * sg);
    vec3 t1 = gPatch(guv, bid + vec2(fl, fl), gdx, gdy);
    vec3 t2 = gPatch(guv, bid + vec2(fl, 1.0 - fl), gdx, gdy);
    vec3 t3 = gPatch(guv, bid + vec2(1.0 - fl, fl), gdx, gdy);
    vec3 lum = vec3(dot(t1, vec3(0.333)), dot(t2, vec3(0.333)), dot(t3, vec3(0.333))) / dot(uTileMean, vec3(0.333));
    w = pow(w, vec3(9.0)) * (0.3 + lum * lum);
    w /= (w.x + w.y + w.z);
    tile = (t1 * w.x + t2 * w.y + t3 * w.z) * uTint;
  } else {
    tile = texture2D(uTile, guv).rgb * uTint;
  }
  // water lies in the joints and low stones first: read that from the stone's own value
  float rel0 = dot(tile, vec3(0.333)) / dot(uTileMean * uTint, vec3(0.333));
  float wetT = mix(0.12, 0.85, (1.0 - smoothstep(0.66, 0.98, rel0)) * uVar.z);
  // broad light and wear across the street, in world coordinates
  float m1 = gNoise(g * 0.31 + 3.0) - 0.5;
  float m2 = gFbm(g * 0.043 + 11.0) - 0.5;
  tile *= (1.0 + m1 * 0.13 + m2 * 0.3) * (1.0 + m2 * vec3(0.05, 0.01, -0.06));
  // standing water: broad interrupted sheets, torn at their edges, with long thin runs along the fall of the street
  vec2 q = g + 2.6 * (vec2(gNoise(g * 0.12 + 9.0), gNoise(g * 0.12 + 57.0)) - 0.5);
  float broad = gNoise(q * 0.055 + 31.0) * 0.62 + gNoise(q * 0.16 + 3.0) * 0.38;
  float torn = gNoise(q * 0.8 + 40.0) - 0.5;
  vec2 fall = vec2(uTileP.x * g.x - uTileP.y * g.y, uTileP.y * g.x + uTileP.x * g.y);
  float run = gNoise(vec2(fall.x * 1.7, fall.y * 0.085) + 13.0) - 0.5;
  float run2 = gNoise(vec2(g.x * 0.9 + 77.0, g.y * 0.06)) - 0.5;
  float pool = smoothstep(0.5, 0.58, broad + torn * 0.12 + run * 0.2 + run2 * 0.12);
  float damp = smoothstep(0.38, 0.54, broad + torn * 0.2 + run * 0.1);
  gPool = pool;
  vec3 rel = vPW - uEye;
  float dpt = max(-rel.z, 1e-3);
  vec2 ppx = vec2(uCal.x + uCal.z * rel.x / dpt, uCal.y - uCal.z * rel.y / dpt);
  vec2 tuv = (ppx - uGBox.xy) / (uGBox.zw - uGBox.xy);
  // the edge of the painter's canvas is torn by the same noise instead of ending on a ruled line
  float tear = uP.y * (0.55 + 0.9 * gNoise(g * 1.3 + 90.0));
  vec2 lo = (ppx - uGBox.xy) / tear;
  vec2 hi = (uGBox.zw - ppx) / tear;
  float inF = clamp(min(lo.x, min(hi.x, hi.y)), 0.0, 1.0) * step(0.5, -rel.z);
  inF = inF * inF * (3.0 - 2.0 * inF);
  vec3 low = texture2D(uGLow, vec2(tuv.x, 1.0 - tuv.y)).rgb;
  // far from the painter one canvas pixel covers decimetres of road: keep his colour there,
  // read soft, and let the laid stones supply the detail
  float farP = smoothstep(6.0, 16.0, dpt);
  vec4 pl = texture2D(uGPlate, vec2(tuv.x, 1.0 - tuv.y), farP * 3.0);
  vec3 detail = clamp(tile / (uTileMean * uTint), 0.55, 1.6);
  vec3 base = mix(tile, low * mix(vec3(1.0), detail, 0.8), inF);
  vec3 plc = pl.rgb * mix(vec3(1.0), detail, farP * 0.85);
  float pw = inF * smoothstep(0.4, 0.92, pl.a);
  vec3 authored = diffuseColor.rgb;   // white, or the paler curb stones
  diffuseColor.rgb = mix(base * authored, plc, pw);
  gPaintW = max(pw, inF * 0.6);
  // Off the canvas the road is the world's own. On it, the painter's distant road is a few soft pixels per
  // metre: from his easel it is shown exactly as painted, and as the viewer walks away from the easel the
  // same world-space damp and standing water take over there too, so the crossing is one wet surface.
  float away = smoothstep(1.2, 8.0, length(cameraPosition.xz - uEye.xz));
  gOwn = mix(1.0, farP * away, inF);
  // damp stone is deeper in value and a little cooler than the drier crowns
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.7, 0.73, 0.79), damp * (1.0 - 0.55 * pool) * uVar.w * gOwn);
  gPaintDepth = length(rel);
  gWet = clamp(mix(wetT, 1.0, pool * uReflP.w) * uTileP.w, 0.0, 1.0);
  gWet = mix(gWet, max(gWet, 0.8), farP * inF * (1.0 - gOwn));
  // each stone tips the reflection its own way; the smear below it is longer in some places than others
  gJit = vec2(gNoise(g * 8.3), gNoise(g * 8.3 + 31.0)) - 0.5;
  gSmear = gNoise(vec2(g.x * 2.9, g.y * 0.7) + 5.0);
}
`;
const GROUND_AFTER = /* glsl */ `
{
  vec3 V = normalize(cameraPosition - vWP);
  float ndv = clamp(V.y, 0.0, 1.0);
  float fres = 0.035 + 0.965 * pow(1.0 - ndv, 5.0);
  vec3 reflC = uSkyRefl;
  if (uReflP.x > 0.5) {
    vec4 rc = uReflM * vec4(vWP.x, vWP.y - uReflP.y, vWP.z, 1.0);
    vec2 ruv = rc.xy / max(rc.w, 1e-4);
    vec2 j = gJit * vec2(0.014, 0.034) * (0.4 + ndv * 2.0);
    // drawn down toward the viewer in broken streaks, sharper where water stands
    float len = (0.45 + 1.5 * gSmear) * mix(1.0, 0.7, gPool);
    vec3 acc = texture2D(uRefl, ruv + j, 1.0 - gPool * 0.6).rgb * 0.34;
    acc += texture2D(uRefl, ruv + j * 1.8 + vec2(0.0, 0.012 * len), 2.0).rgb * 0.26;
    acc += texture2D(uRefl, ruv - j * 1.3 + vec2(0.0, 0.03 * len), 3.0).rgb * 0.2;
    acc += texture2D(uRefl, ruv + j * 2.5 + vec2(0.0, 0.058 * len), 3.5).rgb * 0.12;
    acc += texture2D(uRefl, ruv - j * 2.0 + vec2(0.0, 0.1 * len), 4.0).rgb * 0.08;
    reflC = acc;
  }
  float keep = gPaintW * (1.0 - 0.85 * gOwn);
  float R = clamp(fres * gWet * uReflP.z * (1.0 - 0.62 * keep) + (gWet * 0.05 + gPool * 0.14) * (1.0 - keep), 0.0, 0.9);
  outgoingLight = mix(outgoingLight, reflC, R);
}
`;

/** light an upward-facing surface receives from the scene's sky + faint key (see index.ts) */
export const UP_LIGHT = 1.15;

export interface GroundBuild {
  group: THREE.Group;
  materials: THREE.Material[];
  blob(x: number, z: number, rx: number, rz?: number, strength?: number, y?: number): void;
  finishBlobs(): void;
  dispose(): void;
}

export function buildGround(tex: Textures, scene: THREE.Scene): GroundBuild {
  const group = new THREE.Group();
  group.name = 'ground';
  const materials: THREE.Material[] = [];

  const reflMatrix = new THREE.Matrix4();
  const shared = {
    uGPlate: { value: tex.plate_ground },
    uGLow: { value: tex.plate_ground_low },
    uRefl: { value: tex.brush as THREE.Texture },
    uGBox: { value: new THREE.Vector4(...(TILES.ground.box as [number, number, number, number])) },
    uReflM: { value: reflMatrix },
    uSkyRefl: { value: rgb(PAL.skyMid, 0.97) },
  };
  const extra = (tile: THREE.Texture, mean: number[], rotDeg: number, size: number, wetGain: number, lift: number, pool: number, tint: number[], vary: [number, number, number, number]): PaintExtra => ({
    key: 'ground',
    defines: {},
    uniforms: {
      ...shared,
      uTile: { value: tile },
      uTileP: { value: new THREE.Vector4(Math.cos((rotDeg * Math.PI) / 180), Math.sin((rotDeg * Math.PI) / 180), 1 / size, wetGain) },
      uTileMean: { value: rgb(mean) },
      uTint: { value: new THREE.Vector3(tint[0], tint[1], tint[2]) },
      uReflP: { value: new THREE.Vector4(0, lift, 1, pool) },
      uVar: { value: new THREE.Vector4(...vary) },
    },
    fragDecl: GROUND_DECL,
    beforePaint: GROUND_BEFORE,
    afterLight: GROUND_AFTER,
  });

  // road: courses of setts run diagonally (about 43 deg), as the canvas lays them
  const roadMat = paintMaterial({ tex, feather: 46, light: 0.6, norm: UP_LIGHT, brush: 0.0, extra: extra(tex.setts, PAL.settMean, 43.2, 3.4, 1.0, 0, 0.92, [0.9, 0.895, 0.885], [1, 2.3, 1, 1]) });
  const walkMat = paintMaterial({ tex, feather: 46, light: 0.6, norm: UP_LIGHT, brush: 0.0, vertexColors: true, extra: extra(tex.flags, PAL.flagMean, 1.3, 3.2, 0.72, 2 * -ROAD_Y, 0.55, [1, 1, 1], [0, 1, 0.7, 0.6]) });
  materials.push(roadMat, walkMat);

  const roadGeo = new THREE.PlaneGeometry(420, 560, 1, 1);
  roadGeo.rotateX(-Math.PI / 2);
  roadGeo.translate(20, ROAD_Y, -30);
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.name = 'road';
  road.receiveShadow = true;
  road.matrixAutoUpdate = false;
  group.add(road);

  // sidewalks: slab top, pale curb stones along the edge, curb face.
  // The curb is drawn crisply: a light arris on its street edge, a dark joint against the flags,
  // joints between the kerb stones, a wet foot to the face and a dark gutter line on the setts.
  // These marks are left out where the painter's own curb covers the ground (inside his canvas).
  const walk = new Geo();
  const white = new THREE.Color(1, 1, 1);
  const curbTop = new THREE.Color(1.05, 1.05, 1.04);
  const arris = new THREE.Color(1.17, 1.17, 1.15);
  const jointC = new THREE.Color(0.7, 0.71, 0.72);
  const curbFace = rgb([156, 157, 150]);
  const curbFoot = rgb([104, 110, 110]);
  const face = new Geo();
  const gutter = new Geo();
  const gutterDark = new THREE.Color(0.6, 0.63, 0.67);
  const gutterSoft = new THREE.Color(0.84, 0.86, 0.88);
  const upV = new THREE.Vector3(0, 1, 0);
  const CURB_W = 0.32;
  const painted = (x: number, z: number): boolean => {
    if (z > -0.6) return false;
    const [px, py] = toPixel(new THREE.Vector3(x, 0, z));
    return px > -80 && px < CAL.W + 80 && py > CAL.yh && py < CAL.H + 80;
  };
  const at = (a: P2, b: P2, t: number, y: number): THREE.Vector3 => new THREE.Vector3(a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t);
  let stone = 0;
  for (const poly of SIDEWALKS) {
    walk.polygon(poly as [number, number][], 0, white);
    const inner = offsetPoly(poly, -CURB_W);
    const outer = offsetPoly(poly, 0.3);
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const en = edgeNormal(poly, i);
      const nrm = new THREE.Vector3(en[0], 0, en[1]);
      const a: P2 = poly[i];
      const b: P2 = poly[j];
      walk.quad(at(a, b, 0, 0.003), at(a, b, 1, 0.003), at(inner[i], inner[j], 1, 0.003), at(inner[i], inner[j], 0, 0.003), curbTop, upV);
      face.quad(at(a, b, 0, ROAD_Y), at(a, b, 1, ROAD_Y), at(a, b, 1, 0.003), at(a, b, 0, 0.003), curbFoot, nrm, undefined, curbFace);
      // kerb stones of uneven length (0.8 to 1.5 m), each piece judged against the canvas on its own
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let d0 = 0;
      while (d0 < len - 1e-6) {
        stone += 1;
        const want = 0.8 + 0.7 * (((stone * 7919) % 97) / 97);
        const d1 = len - d0 < want * 1.5 ? len : d0 + want;
        const t0 = d0 / len;
        const t1 = d1 / len;
        const mid = at(a, b, (t0 + t1) / 2, 0);
        if (!painted(mid.x, mid.z)) {
          const lerpIn = (t: number, f: number, y: number): THREE.Vector3 => at(a, b, t, y).lerp(at(inner[i], inner[j], t, y), f);
          // light arris and the joint against the flags
          walk.quad(lerpIn(t0, 0, 0.0055), lerpIn(t1, 0, 0.0055), lerpIn(t1, 0.11, 0.0055), lerpIn(t0, 0.11, 0.0055), arris, upV, undefined, curbTop);
          walk.quad(lerpIn(t0, 0.955, 0.0055), lerpIn(t1, 0.955, 0.0055), lerpIn(t1, 1.01, 0.0055), lerpIn(t0, 1.01, 0.0055), jointC, upV);
          // joint to the next kerb stone, across the top and down the face
          if (d1 < len) {
            const tj = 0.008 / len;
            walk.quad(lerpIn(t1 - tj, 0, 0.0058), lerpIn(t1 + tj, 0, 0.0058), lerpIn(t1 + tj, 0.97, 0.0058), lerpIn(t1 - tj, 0.97, 0.0058), jointC, upV);
            const o = nrm.clone().multiplyScalar(0.003);
            face.quad(at(a, b, t1 - tj, ROAD_Y).add(o), at(a, b, t1 + tj, ROAD_Y).add(o), at(a, b, t1 + tj, 0.003).add(o), at(a, b, t1 - tj, 0.003).add(o), curbFoot, nrm);
          }
          // gutter: a narrow dark wet line at the foot of the curb inside a wider soft one
          const out = (t: number, f: number): THREE.Vector3 => at(a, b, t, ROAD_Y + 0.006).lerp(at(outer[i], outer[j], t, ROAD_Y + 0.006), f);
          gutter.quad(out(t0, 0), out(t1, 0), out(t1, 0.22), out(t0, 0.22), gutterDark, upV, undefined, gutterSoft);
          gutter.quad(out(t0, 0.22), out(t1, 0.22), out(t1, 1), out(t0, 1), gutterSoft, upV, undefined, white);
        }
        d0 = d1;
      }
    }
  }
  const walkMesh = new THREE.Mesh(walk.build(), walkMat);
  walkMesh.name = 'sidewalks';
  walkMesh.receiveShadow = true;
  walkMesh.matrixAutoUpdate = false;
  group.add(walkMesh);
  const faceMat = paintMaterial({ tex, vertexColors: true, brush: 0.25, brushScale: 0.8 });
  materials.push(faceMat);
  const faceMesh = new THREE.Mesh(face.build(), faceMat);
  faceMesh.name = 'curb';
  faceMesh.matrixAutoUpdate = false;
  group.add(faceMesh);
  const gutterMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, fog: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true });
  materials.push(gutterMat);
  const gutterMesh = new THREE.Mesh(gutter.build(), gutterMat);
  gutterMesh.name = 'gutter';
  gutterMesh.renderOrder = 1;
  gutterMesh.matrixAutoUpdate = false;
  group.add(gutterMesh);

  // ---- soft contact shadows ---------------------------------------------------
  const blobs = new Geo();
  const blobGroup = new THREE.Group();
  const blobTex = (() => {
    const n = 64;
    const data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const r = Math.hypot((x + 0.5) / n - 0.5, (y + 0.5) / n - 0.5) * 2;
        const a = Math.max(0, 1 - r);
        const i = (y * n + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 255;
        data[i + 3] = Math.round(255 * a * a * (3 - 2 * a));
      }
    }
    const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  })();
  const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true });
  materials.push(blobMat);
  const blob = (x: number, z: number, rx: number, rz = rx, strength = 0.45, y = 0): void => {
    const c = rgb([58, 66, 70]).lerp(new THREE.Color(1, 1, 1), 1 - strength);
    blobs.quad(
      new THREE.Vector3(x - rx, y + 0.012, z + rz),
      new THREE.Vector3(x + rx, y + 0.012, z + rz),
      new THREE.Vector3(x + rx, y + 0.012, z - rz),
      new THREE.Vector3(x - rx, y + 0.012, z - rz),
      c,
      new THREE.Vector3(0, 1, 0),
    );
  };
  blobMat.blending = THREE.MultiplyBlending;
  blobMat.premultipliedAlpha = true;
  const finishBlobs = (): void => {
    const m = new THREE.Mesh(blobs.build(), blobMat);
    m.name = 'contact-shadows';
    m.renderOrder = 2;
    m.matrixAutoUpdate = false;
    blobGroup.add(m);
    group.add(blobGroup);
  };

  // ---- planar reflection -------------------------------------------------------
  const vcam = new THREE.PerspectiveCamera();
  let rt: THREE.WebGLRenderTarget | null = null;
  let busy = false;
  let failed = false;
  const size = new THREE.Vector2();
  const camPos = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const hook = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }));
  hook.name = 'reflection-hook';
  hook.frustumCulled = false;
  hook.renderOrder = -1000;
  materials.push(hook.material as THREE.Material);
  const setOn = (on: boolean): void => {
    for (const m of [roadMat, walkMat]) {
      const u = (m.userData.uniforms as Record<string, THREE.IUniform>).uReflP.value as THREE.Vector4;
      u.x = on ? 1 : 0;
    }
  };
  hook.onBeforeRender = (renderer, _scene, camera) => {
    if (busy || failed || !(camera as THREE.PerspectiveCamera).isPerspectiveCamera) return;
    try {
      renderer.getDrawingBufferSize(size);
      const w = Math.max(64, Math.min(1024, Math.round(size.x * 0.5)));
      const h = Math.max(64, Math.round((w * size.y) / Math.max(size.x, 1)));
      if (!rt || rt.width !== w || rt.height !== h) {
        rt?.dispose();
        rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
        shared.uRefl.value = rt.texture;
      }
      camPos.setFromMatrixPosition(camera.matrixWorld);
      fwd.set(0, 0, -1).transformDirection(camera.matrixWorld);
      vcam.position.set(camPos.x, 2 * ROAD_Y - camPos.y, camPos.z);
      vcam.up.set(0, 1, 0);
      vcam.lookAt(vcam.position.x + fwd.x, vcam.position.y - fwd.y, vcam.position.z + fwd.z);
      vcam.updateMatrixWorld(true);
      vcam.projectionMatrix.copy((camera as THREE.PerspectiveCamera).projectionMatrix);
      vcam.projectionMatrixInverse.copy((camera as THREE.PerspectiveCamera).projectionMatrixInverse);
      reflMatrix.copy(bias).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);

      busy = true;
      const prevRT = renderer.getRenderTarget();
      const prevXr = renderer.xr.enabled;
      const prevShadow = renderer.shadowMap.autoUpdate;
      group.visible = false;
      renderer.xr.enabled = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(rt);
      renderer.state.buffers.depth.setMask(true);
      if (renderer.autoClear === false) renderer.clear();
      renderer.render(scene, vcam);
      renderer.xr.enabled = prevXr;
      renderer.shadowMap.autoUpdate = prevShadow;
      renderer.setRenderTarget(prevRT);
      const vp = (camera as THREE.PerspectiveCamera & { viewport?: THREE.Vector4 }).viewport;
      if (vp !== undefined) renderer.state.viewport(vp);
      group.visible = true;
      busy = false;
      setOn(true);
    } catch (err) {
      group.visible = true;
      busy = false;
      failed = true;
      setOn(false);
      console.warn('[paris] wet-ground reflection disabled:', err);
    }
  };
  // the hook must not live inside `group` (hidden during the mirrored pass) but is harmless there
  scene.add(hook);

  return {
    group,
    materials,
    blob,
    finishBlobs,
    dispose() {
      rt?.dispose();
      blobTex.dispose();
      scene.remove(hook);
      hook.geometry.dispose();
    },
  };
}
