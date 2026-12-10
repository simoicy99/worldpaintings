import * as THREE from 'three';
import { createParisWorld } from '../index';

// Scene-local preview: same renderer settings the shared viewer promises
// (sRGB output, no tone mapping, soft PCF shadows) and the WalkableWorld contract.
const q = new URLSearchParams(location.search);
const num = (k: string, d: number): number => (q.has(k) ? Number(q.get(k)) : d);

async function main(): Promise<void> {
  const fixedW = q.has('w') ? num('w', 843) : 0;
  const fixedH = q.has('h') ? num('h', 655) : 0;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setPixelRatio(num('dpr', 1));
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const world = await createParisWorld(scene);
  const s = world.start;
  const camera = new THREE.PerspectiveCamera(num('fov', s.fov), s.aspect, 0.08, 1500);
  camera.rotation.order = 'YXZ';
  const eye = s.position[1] - world.groundY(s.position[0], s.position[2]);
  const pose = { x: num('x', s.position[0]), z: num('z', s.position[2]), yaw: num('yaw', s.yaw), pitch: num('pitch', s.pitch) };
  const apply = (): void => {
    camera.position.set(pose.x, world.groundY(pose.x, pose.z) + eye + num('lift', 0), pose.z);
    camera.rotation.set(THREE.MathUtils.degToRad(pose.pitch), THREE.MathUtils.degToRad(pose.yaw), 0);
  };
  const resize = (): void => {
    const w = fixedW || innerWidth;
    const h = fixedH || innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  addEventListener('resize', resize);

  const keys = new Set<string>();
  addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'KeyR') Object.assign(pose, { x: s.position[0], z: s.position[2], yaw: s.yaw, pitch: s.pitch });
    if (e.code === 'KeyP') console.log(JSON.stringify(pose));
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  let drag = false;
  renderer.domElement.addEventListener('pointerdown', () => (drag = true));
  addEventListener('pointerup', () => (drag = false));
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    pose.yaw += e.movementX * 0.2;
    pose.pitch = Math.max(-85, Math.min(88, pose.pitch + e.movementY * 0.2));
  });

  const hud = document.getElementById('hud')!;
  if (q.has('nohud')) hud.style.display = 'none';
  let last = performance.now();
  let frames = 0;
  const tick = (): void => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const r = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    const turn = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0);
    pose.yaw += turn * 70 * dt;
    if (f || r) {
      const a = THREE.MathUtils.degToRad(pose.yaw);
      const sp = (keys.has('ShiftLeft') ? 6 : 2.2) * dt;
      const dx = (-Math.sin(a) * f + Math.cos(a) * r) * sp;
      const dz = (-Math.cos(a) * f - Math.sin(a) * r) * sp;
      if (world.canStand(pose.x + dx, pose.z + dz)) {
        pose.x += dx;
        pose.z += dz;
      } else if (world.canStand(pose.x + dx, pose.z)) pose.x += dx;
      else if (world.canStand(pose.x, pose.z + dz)) pose.z += dz;
    }
    apply();
    renderer.render(scene, camera);
    frames++;
    if (frames === 4) {
      document.title = 'ready';
      const lm: Record<string, number[]> = {};
      for (const [k, o] of Object.entries(world.landmarks)) {
        const p = o.getWorldPosition(new THREE.Vector3()).project(camera);
        lm[k] = [+(p.x * 0.5 + 0.5).toFixed(4), +(0.5 - p.y * 0.5).toFixed(4)];
      }
      (window as unknown as Record<string, unknown>).__paris = { landmarks: lm, info: renderer.info.render, canStandOrigin: world.canStand(0, 0) };
      document.body.dataset.info = JSON.stringify((window as unknown as Record<string, unknown>).__paris);
    }
    hud.textContent = `x ${pose.x.toFixed(2)} z ${pose.z.toFixed(2)} yaw ${pose.yaw.toFixed(1)} pitch ${pose.pitch.toFixed(1)}  tris ${renderer.info.render.triangles} calls ${renderer.info.render.calls}`;
    requestAnimationFrame(tick);
  };
  tick();
}

main().catch((err) => {
  document.title = 'error';
  document.body.dataset.error = String(err && (err as Error).stack ? (err as Error).stack : err);
  console.error(err);
});
