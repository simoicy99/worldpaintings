#!/usr/bin/env node
/**
 * The shipped u2netp.onnx is a fixed-shape export: it accepts only [1,3,320,320] (a 256 request fails with
 * "Got 256 Expected 320"). Checks that the request prepared for a constrained (phone / low-memory) profile still
 * feeds the model that shape, and only the returned mask shrinks. The 320 contract comes from the recorded OrtRun error, not the file.
 */
const { saliencyShape } = await import(new URL('../src/studio/inference/protocol.ts', import.meta.url).href);

const failures = [];
const expect = (ok, msg) => ok || failures.push(msg);

for (const [w, h, constrained] of [[1000, 1500, true], [1500, 1000, true], [1000, 1500, false], [4000, 3000, true]]) {
  const s = saliencyShape(w, h, constrained);
  const tensor = [1, 3, s.size, s.size];
  expect(tensor.join() === '1,3,320,320', `${w}x${h} constrained=${constrained}: tensor ${tensor}`);
  expect(Math.max(s.outWidth, s.outHeight) === (constrained ? 256 : 320), `${w}x${h}: mask long edge ${s.outWidth}x${s.outHeight}`);
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('saliency input check: ok (tensor [1,3,320,320] on constrained and desktop; mask 256/320)');
