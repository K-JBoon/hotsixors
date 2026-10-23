import assert from "node:assert/strict";
import test from "node:test";
import { castShape, threatRings, unitKit } from "../site/static/lost-in-the-nexus/nexus-board-abilities.js";

const hook = { id: "StitchesHook", kind: "line", slot: "Q", range: 12, radius: null, width: 1.25 };
const flamestrike = { id: "KaelthasFlamestrike", kind: "point", slot: "Q", range: 10.75, radius: 2, width: null };
const caster = { x: 0, y: 0, r: 0 };

test("a line runs its full range toward the aim", () => {
  const shape = castShape(hook, caster, [3, 4]);
  assert.deepEqual(shape.from, [0, 0]);
  assert.ok(Math.abs(shape.to[0] - 7.2) < 1e-9 && Math.abs(shape.to[1] - 9.6) < 1e-9);
  assert.equal(shape.width, 1.25);
});

test("a point area stays inside cast range", () => {
  assert.deepEqual(castShape(flamestrike, caster, [5, 0]).at, [5, 0]);
  assert.deepEqual(castShape(flamestrike, caster, [30, 0]).at, [10.75, 0]);
});

test("a form without its own bar uses the hero's", () => {
  const data = { heroes: { Stitches: { attackRange: 1.5, abilities: [hook] } }, units: { HeroOther: [flamestrike] } };
  assert.deepEqual(unitKit(data, "HeroStitchesAlt", "Stitches").abilities, [hook]);
  assert.deepEqual(unitKit(data, "HeroOther", "Stitches").abilities, [flamestrike]);
});

test("abilities with one range share a ring", () => {
  const rings = threatRings({ attackRange: 1.5, abilities: [hook, { ...hook, id: "Hand", slot: "Active" }, flamestrike] }, 1);
  assert.deepEqual(rings.map((r) => r.label), ["AA 1.5", "Q/1 12", "Q 10.75"]);
  assert.equal(rings[0].radius, 2.5);
});
