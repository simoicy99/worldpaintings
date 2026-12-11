import * as THREE from 'three';
import { C } from './front';
import type { Studio } from './studio';

/**
 * Lateral sky: independently composed painterly brushwork that stands well behind every form,
 * out over the far field, to do two things the cleaned plate cannot do for itself off the axis.
 *
 * 1. Feather the plate's hard vertical frame edges. The front view fills the 52° field, so the
 *    canvas edges fall on the painter rays through image u≈0 (left) and u≈1 (right); off the axis
 *    those read as the two hard sides of a rectangle floating on the dome. Clusters of big tapered
 *    strokes straddle each edge ray, their soft brush ends blurring the seam into the side sky.
 * 2. Break the bilateral red/yellow sky. The side studies are read with a triangle-wave wrap, so
 *    the plate's own warm upper sky is mirrored left↔right past each edge. Broad lateral sweeps and
 *    a scatter of cloud notes, composed differently on the two sides (cool and busy to the left,
 *    warm-violet and sparse to the right), overlay that mirror so no twinned sky stands.
 *
 * Everything here carries only its own colour (paint 0 — not the projected plate), floats high in
 * the sky clear of the central forms, the arch edges and the pale pagoda back, and blocks nothing:
 * the sculptures, the five anchors and the three very different routes are untouched.
 *
 * Image coordinates have the origin at the TOP LEFT; v grows downward, the horizon is at v 0.56,
 * so the sky is v < 0.56 and smaller v is higher. Depths are forward metres (forms reach ~28 m,
 * the central mountain 46 m); these sit at 42–58 m, behind the forms and in front of the dome.
 */
export function buildSkies(s: Studio): void {
  const a = s.a;
  const g = a.group('skies');

  // A painterly sky brush along image samples [u, v, depth], carrying only its own colour. Low
  // wobble and many radial segments keep it a smooth soft-edged band (a laid sweep of paint), not
  // a serrated ribbon; the flat side faces the painter so it feathers the seam rather than tubing.
  const sweep = (name: string, samples: Array<[number, number, number]>, color: string, o: { r0: number; r1?: number; flat?: number }) => {
    const pts = samples.map(([u, v, d]) => s.P(u, v, d));
    s.stroke(name, pts, color, { flat: 0.85, taper: 0.28, wobble: 0.1, radial: 16, ...o }, g, false, 0);
  };

  // --- left frame edge (u≈0): cool and crowded, four strokes with their own slow S-curve ---
  sweep('sky:left-edge0', [[0.05, 0.52, 44], [0.0, 0.38, 44.5], [-0.04, 0.22, 45], [0.0, 0.04, 45.5]], C.fin, { r0: 2.2, r1: 1.2 });
  sweep('sky:left-edge1', [[-0.06, 0.48, 46], [-0.02, 0.33, 46], [0.04, 0.17, 46.5], [0.0, 0.02, 47]], C.teal, { r0: 1.6, r1: 0.9 });
  sweep('sky:left-edge2', [[0.09, 0.45, 43], [0.05, 0.3, 43.5], [0.02, 0.14, 44]], C.green, { r0: 1.2, r1: 0.6 });
  sweep('sky:left-edge3', [[-0.09, 0.4, 48], [-0.05, 0.26, 48], [-0.1, 0.1, 48.5]], C.turquoise, { r0: 0.9, r1: 0.5 });

  // --- right frame edge (u≈1): warm-violet and sparse, bolder and more diagonal (not the left's twin) ---
  sweep('sky:right-edge0', [[0.98, 0.52, 45], [1.02, 0.35, 45], [1.08, 0.18, 44.5], [1.04, 0.03, 44]], C.magenta, { r0: 2.4, r1: 1.3 });
  sweep('sky:right-edge1', [[1.06, 0.47, 47], [1.0, 0.3, 47], [0.96, 0.12, 47.5]], C.lilac, { r0: 1.5, r1: 0.8 });
  sweep('sky:right-edge2', [[1.11, 0.4, 43], [1.06, 0.24, 43.5], [1.1, 0.07, 44]], C.lantern, { r0: 1.1, r1: 0.6 });

  // --- lateral far sweeps over the side sky, beyond the canvas, to break the mirror (asymmetric) ---
  // left: two long cool diagonals set high, flat and broad like laid planes
  sweep('sky:far-left0', [[-0.18, 0.28, 54], [-0.34, 0.2, 55], [-0.5, 0.15, 56]], '#6c8fb0', { r0: 2.8, r1: 1.5 });
  sweep('sky:far-left1', [[-0.22, 0.12, 52], [-0.4, 0.08, 53], [-0.58, 0.07, 54]], C.teal, { r0: 1.8, r1: 1.0 });
  // right: two sweeps lower and warmer, at a different angle
  sweep('sky:far-right0', [[1.2, 0.18, 54], [1.4, 0.26, 55], [1.58, 0.3, 56]], C.lilac, { r0: 2.6, r1: 1.4 });
  sweep('sky:far-right1', [[1.24, 0.36, 52], [1.46, 0.4, 53], [1.64, 0.42, 54]], C.lantern, { r0: 1.9, r1: 1.0 });

  // --- cloud notes scattered asymmetrically across the upper sky, each a dab of its own colour ---
  const dabs: Array<[number, number, number, number, string]> = [
    // u, v, depth, radius, colour — placed high and clear of the pagoda back (u<0.26,v~0.14) and the mountain crest
    [0.14, 0.06, 52, 1.5, '#8fa9c0'],
    [0.7, 0.03, 53, 1.3, C.lilac],
    [0.88, 0.1, 50, 1.1, C.pink],
    [0.5, 0.015, 55, 1.2, C.turquoise],
    [1.14, 0.12, 49, 1.0, C.magenta],
    [-0.1, 0.16, 50, 1.2, C.green],
  ];
  dabs.forEach(([u, v, d, r, col], i) => {
    const p = s.P(u, v, d);
    // wide and thin: a flat flake of cloud, not a lozenge
    s.ellipsoid(`sky:cloud${i}`, p, [r * 2.2, r * 0.7, r * 0.45], col, g, 0);
  });
}
