import * as THREE from 'three';

/**
 * The orchard's sky over the frame belongs to the world's one atmospheric field.
 *
 * The far wall carries the cleaned plate inside the painter's frame: the painting's upper half with
 * its crowns taken out cell by cell (they are modelled) and the holes filled. From anywhere but the
 * painter's eye that is a printed 50 × 36 m rectangle hanging in the sky over the fence, blotched
 * with the fill and the leftover specks of the crowns, its straight frame edges against the open
 * sky. This veil stands just inside the far wall over the frame and paints the shared continuous
 * sky there: the far field's own sky function, evaluated in the painter's direction exactly as the
 * wall evaluates it round the frame, so it joins that sky without a seam (no copied colours, no
 * second cloud field). The near crowns and the fence stand in front of it, so from the lane and the
 * bank the orchard stands against one sky.
 *
 * At the painter's eye it gives way to the plate (the opening keeps the painting's own sky between
 * the stipple), except along an irregular feather inside the frame's top and side edges, where the
 * painted sky hands over to the open sky instead of stopping on a ruled line. It fades out on a
 * broken line just above the horizon, so the distant fence band keeps its paint.
 */
export function attachSkyVeil(root: THREE.Object3D): THREE.Mesh | null {
  let far: THREE.Mesh | null = null;
  root.traverse((o) => {
    if (!far && o.name === 'atelier:far-field' && (o as THREE.Mesh).isMesh) far = o as THREE.Mesh;
  });
  if (!far) return null;
  const shell: THREE.Mesh = far;
  const mat = shell.material as THREE.ShaderMaterial;
  if (!mat || !(mat as THREE.ShaderMaterial).isShaderMaterial) return null;
  const src = mat.fragmentShader;
  // the shared far-field program must still provide its sky functions and a single entry point
  if (!src.includes('vec3 envSky(') || !src.includes('vec3 skyGrad(') || src.split('void main() {').length !== 2) return null;
  const u = mat.uniforms;
  const R = (u.uRimR?.value as number) ?? 70;
  const eye = (u.uEye?.value as THREE.Vector3)?.clone() ?? new THREE.Vector3(0, 1.55, 0);
  const hz = (u.uHorizonElev?.value as number) ?? 0;
  const halfH = (u.uHalfH?.value as number) ?? 0.35;

  const fragmentShader =
    src.replace('void main() {', 'void foFarFieldMain() {') +
    /* glsl */ `
uniform float uVeilHalf;
void main() {
  vec3 d = normalize(vW - uEye);
  float elev = asin(clamp(d.y, -1.0, 1.0));
  float az = atan(d.x, -d.z);
  vec3 col = uEnvOn > 0.5 ? envSky(d, elev) : skyGrad(d, elev);
  // stepping off the painter's eye the whole veil comes in; at the eye only its edge feather
  float away = smoothstep(0.03, 0.6, length(cameraPosition - uEye));
  vec3 c = atCam(vW);
  float feather = 1.0;
  if (c.z > 1e-3) {
    vec2 uv = atUV(c);
    float e = min(min(uv.x, 1.0 - uv.x), uv.y);
    float j = (atFbm(d * vec3(17.0, 29.0, 17.0) + 6.1) - 0.5) * 0.07 + (atNoise(d * 71.0 + 3.3) - 0.5) * 0.02;
    feather = 1.0 - smoothstep(0.0, 0.03, e + j * 0.5);
    // sky-peeled band: across a broad, lobed margin inside the top and side edges the plate's own
    // sky and its fill give way to the open sky, while the painted strokes (leaf, bloom, bark,
    // saturated or dark) stay, so the canvas ends on the silhouette of its strokes, not a ruled line
    vec3 p = textureLod(uPlate, atTex(clamp(uv, 0.0, 1.0)), 0.0).rgb;
    float hi = max(p.r, max(p.g, p.b));
    float sat = (hi - min(p.r, min(p.g, p.b))) / max(hi, 1e-3);
    float stroke = max(smoothstep(0.42, 0.6, sat), 1.0 - smoothstep(0.1, 0.22, hi));
    float lobe = (atFbm(d * vec3(6.0, 9.0, 6.0) + 2.3) - 0.5) * 0.16;
    float band = 1.0 - smoothstep(0.04, 0.2, e + lobe + j);
    feather = max(feather, band * (1.0 - stroke));
  }
  float a = max(away, feather);
  // down to a broken line just above the horizon, so the far fence band keeps its paint
  float jb = (atFbm(vec3(d.x * 23.0, 1.7, d.z * 23.0)) - 0.5) * 0.02;
  a *= smoothstep(uHorizonElev + 0.006, uHorizonElev + 0.03, elev + jb);
  // and out to either side, past the plate's mirrored continuation, into the wall's own sky
  a *= 1.0 - smoothstep(uVeilHalf, uVeilHalf + 0.16, abs(az) + jb * 4.0);
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;
  const veilMat = new THREE.ShaderMaterial({
    uniforms: Object.assign({}, u, { uVeilHalf: { value: halfH + 0.24 } }),
    vertexShader: mat.vertexShader,
    fragmentShader,
    defines: { ...(mat.defines ?? {}) },
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    fog: false,
    lights: false,
  });

  // a painter-centred band just inside the far wall: from under the horizon to above the frame top
  const r = R - 0.3;
  const aMax = halfH + 0.42;
  const e0 = hz - 0.015;
  const e1 = 31 * (Math.PI / 180);
  const NA = 72;
  const NE = 24;
  const pos: number[] = [];
  for (let j = 0; j <= NE; j++) {
    const el = e0 + ((e1 - e0) * j) / NE;
    for (let i = 0; i <= NA; i++) {
      const az = -aMax + (2 * aMax * i) / NA;
      pos.push(eye.x + r * Math.sin(az), eye.y + r * Math.tan(el), eye.z - r * Math.cos(az));
    }
  }
  const index: number[] = [];
  for (let j = 0; j < NE; j++) {
    for (let i = 0; i < NA; i++) {
      const k = j * (NA + 1) + i;
      index.push(k, k + 1, k + NA + 1, k + 1, k + NA + 2, k + NA + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, veilMat);
  mesh.name = 'orchard:sky-veil';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // after the wall, before anything nearer that is itself transparent
  mesh.renderOrder = 1;
  (shell.parent ?? root).add(mesh);
  return mesh;
}
