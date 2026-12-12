import * as THREE from 'three';
import { NOISE_GLSL } from '../../atelier/shaders';
import { SAL_TRUST_GLSL } from './lawn';
import * as T from './trace';
import { BRIDGE_HALF, BRIDGE_X0, BRIDGE_X1, BRIDGE_Z, DECK_Y, EYE, FOV, PITCH, RAMP, STREAM, WATER } from './terrain';
import type { Tools, V3 } from './tools';

const TIMBER = '#2b231a';
const OAK_RAIL = '#5d4c39';
const DEG = Math.PI / 180;

/** Bishop Fisher, his wife and the girl with the parasol. */
export function buildFigures(t: Tools): void {
  const { a, P } = t;
  const g = a.group('figures');
  const dW = -a.fromGround(0.142, 0.855).z;
  const dB = -a.fromGround(0.161, 0.855).z;

  const wife = a.relief({ name: 'wife', outline: T.WIFE, depth: dW, thickness: 0.45, color: '#b9b3a6', shape: 'cloth' });
  g.add(wife);
  const bc = P(0.138, 0.764, dW + 0.08);
  const bonnet = a.ellipsoid('wife:bonnet', [bc.x, bc.y, bc.z], [0.115, 0.105, 0.14], '#d9c79c', wife);
  a.ellipsoid('wife:bonnet-brim', [bc.x - 0.07, bc.y - 0.01, bc.z + 0.02], [0.06, 0.11, 0.13], '#e6dcc4', wife);
  a.mark('left-man', bonnet, P(0.141071, 0.76649, dW - 0.03));

  const bishop = a.relief({ name: 'bishop', outline: T.BISHOP, depth: dB, thickness: 0.42, color: '#17181d', shape: 'cloth' });
  g.add(bishop);
  const hc = P(0.154, 0.7475, dB + 0.06);
  a.limb('bishop:hat-crown', [hc.x, hc.y - 0.02, hc.z], [hc.x, hc.y + 0.1, hc.z], 0.085, 0.09, '#121216', bishop);
  a.limb('bishop:hat-brim', [hc.x, hc.y - 0.03, hc.z], [hc.x, hc.y - 0.012, hc.z], 0.16, 0.16, '#121216', bishop);
  const hand = P(0.1785, 0.7595, dB);
  const tip = P(0.1935, 0.737, dB - 0.2);
  a.limb('bishop:stick', [hand.x, hand.y, hand.z], [tip.x, tip.y, tip.z], 0.013, 0.009, '#cdbd9c', bishop);
  a.erase(T.strip([[0.178, 0.76, 0.0016], [0.194, 0.7365, 0.0016]], a.size.aspect), 3);

  const dG = 40;
  const girl = a.relief({ name: 'girl', outline: T.GIRL, depth: dG, thickness: 0.3, color: '#c9c4b8', shape: 'cloth', base: false });
  g.add(girl);
  const pc = P(0.2665, 0.745, dG + 0.1);
  const parasol = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.13, 10), a.material('#7396b8'));
  parasol.name = 'girl:parasol';
  parasol.position.copy(pc);
  parasol.castShadow = true;
  girl.add(parasol);
  a.limb('girl:parasol-stick', [pc.x, pc.y, pc.z], [pc.x + 0.05, pc.y - 0.55, pc.z], 0.008, 0.008, '#3a3026', girl);
}

interface CowParts {
  /** far-side legs: u, v at the belly, v at the hoof */
  legs: [number, number, number][];
  horn: T.UV;
  tail: [T.UV, T.UV];
}

