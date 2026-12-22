import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { burstPeak, emitterMesh, isFlipbook, population, shape } from "../site/static/lost-in-the-nexus/nexus-particles.js";

function makeRng(seed = 123456) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const BASE_SPEC = {
  at: [1, 2, 3],
  rate: 10,
  max: 20,
  area: 0,
  size: [2, 4, 6],
  radius: 1.5,
  speed: [2, 2],
  spread: [0, 0],
  life: [1, 1],
  gravity: -2,
  drag: 1,
  scale: [[0.5, 1, 0.5], [0.5, 1, 0.5]],
  spin: [[0, 0], [0, 0]],
  colour: [
    [[255, 128, 0, 0], [255, 128, 0, 200], [255, 128, 0, 0]],
    [[255, 128, 0, 0], [255, 128, 0, 200], [255, 128, 0, 0]],
  ],
  mid: [0.5, 0.5, 0.5],
  hold: [0, 0, 0],
  grid: [1, 1],
  blend: 2,
};

test("shape matches M3 PAR_ emission area volumes", () => {
  const rng = makeRng(42);
  const spec = { size: [4, 2, 6], radius: 3 };

  assert.deepEqual(shape({ ...spec, area: 0 }, rng), [0, 0, 0]);

  for (let i = 0; i < 200; i++) {
    const [x, y, z] = shape({ ...spec, area: 1 }, rng);
    assert.ok(Math.abs(x) <= 2 && Math.abs(y) <= 1 && z === 0, "plane");
  }

  for (let i = 0; i < 200; i++) {
    const [x, y, z] = shape({ ...spec, area: 2 }, rng);
    assert.ok(Math.hypot(x, y, z) <= 3 + 1e-9, "sphere radius");
  }

  let maxBoxX = 0;
  let maxBoxZ = 0;
  for (let i = 0; i < 200; i++) {
    const [x, y, z] = shape({ ...spec, area: 3, radius: 0.1 }, rng);
    assert.ok(Math.abs(x) <= 2 && Math.abs(y) <= 1 && Math.abs(z) <= 3, "box");
    maxBoxX = Math.max(maxBoxX, Math.abs(x));
    maxBoxZ = Math.max(maxBoxZ, Math.abs(z));
  }
  assert.ok(maxBoxX > 1 && maxBoxZ > 1.5, "box uses size rather than radius");

  let maxCylR = 0;
  let maxCylZ = 0;
  for (let i = 0; i < 200; i++) {
    const [x, y, z] = shape({ ...spec, area: 4, size: [0.1, 0.1, 6], radius: 3 }, rng);
    assert.ok(Math.hypot(x, y) <= 3 + 1e-9 && Math.abs(z) <= 3 + 1e-9, "cylinder");
    maxCylR = Math.max(maxCylR, Math.hypot(x, y));
    maxCylZ = Math.max(maxCylZ, Math.abs(z));
  }
  assert.ok(maxCylR > 1.5 && maxCylZ > 1.5, "cylinder spans radius and height");

  let maxDiscR = 0;
  for (let i = 0; i < 200; i++) {
    const [x, y, z] = shape({ ...spec, area: 5, size: [0.1, 0.1, 0.1], radius: 3 }, rng);
    assert.ok(Math.hypot(x, y) <= 3 + 1e-9 && z === 0, "disc");
    maxDiscR = Math.max(maxDiscR, Math.hypot(x, y));
  }
  assert.ok(maxDiscR > 1.5, "disc spans radius");
});

test("population and burstPeak handle empty births and zero rates safely", () => {
  assert.equal(population({ ...BASE_SPEC, rate: 0 }), 0);
  assert.equal(population({ ...BASE_SPEC, max: 0 }), 0);
  assert.equal(population({ ...BASE_SPEC, births: [] }), 0);
  assert.equal(population({ ...BASE_SPEC, births: [0, 0.2, 0.4] }), 3);
  assert.equal(burstPeak({ ...BASE_SPEC, births: [] }), 0);
  assert.equal(burstPeak({ ...BASE_SPEC, births: [0.2, 0.5], life: [1, 2] }), 0.9);
});

