// Merc camps and placed objective units of each configured battleground, read
// from its packaged .s2ma.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import zlib from "node:zlib";

import { MPQArchive } from "../site/static/replay/mpq.js";
import { BATTLEGROUNDS } from "./lib/battlegrounds-config.ts";
import { mercCamps, modSources, type Camp } from "./lib/merc-camps.ts";
import { DEPOTCACHE_DIR, SITE_DATA, slugify } from "./lib/paths.ts";
import { runScript } from "./lib/script.ts";
import {
  depotArchives,
  localizedMapNames,
  objectPoints,
  placedUnits,
  readMember,
  readText,
  unitSpots,
  type PlacedUnit,
} from "./lib/stormmap.ts";

const OUT_FILE = join(SITE_DATA, "battleground-objects.json");

const OBJECTIVE_KINDS: Record<string, string> = {
  KingsCore: "core",
  VanndarStormpike: "core",
  DrekThar: "core",
  ScoringAltar: "altar",
  SoulCage: "altar",
  DiabloShrine: "shrine",
  DragonShireShrineMoon: "shrine",
  DragonShireShrineSun: "shrine",
  VehicleDragon: "statue",
  LuxoriaTemple: "temple",
  StormSCBraxisCaptureAntenna: "beacon",
};

// Map script statements that hand a battleground's possible spawn spots to its mechanic.
const SPAWN_RULES: Record<string, Array<{ kind: string; statement: RegExp; ref?: "Point" | "Unit" }>> = {
  "cursed-hollow": [{ kind: "tribute", statement: /libMapM_gv_mMRavenTributeSpawnPoints\[\w+\] = [^;]*/g }],
  "garden-of-terror": [{ kind: "seed", statement: /libGRDN_gf_InitializeSeedLocation\([^;]*/g }],
  "blackhearts-bay": [{ kind: "chest", statement: /libBBAY_gf_MMBBCannonballsInitTreasureChestInfo\([^;]*/g }],
  "warhead-junction": [{ kind: "warhead", statement: /libMSC2_gf_MMSC2AddWarheadSpawnLocation\([^;]*/g }],
  "haunted-mines": [
    { kind: "mine entrance", statement: /libMHtM_gv_gatesAbove\[\d+\] = [^;]*/g, ref: "Unit" },
    { kind: "golem", statement: /libMHtM_gv_mMHM_\w+BossSpawn = [^;]*/g },
  ],
  "volskaya-foundry": [{ kind: "capture point", statement: /libVLSK_gf_InitializeOverwatchCapturePoint\([^;]*/g }],
};

export interface Objective extends PlacedUnit {
  kind: string;
}

export interface Spawn {
  kind: string;
  x: number;
  y: number;
}

export interface BattlegroundObjects {
  camps: Camp[];
  objectives: Objective[];
  spawns: Spawn[];
  watchtowers: PlacedUnit[];
}

function openArchive(file: string): InstanceType<typeof MPQArchive> | null {
  const buf = readFileSync(file);
  try {
    return new MPQArchive(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), {
      inflate: (d: Uint8Array) => zlib.inflateSync(d),
    });
  } catch {
    return null;
  }
}

const objectives = (units: PlacedUnit[]): Objective[] =>
  units.flatMap((u) => (OBJECTIVE_KINDS[u.type] ? [{ ...u, kind: OBJECTIVE_KINDS[u.type]! }] : []));

function spawns(archive: InstanceType<typeof MPQArchive>, slug: string): Spawn[] {
  const rules = SPAWN_RULES[slug] ?? [];
  if (!rules.length) return [];
  const script = readText(archive, "MapScript.galaxy") ?? "";
  const spots = { Point: objectPoints(archive), Unit: unitSpots(archive) };
  return rules.flatMap(({ kind, statement, ref = "Point" }) => {
    const ids = [...script.matchAll(statement)].flatMap((m) =>
      [...m[0].matchAll(new RegExp(`${ref}FromId\\((\\d+)\\)`, "g"))].map((id) => Number(id[1]))
    );
    if (!ids.length) throw new Error(`${slug}: no ${kind} spawns in the map script`);
    return ids.map((id) => {
      const at = spots[ref].get(id);
      if (!at) throw new Error(`${slug}: ${kind} spawn ${ref}FromId(${id}) not in Objects`);
      return { kind, x: at.x, y: at.y };
    });
  });
}

async function main(): Promise<void> {
  const wanted = new Set(BATTLEGROUNDS.map((b) => b.slug));
  const sourcesFor = modSources();
  const out: Record<string, BattlegroundObjects> = {};

  for (const file of depotArchives(DEPOTCACHE_DIR)) {
    const archive = openArchive(file);
    if (!archive || !readMember(archive, "MapInfo")) continue;
    const slug = slugify(localizedMapNames(archive)[0] ?? "");
    if (!wanted.has(slug)) continue;
    const units = placedUnits(archive);
    const camps = mercCamps(archive, units, sourcesFor);
    out[slug] = {
      camps,
      objectives: objectives(units),
      spawns: spawns(archive, slug),
      watchtowers: units.filter((u) => u.type === "XelNagaWatchTower"),
    };
    const kinds = [...out[slug].objectives, ...out[slug].spawns].map((o) => o.kind);
    const counts = [...new Set(kinds)].map((kind) => `${kinds.filter((k) => k === kind).length} ${kind}`).join(", ");
    console.log(`${slug}: ${camps.length} camps, ${out[slug].watchtowers.length} watchtowers, ${counts}`);
    for (const camp of camps.filter((c) => c.missing))
      console.warn(`  ${camp.name || camp.defender}: missing ${camp.missing!.join(", ")}`);
  }

  const absent = [...wanted].filter((slug) => !out[slug]);
  if (absent.length) throw new Error(`no .s2ma for ${absent.join(", ")}`);
  const sorted = Object.fromEntries(BATTLEGROUNDS.map((b) => [b.slug, out[b.slug]!]));
  writeFileSync(OUT_FILE, JSON.stringify(sorted, null, 1));
  console.log(`wrote ${Object.keys(sorted).length} battlegrounds to ${OUT_FILE}`);
}

runScript(import.meta.url, main);
