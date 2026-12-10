import * as THREE from 'three';
import { ray } from './calib';
import { Builder, type Skin } from './geo';
import { SW } from './still';

export const WOMAN = { x: -0.07, z: -2.45, r: 0.36 };

/**
 * The woman as closed volumes: bell skirt, jacket with peplum, linen cape and hood,
 * both arms reaching their contacts (casement stile, pitcher handle).  The painter's
 * side carries the canvas paint; flank and back are the matching cloth swatches.
 */
export function buildWoman(paint: THREE.Material, handAtCasement: THREE.Vector3, handAtPitcher: THREE.Vector3): { mesh: THREE.Mesh; crown: THREE.Vector3 } {
  const b = new Builder();
  const zw = WOMAN.z;
  const D = -zw;
  const X = (px: number): number => ((px - 733.5) / 2310) * D;

  // skirt: hidden behind the carpet and basin on the painter's right
  const skirt: Skin = { swatch: SW.ultramarine, proj: 1, mask: (px, py) => ((px < 690 || py < 1168) && px < 872 ? 1 : 0) };
  b.lathe([[0.35, 0], [0.32, 0.18], [0.288, 0.36], [0.218, 0.75], [0.181, 0.95], [0.15, 1.05]], (y) => [X(650) + 0.047 * y, zw], skirt, {
    squash: 0.8, seg: 36, sub: 4, wobble: (u, v) => 1 + 0.035 * (1 - v) * Math.sin(u * Math.PI * 22),
  });
  const jacket: Skin = { swatch: SW.jacket, proj: 1, mask: (px) => (px < 880 ? 1 : 0) };
  b.lathe([[0.218, 0.92], [0.197, 0.985], [0.16, 1.06]], () => [X(694), zw], jacket, { squash: 0.8, seg: 28, wobble: (u) => 1 + 0.03 * Math.sin(u * Math.PI * 16) });
  b.lathe([[0.16, 1.03], [0.17, 1.2], [0.16, 1.33], [0.075, 1.44]], (y) => [X(700), zw + 0.05 * (y - 1.03)], jacket, { squash: 0.72, seg: 24 });

  // linen cape: a wide shallow cone that droops toward the painter
  const linen: Skin = { swatch: SW.linen, proj: 1 };
  b.lathe([[0.295, 1.24], [0.21, 1.34], [0.08, 1.45]], () => [X(717), zw + 0.01], linen, {
    squash: 0.8, seg: 32, sub: 4, warp: (p, _lx, lz) => { p.y -= 0.6 * Math.max(lz, -0.05); },
  });

  // hood: its crown is the measured anchor
  const crown = ray(768, 353, D - 0.02);
  const hb = 1.29, ht = crown.y;
  const hy = (y: number): number => hb + ((y - hb) * (ht - hb)) / (1.624 - hb);
  const hoodProfile: Array<[number, number]> = ([[0.165, 1.29], [0.16, 1.38], [0.155, 1.47], [0.14, 1.54], [0.1, 1.595], [0.045, 1.618], [0, 1.624]] as Array<[number, number]>).map(([r, y]) => [r, hy(y)]);
  b.lathe(hoodProfile, (y) => {
    const t = Math.max(0, (y - hb) / (ht - hb));
    return [X(714) + (crown.x - X(714)) * t * t, crown.z];
  }, linen, { squash: 0.9, seg: 28, sub: 3 });

  // arms
  const sleeve: Skin = { swatch: SW.jacket, proj: 1 };
  const skin: Skin = { swatch: SW.skin, proj: 1 };
  const rs = ray(470, 770, D + 0.03), re = ray(300, 830, D + 0.11);
  b.tube(rs, re, 0.085, 0.1, sleeve);
  const rc = ray(322, 812, D + 0.11);
  b.tube(rc, handAtCasement, 0.042, 0.03, skin, 12, 6);
  b.ellipsoid(handAtCasement, 0.036, 0.05, 0.036, skin, 10);
  const ls = ray(905, 800, D - 0.03), le = ray(945, 950, D - 0.15);
  b.tube(ls, le, 0.08, 0.072, sleeve);
  b.tube(le, handAtPitcher, 0.042, 0.032, skin, 12, 4);
  b.ellipsoid(handAtPitcher, 0.04, 0.045, 0.04, skin, 10);

  return { mesh: b.build(paint, 'woman'), crown };
}