test("isFlipbook distinguishes animated flipbooks from small variant sheets", () => {
  assert.equal(isFlipbook({ grid: [1, 1] }), false);
  assert.equal(isFlipbook({ grid: [2, 2] }), false);
  assert.equal(isFlipbook({ grid: [2, 4] }), false);
  assert.equal(isFlipbook({ grid: [4, 4] }), true);
  assert.equal(isFlipbook({ grid: [4, 6] }), true);
  assert.equal(isFlipbook({ grid: [8, 8] }), true);
  assert.equal(isFlipbook({ grid: [8, 8], flipbook: false }), false);
  assert.equal(isFlipbook({ grid: [2, 2], flipbook: true }), true);
});

test("emitterMesh scales and rotates non-oriented placements and configures blend modes", () => {
  const tex = new THREE.Texture();
  const mesh = emitterMesh(BASE_SPEC, tex, [{ x: 10, y: 20, z: 5, r: Math.PI / 2, s: 2 }]);
  assert.ok(mesh);

  // Game at [1, 2, 3] -> world [1, 3, -2], rotated +90 deg around Y -> [-2, 3, -1], scaled by 2 -> [-4, 6, -2]
  const origin = mesh.geometry.getAttribute("aOrigin");
  assert.ok(Math.abs(origin.getX(0) - (10 - 4)) < 1e-5);
  assert.ok(Math.abs(origin.getY(0) - (5 + 6)) < 1e-5);
  assert.ok(Math.abs(origin.getZ(0) - (-20 - 2)) < 1e-5);

  const speed = mesh.geometry.getAttribute("aSpeed");
  assert.ok(Math.abs(speed.getX(0) - 4) < 1e-5);

  const scale = mesh.geometry.getAttribute("aScale");
  assert.ok(Math.abs(scale.getX(0) - 1) < 1e-5);
  assert.ok(Math.abs(scale.getY(0) - 2) < 1e-5);

  // Additive (blend 2/3) uses AdditiveBlending with uBlendMode = 1 (no double alpha multiplication).
  assert.equal(mesh.material.blending, THREE.AdditiveBlending);
  assert.equal(mesh.material.premultipliedAlpha, false);
  assert.equal(mesh.material.uniforms.uBlendMode.value, 1);

  // BlendAdd (blend 7) uses premultiplied NormalBlending with uBlendMode = 2.
  const blendAddMesh = emitterMesh({ ...BASE_SPEC, blend: 7 }, tex, [{ x: 0, y: 0, z: 0, r: 0 }]);
  assert.equal(blendAddMesh.material.blending, THREE.NormalBlending);
  assert.equal(blendAddMesh.material.premultipliedAlpha, true);
  assert.equal(blendAddMesh.material.uniforms.uBlendMode.value, 2);

  // Alpha blend (blend 1) wires shared height fog uniforms.
  const fog = { color: new THREE.Color(0.2, 0.3, 0.4), params: new THREE.Vector3(0.05, 0.2, 1) };
  const smokeMesh = emitterMesh({ ...BASE_SPEC, blend: 1 }, tex, [{ x: 0, y: 0, z: 0, r: 0 }], { fog });
  assert.equal(smokeMesh.material.uniforms.uBlendMode.value, 0);
  assert.equal(smokeMesh.material.uniforms.uFogColor.value, fog.color);
  assert.equal(smokeMesh.material.uniforms.uFogParams.value, fog.params);
});

test("emitterMesh collapses 8x8 flipbook grid when texture is a tiny 1x1 sprite", async () => {
  const smallTex = new THREE.Texture();
  smallTex.userData.ready = Promise.resolve({ width: 128, height: 128 });
  const smallMesh = emitterMesh({ ...BASE_SPEC, grid: [8, 8] }, smallTex, [{ x: 0, y: 0, z: 0, r: 0 }]);
  await smallTex.userData.ready;
  assert.deepEqual(smallMesh.material.uniforms.uGrid.value.toArray(), [1, 1]);
  assert.equal(smallMesh.material.uniforms.uFlipbook.value, 0);

  const realFlipbookTex = new THREE.Texture();
  realFlipbookTex.userData.ready = Promise.resolve({ width: 512, height: 512 });
  const realMesh = emitterMesh({ ...BASE_SPEC, grid: [8, 8] }, realFlipbookTex, [{ x: 0, y: 0, z: 0, r: 0 }]);
  await realFlipbookTex.userData.ready;
  assert.deepEqual(realMesh.material.uniforms.uGrid.value.toArray(), [8, 8]);
  assert.equal(realMesh.material.uniforms.uFlipbook.value, 1);
});
