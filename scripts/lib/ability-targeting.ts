// Targeting shape of an ability, read from the guide actors the game draws while aiming.

import { readFile } from "node:fs/promises";
import * as path from "node:path";
import type { BoardAbilityKind } from "../types.ts";
import { buildCatalogIndex, chain, fieldNode, loadWeaponCatalogFiles, type CatalogIndex } from "./weapon-timing.ts";
import { DATA_ROOT } from "./paths.ts";
import { walkFiles } from "./fs.ts";
import type { GamedataFile } from "./gamedata-paths.ts";

type GuideShape = "line" | "cone" | "circle";

// Hero actors often live in split actordata files, which the shared gamedata filter skips.
const ACTOR_ROOTS = ["mods/heroesdata.stormmod/base.stormdata/gamedata", "mods/heromods"];

export async function loadTargetingCatalogFiles(): Promise<GamedataFile[]> {
  const actors: GamedataFile[] = [];
  for (const root of ACTOR_ROOTS) {
    for await (const file of walkFiles(path.join(DATA_ROOT, root))) {
      if (!/actordata\.xml$/i.test(file.rel) || /skin|sound/i.test(file.rel)) continue;
      actors.push({ path: path.relative(DATA_ROOT, file.abs), content: await readFile(file.abs, "utf-8") });
    }
  }
  return [...(await loadWeaponCatalogFiles()), ...actors];
}

export interface TargetingIndex {
  index: CatalogIndex;
  guides: Map<string, string[]>; // abil id -> guide actor ids
}

export function buildTargetingIndex(files: { content: string }[]): TargetingIndex {
  const index = buildCatalogIndex(files);
  const guides = new Map<string, string[]>();
  for (const [key, nodes] of index.entries) {
    if (!key.startsWith("CActor:")) continue;
    for (const node of nodes) {
      const abil = node.attrs.abil;
      if (abil && node.tag !== "CActorRange") guides.set(abil, [...(guides.get(abil) ?? []), key.slice("CActor:".length)]);
    }
  }
  return { index, guides };
}

function guideShape(index: CatalogIndex, actorId: string): GuideShape | null {
  const nodes = [...chain(index, "CActor", actorId)];
  const names = [nodes[0]?.tag ?? "", ...nodes.map((n) => n.attrs.parent ?? "")].join(" ");
  if (/Quad/.test(names)) return "line";
  if (/Arc|Triangle/.test(names)) return "cone";
  if (/Circle|CActorSplat/.test(names)) return "circle";
  return null;
}

const SHAPE_ORDER: GuideShape[] = ["line", "cone", "circle"];

export function abilityKind(
  { index, guides }: TargetingIndex,
  abilId: string,
  stats: { range: number | null; radius: number | null },
): BoardAbilityKind | null {
  const shapes = new Set((guides.get(abilId) ?? []).map((id) => guideShape(index, id)));
  const shape = SHAPE_ORDER.find((s) => shapes.has(s));
  if (shape === "line" || shape === "cone") return shape;
  if (shape === "circle") return stats.range ? "point" : "self";
  const tag = index.entries.get(`CAbil:${abilId}`)?.[0]?.tag;
  if (tag === "CAbilEffectInstant") return stats.radius ? "self" : null;
  if (tag !== "CAbilEffectTarget") return null;
  if (!stats.range) return null;
  return fieldNode(index, "CAbil", abilId, "TargetFilters") ? "unit" : "point";
}
