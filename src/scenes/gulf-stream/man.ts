import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { Cam, PITCH } from './calib';
import { ellipsoidGeo, eyeOnly, loftRings, mesh, paintOf, tint, tube } from './geo';

/** small creases along the normals (cloth) */
function crumple(g: THREE.BufferGeometry, amp: number, freq: number): void {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = amp * (Math.sin(x * freq + y * 0.7 * freq) * Math.cos(z * 0.8 * freq - y * 0.4 * freq));
    p.setXYZ(i, x + n.getX(i) * k, y + n.getY(i) * k, z + n.getZ(i) * k);
  }
  g.computeVertexNormals();
}
import * as T from './traces';

/**
 * The reclining man, sculpted in the round. Each joint lies on the painter's ray through its painted
 * place, at the depth that best keeps a 1.8 m man's bone lengths while his seat, left foot and hand rest
 * on the warped deck (solved offline against the same hull warp). He leans back on his right arm toward
 * the starboard quarter, right leg out toward the hold, left knee drawn up, head turned to the spout.
 */
const J = {
  head: [0.998, 1.837, -8.134],
  neck: [1.018, 1.665, -8.301],
  shR: [0.756, 1.619, -8.319],
  shL: [1.248, 1.606, -8.253],
  elR: [0.518, 1.461, -8.272],
  haR: [0.383, 1.27, -8.477],
  elL: [1.207, 1.297, -8.292],
  haL: [0.964, 1.271, -8.16],
  pel: [0.788, 1.138, -8.278],
  hipR: [0.612, 1.11, -8.25],
  hipL: [0.932, 1.099, -8.169],
  knR: [0.091, 1.01, -8.17],
  anR: [-0.076, 0.794, -8.506],
  ftR: [-0.246, 0.828, -8.508],
  knL: [0.703, 0.938, -7.696],
  anL: [0.543, 0.764, -7.972],
  ftL: [0.416, 0.737, -7.907],
} as const;
type Jn = keyof typeof J;
const P = (n: Jn) => new THREE.Vector3(...J[n]);

const SKIN = '#4b2a1b';
const SKIN_LIT = '#6b3e27';
const CLOTH = '#cbc0a2';

