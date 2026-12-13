import { Builder, quadTex, type Rect, type UVFn } from './geo';
import { add, len, mix, mul, norm, sub, type V3 } from './layout';

/** The footboard panel as a raised frame of rails around six field boards. */
export interface FootboardSpec {
  bl: V3; br: V3; tr: V3; tl: V3; // painted corners; tl and tr sit on the arch
  arch: number; // crown rise at the centre
  thick: V3; // front-to-back vector along the bed
  hint: V3; // along the bed, for the crest line
  back: UVFn; // clean reverse
  edge: UVFn; // ochre wood on the edges
  crest: Rect; // ink strip for the crest line
}

const RAIL = 0.01; // rails stand this far proud of the panel, toward the viewer
const FIELD = 0.004; // field boards are set in from the panel plane
const GROOVE = 0.002; // extra depth at each plank joint
const BACK_SET = 0.008; // reverse field sunk toward the bedding
const BEV = 0.02; // rail bevel width, in panel height
const LOW = 0.15; // top of the lower rail, in panel height
const CAP = 0.86; // bottom of the cap rail, in panel height
const EDGE = 0.03; // rails fade to the panel plane at the stiles
const JOINT_HALF = 0.0025; // half a plank joint in metres, so each joint is 5 mm wide
const JOINTS = [0.165, 0.34, 0.47, 0.63, 0.79]; // irregular joints: six field boards

// painted wood, in canvas pixels: honey cross grain on the rails, upright grain in the field
const CAP_GRAIN = quadTex([[1081, 974], [1467, 935], [1467, 903], [1081, 937]]);
const LOW_GRAIN = quadTex([[1081, 979], [1467, 940], [1467, 908], [1081, 942]]); // 5 px below the cap's grain
const FIELD_GRAIN = quadTex([[1067, 883], [1475, 848], [1470, 530], [1063, 549]]);

/** Global panel coordinates (u across 0..1, v height 0..1) to canvas pixels; never patch-local. */
const frontUV = (p: V3, u: number, v: number): ReturnType<UVFn> => {
  if (v < LOW) return LOW_GRAIN(p, u, v / LOW);
  if (v > CAP) return CAP_GRAIN(p, u, (v - CAP) / (1 - CAP));
  return FIELD_GRAIN(p, u, (v - LOW) / (CAP - LOW));
};

const ramp = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/**
 * Footboard joinery.  All relief runs along `thick`, so the painted face stays
 * on the painted plane's own coordinates and the joints sit inside the ochre.
 */
export function footboard(b: Builder, s: FootboardSpec): void {
  const { bl, br, tl, tr, arch, thick } = s;
  const unit = norm(thick);
  const jw = JOINT_HALF / len(sub(br, bl));
  const flat = (u: number, v: number): V3 => mix(mix(bl, br, u), mix(tl, tr, u), v);
  const rise = (p: V3, u: number, v: number): V3 => [p[0], p[1] + arch * Math.pow(Math.sin(Math.PI * u), 1.1) * v, p[2]];
  const shift = (p: V3, d: number): V3 => add(p, mul(unit, d));
  // 1 across a field board, 0 on a rail, easing through the bevel
  const field = (v: number): number => ramp((v - (LOW - BEV)) / BEV) * (1 - ramp((v - CAP) / BEV));
  const taper = (u: number): number => ramp(u / EDGE) * ramp((1 - u) / EDGE);
  const groove = (u: number): number => {
    let g = 0;
    for (const j of JOINTS) g = Math.max(g, 1 - Math.abs(u - j) / jw);
    return Math.max(0, g);
  };
  // grooves die out exactly at LOW and CAP, so they meet the rails flush
  const seat = (v: number): number => Math.sin(Math.PI * Math.min(1, Math.max(0, (v - LOW) / (CAP - LOW))));
  const frontD = (u: number, v: number): number => {
    const rail = -RAIL * taper(u);
    return rail + (FIELD - rail) * field(v) + GROOVE * groove(u) * seat(v);
  };

  // one u sampling for every row: 4 per board, 2 across each joint (joint edges included)
  const spans: [number, number, number][] = [];
  let from = 0;
  for (const j of JOINTS) {
    spans.push([from, j - jw, 4], [j - jw, j + jw, 2]);
    from = j + jw;
  }
  spans.push([from, 1, 4]);
  const US: number[] = [];
  for (const [a, c, n] of spans) for (let i = 0; i < n; i += 1) US.push(a + ((c - a) * i) / n);
  US.push(1);
  const NU = US.length - 1;
  // one v sampling for every column: the bevels, LOW and CAP, and three rows of field between them
  const VS = [0, LOW - BEV, LOW, LOW + (CAP - LOW) / 3, LOW + (2 * (CAP - LOW)) / 3, CAP, CAP + BEV, 1];
  const NV = VS.length - 1;
  // grid index to the shared samples; the builder's grid is uniform, so index i sits at i / n
  const at = (lu: number): number => US[Math.round(lu * NU)];
  const vAt = (lv: number): number => VS[Math.round(lv * NV)];

  const face = (u: number, v: number): V3 => shift(rise(flat(u, v), u, v), frontD(u, v));
  const back = (u: number, v: number): V3 => shift(rise(add(flat(u, v), thick), u, v), -BACK_SET * field(v));

  b.patch(bl, br, tr, tl, NU, NV, (_p, lu, lv) => frontUV(flat(at(lu), vAt(lv)), at(lu), vAt(lv)),
    (_p, lu, lv) => face(at(lu), vAt(lv)));
  b.patch(add(bl, thick), add(br, thick), add(tr, thick), add(tl, thick), NU, NV,
    (_p, lu, lv) => s.back(add(flat(at(lu), vAt(lv)), thick), at(lu), vAt(lv)),
    (_p, lu, lv) => back(at(lu), vAt(lv)));

  // closing edges: each runs from the face's relief to the reverse, on the same u and v samples
  b.patch(tl, tr, add(tr, thick), add(tl, thick), NU, 1, s.edge, (_p, lu, t) => {
    const u = at(lu);
    return shift(add(rise(flat(u, 1), u, 1), mul(thick, t)), (1 - t) * frontD(u, 1) + t * (-BACK_SET * field(1)));
  });
  b.patch(bl, br, add(br, thick), add(bl, thick), NU, 1, s.edge, (_p, lu, t) => {
    const u = at(lu);
    return shift(add(flat(u, 0), mul(thick, t)), (1 - t) * frontD(u, 0) + t * (-BACK_SET * field(0)));
  });
  const stile = (a: V3, c: V3, su: number): void => {
    b.patch(a, add(a, thick), add(c, thick), c, 1, NV, s.edge, (_p, t, lv) => {
      const v = vAt(lv);
      return shift(add(flat(su, v), mul(thick, t)), (1 - t) * frontD(su, v) + t * (-BACK_SET * field(v)));
    });
  };
  stile(bl, tl, 0);
  stile(br, tr, 1);

  // the drawn crest line, on the reverse edge the canvas does not show
  const crest: V3[] = [];
  for (let i = 0; i <= 10; i += 1) {
    const t = 0.03 + 0.094 * i;
    crest.push(add(rise(mix(tl, tr, t), t, 1), add(thick, [0, -0.006, 0])));
  }
  b.line(crest, [0.008, 0.012, 0.007, 0.011, 0.009], s.crest, s.hint, 0.004);
}
