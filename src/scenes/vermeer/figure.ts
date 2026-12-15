import * as THREE from 'three';
import { LIGHT, ray } from './calib';
import { Builder, type Rect, type Skin } from './geo';
import { SW } from './still';

export const WOMAN = { x: -0.07, z: -2.45, r: 0.36 };

type V3 = THREE.Vector3;
type Mask = (px: number, py: number) => number;
type RGB = [number, number, number];
const V = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z);
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const sstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix3 = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const catmull = (a: number, b: number, c: number, d: number, t: number): number =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/**
 * Soft part mask in canvas pixels: 1 inside the outline, 0 outside, feathered `soft` px either
 * side.  Each part of the figure takes canvas paint only inside its own painted outline, so a
 * surface that strays past it (or hides behind another part) never picks up wall, map or brass.
 */
function poly(pts: Array<[number, number]>, soft = 5): Mask {
  return (px, py) => {
    let inside = false;
    let d2 = Infinity;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
      const ex = xj - xi, ey = yj - yi;
      const t = clamp01(((px - xi) * ex + (py - yi) * ey) / (ex * ex + ey * ey));
      const dx = px - xi - t * ex, dy = py - yi - t * ey;
      d2 = Math.min(d2, dx * dx + dy * dy);
    }
    return sstep(-soft, soft, Math.sqrt(d2) * (inside ? 1 : -1));
  };
}
/** A band of half-width `hw` px around the canvas segment a→b (forearms). */
function band(a: [number, number], b: [number, number], hw: number, soft = 5): Mask {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  const nx = (-dy / l) * hw, ny = (dx / l) * hw;
  return poly([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]], soft);
}

// ---- part swatches: small clean passages of the canvas, one per material ---------------------------
const PAINT: Record<string, Rect> = {
  linen: [474, 714, 558, 790], // lit mantle wing
  linenShade: [603, 522, 632, 598], // blue-grey half tone inside the hood
  face: [648, 505, 676, 545], // lit cheek
  arm: [232, 738, 268, 774], // forearm against the window
  hand: [1018, 986, 1050, 1016], // knuckles on the pitcher
  cuff: [938, 968, 984, 996], // white undersleeve
  sleeve: [340, 792, 420, 870], // blue-black jacket sleeve
};

// ---- hand-painted light for the sides the painter never saw: broad window key, cool linen shadow ------
const key = (n: V3): number => sstep(-0.4, 0.9, n.dot(LIGHT));
const linenLight = (_p: V3, n: V3): RGB => mix3([0.6, 0.66, 0.77], [1.1, 1.08, 1.03], key(n) * (0.9 + 0.1 * n.y));
const liningLight = (_p: V3, n: V3): RGB => mix3([0.6, 0.63, 0.7], [1.06, 1.04, 1.0], key(n));
const clothLight = (_p: V3, n: V3): RGB => mix3([0.72, 0.74, 0.8], [1.18, 1.14, 1.06], key(n));
/** Flesh: warm half tone, and a warmer, deeper shadow on anything that faces down (under the chin and jaw). */
const fleshLight = (_p: V3, n: V3): RGB => {
  const c = mix3([0.6, 0.56, 0.53], [0.96, 0.95, 0.94], key(n));
  const under = sstep(0.3, 0.95, -n.y);
  return [c[0] * (1 - 0.2 * under), c[1] * (1 - 0.3 * under), c[2] * (1 - 0.36 * under)];
};

/** Closed ellipsoid in its own frame (right, up, forward), optionally reshaped per direction. */
function blob(
  b: Builder, c: V3, ax: [V3, V3, V3], rad: [number, number, number], skin: Skin, seg = 16,
  shape?: (az: number, el: number) => [number, number, number],
): void {
  b.surface(seg, Math.max(6, (seg * 2) / 3) | 0, (u, v) => {
    const a = u * Math.PI * 2;
    const e = (v - 0.5) * Math.PI;
    const k = shape ? shape(a > Math.PI ? a - 2 * Math.PI : a, e) : [1, 1, 1];
    return c.clone()
      .addScaledVector(ax[0], rad[0] * k[0] * Math.cos(e) * Math.sin(a))
      .addScaledVector(ax[1], rad[1] * k[1] * Math.sin(e))
      .addScaledVector(ax[2], rad[2] * k[2] * Math.cos(e) * Math.cos(a));
  }, skin, { center: c, mirrorU: true });
}