export function buildMan(a: AtelierContext): { group: THREE.Group; head: THREE.Mesh; at: THREE.Vector3 } {
  const group = a.group('man');
  const mat = paintOf(a, 'man', T.MAN, 8.3, '#5a3a29');
  mat.vertexColors = true;
  // head, neck and shoulders: scene-local lit skin that shows the painting only from the painter's own eye
  const cam = new Cam(a.size.aspect, a.eye.y);
  const skinMat = eyeOnly(a, '#ffffff', cam.eye, PITCH, [cam.tanH, cam.tanV]);
  skinMat.vertexColors = true;
  skinMat.roughness = 0.62;

  /* ---- torso: elliptic sections from the shoulders to the seat ---- */
  const neck = P('neck');
  const pel = P('pel');
  const acrossTop = P('shL').sub(P('shR'));
  const acrossBot = P('hipL').sub(P('hipR'));
  const rings: THREE.Vector3[][] = [];
  const prof: Array<[number, number, number]> = [
    // f along neck->pelvis, half width, half depth
    [0.0, 0.12, 0.085],
    [0.05, 0.2, 0.11],
    [0.12, 0.235, 0.125],
    [0.25, 0.215, 0.135],
    [0.4, 0.19, 0.13],
    [0.55, 0.168, 0.12],
    [0.72, 0.158, 0.115],
    [0.82, 0.178, 0.12],
    [0.92, 0.19, 0.122],
    [1.04, 0.172, 0.1],
  ];
  const spine = pel.clone().sub(neck);
  for (const [f, hw, hd] of prof) {
    const c = neck.clone().addScaledVector(spine, f);
    const across = acrossTop.clone().lerp(acrossBot, Math.min(1, f)).normalize();
    const fwd = new THREE.Vector3().crossVectors(spine.clone().normalize(), across).normalize();
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < 28; j++) {
      const an = (j / 28) * Math.PI * 2;
      const ca = Math.cos(an);
      const sa = Math.sin(an);
      // chest fuller in front with a groove down the sternum, shoulder blades and spine behind
      let d = hd * (sa > 0 ? 1.08 : 0.92);
      if (f < 0.4 && sa > 0) d *= 1 + 0.12 * Math.abs(ca) ** 0.6 * (1 - f / 0.4) - 0.05 * Math.exp(-((ca / 0.18) ** 2));
      if (f < 0.45 && sa < 0) d *= 1 + 0.08 * Math.exp(-(((Math.abs(ca) - 0.5) / 0.22) ** 2)) - 0.06 * Math.exp(-((ca / 0.12) ** 2));
      // flanks: the lats flare under the arms
      const w = hw * (f > 0.15 && f < 0.6 ? 1 + 0.05 * Math.sin(((f - 0.15) / 0.45) * Math.PI) : 1);
      ring.push(c.clone().addScaledVector(across, ca * w).addScaledVector(fwd, sa * d));
    }
    rings.push(ring);
  }
  const torso = loftRings(rings);
  // bare torso above the waistband, trousers below
  tint(torso, (p) => {
    const f = p.clone().sub(neck).dot(spine) / spine.lengthSq();
    if (f > 0.8) return new THREE.Color(CLOTH).multiplyScalar(0.9 + 0.2 * Math.sin(p.x * 40) ** 2);
    if (f > 0.74) return new THREE.Color('#8d7a52');
    return new THREE.Color(SKIN).lerp(new THREE.Color(SKIN_LIT), 0.5 + 0.5 * Math.sin(p.x * 9 + p.y * 7));
  });
  mesh('man:torso', torso, skinMat, group, false);

  /* ---- head and neck ---- */
  const head = P('head');
  // the head on its own frame: face turned to the starboard quarter, chin a little down
  const face = new THREE.Vector3(0.78, -0.08, 0.62).normalize();
  const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), face).normalize();
  const up = new THREE.Vector3().crossVectors(face, side).normalize();
  const neckSkin = (p: THREE.Vector3) => new THREE.Color(SKIN).lerp(new THREE.Color(SKIN_LIT), 0.35 + 0.25 * Math.max(0, p.clone().sub(neck).normalize().dot(face)));
  // one tapered column from the shoulders up the nape to well inside the skull (no stump)
  const ng = tube(
    [neck.clone().addScaledVector(spine, 0.06), neck.clone().lerp(head, 0.35), neck.clone().lerp(head, 0.7).addScaledVector(face, -0.012), head.clone().addScaledVector(up, -0.04).addScaledVector(face, -0.02), head.clone().addScaledVector(up, 0.0).addScaledVector(face, -0.03)],
    [0.1, 0.07, 0.06, 0.058, 0.05],
    14,
    [0.085, 0.066, 0.058, 0.056, 0.05],
  );
  tint(ng, neckSkin);
  mesh('man:neck', ng, skinMat, group, false);
  // trapezius slopes blending the neck into both shoulders
  for (const sname of ['shR', 'shL'] as const) {
    const g = tube([neck.clone().addScaledVector(spine, 0.03), P(sname).lerp(neck, 0.2)], [0.06, 0.07], 10, [0.045, 0.05]);
    tint(g, SKIN_LIT);
    mesh('man:trapezius', g, skinMat, group, false);
  }
  const basis = new THREE.Matrix4().makeBasis(side, up, face);
  const onHead = (g: THREE.BufferGeometry, at: [number, number, number]) => {
    g.applyMatrix4(basis);
    g.translate(head.x + side.x * at[0] + up.x * at[1] + face.x * at[2], head.y + side.y * at[0] + up.y * at[1] + face.y * at[2], head.z + side.z * at[0] + up.z * at[1] + face.z * at[2]);
    return g;
  };
  // cranium: fuller at the back, narrower at the temples, the face plane flattened
  const hg = ellipsoidGeo(new THREE.Vector3(), [0.078, 0.112, 0.1], undefined, 24);
  {
    const p = hg.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i);
      const y = p.getY(i);
      let z = p.getZ(i);
      if (z < 0) z *= 1.08 + 0.06 * (y / 0.112);
      if (z > 0.06) z = 0.06 + (z - 0.06) * 0.55;
      if (y < -0.02) x *= 0.86 + 0.14 * Math.max(0, 1 + y / 0.112);
      p.setXYZ(i, x, y, z);
    }
    hg.computeVertexNormals();
  }
  onHead(hg, [0, 0, -0.01]);
  // close-cropped hair over the crown and back, skin on the face
  tint(hg, (q) => {
    const d = q.clone().sub(head);
    const hair = d.dot(up) > 0.045 - 0.08 * Math.min(0, d.dot(face)) || (d.dot(face) < -0.03 && d.dot(up) > -0.04);
    return hair ? new THREE.Color('#17100b').multiplyScalar(0.8 + 0.4 * Math.sin(q.x * 300) ** 2) : new THREE.Color(SKIN).lerp(new THREE.Color(SKIN_LIT), 0.4);
  });
  const headMesh = mesh('man:head', hg, skinMat, group, false);
  const part = (name: string, g: THREE.BufferGeometry, at: [number, number, number], color: string) => {
    onHead(g, at);
    tint(g, color);
    mesh(`man:${name}`, g, skinMat, group, false);
  };
  // jaw and chin, cheekbones, brow ridge, nose, lips, eye sockets, ears
  part('jaw', ellipsoidGeo(new THREE.Vector3(), [0.06, 0.048, 0.07]), [0, -0.062, 0.012], SKIN);
  part('chin', ellipsoidGeo(new THREE.Vector3(), [0.026, 0.022, 0.02]), [0, -0.092, 0.072], SKIN_LIT);
  for (const sx of [-1, 1]) part('cheek', ellipsoidGeo(new THREE.Vector3(), [0.026, 0.02, 0.022]), [sx * 0.042, -0.016, 0.07], SKIN_LIT);
  part('brow', tube([new THREE.Vector3(-0.05, 0, 0), new THREE.Vector3(0, 0.006, 0.006), new THREE.Vector3(0.05, 0, 0)], [0.012, 0.015, 0.012], 8), [0, 0.03, 0.082], SKIN_LIT);
  part('nose', tube([new THREE.Vector3(0, 0.02, 0), new THREE.Vector3(0, -0.012, 0.022), new THREE.Vector3(0, -0.026, 0.018)], [0.009, 0.016, 0.019], 8), [0, -0.005, 0.088], SKIN_LIT);
  part('lips', tube([new THREE.Vector3(-0.022, 0, -0.004), new THREE.Vector3(0, 0.002, 0.004), new THREE.Vector3(0.022, 0, -0.004)], [0.008, 0.011, 0.008], 8), [0, -0.052, 0.088], '#3a1f15');
  for (const sx of [-1, 1]) {
    part('eye-socket', ellipsoidGeo(new THREE.Vector3(), [0.014, 0.008, 0.006]), [sx * 0.03, 0.01, 0.086], '#1e110b');
    part('ear', ellipsoidGeo(new THREE.Vector3(), [0.008, 0.03, 0.02]), [sx * 0.08, -0.005, -0.01], SKIN);
  }

  /* ---- limbs: muscle profiles along each bone (fraction along, radius) ---- */
  const muscle = (name: string, a0: Jn, b0: Jn, prof: Array<[number, number]>, color: string | ((p: THREE.Vector3) => THREE.Color), flat = 1, from = 0, to = 1) => {
    const A = P(a0);
    const B = P(b0);
    const pts: THREE.Vector3[] = [];
    const rr: number[] = [];
    const ry: number[] = [];
    for (const [f, r] of prof) {
      const ff = from + (to - from) * f;
      pts.push(A.clone().lerp(B, ff));
      rr.push(r);
      ry.push(r * flat);
    }
    const g = tube(pts, rr, 16, ry);
    tint(g, color);
    return mesh(`man:${name}`, g, name.startsWith('arm') ? skinMat : mat, group, name.startsWith('arm') ? false : true);
  };
  const skinTone = (base: string) => (p: THREE.Vector3) =>
    new THREE.Color(base).lerp(new THREE.Color(SKIN_LIT), 0.25 + 0.25 * Math.sin(p.x * 23 + p.y * 17 + p.z * 11) ** 2);
  // upper arms: deltoid into biceps, narrowing to the elbow; forearms full below the elbow
  const upper: Array<[number, number]> = [[-0.05, 0.058], [0.12, 0.068], [0.3, 0.06], [0.5, 0.063], [0.75, 0.05], [1.0, 0.043]];
  const fore: Array<[number, number]> = [[-0.04, 0.042], [0.15, 0.05], [0.35, 0.046], [0.7, 0.036], [1.0, 0.03]];
  muscle('arm-right-upper', 'shR', 'elR', upper, skinTone(SKIN_LIT), 0.92);
  muscle('arm-right-fore', 'elR', 'haR', fore, skinTone(SKIN), 0.85);
  muscle('arm-left-upper', 'shL', 'elL', upper, skinTone(SKIN_LIT), 0.92);
  muscle('arm-left-fore', 'elL', 'haL', fore, skinTone(SKIN), 0.85);
  for (const e of ['elR', 'elL'] as const) {
    const g = ellipsoidGeo(P(e), [0.044, 0.042, 0.044]);
    tint(g, SKIN);
    mesh('man:elbow', g, skinMat, group, false);
  }
  // shoulders: rounded deltoids over the joint
  for (const sname of ['shR', 'shL'] as const) {
    const g = ellipsoidGeo(P(sname).lerp(P('neck'), 0.12), [0.075, 0.068, 0.072]);
    tint(g, SKIN_LIT);
    mesh('man:shoulder', g, skinMat, group, false);
  }
  // torn trousers: loose, creased cloth on the thighs, ragged below the knee
  const trousers = (p: THREE.Vector3) => new THREE.Color(CLOTH).multiplyScalar(0.78 + 0.32 * Math.sin(p.x * 31 + p.z * 23) ** 2);
  const thigh: Array<[number, number]> = [[-0.06, 0.098], [0.2, 0.1], [0.5, 0.088], [0.8, 0.074], [1.0, 0.068], [1.08, 0.066]];
  crumple(muscle('thigh-right', 'hipR', 'knR', thigh, trousers, 0.88).geometry, 0.008, 70);
  crumple(muscle('thigh-left', 'hipL', 'knL', thigh, trousers, 0.88).geometry, 0.008, 70);
  const shin = (name: string, k: Jn, an: Jn) => {
    // cloth to mid-shin (frayed hem), bare calf and ankle below
    crumple(muscle(`${name}-cloth`, k, an, [[0, 0.07], [0.25, 0.07], [0.5, 0.067], [0.56, 0.069]], trousers, 0.95, -0.02, 0.98).geometry, 0.009, 60);
    muscle(name, k, an, [[0.45, 0.05], [0.6, 0.046], [0.8, 0.036], [1.0, 0.03]], skinTone(SKIN), 0.9);
  };
  shin('shin-right', 'knR', 'anR');
  shin('shin-left', 'knL', 'anL');
  // bare feet
  for (const [an, ft] of [['anR', 'ftR'], ['anL', 'ftL']] as Array<[Jn, Jn]>) {
    const a0 = P(an);
    const f0 = P(ft);
    const dir = f0.clone().sub(a0);
    const len = Math.max(0.16, dir.length() + 0.08);
    const c = a0.clone().addScaledVector(dir.normalize(), len * 0.45);
    const g = ellipsoidGeo(new THREE.Vector3(), [len * 0.5, 0.045, 0.055]);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir));
    g.translate(c.x, c.y, c.z);
    tint(g, SKIN_LIT);
    mesh('man:foot', g, mat, group);
  }
  for (const h of ['haR', 'haL'] as const) {
    const g = ellipsoidGeo(P(h), [0.055, 0.03, 0.08], new THREE.Euler(0, 0.9, 0.3));
    tint(g, SKIN);
    mesh('man:hand', g, mat, group);
  }
  // a pale scrap of shirt hanging at his throat (the stripe painted across his chest)
  const sc = tube([neck.clone().add(new THREE.Vector3(0.02, -0.02, 0.1)), neck.clone().lerp(pel, 0.3).add(new THREE.Vector3(0.04, 0, 0.12))], [0.02, 0.012], 6);
  tint(sc, '#d8d2c0');
  mesh('man:shirt-scrap', sc, mat, group);

  return { group, head: headMesh, at: head };
}
