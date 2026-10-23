import * as path from "node:path";
import type { AbilityStats, BoardAbility, BoardAbilityFile, DraftDataFile } from "./types.ts";
import { SITE_DATA_HEROES, SITE_STATIC } from "./lib/paths.ts";
import { displayPath, exists, readJson, writeJson } from "./lib/fs.ts";
import { runScript } from "./lib/script.ts";
import { readAbilityMissile } from "./lib/weapon-timing.ts";
import { abilityKind, buildTargetingIndex, loadTargetingCatalogFiles, type TargetingIndex } from "./lib/ability-targeting.ts";

const DRAFT_FILE = path.join(SITE_STATIC, "draft", "draft-data.json");
const OUTPUT_FILE = path.join(SITE_STATIC, "lost-in-the-nexus", "board-abilities.json");
const SKIPPED_CATEGORIES = new Set(["hearth", "mount"]);

interface PageAbility {
  nameId: string;
  abilityType: string;
  category?: string;
  name: string;
  icon: string;
  stats?: AbilityStats;
}

interface HeroPage {
  stats?: { weapon?: { range?: number } | null };
  abilities: PageAbility[];
  heroUnitAbilities: { heroUnitId: string; abilities: PageAbility[] }[];
}

export function boardAbility(targeting: TargetingIndex, a: PageAbility): BoardAbility | null {
  if (a.category && SKIPPED_CATEGORIES.has(a.category)) return null;
  const { range = null, radius = null, width = null, castIntroTime = null } = a.stats ?? {};
  if (range === null && radius === null) return null;
  const kind = abilityKind(targeting, a.nameId, { range, radius });
  if (!kind) return null;
  const missile = kind === "line" ? readAbilityMissile(targeting.index, a.nameId) : null;
  return { id: a.nameId, kind, slot: a.abilityType, name: a.name, icon: a.icon, range, radius, width, castIntroTime, ...missile };
}

async function main(): Promise<void> {
  const { heroes } = await readJson<DraftDataFile>(DRAFT_FILE);
  const targeting = buildTargetingIndex(await loadTargetingCatalogFiles());
  const boardAbilities = (list: PageAbility[]) =>
    list.map((a) => boardAbility(targeting, a)).filter((a): a is BoardAbility => a !== null);
  const out: BoardAbilityFile = { heroes: {}, units: {} };
  for (const hero of heroes) {
    const file = path.join(SITE_DATA_HEROES, `${hero.slug}.json`);
    if (!(await exists(file))) continue;
    const page = await readJson<HeroPage>(file);
    out.heroes[hero.id] = { attackRange: page.stats?.weapon?.range ?? null, abilities: boardAbilities(page.abilities) };
    for (const unit of page.heroUnitAbilities) {
      const list = boardAbilities(unit.abilities);
      if (list.length) out.units[unit.heroUnitId] = list;
    }
  }
  await writeJson(OUTPUT_FILE, out);
  console.log(`gen-board-abilities: ${Object.keys(out.heroes).length} heroes, ${Object.keys(out.units).length} units -> ${displayPath(OUTPUT_FILE)}`);
}

runScript(import.meta.url, main);