/** The cattle: traced bodies with the far legs, horns, ears and tail modelled. */
export function buildCattle(t: Tools): void {
  const { a, P } = t;
  const g = a.group('cattle');
  const cow = (name: string, outline: T.UV[], depth: number, thickness: number, color: string, parts?: CowParts): THREE.Group => {
    const c = a.relief({ name, outline, depth, thickness, color, shape: 'rounded', relief: 0.5 });
    g.add(c);
    if (!parts) return c;
    const off = thickness * 0.38;
    for (const [u, v0, v1] of parts.legs) {
      const top = P(u, v0, depth + off);
      const hoof = P(u, v1, depth + off);
      a.limb(`${name}:far-leg`, [top.x, top.y, top.z], [hoof.x, hoof.y - 0.25, hoof.z], 0.06, 0.04, color, c);
    }
    for (const s of [-1, 1]) {
      const h0 = P(parts.horn[0], parts.horn[1], depth + s * 0.09);
      a.limb(`${name}:horn`, [h0.x, h0.y, h0.z], [h0.x + 0.02, h0.y + 0.1, h0.z - s * 0.12], 0.018, 0.006, '#d8cfb8', c);
      a.ellipsoid(`${name}:ear`, [h0.x - 0.02, h0.y - 0.04, h0.z - s * 0.1], [0.03, 0.04, 0.07], color, c);
    }
    const t0 = P(parts.tail[0][0], parts.tail[0][1], depth + 0.05);
    const t1 = P(parts.tail[1][0], parts.tail[1][1], depth + 0.12);
    a.limb(`${name}:tail`, [t0.x, t0.y, t0.z], [t1.x, t1.y, t1.z], 0.022, 0.012, color, c);
    a.ellipsoid(`${name}:tail-tuft`, [t1.x, t1.y - 0.05, t1.z], [0.03, 0.08, 0.03], '#2a2018', c);
    return c;
  };
  const brown = cow('cow-brown', T.COW_BROWN, 22.2, 0.6, '#6a3a22', {
    legs: [[0.5365, 0.848, 0.87], [0.556, 0.85, 0.874]],
    horn: [0.584, 0.8215],
    tail: [[0.531, 0.814], [0.5285, 0.85]],
  });
  a.mark('cow', brown, P(0.567262, 0.839272, 22.2 - 0.28));
  cow('cow-dark', T.COW_DARK, 22.3, 0.6, '#3c2a1e', {
    legs: [[0.826, 0.85, 0.87], [0.836, 0.845, 0.866]],
    horn: [0.806, 0.861],
    tail: [[0.839, 0.812], [0.8415, 0.846]],
  });
  cow('cow-grey', T.COW_GREY, 29.2, 0.6, '#a9a294', {
    legs: [[0.722, 0.824, 0.84], [0.742, 0.826, 0.842]],
    horn: [0.763, 0.823],
    tail: [[0.713, 0.803], [0.711, 0.83]],
  });
  cow('cow-white', T.COW_WHITE, 58.7, 0.7, '#cfc4ad');
  cow('cow-resting', T.COW_RESTING, 120, 0.9, '#7a4a2c');
}

/** Post-and-rail run through ground points; posts stand on the terrain and the rails block walking. */
function fenceRun(t: Tools, name: string, pts: [number, number][], postH: number, rails: number[], color: string, parent: THREE.Object3D): void {
  const { a } = t;
  const top = (p: [number, number], h: number) => new THREE.Vector3(p[0], a.ground(p[0], p[1]) + h, p[1]);
  pts.forEach((p, i) => {
    a.box(`${name}:post-${i}`, [p[0], a.ground(p[0], p[1]) + postH / 2 - 0.1, p[1]], [0.13, postH + 0.2, 0.13], color, parent);
    if (i === 0) return;
    const q = pts[i - 1];
    for (const h of rails) t.bar(`${name}:rail`, top(q, h), top(p, h), 0.045, 0.1, color, parent);
    const len = Math.hypot(p[0] - q[0], p[1] - q[1]);
    const n = Math.max(1, Math.ceil(len / 0.4));
    for (let k = 0; k <= n; k++) a.block(q[0] + ((p[0] - q[0]) * k) / n, q[1] + ((p[1] - q[1]) * k) / n, 0.05);
  });
}

/** Five-bar gate between two ground points (hinge first). */
function gate(t: Tools, name: string, p: [number, number], q: [number, number], h: number, color: string, parent: THREE.Object3D): void {
  const { a } = t;
  const at = (s: number, y: number) => new THREE.Vector3(p[0] + (q[0] - p[0]) * s, a.ground(p[0], p[1]) + y, p[1] + (q[1] - p[1]) * s);
  for (let i = 0; i < 5; i++) t.bar(`${name}:bar-${i}`, at(0.02, 0.2 + (i * (h - 0.25)) / 4), at(0.98, 0.2 + (i * (h - 0.25)) / 4), 0.035, 0.075, color, parent);
  t.bar(`${name}:brace`, at(0.03, 0.22), at(0.97, h - 0.08), 0.03, 0.07, color, parent);
  for (const s of [0.02, 0.5, 0.98]) t.bar(`${name}:stile`, at(s, 0.14), at(s, h), 0.05, 0.07, color, parent);
}

