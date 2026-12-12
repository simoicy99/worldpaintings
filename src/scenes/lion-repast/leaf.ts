import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';

/** Leaf colours shared by every painted leaf (modelled blades and the traced leaf reliefs). */
const LEAF_UNIFORMS = {
  // underside body and its ribs: cool blue-greens of the painting's shaded leaves
  uLeafUnder: { value: new THREE.Color('#2a6266') },
  uLeafUnderRib: { value: new THREE.Color('#8db8a8') },
  // upper-face rib and vein strokes: the light yellow-green of the painted veins
  uLeafRib: { value: new THREE.Color('#9cbf78') },
  // the jungle's cool light, carried by the leaves themselves
  uLeafCool: { value: new THREE.Color('#bcd6dc') },
};

/**
 * leafPaint(body, along, across, under, glow): a leaf's paint at leaf coordinates `along` (0 stalk,
 * 1 tip) and `across` (-1..1, 0 on the midrib), on its upper face or underside; sets `glow`, the share
 * of the jungle's cool light the face holds of its own.
 */
const LEAF_GLSL = `uniform vec3 uLeafUnder;
uniform vec3 uLeafUnderRib;
uniform vec3 uLeafRib;
uniform vec3 uLeafCool;
float leafHash(float n) { return fract(sin(n * 91.345 + 7.13) * 43758.5453); }
vec3 leafPaint(vec3 body, float la, float across, bool under, out float glow) {
  float lc = abs(across);
  // underside: the same leaf (its own green, olive or deep), cooler and bluer, a touch lighter toward the stalk
  if (under) body = mix(body, uLeafUnder, 0.45) * (0.95 + 0.15 * (1.0 - la));
  // the two halves of a blade laid in two values either side of the midrib, as Rousseau paints them
  body *= (across < 0.0) == under ? 0.8 : 1.04;
  vec3 rib = under ? uLeafUnderRib : mix(body, uLeafRib, 0.7);
  // the midrib: one laid stroke, broad at the stalk and thin at the tip
  float rw = mix(0.1, 0.03, la);
  float fw = fwidth(lc) + 1e-4;
  float mid = 1.0 - smoothstep(rw - fw, rw + fw, lc);
  // lateral veins: parallel strokes leaving the midrib and sweeping toward the tip
  float q = la * 10.0 - lc * 1.15 + 0.12 * sin(lc * 4.0 + la * 9.0);
  float qd = fwidth(q) + 1e-4;
  float g = abs(fract(q) - 0.5);
  float vein = 1.0 - smoothstep(0.07, 0.07 + qd * 1.5, g);
  // brushwork, not ruling: some strokes stronger, none on the midrib or at the rim, gone in the distance
  vein *= (0.45 + 0.55 * leafHash(floor(q))) * smoothstep(rw, rw + 0.12, lc) * (1.0 - smoothstep(0.78, 0.95, lc));
  vein *= 1.0 - smoothstep(0.2, 0.45, qd);
  vec3 c = mix(body, rib, vein * (under ? 0.4 : 0.32));
  c = mix(c, rib, mid * (under ? 0.75 : 0.6));
  // the dark contour Rousseau draws round each leaf
  c *= 1.0 - 0.3 * smoothstep(0.84, 0.99, lc);
  glow = under ? 0.46 : 0.16;
  return c;
}`;

/**
 * Paint for the modelled jungle (kit grain and the scene's light, vertex colours, both sides).
 *
 * Rousseau paints every banana leaf as a flat, boldly cut shape laid in two or three greens, with
 * a lighter midrib and parallel vein strokes swept toward the tip. The modelled leaves carry their
 * own leaf coordinates (Sculpt `painted` blades: along, across, flag) and here receive those strokes
 * on both faces. Their undersides, which the low sun ahead never reaches and which the walk mostly
 * sees from below, are painted too: a cooler, bluer green with pale ribs, holding a little of the
 * jungle's cool sky light of their own, so a leaf overhead reads as a painted shape against the sky,
 * not as an unpainted black hole. The upper faces keep the existing greens and the scene's light.
 *
 * Every other modelled part (stems, flowers, grass, palms) keeps its vertex colour; only the faces
 * turned away from the viewer (the far side of thin blades) get a faint share of the same cool light.
 */
