import * as THREE from 'three';
import { PAL, ROAD_Y, TILES, rgb } from './calib';
import { Geo } from './geo';
import { type P2, SIDEWALKS, edgeNormal, offsetPoly } from './layout';
import { type PaintExtra, paintMaterial } from './paint';
import type { Textures } from './assets';

/**
 * Wet setts and flagstones.
 *  - inside the canvas: the painter's own stones (cleaned plate) and, under the
 *    removed figures, his low-frequency colour carrying authored stone detail;
 *  - everywhere else: a sett / flag tile made from the same colours;
 *  - on top: a planar reflection of the real scene, broken by the stones and by
 *    larger interrupted pools, growing toward grazing angles like the canvas.
 */
const GROUND_DECL = /* glsl */ `
uniform sampler2D uTile;
uniform sampler2D uWet;
uniform sampler2D uGPlate;
uniform sampler2D uGLow;
uniform sampler2D uRefl;
uniform vec4 uGBox;
uniform vec4 uTileP;     // cos, sin, 1/size, wet gain
uniform vec3 uTileMean;
uniform vec3 uTint;
uniform mat4 uReflM;
uniform vec4 uReflP;     // on, plane lift, strength, pool amount
uniform vec3 uSkyRefl;
float gWet = 0.0;
vec2 gJit = vec2(0.0);
`;
const GROUND_BEFORE = /* glsl */ `
{
  vec2 g = vWP.xz;
  vec2 guv = vec2(uTileP.x * g.x - uTileP.y * g.y, uTileP.y * g.x + uTileP.x * g.y) * uTileP.z;
  vec3 tile = texture2D(uTile, guv).rgb * uTint;
  float m1 = texture2D(uBrush, g * 0.021).r - 0.5;
  float m2 = texture2D(uBrush, g * 0.0057 + 0.37).r - 0.5;
  tile *= 1.0 + m1 * 0.2 + m2 * 0.22;
  float wetT = texture2D(uWet, guv).r;
  float pool = smoothstep(-0.05, 0.09, m2 * 0.8 + m1 * 0.6);
  vec3 rel = vPW - uEye;
  float dpt = max(-rel.z, 1e-3);
  vec2 ppx = vec2(uCal.x + uCal.z * rel.x / dpt, uCal.y - uCal.z * rel.y / dpt);
  vec2 tuv = (ppx - uGBox.xy) / (uGBox.zw - uGBox.xy);
  vec2 lo = (ppx - uGBox.xy) / uP.y;
  vec2 hi = (uGBox.zw - ppx) / uP.y;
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
  gPaintDepth = length(rel);
  gWet = clamp(mix(wetT, 1.0, pool * uReflP.w) * uTileP.w, 0.0, 1.0);
  gWet = mix(gWet, max(gWet, 0.8), farP * inF);
  gJit = vec2(texture2D(uBrush, guv * 0.9).r, texture2D(uBrush, guv * 0.9 + 0.31).r) - 0.5;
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
    vec2 j = gJit * vec2(0.012, 0.03) * (0.4 + ndv * 2.0);
    vec3 acc = texture2D(uRefl, ruv + j, 1.0).rgb * 0.4;
    acc += texture2D(uRefl, ruv + j * 1.8 + vec2(0.0, 0.012), 2.0).rgb * 0.3;
    acc += texture2D(uRefl, ruv - j * 1.3 + vec2(0.0, 0.03), 3.0).rgb * 0.2;
    acc += texture2D(uRefl, ruv + j * 2.5 + vec2(0.0, 0.055), 4.0).rgb * 0.1;
    reflC = acc;
  }
  float R = clamp(fres * gWet * uReflP.z * (1.0 - 0.62 * gPaintW) + gWet * 0.05 * (1.0 - gPaintW), 0.0, 0.92);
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
  const extra = (tile: THREE.Texture, mean: number[], rotDeg: number, size: number, wetGain: number, lift: number, pool: number, tint: number[]): PaintExtra => ({
    key: 'ground',
    defines: {},
    uniforms: {
      ...shared,
      uTile: { value: tile },
      uWet: { value: tex.setts_wet },
      uTileP: { value: new THREE.Vector4(Math.cos((rotDeg * Math.PI) / 180), Math.sin((rotDeg * Math.PI) / 180), 1 / size, wetGain) },
      uTileMean: { value: rgb(mean) },
      uTint: { value: new THREE.Vector3(tint[0], tint[1], tint[2]) },
      uReflP: { value: new THREE.Vector4(0, lift, 1, pool) },
    },
    fragDecl: GROUND_DECL,
    beforePaint: GROUND_BEFORE,
    afterLight: GROUND_AFTER,
  });

  // road: courses of setts run diagonally (about 43 deg), as the canvas lays them
  const roadMat = paintMaterial({ tex, feather: 46, light: 0.6, norm: UP_LIGHT, brush: 0.0, extra: extra(tex.setts, PAL.settMean, 43.2, 3.4, 1.0, 0, 0.8, [1.04, 1.04, 1.04]) });
  const walkMat = paintMaterial({ tex, feather: 46, light: 0.6, norm: UP_LIGHT, brush: 0.0, vertexColors: true, extra: extra(tex.flags, PAL.flagMean, 1.3, 3.2, 0.72, 2 * -ROAD_Y, 0.55, [1, 1, 1]) });
  materials.push(roadMat, walkMat);

  const roadGeo = new THREE.PlaneGeometry(420, 560, 1, 1);
  roadGeo.rotateX(-Math.PI / 2);
  roadGeo.translate(20, ROAD_Y, -30);
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.name = 'road';
  road.receiveShadow = true;
  road.matrixAutoUpdate = false;
  group.add(road);

  // sidewalks: slab top, pale curb stones along the edge, curb face
  const walk = new Geo();
  const white = new THREE.Color(1, 1, 1);
  const curbTop = new THREE.Color(1.05, 1.05, 1.04);
  const curbFace = rgb([150, 152, 146]);
  const face = new Geo();
  for (const poly of SIDEWALKS) {
    walk.polygon(poly as [number, number][], 0, white);
    const inner = offsetPoly(poly, -0.32);
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const en = edgeNormal(poly, i);
      const a: P2 = poly[i];
      const b: P2 = poly[j];
      walk.quad(
        new THREE.Vector3(a[0], 0.003, a[1]),
        new THREE.Vector3(b[0], 0.003, b[1]),
        new THREE.Vector3(inner[j][0], 0.003, inner[j][1]),
        new THREE.Vector3(inner[i][0], 0.003, inner[i][1]),
        curbTop,
        new THREE.Vector3(0, 1, 0),
      );
      face.quad(
        new THREE.Vector3(a[0], ROAD_Y, a[1]),
        new THREE.Vector3(b[0], ROAD_Y, b[1]),
        new THREE.Vector3(b[0], 0.003, b[1]),
        new THREE.Vector3(a[0], 0.003, a[1]),
        curbFace,
        new THREE.Vector3(en[0], 0, en[1]),
      );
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
