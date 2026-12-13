/**
 * View of Toledo's landscape, opted into the atelier environment (AtelierSpec.landscape). It is
 * compiled into the shared env fragment shader after its helpers and called from main() for both
 * the ground (ATELIER_ROLE 0) and the far field (ATELIER_ROLE 1), in place of the default paint.
 *
 *  - Inside the frame the cleaned plate shows, feathered to nothing over its outer ~0.12 along a
 *    ragged FBM line (0.22 in the sky, with a broken wind-like edge); at and beyond every frame
 *    edge the weight is exactly zero.
 *  - Outside it, the three directional studies supply the land and sky at their own headings: the
 *    azimuth picks the study column (right u 0.06..0.96 over az 0..2.46, left mirrored, the two
 *    sides cross-fading around az 0), the elevation against a ragged ridge line picks the row.
 *    Rows past .84 are compressed, not faded, and a world-locked scrub study carries the detail.
 *  - Above that line the painted sky takes over through a rough dissolve; the zenith and the sky
 *    behind the painter come from paintedSky alone.
 *  - Within 25 m of the walk the ground is the shared world-space ground paint (no projection
 *    stretch); beyond it the studies' own brush grain stays, faded out with distance.
 *
 * Helpers are prefixed `tl` and rely only on uniforms and functions of the shared env shader.
 * Study samples use explicit LOD (textureLod) so they are safe inside non-uniform branches.
 */