export function leafMaterial(a: AtelierContext): THREE.MeshStandardMaterial {
  const m = a.material('#ffffff');
  m.vertexColors = true;
  m.roughness = 1;
  m.side = THREE.DoubleSide;
  const kit = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    kit.call(m, shader, renderer);
    Object.assign(shader.uniforms, LEAF_UNIFORMS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', 'attribute vec3 aLeaf;\nvarying vec3 vLeaf;\n#include <common>')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeaf = aLeaf;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `${LEAF_GLSL}\nvarying vec3 vLeaf;\n#include <common>`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float leafGlow = gl_FrontFacing ? 0.0 : 0.14;
if (vLeaf.z > 0.5) diffuseColor.rgb = leafPaint(diffuseColor.rgb, vLeaf.x, vLeaf.y, !gl_FrontFacing, leafGlow);`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uLeafCool * leafGlow;');
  };
  m.customProgramCacheKey = () => 'lion-repast-leaf';
  return m;
}

/**
 * The traced leaves of the painting are reliefs: their front is the canvas, their sides and back
 * carry the leaf's own mean paint. Seen from behind or below on the walk that back is one flat dark
 * slab. Here it is painted like the modelled leaves: a midrib along the leaf's long axis (from the
 * end nearest its stem), vein strokes, two-value halves, the cool underside and its own share of
 * light. Only what the relief shows instead of the canvas changes (its `atFront` share is untouched),
 * so the opening, where the front carries the original, stays as painted.
 */
export function paintLeafRelief(a: AtelierContext, group: THREE.Object3D, outline: [number, number][], depth: number, stemU: number[]): void {
  const k = a.size.aspect;
  const n = outline.length;
  let mx = 0;
  let my = 0;
  for (const [u, v] of outline) {
    mx += (u * k) / n;
    my += v / n;
  }
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (const [u, v] of outline) {
    const dx = u * k - mx;
    const dy = v - my;
    xx += dx * dx;
    xy += dx * dy;
    yy += dy * dy;
  }
  const th = 0.5 * Math.atan2(2 * xy, xx - yy);
  const ax = [Math.cos(th), Math.sin(th)];
  let t0 = Infinity;
  let t1 = -Infinity;
  let w = 0;
  for (const [u, v] of outline) {
    const dx = u * k - mx;
    const dy = v - my;
    const t = dx * ax[0] + dy * ax[1];
    t0 = Math.min(t0, t);
    t1 = Math.max(t1, t);
    w = Math.max(w, Math.abs(-dx * ax[1] + dy * ax[0]));
  }
  const at = (t: number, s = 0): THREE.Vector3 => a.pixel((mx + ax[0] * t - ax[1] * s) / k, my + ax[1] * t + ax[0] * s, depth);
  let A = at(t0);
  let B = at(t1);
  // the stalk is the end nearer the stem that carries the leaf
  const uA = (mx + ax[0] * t0) / k;
  const uB = (mx + ax[0] * t1) / k;
  const near = (u: number) => Math.min(...stemU.map((s) => Math.abs(s - u)));
  if (near(uB) < near(uA)) [A, B] = [B, A];
  const side = at(0.5 * (t0 + t1), w).sub(at(0.5 * (t0 + t1)));
  const half = side.length();
  side.normalize();
  const uniforms = {
    uLrA: { value: A },
    uLrAxis: { value: B.clone().sub(A) },
    uLrSide: { value: side },
    uLrHalf: { value: half },
  };
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (m.userData.leafPainted) return;
    m.userData.leafPainted = true;
    const relief = m.onBeforeCompile;
    m.onBeforeCompile = (shader, renderer) => {
      relief.call(m, shader, renderer);
      Object.assign(shader.uniforms, LEAF_UNIFORMS, uniforms);
      const mixLine = 'diffuseColor.rgb = mix(atSide, atPaint, atFront);';
      if (!shader.fragmentShader.includes(mixLine)) return;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `${LEAF_GLSL}\nuniform vec3 uLrA;\nuniform vec3 uLrAxis;\nuniform vec3 uLrSide;\nuniform float uLrHalf;\n#include <common>`)
        .replace(
          mixLine,
          `float leafGlow = 0.0;
          {
            vec3 lr = vAtW - uLrA;
            float la = clamp(dot(lr, uLrAxis) / dot(uLrAxis, uLrAxis), 0.0, 1.0);
            float lw = uLrHalf * max(0.3, pow(sin(3.14159 * clamp(0.06 + 0.94 * la, 0.0, 1.0)), 0.6));
            float across = clamp(dot(lr - uLrAxis * la, uLrSide) / lw, -1.0, 1.0);
            // the face turned toward the painter is the painted upper face, the other the underside
            atSide = leafPaint(atSide, la, across, dot(atFn, atToEye) < 0.0, leafGlow);
            leafGlow *= 1.0 - atFront;
          }
          ${mixLine}`,
        )
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uLeafCool * leafGlow;');
    };
    m.customProgramCacheKey = () => 'lion-repast-leaf-relief';
    m.needsUpdate = true;
  });
}
