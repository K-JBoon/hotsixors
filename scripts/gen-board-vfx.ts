import * as path from "node:path";
import type { BoardAbilityFile } from "./types.ts";
import { SITE_DATA, SITE_STATIC } from "./lib/paths.ts";
import { displayPath, readJson, writeJson } from "./lib/fs.ts";
import { runScript } from "./lib/script.ts";
import { buildEffectGraph } from "./lib/effect-graph/index.ts";
import { loadGamedataXmlFiles } from "./lib/gamedata-paths.ts";
import { buildCatalogIndex } from "./lib/weapon-timing.ts";
import { abilityGuides, abilityVfx, buildVfxIndex, castAnims, guideActors, loadVfxCatalogFiles, reachedEffects, unitAbilities, type AbilityGuide, type AbilityVfx, type CastAnim } from "./lib/ability-vfx.ts";

const ABILITIES_FILE = path.join(SITE_STATIC, "lost-in-the-nexus", "board-abilities.json");
// Input for hots3d-tools' ability-models.py, which converts the listed files.
const OUTPUT_FILE = path.join(SITE_DATA, "board-vfx.json");
const OBJECTIVE_UNITS = [
  "BossDuelBossHeaven",
  "BossDuelBossHell",
  "MercPunisherLaner",
  "SoulEater",
  "VehiclePlantHorror",
  "VehicleDragon",
  "VolskayaVehicle",
];

async function main(): Promise<void> {
  const board = await readJson<BoardAbilityFile>(ABILITIES_FILE);
  const graph = buildEffectGraph(await loadGamedataXmlFiles());
  const catalog = buildCatalogIndex(await loadVfxCatalogFiles());
  const vfx = buildVfxIndex(catalog);
  const ids = new Set([
    ...Object.values(board.heroes).flatMap((h) => h.abilities.map((a) => a.id)),
    ...Object.values(board.units).flatMap((list) => list.map((a) => a.id)),
  ]);
  const objectiveAbils = OBJECTIVE_UNITS.flatMap((unit) => unitAbilities(catalog, unit));
  for (const id of objectiveAbils) ids.add(id);
  const effectAbils = new Map<string, string[]>();
  for (const abil of objectiveAbils) {
    for (const effect of reachedEffects(graph, abil)) effectAbils.set(effect, [...(effectAbils.get(effect) ?? []), abil]);
  }
  const abilities: Record<string, AbilityVfx[]> = {};
  for (const id of [...ids].sort()) {
    const list = abilityVfx(graph, vfx, id);
    if (list.length) abilities[id] = list;
  }
  const anims: Record<string, Record<string, CastAnim>> = {};
  for (const [actor, byAbil] of [...castAnims(catalog, effectAbils)].sort(([a], [b]) => a.localeCompare(b))) {
    const kept = [...byAbil].filter(([abil]) => ids.has(abil)).sort(([a], [b]) => a.localeCompare(b));
    if (kept.length) anims[actor] = Object.fromEntries(kept);
  }
  const guides: Record<string, AbilityGuide[]> = {};
  const byAbil = guideActors(catalog);
  for (const id of [...ids].sort()) {
    const list = abilityGuides(catalog, byAbil.get(id) ?? []);
    if (list.length) guides[id] = list;
  }
  await writeJson(OUTPUT_FILE, { abilities, anims, guides }, 1);
  const files = new Set(Object.values(abilities).flat().map((v) => v.file));
  const animCount = Object.values(anims).reduce((n, a) => n + Object.keys(a).length, 0);
  console.log(`gen-board-vfx: ${Object.keys(abilities).length}/${ids.size} abilities, ${files.size} models, ${animCount} cast anims, ${Object.keys(guides).length} guides -> ${displayPath(OUTPUT_FILE)}`);
}

runScript(import.meta.url, main);