/** Front gateway where the Bishop stands, the fence to the elm, and its run along the wood to the left. */
export function buildFrontFence(t: Tools): void {
  const { a } = t;
  const g = a.group('front-fence');
  const G = (u: number, v: number): [number, number] => {
    const p = a.fromGround(u, v);
    return [p.x, p.z];
  };
  const gateL = G(0.085, 0.875);
  const gateR = G(0.107, 0.872);
  fenceRun(t, 'front-fence:to-elm', [G(0.166, 0.862), G(0.227, 0.847), G(0.295, 0.84)], 1.02, [0.93, 0.44], TIMBER, g);
  gate(t, 'wicket', gateR, gateL, 1.22, TIMBER, g);
  fenceRun(t, 'front-fence:gateposts', [gateR, gateL], 1.3, [], TIMBER, g);
  fenceRun(t, 'front-fence:wood-side', [gateL, [-11, -17], [-15, -16.4], [-19, -16], [-23, -15.8]], 1.05, [0.93, 0.44], TIMBER, g);
  // the painted timber is replaced by the modelled timber
  const rect = (u0: number, v0: number, u1: number, v1: number): T.UV[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  a.erase(rect(0.162, 0.795, 0.17, 0.874), 3);
  a.erase(rect(0.2235, 0.787, 0.2305, 0.85), 3);
  a.erase(rect(0.17, 0.793, 0.3, 0.801), 2);
  a.erase(rect(0.17, 0.831, 0.3, 0.839), 2);
  a.erase(rect(0.082, 0.784, 0.111, 0.876), 3);
  a.erase(rect(0.03, 0.791, 0.085, 0.799), 2);
}

/** Level water along the whole stream: the painting's own water inside the frame, its stream strip beyond. */
export function buildWater(t: Tools): THREE.Mesh {
  const { a } = t;
  const curve = new THREE.CatmullRomCurve3(STREAM.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const total = curve.getLength();
  const steps = Math.ceil(total / 0.5);
  const across = 8;
  const pos: number[] = [];
  const flow: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const widthAt = (q: THREE.Vector3): number => {
    let best = Infinity;
    let w = 1;
    for (const [x, z, hw] of STREAM) {
      const d = Math.hypot(q.x - x, q.z - z);
      if (d < best) {
        best = d;
        w = hw;
      }
    }
    return w;
  };
  let w = STREAM[0][2];
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    curve.getPointAt(s, p);
    curve.getTangentAt(s, tan);
    w += (widthAt(p) - w) * 0.12;
    const nx = -tan.z;
    const nz = tan.x;
    for (let k = 0; k <= across; k++) {
      const l = (k / across) * 2 - 1;
      pos.push(p.x + nx * l * w * 1.3, WATER, p.z + nz * l * w * 1.3);
      flow.push(s * total, l);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k < across; k++) {
      const a0 = i * (across + 1) + k;
      const b0 = a0 + across + 1;
      idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const tanV = Math.tan((FOV * DEG) / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uOrig: { value: a.original },
      uEye: { value: new THREE.Vector3(0, EYE, 0) },
      uTan: { value: new THREE.Vector2(tanV * a.size.aspect, tanV) },
      uPitch: { value: new THREE.Vector2(Math.cos(PITCH * DEG), Math.sin(PITCH * DEG)) },
    },
    vertexShader: /* glsl */ `
      attribute vec2 aFlow;
      varying vec3 vW;
      varying vec2 vFlow;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vFlow = aFlow;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE_GLSL}
      uniform sampler2D uOrig;
      uniform vec3 uEye;
      uniform vec2 uTan;
      uniform vec2 uPitch;
      varying vec3 vW;
      varying vec2 vFlow;
      ${SAL_TRUST_GLSL}
      void main() {
        vec3 d = vW - uEye;
        float cz = d.y * uPitch.y - d.z * uPitch.x;
        float cy = d.y * uPitch.x + d.z * uPitch.y;
        vec2 uv = vec2(0.5 + d.x / (max(cz, 1e-3) * uTan.x) * 0.5, 0.5 - cy / (max(cz, 1e-3) * uTan.y) * 0.5);
        // painted water lies between the two elms; it is used only where this view of it agrees with the easel's
        float trust = salTrust(uv, vec2(textureSize(uOrig, 0)), uTan.y, vW);
        float inside = step(0.0, cz) * smoothstep(0.385, 0.41, uv.x) * (1.0 - smoothstep(0.805, 0.835, uv.x))
          * smoothstep(0.84, 0.86, uv.y) * (1.0 - smoothstep(0.915, 0.93, uv.y)) * trust;
        // Constable's stream in world space: peaty olive water, the banks' dark reflected along the edges,
        // grey-blue sky light broken into short dabs laid along the flow, more of it at a grazing look
        vec2 fw = fwidth(vW.xz);
        float fp = max(fw.x, fw.y);
        float a1 = 1.0 - smoothstep(0.08, 0.3, fp);
        float a2 = 1.0 - smoothstep(0.02, 0.07, fp);
        vec2 q = vec2(vFlow.x, vFlow.y * 2.6);
        vec3 deep = vec3(0.034, 0.028, 0.016);
        vec3 olive = vec3(0.07, 0.065, 0.036);
        vec3 sky = vec3(0.36, 0.39, 0.37);
        vec3 glint = vec3(0.6, 0.62, 0.56);
        vec3 col = mix(olive, deep, smoothstep(0.35, 0.95, abs(vFlow.y)) * 0.8);
        float view = 1.0 - abs(normalize(cameraPosition - vW).y);
        float broad = atFbm(vec3(q * vec2(0.18, 0.5), 2.2));
        float lightK = smoothstep(0.36, 0.62, broad) * (0.6 + 0.4 * view) * (1.0 - smoothstep(0.55, 0.95, abs(vFlow.y)));
        float dab = atNoise(vec3(q.x * 1.6, q.y * 3.4, 5.1)) - 0.5;
        float fine = atNoise(vec3(q.x * 5.0, q.y * 9.0, 1.7)) - 0.5;
        col = mix(col, sky, clamp(lightK * (0.8 + 1.6 * dab * a1), 0.0, 1.0));
        col = mix(col, deep, smoothstep(0.6, 0.8, atNoise(vec3(q.x * 0.3, q.y * 1.1, 9.3))) * 0.45 * a1);
        col *= 1.0 + 0.35 * fine * a2;
        float gl = smoothstep(0.32, 0.46, dab + 0.5 * fine) * lightK * a1;
        col = mix(col, glint, gl * 0.55);
        vec3 paint = texture2D(uOrig, vec2(uv.x, 1.0 - uv.y)).rgb;
        gl_FragColor = vec4(mix(col, paint, inside), 1.0);
        #include <colorspace_fragment>
      }`,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'stream:water';
  a.scene.add(mesh);
  return mesh;
}

/** Timber footbridge over the side reach, with plank ramps, posts and handrails. */
export function buildBridge(t: Tools): void {
  const { a } = t;
  const g = a.group('footbridge');
  const z = BRIDGE_Z;
  const x0 = BRIDGE_X0 + RAMP;
  const x1 = BRIDGE_X1 - RAMP;
  const V = (x: number, y: number, dz: number) => new THREE.Vector3(x, y, z + dz);
  for (const s of [-0.55, 0.55]) t.bar('footbridge:beam', V(x0 - 0.1, DECK_Y - 0.13, s), V(x1 + 0.1, DECK_Y - 0.13, s), 0.14, 0.18, '#4a3d2e', g);
  const boards = ['#6b5a45', '#75634c', '#5f503d'];
  const n = 17;
  const bw = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    a.box(`footbridge:plank-${i}`, [x0 + bw * (i + 0.5), DECK_Y - 0.025, z + 0.02 * Math.sin(i * 2.1)], [bw - 0.02, 0.05, 2 * BRIDGE_HALF + 0.06], boards[(i * 7) % 3], g);
  }
  // ramps: a sloping board with cleats at each end, bedded into the bank
  for (const [xa, xb] of [[BRIDGE_X0, x0], [BRIDGE_X1, x1]] as const) {
    const slab = t.bar('footbridge:ramp', V(xa, -0.03, 0), V(xb, DECK_Y - 0.03, 0), 2 * BRIDGE_HALF, 0.05, boards[1], g);
    slab.receiveShadow = true;
    for (let k = 1; k <= 3; k++) {
      const s = k / 4;
      a.box('footbridge:cleat', [xa + (xb - xa) * s, DECK_Y * s + 0.005, z], [0.05, 0.025, 2 * BRIDGE_HALF - 0.1], '#4a3d2e', g);
    }
    for (const dz of [-0.6, 0.6]) t.bar('footbridge:ramp-stringer', V(xa, -0.14, dz), V(xb, DECK_Y - 0.13, dz), 0.1, 0.16, '#4a3d2e', g);
  }
  const posts = [x0, (x0 + x1) / 2, x1];
  for (const s of [-1, 1]) {
    const dz = s * (BRIDGE_HALF + 0.1);
    for (const x of posts) {
      const foot = a.ground(x, z + dz) - 0.3;
      a.box('footbridge:post', [x, (foot + DECK_Y + 1.02) / 2, z + dz], [0.11, DECK_Y + 1.02 - foot, 0.11], OAK_RAIL, g);
    }
    t.bar('footbridge:handrail', V(x0 - 0.15, DECK_Y + 1.0, dz), V(x1 + 0.15, DECK_Y + 1.0, dz), 0.07, 0.07, OAK_RAIL, g);
    t.bar('footbridge:mid-rail', V(x0, DECK_Y + 0.52, dz), V(x1, DECK_Y + 0.52, dz), 0.04, 0.08, OAK_RAIL, g);
    a.rectBlock(BRIDGE_X0, z + dz - 0.02, BRIDGE_X1, z + dz + 0.02);
  }
  // reeds at the water's edge by the bridge and along the side reach
  const reeds: [number, number][] = [[11.9, -7.3], [12.0, -2.7], [17.2, -6.9], [17.1, -3.0], [11.2, 2.6], [11.6, -12.6]];
  reeds.forEach(([x, zz], i) => {
    for (let k = 0; k < 7; k++) {
      const bx = x + 0.28 * Math.sin(k * 2.4 + i);
      const bz = zz + 0.28 * Math.cos(k * 1.7 + i * 2);
      const y = a.ground(bx, bz) - 0.05;
      a.limb('reeds:blade', [bx, y, bz], [bx + 0.12 * Math.sin(k * 5.1), y + 0.8 + 0.12 * (k % 4), bz + 0.12 * Math.cos(k * 3.3)], 0.014, 0.004, k % 2 ? '#5c6a30' : '#77803c', g);
    }
  });
}

/** Behind the painter: garden path, fence on the stream side, five-bar gate, bench. */
export function buildGarden(t: Tools): void {
  const { a } = t;
  const g = a.group('garden');
  a.path('garden-path', [[-0.8, 21], [-0.9, 12], [-1.0, 4], [-1.6, -2], [-2.6, -6.5], [-3.4, -9.3]], 1.9, '#6e4c32');
  fenceRun(t, 'garden-fence', [[1.6, 3], [1.6, 6], [1.6, 9], [1.6, 12], [1.6, 15], [1.6, 18], [1.6, 19.5], [0.9, 19.5]], 1.05, [0.93, 0.44], OAK_RAIL, g);
  fenceRun(t, 'garden-fence:west', [[-2.7, 19.5], [-5.5, 19.6], [-8.5, 19.8], [-11.5, 20.2]], 1.05, [0.93, 0.44], OAK_RAIL, g);
  gate(t, 'rear-gate', [-2.7, 19.5], [0.9, 19.5], 1.2, OAK_RAIL, g);
  a.rectBlock(-2.7, 19.45, 0.9, 19.55);
  for (const x of [-2.7, 0.9]) a.box('rear-gate:post', [x, a.ground(x, 19.5) + 0.7, 19.5], [0.2, 1.5, 0.2], '#4a3d2e', g);

  // bench under the oak, facing the path
  const bx = -3.3;
  const bz = 4.6;
  const y = a.ground(bx, bz);
  const part = (name: string, c: V3, s: V3, color = '#5a5142') => a.box(name, [bx + c[0], y + c[1], bz + c[2]], s, color, g);
  for (let i = 0; i < 3; i++) part('bench:slat', [-0.14 + i * 0.14, 0.45, 0], [0.12, 0.035, 1.5]);
  for (let i = 0; i < 2; i++) part('bench:back-slat', [-0.26, 0.62 + i * 0.16, 0], [0.03, 0.11, 1.5]);
  for (const dz of [-0.66, 0.66]) {
    part('bench:leg-front', [0.17, 0.22, dz], [0.06, 0.45, 0.06], '#4a4236');
    part('bench:leg-back', [-0.26, 0.43, dz], [0.06, 0.86, 0.06], '#4a4236');
    part('bench:arm', [-0.04, 0.64, dz], [0.5, 0.04, 0.07], '#4a4236');
  }
  a.rectBlock(bx - 0.3, bz - 0.75, bx + 0.25, bz + 0.75);

  a.tree('garden:tree-a', -10, 18, 12, '#4a5528');
  a.tree('garden:tree-b', -15, 4, 13.5, '#3f4a26');
  a.tree('garden:tree-c', 6.5, 23.5, 10, '#55602c');
  a.tree('garden:tree-d', -4, 26.5, 15, '#465028');
}
