import assert from "node:assert/strict";
import test from "node:test";
import { abilityKind, buildTargetingIndex } from "../scripts/lib/ability-targeting.ts";

const targeting = (body: string) => buildTargetingIndex([{ content: `<Catalog>${body}</Catalog>` }]);
const stats = (range: number | null, radius: number | null) => ({ range, radius });

const GUIDES = `
  <CActorQuad id="StormGuideVisualQuadDownFantasy" />
  <CActorSplat id="StormGuideVisualCircle" />
  <CActorQuad id="StormGuideVisualArc" />
`;

test("quad guides make a line", () => {
  const t = targeting(`${GUIDES}
    <CAbilEffectTarget id="Hook" />
    <CActorQuad id="HookGuide" parent="StormGuideVisualQuadDownFantasy" abil="Hook" />`);
  assert.equal(abilityKind(t, "Hook", stats(12, null)), "line");
});

test("circle guides make a point area with range and a self area without", () => {
  const t = targeting(`${GUIDES}
    <CAbilEffectTarget id="Flamestrike" />
    <CActorSplat id="FlamestrikeSplat" parent="StormGuideVisualCircle" abil="Flamestrike" />
    <CAbilEffectInstant id="Bile" />
    <CActorSplat id="BileSplat" parent="StormGuideVisualCircle" abil="Bile" />`);
  assert.equal(abilityKind(t, "Flamestrike", stats(10.75, 2)), "point");
  assert.equal(abilityKind(t, "Bile", stats(null, 3)), "self");
});

test("range actors are not guides", () => {
  const t = targeting(`${GUIDES}
    <CAbilEffectTarget id="Bomb"><TargetFilters value="-;Ally" /></CAbilEffectTarget>
    <CActorRange id="BombRange" abil="Bomb" />`);
  assert.equal(abilityKind(t, "Bomb", stats(5.5, 3.3)), "unit");
});

test("target abilities without guide or filters target a point", () => {
  const t = targeting(`<CAbilEffectTarget id="Summon"><Range value="6" /></CAbilEffectTarget>`);
  assert.equal(abilityKind(t, "Summon", stats(6, null)), "point");
});

test("instant abilities without a radius have no shape", () => {
  const t = targeting(`<CAbilEffectInstant id="Shield" />`);
  assert.equal(abilityKind(t, "Shield", stats(null, null)), null);
});
