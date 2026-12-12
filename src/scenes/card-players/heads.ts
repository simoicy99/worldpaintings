import * as THREE from 'three';
import { loadPortraits, type CardPlayersVariant, type Portraits as SharedPortraits, type PortraitInfo } from '../../atelier/portrait';
import { cone, ellipsoid, Field } from './sculpt';

/**
 * The four heads.
 *
 * They come from the shared portrait renderer (src/atelier/portrait, a separate author's module):
 * `loadPortraits('card-players')` gives Cézanne-specific heads painted from a four-row orthographic
 * study, placed here by their crown-chin centre, horizontal facing, height and bow. This file only
 * says where each man's head is and where he looks (fitted to the painted ear, eyes, nose, mouth and
 * chin of each face, see HEADS), builds the frame the hats, neck and pipe hang from, and keeps a
 * plain stand-in skull for the case where the portrait module is absent or fails to load.
 */

export type PortraitVariant = CardPlayersVariant;
export type Portraits = SharedPortraits<CardPlayersVariant>;

const OUR_VARIANTS: readonly PortraitVariant[] = ['left-player', 'center-player', 'right-player', 'observer'];

/**
 * The Cézanne pack, explicitly: `loadPortraits('card-players')`, accepted only if the handle really
 * is that pack, carries all four men and shows painted (or vertex-painted) heads. Anything else (a
 * placeholder set, another picture's pack, a failure) is released and the plain stand-ins are used,
 * with a warning: no other world's faces ever stand in for these men.
 */
export async function loadCardPortraits(): Promise<Portraits | null> {
  try {
    const p = await loadPortraits('card-players');
    const complete = p.pack === 'card-players' && OUR_VARIANTS.every((v) => p.variants.includes(v));
    if (complete && p.quality !== 'placeholder') return p;
    console.warn(`card-players: portrait pack not usable (pack ${p.pack}, quality ${p.quality}); using plain stand-ins`);
    p.dispose();
  } catch (e) {
    console.warn('card-players: portrait heads unavailable, using plain stand-ins', e);
  }
  return null;
}

export interface HeadSpec {
  variant: PortraitVariant;
  center: THREE.Vector3;
  facing: THREE.Vector3;
  height: number;
  bow: number;
  skin: string;
  hair: string;
  moustache: boolean;
}

/**
 * Head placements fitted to the canvas (painter's camera, landmark reprojection within 4-10 px of
 * 1680): ear, eyes, nose tip, mouth and chin of each face at the depth the plan gives the man, the
 * head held near natural size (crown-chin 0.235-0.24 m) so the skull fits inside its hat.
 */
export const HEADS: Record<'left' | 'center' | 'right' | 'observer', HeadSpec> = {
  // bent over his cards, face turned three-quarters toward the painter
  left: { variant: 'left-player', center: new THREE.Vector3(-0.379, 1.21, -3.36), facing: new THREE.Vector3(0.778, 0, 0.628), height: 0.237, bow: 0.3, skin: '#a8664a', hair: '#3a2a20', moustache: true },
  // head low over the cards in his hands
  center: { variant: 'center-player', center: new THREE.Vector3(0.099, 1.127, -3.86), facing: new THREE.Vector3(-0.157, 0, 0.988), height: 0.238, bow: 0.47, skin: '#b47a58', hair: '#2a211c', moustache: false },
  // pure profile looking along the table
  right: { variant: 'right-player', center: new THREE.Vector3(0.545, 1.183, -3.42), facing: new THREE.Vector3(-1, 0, -0.008), height: 0.235, bow: 0.24, skin: '#9a5a3c', hair: '#231b18', moustache: true },
  // standing, eyes lowered to the left player's hand
  observer: { variant: 'observer', center: new THREE.Vector3(-0.39, 1.677, -4.33), facing: new THREE.Vector3(0.128, 0, 0.992), height: 0.235, bow: 0.36, skin: '#a0603e', hair: '#2e231d', moustache: true },
};

/** the head's own frame: right, up and forward with the bow applied; `at` maps head-local metres */
export interface HeadFrame {
  r: THREE.Vector3;
  u: THREE.Vector3;
  f: THREE.Vector3;
  at(right: number, up: number, fwd: number): THREE.Vector3;
}

export function headFrame(h: HeadSpec): HeadFrame {
  const f0 = h.facing.clone().setY(0).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const r = new THREE.Vector3().crossVectors(f0, up).normalize();
  const c = Math.cos(h.bow);
  const s = Math.sin(h.bow);
  const f = f0.clone().multiplyScalar(c).addScaledVector(up, -s);
  const u = up.clone().multiplyScalar(c).addScaledVector(f0, s);
  const k = h.height / 0.23;
  return {
    r,
    u,
    f,
    at: (a, b, d) => h.center.clone().addScaledVector(r, a * k).addScaledVector(u, b * k).addScaledVector(f, d * k),
  };
}

/** the variant a head the portrait handle returned actually shows (it substitutes unknown names) */
export function portraitVariant(o: THREE.Object3D): string | undefined {
  return (o.userData.portrait as PortraitInfo | undefined)?.variant;
}

/** region ids of the stand-in head */
export const HEAD_SKIN = 7;
export const HEAD_HAIR = 8;

/**
 * Plain stand-in head (portrait module missing): skull, jaw, brow, nose and ears as one smooth
 * volume, hair over the crown and back. No painted features: from the painter's eye it carries
 * Cézanne's face like everything else.
 */
export function standInHead(h: HeadSpec): Field {
  const F = headFrame(h);
  const fld = new Field(0.03);
  const ax = [F.r, F.u, F.f] as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const skin = { region: HEAD_SKIN };
  fld.add(
    ellipsoid(F.at(0, 0.018, -0.012), [0.072, 0.098, 0.096], { ...skin, axes: ax, k: 0.02 }),
    ellipsoid(F.at(0, -0.055, 0.03), [0.056, 0.058, 0.062], { ...skin, axes: ax, k: 0.035 }),
    ellipsoid(F.at(0, -0.097, 0.052), [0.03, 0.024, 0.024], { ...skin, axes: ax, k: 0.025 }),
    cone(F.at(-0.036, 0.026, 0.07), F.at(0.036, 0.026, 0.07), 0.014, 0.014, { ...skin, k: 0.02 }),
    cone(F.at(0, 0.012, 0.078), F.at(0, -0.032, 0.098), 0.011, 0.015, { ...skin, k: 0.012 }),
    ellipsoid(F.at(0.071, -0.012, -0.036), [0.012, 0.03, 0.019], { ...skin, axes: ax, k: 0.01 }),
    ellipsoid(F.at(-0.071, -0.012, -0.036), [0.012, 0.03, 0.019], { ...skin, axes: ax, k: 0.01 }),
    cone(F.at(0, -0.06, -0.035), F.at(0, -0.16, -0.05), 0.052, 0.056, { ...skin, k: 0.03 }),
    ellipsoid(F.at(0, 0.034, -0.024), [0.076, 0.094, 0.094], { region: HEAD_HAIR, axes: ax, k: 0.012 }),
  );
  if (h.moustache) fld.add(ellipsoid(F.at(0, -0.052, 0.088), [0.032, 0.011, 0.012], { region: HEAD_HAIR, axes: ax, k: 0.008 }));
  return fld;
}
