import assert from "node:assert/strict";
import test from "node:test";
import { buildCatalogIndex } from "../scripts/lib/weapon-timing.ts";
import { buildVfxIndex, castAnims, modelFile } from "../scripts/lib/ability-vfx.ts";

const index = buildCatalogIndex([{ content: `<Catalog>
  <CActorMissile id="StormMissile" default="1"><Model value="##unitName##" /></CActorMissile>
  <CActorMissile id="BoltMissile" parent="StormMissile" unitName="BoltUnit" />
  <CModel id="BoltUnit"><Model value="Assets\\Bolt.m3" /></CModel>
  <CActorModel id="Tentacle">
    <On Terms="Effect.HookLaunch.Start; At Caster" Send="Create" />
    <On Terms="ActorCreation" Send="Create TentacleTip" />
  </CActorModel>
  <CModel id="Tentacle"><Model value="Assets\\Hook.m3" /></CModel>
</Catalog>` }]);

test("actor models resolve id and unit name tokens", () => {
  assert.deepEqual(modelFile(index, "BoltMissile"), { model: "BoltUnit", file: "Assets\\Bolt.m3" });
  assert.deepEqual(modelFile(index, "Tentacle"), { model: "Tentacle", file: "Assets\\Hook.m3" });
});

test("actors index by the event that creates them", () => {
  const vfx = buildVfxIndex(index);
  assert.deepEqual(vfx.byTrigger.get("Effect:HookLaunch"), [{ actor: "Tentacle", kind: "Effect", id: "HookLaunch", at: "caster" }]);
  assert.deepEqual(vfx.creates.get("Tentacle"), ["TentacleTip"]);
  assert.deepEqual(vfx.missiles.get("BoltUnit"), ["BoltMissile"]);
});

test("cast anims prefer the cast start bracket over the precast play", () => {
  const anims = castAnims(buildCatalogIndex([{ content: `<Catalog>
  <CActorUnit id="HeroStitches">
    <On Terms="Abil.StitchesHook.SourcePrecast; !HasStatus Precast" Send="AnimPlay Spell Spell,A,Start" />
    <On Terms="Abil.StitchesHook.SourceCastStart" Send="AnimBracketStart Channel Spell,A,Start Spell,A,Stand Spell,A,End OpeningPlayForever" />
    <On Terms="Abil.StitchesSlam.SourceCastStart" Send="AnimPlay Spell Spell,E 0 -1.000000" />
    <On Terms="Abil.StitchesSlam.SourceCastStop" Send="AnimClear Spell" />
  </CActorUnit>
</Catalog>` }]));
  assert.deepEqual(Object.fromEntries(anims.get("HeroStitches") ?? []), {
    StitchesHook: { clips: [["Spell", "A", "Start"], ["Spell", "A", "Stand"]], bracket: true },
    StitchesSlam: { clips: [["Spell", "E"]], bracket: false },
  });
});