export const TOLEDO_LANDSCAPE = /* glsl */ `
// the herb patch of the side study, world-locked: two rotated frames, each folded by tri() into the
// study's u .05..92 / v .83..97 range. No bending or swirl; the frames only offset the brush grain.
// Pigment is dark olive in linear light, with broad world value and hue variation and capped highlights.
vec3 tlHerb(sampler2D tex, vec2 wxz, vec2 gx, vec2 gy) {
  const mat2 R1 = mat2(0.8, 0.6, -0.6, 0.8);
  const mat2 R2 = mat2(0.6, -0.8, 0.8, 0.6);
  vec2 q1 = R1 * wxz;
  vec2 q2 = R2 * wxz;
  vec2 uv1 = vec2(mix(0.05, 0.92, tri(q1.x / 80.0)), mix(0.83, 0.97, tri(q1.y / 14.0)));
  vec2 uv2 = vec2(mix(0.05, 0.92, tri(q2.x / 80.0)), mix(0.83, 0.97, tri(q2.y / 14.0)));
  vec2 sc = vec2(0.87 / 80.0, 0.14 / 14.0);
  vec2 dx1 = (R1 * gx) * sc, dy1 = (R1 * gy) * sc;
  vec2 dx2 = (R2 * gx) * sc, dy2 = (R2 * gy) * sc;
  vec3 h1 = textureGrad(tex, atTex(uv1), vec2(dx1.x, -dx1.y), vec2(dy1.x, -dy1.y)).rgb;
  vec3 h2 = textureGrad(tex, atTex(uv2), vec2(dx2.x, -dx2.y), vec2(dy2.x, -dy2.y)).rgb;
  vec3 h = 0.5 * (h1 + h2);
  float value = atFbm(vec3(wxz * 0.05, 4.0));
  float hue = atFbm(vec3(wxz * 0.11, 5.0));
  h = h * vec3(0.16, 0.19, 0.09) * (0.75 + 0.5 * value);
  h = mix(h, vec3(0.10, 0.11, 0.05) * (0.8 + 0.4 * hue), 0.2);
  return min(h, vec3(0.12));
}

// one study row at column u: its own horizon sits at elevation hE, the rows below it are its hillside
vec3 tlRow(sampler2D tex, float u, float elev, float hE) {
  float row = uSideHz - (elev - hE) * 0.5 / max(uTan.y, 0.05);
  // past .84 the hillside is compressed toward the study's lower edge, never faded to a flat colour
  float rc = row > 0.84 ? 0.84 + 0.13 * (1.0 - exp(-(row - 0.84) / 0.13)) : row;
  vec3 s = textureLod(tex, atTex(vec2(u, clamp(rc, 0.0, 1.0))), 0.0).rgb;
  // chalk-white scrub near the study's outer edges darkens and desaturates so it blends into the plate
  float g = dot(s, vec3(0.333));
  float ed = 1.0 - smoothstep(0.0, 0.1, min(u, 1.0 - u));
  s = mix(s, vec3(g) * vec3(0.9, 0.86, 0.72), 0.5 * ed) * (1.0 - 0.2 * ed);
  // rows above the compressed band never take the herb patch, so its samples are skipped there
  if (row <= 0.84) return s;
  vec3 herb = tlHerb(tex, vW.xz, gWx, gWy);
  // generous blend as the row runs down toward the walk
  return mix(s, herb, smoothstep(0.84, 0.97, row));
}

// everything outside the plate, for direction d (elev, az radians): studies below the ridge, sky above
vec3 tlOutside(vec3 d, float elev, float az) {
  float ab = abs(az);
  // the ridge reads d.xz, so it has no seam behind the painter; it sits lower on the left toward the farmland
  float ridge = (atFbm(vec3(d.xz * 2.2, 0.7)) - 0.5) * 0.06;
  // d.x instead of az: no discontinuity where az wraps at ±pi behind the painter
  float leftDrop = 0.03 * (1.0 - smoothstep(-0.2, 0.0, d.x));
  float hE = uHorizonElev + ridge - leftDrop;
  vec3 sky = uSkyOn > 0.5 ? paintedSky(d, elev) : uEnvOn > 0.5 ? envSky(d, elev) : skyGrad(d, elev);
  // right column u 0.06..0.96 over az 0..2.46; left mirrored; the two sides cross-fade around az 0
  float t = clamp(ab / 2.46, 0.0, 1.0);
  float uR = mix(0.06, 0.96, t);
  float uL = mix(0.94, 0.04, t);
  bool hasL = uHasSide.x > 0.5;
  bool hasR = uHasSide.y > 0.5;
  float wl = hasL ? (hasR ? 1.0 - smoothstep(-0.12, 0.12, az) : 1.0) : 0.0;
  float wr = hasR ? 1.0 - wl : 0.0;
  vec3 land = sky;
  if (hasL || hasR) {
    vec3 rowL = hasL ? tlRow(uSideL, uL, elev, hE) : vec3(0.0);
    vec3 rowR = hasR ? tlRow(uSideR, uR, elev, hE) : vec3(0.0);
    land = wl * rowL + wr * rowR;
  }
  // behind the painter: the back study, its column u = .5 + atan(-d.x, d.z)*.43 runs across the rear
  // with no seam, and it takes over from the sides through a smoothstep on |az|
  if (uHasSide.z > 0.5) {
    float backW = smoothstep(1.95, 2.4, ab);
    if (backW > 0.0) {
      float ub = 0.5 + atan(-d.x, d.z) * 0.43;
      land = mix(land, tlRow(uSideB, ub, elev, hE), backW);
    }
  }
  // the rough dissolve of land into the painted sky, wide and irregular so no upper edge shows
  float rough = (atFbm(d * 9.0 + 2.0) - 0.5) * 0.08;
  return mix(land, sky, smoothstep(hE - 0.02 + rough, hE + 0.14 + rough, elev));
}

vec3 landscape(vec3 c, vec3 d) {
  float az = atan(d.x, -d.z);
  float elev = asin(clamp(d.y, -1.0, 1.0));
  vec3 col = tlOutside(d, elev, az);
  if (c.z > 1e-3) {
    vec2 uv = atUV(c);
    float e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    float jt = (atFbm(d * vec3(31.0, 63.0, 31.0) + 1.3) - 0.5) * 0.05;
    // the sky part of the plate feathers wider (~.22) along a broken, wind-like FBM edge
    float skyF = 1.0 - smoothstep(0.3, 0.5, uv.y);
    float wind = (atFbm(vec3(uv * vec2(5.0, 9.0), 2.5)) - 0.5) * 0.12 * skyF;
    // the plate: feathered inside its edges, exactly zero at and beyond them
    float w = smoothstep(0.0, mix(0.12, 0.22, skyF), e + jt + wind) * smoothstep(0.0, 0.01, e);
    if (w > 0.0) col = mix(col, texture(uPlate, atTex(clamp(uv, 0.0, 1.0))).rgb, w);
  }
#if ATELIER_ROLE == 0
  float dist = length(vW.xz - uEye.xz);
  float near = 1.0 - smoothstep(12.0, 25.0, dist);
  if (near > 0.0) col = mix(col, ground(c), near);
  // the foreground ground keeps a subtle local brush grain in olive and grey; it fades out with distance
  vec3 hi = swatch(vW.xz);
  vec3 grain = 1.0 + clamp(hi / max(uSwatchMean, vec3(0.02)), vec3(-0.6), vec3(0.8)) * 0.35;
  col *= mix(grain, vec3(1.0), smoothstep(25.0, 110.0, dist));
  // a mottled charcoal earth bed under and beside the treads, with a moss edge where green poked through
  vec2 sa = vec2(1.2, 5.2), sb = vec2(3.4, 7.8), sc = vec2(5.0, 10.4);
  vec2 pa = vW.xz - sa, ba = sb - sa;
  vec2 pb = vW.xz - sb, bb = sc - sb;
  float sd = min(length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)), length(pb - bb * clamp(dot(pb, bb) / dot(bb, bb), 0.0, 1.0)));
  float bed = 1.0 - smoothstep(1.02, 1.62, sd);
  if (bed > 0.0) {
    float mot = atFbm(vW * 9.0);
    vec3 earth = vec3(0.025, 0.023, 0.018) * (0.7 + 0.6 * mot);
    float mossEdge = smoothstep(0.0, 0.45, bed) * (1.0 - smoothstep(0.6, 1.0, bed)) * smoothstep(0.35, 0.65, mot);
    earth = mix(earth, vec3(0.05, 0.07, 0.03), 0.6 * mossEdge);
    col = mix(col, earth, bed);
  }
#endif
  return col;
}
`;