/**
 * Limb or sleeve swept along a smooth path with a radius per control point.  `flat` squashes
 * the section (wrists), `axis` fixes the section plane for straight sleeves, `inward` turns the
 * surface to face its own axis (the lining seen inside a cuff).
 */
function limb(
  b: Builder, pts: V3[], radii: number[], skin: Skin,
  o: { seg?: number; sub?: number; flat?: number; inward?: boolean; axis?: V3 } = {},
): void {
  const n = pts.length - 1;
  const P = (i: number): V3 => pts[Math.min(n, Math.max(0, i))];
  const R = (i: number): number => radii[Math.min(n, Math.max(0, i))];
  const at = (v: number): [V3, number] => {
    const f = Math.min(n - 1e-6, Math.max(0, v) * n);
    const k = Math.floor(f);
    const t = f - k;
    const [a, p, q, d] = [P(k - 1), P(k), P(k + 1), P(k + 2)];
    return [
      V(catmull(a.x, p.x, q.x, d.x, t), catmull(a.y, p.y, q.y, d.y, t), catmull(a.z, p.z, q.z, d.z, t)),
      Math.max(0.001, catmull(R(k - 1), R(k), R(k + 1), R(k + 2), t)),
    ];
  };
  const whole = pts[n].clone().sub(pts[0]).normalize();
  const ref = Math.abs(whole.y) > 0.85 ? V(1, 0, 0) : V(0, 1, 0);
  const centres = Array.from({ length: 25 }, (_, i) => at(i / 24)[0]);
  const sign = o.inward ? -1 : 1;
  b.surface(o.seg ?? 14, (o.sub ?? 4) * n, (u, v) => {
    const [c, r] = at(v);
    const T = o.axis ? o.axis.clone().normalize() : at(Math.min(1, v + 0.01))[0].sub(at(Math.max(0, v - 0.01))[0]).normalize();
    const t1 = ref.clone().addScaledVector(T, -ref.dot(T)).normalize();
    const t2 = T.clone().cross(t1);
    const an = u * Math.PI * 2;
    return c.addScaledVector(t1, r * Math.cos(an)).addScaledVector(t2, r * (o.flat ?? 1) * Math.sin(an));
  }, skin, {
    mirrorU: true,
    orient: (p) => {
      let best = centres[0];
      let bd = Infinity;
      for (const c of centres) {
        const d = c.distanceToSquared(p);
        if (d < bd) { bd = d; best = c; }
      }
      return p.clone().sub(best).multiplyScalar(sign);
    },
  });
}

/**
 * A hand closed round what it holds: flattened palm centred on the contact, four fingers that
 * leave the knuckles along `dir` and curl toward `curl`, and a thumb lying along one edge.
 * `open` (0 fist … 1 loose) widens the curl for a thick grip; `size` scales the whole hand.
 */
function hand(b: Builder, palm: V3, dir: V3, curl: V3, skin: Skin, thumbSide: number, open = 0, size = 1): void {
  const d = dir.clone().normalize();
  const S = size;
  const c = curl.clone().addScaledVector(d, -curl.dot(d)).normalize();
  const right = d.clone().cross(c).normalize();
  const at = (f: number, r: number, k: number): V3 => palm.clone().addScaledVector(d, f * S).addScaledVector(right, r * S).addScaledVector(c, k * S);
  blob(b, palm, [right, c.clone().negate(), d], [0.04 * S, 0.0175 * S, 0.047 * S], skin, 14);
  [-0.027, -0.009, 0.009, 0.027].forEach((off, i) => {
    const len = [0.92, 1.04, 1.0, 0.84][i];
    const f0 = 0.034, f1 = f0 + 0.026 * len, f2 = f1 + (0.004 + 0.012 * open) * len, f3 = f2 - 0.022 * (1 - open) * len;
    const k1 = 0.008, k2 = k1 + 0.024 * (1 + 0.3 * open) * len, k3 = k2 + 0.014 * len;
    const tip = at(f3, off * 0.92, k3);
    limb(b, [at(f0 - 0.012, off, -0.004), at(f0, off, -0.006), at(f1, off, k1), at(f2, off * 0.95, k2), tip], [0.0105, 0.0105, 0.0098, 0.0088, 0.0074].map((r) => r * S), skin, { seg: 8, sub: 3 });
    blob(b, tip, [right, c, d], [0.0074 * S, 0.0074 * S, 0.0074 * S], skin, 8);
  });
  const s = thumbSide;
  const tip = at(0.05, s * 0.036, 0.02 + 0.012 * open);
  limb(b, [at(-0.03, s * 0.03, 0.004), at(-0.004, s * 0.042, 0.006), at(0.028, s * 0.044, 0.012), tip], [0.014, 0.0125, 0.0105, 0.0085].map((r) => r * S), skin, { seg: 8, sub: 3 });
  blob(b, tip, [right, c, d], [0.0085 * S, 0.0085 * S, 0.0085 * S], skin, 8);
}

