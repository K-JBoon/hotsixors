import assert from "node:assert/strict";
import test from "node:test";
import { extractScaling, scalingRows } from "../scripts/lib/battleground-xml.ts";
import { valueAt } from "../site/static/js/scaling.js";

const level = (life: number, basic: number, ability: number) => `
    <VeterancyLevelArray MinVeterancyXP="1">
      <Modification>
        <DamageDealtScaled index="Basic" value="${basic}" />
        <DamageDealtScaled index="Ability" value="${ability}" />
        <VitalMaxArray index="Life" value="${life}" />
      </Modification>
    </VeterancyLevelArray>`;

const behavior = (id: string, first: string) => `
  <CBehaviorVeterancy id="${id}">
    ${first}
    ${level(150, 2.5, 5).repeat(5)}
    ${level(225, 3.75, 7.5).repeat(5)}
  </CBehaviorVeterancy>`;

const consts = new Map<string, string>();

test("first entry reached at 0 XP: brackets start at minute 1", () => {
  const xml = behavior("HellbatScaling", "<VeterancyLevelArray />");
  const { life, basic, ability } = extractScaling([xml], ["HellbatScaling"], consts);
  assert.deepEqual(life, [
    { fromMinute: 1, toMinute: 5, perMinute: 150 },
    { fromMinute: 6, toMinute: null, perMinute: 225 },
  ]);
  assert.deepEqual(basic?.map(b => b.perMinute), [2.5, 3.75]);
  assert.deepEqual(ability?.map(b => b.perMinute), [5, 7.5]);
  assert.equal(valueAt(4000, life!, 10), 4000 + 5 * 150 + 5 * 225);
});

test("TempleGuardianScaling: empty first entry costs 1 XP, so brackets start at minute 2", () => {
  const xml = behavior("TempleGuardianScaling", `<VeterancyLevelArray MinVeterancyXP="1" />`);
  const { life } = extractScaling([xml], ["TempleGuardianScaling"], consts);
  assert.deepEqual(life, [
    { fromMinute: 2, toMinute: 6, perMinute: 150 },
    { fromMinute: 7, toMinute: null, perMinute: 225 },
  ]);
  assert.equal(valueAt(4000, life!, 0), 4000);
  assert.equal(valueAt(4000, life!, 1), 4000);
  assert.equal(valueAt(4000, life!, 10), 5650);
  assert.equal(valueAt(4000, life!, 12), 4000 + 5 * 150 + 6 * 225);
});

test("indexed entries patch the base array", () => {
  const base = behavior("CoreScaling", `<VeterancyLevelArray MinVeterancyXP="1" />`);
  const patch = `<CBehaviorVeterancy id="CoreScaling">
    <VeterancyLevelArray index="1"><Modification><VitalMaxArray index="Life" value="405" /></Modification></VeterancyLevelArray>
  </CBehaviorVeterancy>`;
  const { life } = extractScaling([patch, base], ["CoreScaling"], consts);
  assert.deepEqual(life?.slice(0, 2), [
    { fromMinute: 2, toMinute: 2, perMinute: 405 },
    { fromMinute: 3, toMinute: 6, perMinute: 150 },
  ]);
});

test("valueAt sums each bracket up to the minute", () => {
  const brackets = [
    { fromMinute: 1, toMinute: 5, perMinute: 10 },
    { fromMinute: 8, toMinute: null, perMinute: 1 },
  ];
  assert.deepEqual([0, 3, 5, 7, 8, 30].map(m => valueAt(100, brackets, m)), [100, 130, 150, 150, 151, 173]);
});

test("summary rows come from the brackets", () => {
  const xml = behavior("TempleGuardianScaling", `<VeterancyLevelArray MinVeterancyXP="1" />`);
  assert.deepEqual(scalingRows(extractScaling([xml], ["TempleGuardianScaling"], consts)), [
    { label: "Life", summary: "+150/min 2-6, +225/min 7+" },
    { label: "Basic damage", summary: "+2.5/min 2-6, +3.75/min 7+" },
  ]);
  assert.deepEqual(scalingRows({ life: [{ fromMinute: 1, toMinute: null, perMinute: 405 }] }), [{ label: "Life", summary: "+405/min" }]);
});
