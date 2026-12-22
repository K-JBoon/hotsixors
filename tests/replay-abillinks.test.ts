import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import * as path from "node:path";
import test from "node:test";
import { buildAbilCatalogFromFiles } from "../scripts/gen-replay-abillinks.ts";

test("ability link catalog is 0-indexed and claims ##abil## from CActorRange", () => {
  const { pos } = buildAbilCatalogFromFiles([
    {
      file: "core.stormmod/base.stormdata/gamedata/abildata.xml",
      xml: `<Catalog>
        <CAbilEffectTarget default="1" />
        <CAbilStop default="1" />
        <CAbilMove default="1" />
        <CAbilEffectTarget id="Taunt" />
        <CAbilStop id="stop" />
        <CAbilStop id="HoldFire" />
        <CAbilMove id="move" />
      </Catalog>`,
    },
    {
      file: "core.stormmod/base.stormdata/gamedata/actordata.xml",
      xml: `<Catalog>
        <CActorRange default="1" id="RangeAbil">
          <Abil Link="##abil##" />
          <On Terms="Abil.##abil##.TargetOn" Send="Create" />
        </CActorRange>
      </Catalog>`,
    },
    {
      file: "core.stormmod/base.stormdata/gamedata/validatordata.xml",
      xml: `<Catalog>
        <CValidatorUnitOrder id="Attacking"><AbilLink value="attack" /></CValidatorUnitOrder>
      </Catalog>`,
    },
  ]);

  // 3 class defaults occupy 0..2; named abilities start at 3.
  assert.equal(pos.get("Taunt"), 3);
  assert.equal(pos.get("stop"), 4);
  assert.equal(pos.get("HoldFire"), 5);
  assert.equal(pos.get("move"), 6);
  assert.equal(pos.get("##abil##"), 7);
  assert.equal(pos.get("attack"), 8);
});

test("SubmenuAbilState claims verbatim values while CActorSplat abil claims nothing", () => {
  const { pos } = buildAbilCatalogFromFiles([
    {
      file: "butcherdata.xml",
      xml: `<Catalog>
        <CAbilEffectInstant id="ButcherFreshMeatDummy" />
        <CAbilEffectInstant id="RuthlessOnslaughtCancel" />
        <CActorSplat id="ButcherLambToTheSlaughterCursorSplat" parent="StormGuideVisualCircle" abil="LambToTheSlaughter" />
        <CUnit id="HeroButcher">
          <CardLayouts index="0">
            <LayoutButtons Face="ButcherFreshMeat" Type="AbilCmd" AbilCmd="ButcherFreshMeatDummy,Execute" SubmenuAbilState="ButcherFreshMeat" />
            <LayoutButtons Face="ButcherRuthlessOnslaughtCancel" Type="AbilCmd" AbilCmd="RuthlessOnslaughtCancel,Execute" SubmenuAbilState="RuthlessOnslaughtCancel,Execute" />
          </CardLayouts>
        </CUnit>
      </Catalog>`,
    },
    {
      file: "samurodata.xml",
      xml: `<Catalog>
        <CAbilEffectInstant id="SamuroMirrorImage" />
        <CUnit id="HeroSamuro">
          <CardLayouts index="0">
            <LayoutButtons>
              <AbilCmd value="SamuroMirrorImage,Execute" />
              <SubmenuAbilState value="SamuroMirrorImage,Execute" />
            </LayoutButtons>
          </CardLayouts>
        </CUnit>
      </Catalog>`,
    },
  ]);

  assert.equal(pos.has("LambToTheSlaughter"), false);
  assert.deepEqual([...pos.entries()], [
    ["ButcherFreshMeatDummy", 0],
    ["RuthlessOnslaughtCancel", 1],
    ["ButcherFreshMeat", 2],
    ["RuthlessOnslaughtCancel,Execute", 3],
    ["SamuroMirrorImage", 4],
    ["SamuroMirrorImage,Execute", 5],
  ]);
});

test("stored ability link catalogs have corrected core, Butcher, and Samuro slots", () => {
  const dir = path.resolve("data/replay-abillinks");
  const files = readdirSync(dir).filter((f) => /^\d+\.json$/.test(f)).sort();
  assert.ok(files.length > 0);
  for (const file of files) {
    const map = JSON.parse(readFileSync(path.join(dir, file), "utf-8")) as Record<string, string>;
    assert.equal(map["17"], "ReviveSelf", `${file} #17`);
    assert.equal(map["21"], "Taunt", `${file} #21`);
    assert.equal(map["22"], "stop", `${file} #22`);
    assert.equal(map["23"], "HoldFire", `${file} #23`);
    assert.equal(map["24"], "move", `${file} #24`);
    assert.equal(map["25"], "##abil##", `${file} #25`);
    assert.equal(map["26"], "attack", `${file} #26`);

    const byName = new Map(Object.entries(map).map(([k, v]) => [v, Number(k)]));
    assert.equal(byName.has("LambToTheSlaughter"), false, `${file} should not include LambToTheSlaughter`);
    const freshMeat = byName.get("ButcherFreshMeat");
    assert.ok(freshMeat !== undefined, `${file} missing ButcherFreshMeat`);
    assert.equal(map[String(freshMeat + 1)], "RuthlessOnslaughtCancel,Execute", `${file} Butcher SubmenuAbilState`);

    const samuroLast = byName.get("SamuroIllusionMasterDummyShopAbility");
    assert.ok(samuroLast !== undefined, `${file} missing SamuroIllusionMasterDummyShopAbility`);
    assert.deepEqual(
      Array.from({ length: 8 }, (_, i) => map[String(samuroLast + 1 + i)]),
      [
        "MapMechanicAbilityTarget,Execute",
        "MapMechanicAbilityTarget2,Execute",
        "LootSpray,Execute",
        "LootYellVoiceLine,Execute",
        "SamuroBladestormCancel,Execute",
        "SamuroBladeStormDummy,Execute",
        "SamuroIllusionMaster,Execute",
        "SamuroMirrorImage,Execute",
      ],
      `${file} Samuro SubmenuAbilState slots`,
    );
  }
});