/**
 * The woman as closed volumes.  A turned, bowed head and neck sit inside a two-sided starched
 * hood; a slit mantle drapes over the shoulders with an uneven turned hem; both arms taper
 * through cuff, wrist and gripping hand to their contacts (casement stile, pitcher handle).
 * The painter's side carries the canvas paint through per-part outlines; every other side is
 * that part's own swatch under one broad window light.
 */
export function buildWoman(paint: THREE.Material, handAtCasement: THREE.Vector3, handAtPitcher: THREE.Vector3): { mesh: THREE.Mesh; crown: THREE.Vector3 } {
  const b = new Builder();
  const zw = WOMAN.z;
  const D = -zw;
  const X = (px: number): number => ((px - 733.5) / 2310) * D;

  // ---- painted outlines of each part (canvas pixels) -----------------------------------------------
  const faceOutline = poly([[650, 440], [700, 427], [731, 446], [743, 500], [746, 560], [740, 603], [716, 617], [680, 613], [655, 592], [641, 552], [636, 500], [640, 462]], 4);
  const hoodOutline = poly([[549, 704], [545, 600], [552, 540], [572, 478], [600, 432], [640, 396], [700, 366], [750, 351], [790, 350], [822, 378], [843, 440], [855, 530], [856, 640], [850, 704]], 5);
  const hoodMask: Mask = (px, py) => hoodOutline(px, py) * (1 - faceOutline(px, py));
  const mantleMask = poly([[440, 694], [500, 656], [560, 632], [640, 622], [700, 616], [760, 606], [856, 606], [905, 632], [965, 700], [993, 789], [900, 836], [800, 853], [690, 856], [615, 853], [556, 841], [500, 817], [468, 792]], 5);
  const bodiceMask = poly([[655, 690], [690, 853], [832, 852], [822, 900], [815, 945], [858, 958], [900, 995], [885, 1075], [480, 1075], [480, 905], [505, 862], [560, 842], [615, 852]], 5);
  const sleeveMaskW = poly([[445, 733], [330, 768], [268, 788], [260, 850], [275, 902], [330, 906], [420, 888], [500, 862], [500, 815], [470, 790]], 5);
  const armMaskW = band([332, 882], [196, 676], 32);
  const handMaskW = poly([[120, 620], [175, 615], [215, 680], [215, 715], [165, 715], [118, 690]], 5);
  const sleeveMaskP = poly([[880, 850], [905, 828], [950, 800], [960, 802], [972, 822], [986, 852], [992, 882], [1003, 905], [1018, 965], [1000, 1002], [935, 1012], [900, 990], [885, 930]], 5);
  const cuffMaskP = poly([[966, 943], [996, 955], [1008, 982], [996, 1010], [966, 1021], [936, 1010], [924, 982], [936, 955]], 5);
  const handMaskP = poly([[995, 972], [1040, 968], [1068, 1000], [1070, 1050], [1045, 1078], [1005, 1070], [990, 1030]], 5);

  // skirt: hidden behind the carpet and basin on the painter's right
  const skirt: Skin = { swatch: SW.ultramarine, proj: 1, mask: (px, py) => ((px < 690 || py < 1168) && px < 872 ? 1 : 0) };
  b.lathe([[0.35, 0], [0.32, 0.18], [0.288, 0.36], [0.218, 0.75], [0.181, 0.95], [0.15, 1.05]], (y) => [X(650) + 0.047 * y, zw], skirt, {
    squash: 0.8, seg: 36, sub: 4, wobble: (u, v) => 1 + 0.035 * (1 - v) * Math.sin(u * Math.PI * 22),
  });
  // jacket: peplum and bodice take paint only where the canvas shows them (the mantle's slit and below its hem)
  // the face gate is tighter than the default so the bodice's sideways and back faces keep their swatch, not painted front canvas
  const jacket: Skin = { swatch: PAINT.sleeve, proj: 1, mask: bodiceMask, shade: clothLight, face: [0.2, 0.6] };
  b.lathe([[0.218, 0.92], [0.197, 0.985], [0.16, 1.06]], () => [X(694), zw], jacket, { squash: 0.8, seg: 28, wobble: (u) => 1 + 0.03 * Math.sin(u * Math.PI * 16) });
  b.lathe([[0.16, 1.03], [0.17, 1.2], [0.15, 1.29], [0.085, 1.35]], (y) => [X(700), zw + 0.05 * (y - 1.03)], jacket, { squash: 0.72, seg: 24 });

  // ---- head: one closed form, turned toward the window and bowed over the basin ----------------------
  const yaw = (24 * Math.PI) / 180, bow = (14 * Math.PI) / 180;
  const fwd = V(-Math.sin(yaw) * Math.cos(bow), -Math.sin(bow), Math.cos(yaw) * Math.cos(bow));
  const side = V(Math.cos(yaw), 0, Math.sin(yaw)); // her left, the painter's right
  const up = fwd.clone().cross(side).normalize();
  const hc = ray(697, 525, 2.385);
  const flesh: Skin = { swatch: PAINT.face, proj: 1, mask: faceOutline, shade: fleshLight };
  blob(b, hc, [side, up, fwd], [0.066, 0.108, 0.092], flesh, 36, (az, el) => {
    const front = Math.max(0, Math.cos(az));
    const jaw = sstep(0, -1.25, el); // the lower face narrows to the chin
    const nose = 0.12 * Math.exp(-((az / 0.2) ** 2) - ((el + 0.12) / 0.2) ** 2);
    const chin = 0.07 * front * Math.exp(-(((el + 0.95) / 0.3) ** 2));
    return [(1 - 0.24 * jaw) * (1 + nose), 1, 1 + nose + chin];
  });
  // neck: from under the skull back into the shoulders, in the warm shadow of the jaw
  const neckSkin: Skin = { swatch: PAINT.face, shade: (p, n) => { const c = fleshLight(p, n); return [c[0] * 0.8, c[1] * 0.7, c[2] * 0.64]; } };
  limb(b, [hc.clone().addScaledVector(up, -0.05).addScaledVector(fwd, -0.03), hc.clone().addScaledVector(up, -0.11).addScaledVector(fwd, -0.03), V(X(706), 1.27, zw - 0.01)], [0.05, 0.047, 0.058], neckSkin, { seg: 14, sub: 3 });

  // ---- hood: starched linen with an outside and an inside; its crown is the measured anchor ----------
  const crown = ray(768, 353, D - 0.02);
  const hoodC = hc.clone().addScaledVector(up, 0.01).addScaledVector(fwd, -0.01);
  const W_UP = 0.17;
  const peak = crown.clone().sub(hoodC.clone().addScaledVector(up, W_UP));
  /** v: 0 back of the head → 0.6 widest girth → 1 front edge;  u runs round the face from under the chin. */
  const hoodAt = (u: number, v: number, inset: number): V3 => {
    const psi = u * Math.PI * 2 + Math.PI;
    const cu = Math.cos(psi), su = Math.sin(psi);
    const wu = Math.max(0, cu) ** 2, wd = Math.max(0, -cu) ** 2, wl = Math.max(0, su) ** 2, ww = Math.max(0, -su) ** 2;
    const girth = W_UP * wu + 0.21 * wd + 0.14 * wl + 0.088 * ww - inset;
    const reach = 0.055 * wu + 0.04 * wd + 0.06 * wl + 0.07 * ww; // how far the edge comes forward
    const flare = -0.08 * wu - 0.08 * wd - 0.055 * wl + 0.036 * ww; // the window-side wing stands off, the other hugs the cheek
    let f: number, rho: number, lift: number;
    if (v < 0.6) {
      const g = (v / 0.6) * (Math.PI / 2);
      f = -(0.125 - inset) * Math.cos(g);
      rho = girth * Math.sin(g);
      lift = Math.sin(g) ** 2;
    } else {
      const s = (v - 0.6) / 0.4;
      f = reach * s;
      rho = girth + flare * s * s;
      lift = (1 - s) ** 2;
      // a soft crease in the standing wing and along the fall beside the cheek
      rho += 0.006 * s * (1 - 0.5 * s) * Math.sin(psi * 5 + 0.6) * (ww + wl + wd);
    }
    return hoodC.clone().addScaledVector(fwd, f).addScaledVector(up, rho * cu).addScaledVector(side, rho * su).addScaledVector(peak, wu * lift * (1 - inset / W_UP));
  };
  const hoodOut: Skin = { swatch: PAINT.linen, proj: 1, mask: hoodMask, shade: linenLight };
  const hoodIn: Skin = { swatch: PAINT.linenShade, proj: 1, mask: hoodMask, shade: liningLight };
  const INSET = 0.004;
  b.surface(56, 24, (u, v) => hoodAt(u, v, 0), hoodOut, { mirrorU: true, orient: (p) => p.clone().sub(hoodC) });
  // the lining's back cap faces the head, not the painter, so it takes no projected canvas paint (that was the navy at the nape)
  const liningBack: Skin = { swatch: PAINT.linenShade, shade: (p, n) => { const c = liningLight(p, n); return [c[0] * 0.7, c[1] * 0.7, c[2] * 0.72]; } };
  b.surface(56, 14, (u, v) => hoodAt(u, 0.6 * v, INSET), liningBack, { mirrorU: true, orient: (p) => hoodC.clone().sub(p) });
  b.surface(56, 10, (u, v) => hoodAt(u, 0.6 + 0.4 * v, INSET), hoodIn, { mirrorU: true, orient: (p) => hoodC.clone().sub(p) });
  b.surface(56, 1, (u, v) => hoodAt(u, 1, INSET * v).addScaledVector(fwd, 0.003 * Math.sin(Math.PI * v)), hoodOut, { mirrorU: true, orient: () => fwd });

  // ---- mantle: linen draped from the neck over both shoulders, slit down the front ------------------
  const mcx = X(717), mcz = zw + 0.01, MR = 0.29, MSQ = 0.8;
  // hem as painted, by angle round the figure (0 = toward the painter, + = the pitcher side)
  const HEM: Array<[number, number, number]> = [[-90, 441, 695], [-63, 470, 790], [-51, 500, 815], [-34.5, 560, 838], [-21.6, 615, 850], [-5.6, 690, 853], [9, 760, 853], [17.5, 800, 850], [41, 900, 833], [61, 960, 808], [90, 992, 788]];
  const hemFront = (deg: number): V3 => {
    let k = 0;
    while (k < HEM.length - 2 && deg > HEM[k + 1][0]) k += 1;
    const t = clamp01((deg - HEM[k][0]) / (HEM[k + 1][0] - HEM[k][0]));
    const h = (i: number): [number, number, number] => HEM[Math.min(HEM.length - 1, Math.max(0, i))];
    const px = catmull(h(k - 1)[1], h(k)[1], h(k + 1)[1], h(k + 2)[1], t);
    const py = catmull(h(k - 1)[2], h(k)[2], h(k + 1)[2], h(k + 2)[2], t);
    return ray(px, py, -mcz - MR * MSQ * Math.cos((deg * Math.PI) / 180));
  };
  const tipL = hemFront(-90), tipR = hemFront(90);
  const BACK_Y = 1.25;
  const hemAt = (a: number): V3 => {
    const deg = (a * 180) / Math.PI;
    if (Math.abs(deg) <= 90) return hemFront(deg);
    // round the back the hem rides up over the shoulder blades and wanders
    const t = (Math.abs(deg) - 90) / 90;
    const tip = deg > 0 ? tipR : tipL;
    const back = sstep(0.15, 0.6, t);
    const r = MR * (1 + back * (0.04 * Math.sin(a * 5 + 1.0) + 0.018 * Math.sin(a * 8)));
    const s = sstep(0, 1, t);
    return V(
      tip.x * (1 - s) + (mcx + r * Math.sin(a)) * s + (1 - s) * r * (Math.sin(a) - Math.sign(a)),
      tip.y + (BACK_Y - tip.y) * sstep(0, 1, t) + back * (0.011 * Math.sin(a * 5 + 0.7) + 0.006 * Math.sin(a * 9 + 2)),
      mcz + r * MSQ * Math.cos(a),
    );
  };
  const SLIT = (-13.6 * Math.PI) / 180;
  const neckX = X(702), neckZ = zw + 0.045;
  const mantleAt = (u: number, v: number, inset: number): V3 => {
    const hw = 0.14 * Math.max(0, (v - 0.3) / 0.7);
    let a = SLIT + hw + u * (2 * Math.PI - 2 * hw);
    if (a > Math.PI) a -= 2 * Math.PI;
    const out = V(Math.sin(a), 0, Math.cos(a));
    const top = V(neckX + 0.06 * Math.sin(a), 1.4 - 0.02 * Math.cos(a), neckZ + 0.055 * Math.cos(a));
    const p = top.lerp(hemAt(a), v);
    // shoulders: the pitcher-side shoulder is square under the cloth, the raised window arm pulls its side taut
    const shoulder = 0.004 + 0.05 * Math.exp(-(((a - 1.75) / 0.7) ** 2)) + 0.014 * Math.exp(-(((Math.abs(a) - Math.PI) / 0.8) ** 2));
    const s = Math.sin(Math.PI * Math.pow(v, 1.2));
    p.y += shoulder * s;
    p.addScaledVector(out, 0.4 * shoulder * s);
    // soft flutes that open toward the hem, deeper round the back than on the painted front
    const back = sstep(1.2, 2.0, Math.abs(a));
    p.addScaledVector(out, (0.003 + 0.009 * back) * v * v * (Math.sin(a * 5 + 1.3) + 0.5 * Math.sin(a * 8 + 0.4)));
    if (inset) p.addScaledVector(out, -0.6 * inset).setY(p.y - 0.8 * inset);
    return p;
  };
  const low = V(mcx, 0.95, mcz);
  // the wings lie almost edge-on to the painter's eye, so their paint holds to a much shallower angle
  const mantleOut: Skin = { swatch: PAINT.linen, proj: 1, mask: mantleMask, shade: linenLight, face: [-0.02, 0.26] };
  const mantleIn: Skin = { swatch: PAINT.linenShade, shade: (p, n) => { const c = liningLight(p, n); return [c[0] * 0.8, c[1] * 0.8, c[2] * 0.82]; } };
  b.surface(120, 26, (u, v) => mantleAt(u, v, 0), mantleOut, { mirrorU: true, orient: (p) => p.clone().sub(low) });
  b.surface(120, 14, (u, v) => mantleAt(u, v, INSET), mantleIn, { mirrorU: true, orient: (p) => low.clone().sub(p) });
  // the hem turned under: a narrow rounded roll joining the two faces
  b.surface(120, 2, (u, v) => mantleAt(u, 1, INSET * v).setY(mantleAt(u, 1, INSET * v).y - 0.002 * Math.sin(Math.PI * v)), mantleIn, { mirrorU: true, orient: () => V(0, -1, 0) });

  // ---- rear panel: closed ivory linen from the hood's lower back down over the mantle collar ----------
  // unprojected: the linen swatch under a plain window shade, no canvas paint.  It stands a little out
  // from the dark gap between the hood and the mantle, so it stays outside the head and mantle at y 1.4.
  // Two layers overlap as folds; the second is clipped to the rear half and tucks under the first's edge.
  const back = fwd.clone().negate();
  const panelTop = hc.clone().addScaledVector(back, 0.15);
  const panelBot = V(-0.02, 1.345, -2.555).addScaledVector(back, 0.02);
  const panelAt = (s: number, t: number, layer: number): V3 => {
    const c = panelTop.clone().lerp(panelBot, t);
    const width = 0.1 + 0.03 * t;
    const crease = 0.5 + 0.5 * Math.sin(Math.PI * 1.5 * (s + 1) + 0.4);
    const off = 0.022 - 0.012 * s * s + 0.007 * crease * (1 - 0.4 * t) + layer * (0.01 + 0.006 * crease) * (1 - s * s);
    return c.addScaledVector(side, width * s).addScaledVector(back, off);
  };
  const panelSkin: Skin = { swatch: PAINT.linen, shade: (_p, n) => mix3([0.66, 0.67, 0.73], [1.12, 1.1, 1.04], key(n)) };
  b.surface(36, 12, (u, v) => panelAt(2 * u - 1, v, 0), panelSkin, { orient: () => back });
  b.surface(20, 12, (u, v) => panelAt(-1 + 1.3 * u, v, 1), panelSkin, { orient: () => back });

  // ---- window arm: wide sleeve, cuff with its lining, forearm tapering to the wrist, hand round the stile ----
  const sleeve = (mask: Mask): Skin => ({ swatch: PAINT.sleeve, proj: 1, mask, shade: clothLight });
  const lining = (mask: Mask): Skin => ({ swatch: PAINT.sleeve, proj: 1, mask, shade: (p, n) => { const c = clothLight(p, n); return [c[0] * 0.62, c[1] * 0.62, c[2] * 0.64]; } });
  const shW = ray(545, 788, D + 0.02), cuffW = ray(310, 838, 2.49);
  const along = (a: V3, ax: V3, t: number): V3 => a.clone().addScaledVector(ax, t);
  // the bell hangs from the elbow and opens up and outward, toward the forearm that leaves it
  const openW = V(-0.85, 0.35, 0.38).normalize();
  const rimW = along(cuffW, openW, 0.015);
  limb(b, [shW, shW.clone().lerp(cuffW, 0.3), shW.clone().lerp(cuffW, 0.6), along(cuffW, openW, -0.05), rimW], [0.062, 0.066, 0.07, 0.076, 0.076], sleeve(sleeveMaskW), { seg: 20, sub: 4 });
  limb(b, [rimW, along(cuffW, openW, -0.03), along(cuffW, openW, -0.075)], [0.075, 0.068, 0.042], lining(sleeveMaskW), { seg: 20, sub: 3, axis: openW, inward: true });
  // the stile's free edge: the wrist passes just beyond it and the palm lies behind the leaf
  const wristW = V(-0.584, 1.265, -2.576);
  const dirW = handAtCasement.clone().sub(wristW).normalize();
  const elbowW = ray(318, 850, 2.475);
  const foreW = wristW.clone().sub(elbowW);
  const armSkinW: Skin = { swatch: PAINT.arm, proj: 1, mask: armMaskW, shade: fleshLight, face: [0.1, 0.5] };
  limb(b, [along(elbowW, foreW, -0.12), elbowW, along(elbowW, foreW, 0.5), wristW, along(wristW, dirW, 0.035)], [0.032, 0.033, 0.028, 0.0225, 0.027], armSkinW, { seg: 16, sub: 4, flat: 0.86 });
  const handSkinW: Skin = { swatch: PAINT.arm, proj: 1, mask: handMaskW, shade: fleshLight };
  hand(b, handAtCasement, dirW, V(0.875, 0, 0.484), handSkinW, -1, 0.7);

  // ---- pitcher arm: sleeve hanging forward from the shoulder, white undersleeve, wrist and fist on the handle ----
  // the fingers close on the handle at the contact; the palm lies just behind it along the forearm
  const elbowP = ray(938, 950, 2.44), shP = ray(922, 772, D + 0.02);
  const dirP = handAtPitcher.clone().sub(elbowP).normalize();
  const palmP = along(handAtPitcher, dirP, -0.026);
  const rimP = along(elbowP, dirP, 0.12);
  limb(b, [shP, shP.clone().lerp(elbowP, 0.55), elbowP, along(elbowP, dirP, 0.06), rimP], [0.056, 0.062, 0.063, 0.058, 0.053], sleeve(sleeveMaskP), { seg: 20, sub: 4 });
  limb(b, [rimP, along(rimP, dirP, -0.04), along(rimP, dirP, -0.09)], [0.052, 0.048, 0.036], lining(sleeveMaskP), { seg: 20, sub: 3, axis: dirP, inward: true });
  const wristP = along(palmP, dirP, -0.05);
  const linenCuff: Skin = { swatch: PAINT.cuff, proj: 1, mask: cuffMaskP, shade: linenLight };
  limb(b, [along(rimP, dirP, -0.06), rimP, along(rimP, dirP, 0.06), along(rimP, dirP, 0.085)], [0.034, 0.034, 0.031, 0.026], linenCuff, { seg: 16, sub: 3 });
  const handSkinP: Skin = { swatch: PAINT.hand, proj: 1, mask: handMaskP, shade: fleshLight };
  limb(b, [along(rimP, dirP, 0.06), along(rimP, dirP, 0.1), wristP, along(wristP, dirP, 0.03)], [0.027, 0.026, 0.0225, 0.025], handSkinP, { seg: 14, sub: 3, flat: 0.86 });
  // the fist closes down over the handle's top bar, which runs under the knuckles
  hand(b, palmP, dirP, V(-0.32, -0.95, -0.05), handSkinP, -1, 0, 0.84);

  return { mesh: b.build(paint, 'woman'), crown };
}
