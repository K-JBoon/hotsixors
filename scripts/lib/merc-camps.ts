// Merc camps as the map script builds them at game start. MapScript.galaxy
// names ObjectPoints and Regions by id; mapmechanicslib, plus any map mod that
// rebinds a camp type, decides which units stand on those points.
//
//   gt_HookupJungleCreepData        camp type, defender type, captain point,
//                                   defender points, leash region
//   JungleInitializeCreepCamp       the LootBannerSconce inside the leash region
//                                   gets the NeutralMercCamp banner
//   JungleCreepCampInitialization   TownMercCampCaptureBeacon on the captain point
//   JungleSpawnDefenders            defenderUnitTypes[i] on spawn point i

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { GAMEDATA_DIR } from "./paths.ts";
import {
  inRegion,
  mapRegion,
  objectPoints,
  readMember,
  readText,
  type MPQArchive,
  type PlacedUnit,
  type RegionShape,
  type Spot,
} from "./stormmap.ts";

export interface CampUnit extends Spot {
  type: string;
}

export interface Camp {
  name: string;
  kind: string;
  defender: string;
  radius: number;
  beacon: CampUnit & { model?: string; scale?: number };
  defenders: CampUnit[];
  /** Units the camp sends down a lane once captured, in spawn order. */
  laners: string[];
  /** Seconds after the gates open. */
  firstSpawn?: number;
  respawn?: number;
  banner?: Spot;
  missing?: string[];
}

const CAPTURE_RADIUS = 3.0;
const SMALL_CAPTURE_RADIUS = 1.7;

// ------------------------------------------------------------ mod sources

function modIndex(root: string): Map<string, string> {
  const index = new Map<string, string>();
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (!statSync(path).isDirectory()) continue;
      if (name.toLowerCase().endsWith(".stormmod")) index.set(name.toLowerCase().replace(/\.stormmod$/, ""), path);
      else walk(path);
    }
  };
  walk(root);
  return index;
}

const dependencies = (docinfo: string) => [
  ...new Set([...docinfo.matchAll(/([A-Za-z0-9_]+)\.stormmod/gi)].map((m) => m[1]!.toLowerCase())),
];

function modClosure(roots: string[], mods: Map<string, string>): string[] {
  const order: string[] = [];
  const visit = (mod: string, seen: Set<string>) => {
    if (order.includes(mod) || seen.has(mod) || !mods.has(mod)) return;
    seen.add(mod);
    const doc = join(mods.get(mod)!, "documentinfo");
    if (existsSync(doc)) for (const dep of dependencies(readFileSync(doc, "utf8"))) visit(dep, seen);
    order.push(mod);
  };
  for (const root of roots) visit(root, new Set());
  return order;
}

function galaxyFiles(modDir: string): string[] {
  const root = join(modDir, "base.stormdata");
  if (!existsSync(root)) return [];
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith(".galaxy")) out.push(path);
    }
  };
  walk(root);
  // Headers hold the consts the bodies index by.
  return out.sort((a, b) => Number(!a.endsWith("_h.galaxy")) - Number(!b.endsWith("_h.galaxy")));
}

/** Mod dirs of a closure, dependencies first. */
export function modDirs(root = GAMEDATA_DIR): (roots: string[]) => string[] {
  const mods = modIndex(root);
  return (roots) => modClosure(roots.map((r) => r.toLowerCase().replace(/\.stormmod$/, "")), mods).map((mod) => mods.get(mod)!);
}

/** Galaxy sources of a map's mod closure, read once per mod across maps. */
export function modSources(root = GAMEDATA_DIR): (roots: string[]) => string[] {
  const mods = modIndex(root);
  const cache = new Map<string, string[]>();
  const read = (mod: string) => {
    if (!cache.has(mod))
      cache.set(mod, galaxyFiles(mods.get(mod)!).map((path) => readFileSync(path, "utf8").replace(/\r/g, "")));
    return cache.get(mod)!;
  };
  return (roots) => modClosure(roots, mods).flatMap(read);
}

// ------------------------------------------------------- defender tables

function splitArgs(text: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let quoted = false;
  let current = "";
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === "(") depth++;
    if (!quoted && ch === ")") depth--;
    if (!quoted && depth === 0 && ch === ",") {
      args.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (current.trim()) args.push(current.trim());
  return args;
}

const unwrap = (expr: string) => {
  let e = expr.trim();
  while (e.startsWith("(") && e.endsWith(")")) e = e.slice(1, -1).trim();
  return e;
};

type Value = number | { param: number };

interface Fn {
  params: string[];
  lines: string[];
}

interface Definition {
  defenders: string[];
  /** Set when the same invocation also filled dataJungleCampMercData. */
  laners?: string[];
  firstSpawn?: number;
  respawn?: number;
}

const DEFENDER_DATA = "libMapM_gv_dataJungleCampDefenderData";
const MERC_DATA = "libMapM_gv_dataJungleCampMercData";
const DEFENDER_WRITE = new RegExp(`^${DEFENDER_DATA}\\[(.+?)\\]\\.lv_creepUnitTypes\\[(\\d+)\\] = "(\\w+)";`);
const DEFENDER_COUNT = new RegExp(`^${DEFENDER_DATA}\\[(.+?)\\]\\.lv_numberOfCreeps = (\\d+);`);
const LANER_WRITE = new RegExp(`^${MERC_DATA}\\[(.+?)\\]\\.lv_spawnedMinionUnitTypes\\[(\\d+)\\] = "(\\w+)";`);
const LANER_COUNT = new RegExp(`^${MERC_DATA}\\[(.+?)\\]\\.lv_numberOfMinionsSpawned = (\\d+);`);
const DEFENDER_TIMER = new RegExp(`^${DEFENDER_DATA}\\[(.+?)\\]\\.lv_(initialSpawnDelay|respawnTime) = (.+);`);

interface Slots {
  count?: number;
  units: string[];
}

const listOf = ({ count, units }: Slots) => units.slice(0, count ?? units.length);

// Every definition of each camp type's defenders and laners, in execution
// order. One invocation of a function that fills dataJungleCampDefenderData
// or dataJungleCampMercData is one definition. Camp type indices are ints: DefenderTypes_Knights and
// MercTypes_Ogres are both 2, and mods index by either enum. Branches are not
// evaluated, so a type can end up with several definitions.
function defenderTable(sources: string[]) {
  const consts = new Map<string, number>();
  const fns = new Map<string, Fn>();
  const order: string[] = [];

  for (const text of sources) {
    for (const m of text.matchAll(/^const int (\w+) = \(?(-?\d+|\w+)\)?;/gm)) {
      const value = /^-?\d+$/.test(m[2]!) ? Number(m[2]) : consts.get(m[2]!);
      if (value !== undefined) consts.set(m[1]!, value);
    }
    for (const m of text.matchAll(/^\s*(libMapM_gv_\w+_C) = (\d+\.\d+);/gm)) consts.set(m[1]!, Number(m[2]));
    for (const m of text.matchAll(/^\w+ (\w+) \(([^)]*)\) \{\n([\s\S]*?)^\}/gm)) {
      const params = m[2]!.trim() ? m[2]!.split(",").map((p) => p.trim().split(/\s+/).pop()!) : [];
      fns.set(m[1]!, { params, lines: m[3]!.split("\n").map((l) => l.trim()) });
      order.push(m[1]!);
    }
  }

  const effectful = new Set(
    [...fns].filter(([, fn]) => fn.lines.some((l) => l.startsWith(DEFENDER_DATA) || l.startsWith(MERC_DATA))).map(([name]) => name)
  );
  for (let grew = true; grew; ) {
    grew = false;
    for (const [name, fn] of fns) {
      if (effectful.has(name)) continue;
      if (fn.lines.some((l) => [...l.matchAll(/(\w+)\(/g)].some((c) => effectful.has(c[1]!)))) {
        effectful.add(name);
        grew = true;
      }
    }
  }

  const definitions = new Map<number, Definition[]>();
  const lanerDefinitions = new Map<number, string[][]>();
  const push = <T>(map: Map<number, T[]>, type: number, value: T) => map.set(type, [...(map.get(type) ?? []), value]);

  const run = (name: string, args: (number | undefined)[], depth: number) => {
    const fn = fns.get(name)!;
    const env = new Map<string, Value>(fn.params.map((p, i) => [p, { param: i }]));
    const own = new Map<number, { defenders: Slots; laners?: Slots; firstSpawn?: number; respawn?: number }>();
    const entry = (type: number) => {
      if (!own.has(type)) own.set(type, { defenders: { units: [] } });
      return own.get(type)!;
    };
    const resolve = (expr: string): number | undefined => {
      const e = unwrap(expr);
      if (/^-?\d+(\.\d+)?$/.test(e)) return Number(e);
      const local = env.get(e);
      if (typeof local === "number") return local;
      if (local) return args[local.param];
      return consts.get(e);
    };
    const write = (m: RegExpExecArray, field: "defenders" | "laners") => {
      const type = resolve(m[1]!);
      if (type === undefined) return;
      const slots = entry(type);
      (slots[field] ??= { units: [] }).units[Number(m[2]) - 1] = m[3]!;
    };
    const count = (m: RegExpExecArray, field: "defenders" | "laners") => {
      const type = resolve(m[1]!);
      if (type === undefined) return;
      const slots = entry(type);
      (slots[field] ??= { units: [] }).count = Number(m[2]);
    };
    for (const line of fn.lines) {
      let m: RegExpExecArray | null;
      if ((m = DEFENDER_WRITE.exec(line))) write(m, "defenders");
      else if ((m = DEFENDER_COUNT.exec(line))) count(m, "defenders");
      else if ((m = LANER_WRITE.exec(line))) write(m, "laners");
      else if ((m = LANER_COUNT.exec(line))) count(m, "laners");
      else if ((m = DEFENDER_TIMER.exec(line))) {
        const type = resolve(m[1]!);
        if (type !== undefined) entry(type)[m[2] === "respawnTime" ? "respawn" : "firstSpawn"] = resolve(m[3]!);
      }
      else if ((m = /^(\w+) = (.+);$/.exec(line))) {
        const value = resolve(m[2]!);
        if (value !== undefined) env.set(m[1]!, value);
        else env.delete(m[1]!);
      } else if ((m = /^(\w+)\((.*)\);$/.exec(line)) && effectful.has(m[1]!) && depth < 8) {
        run(m[1]!, splitArgs(m[2]!).map(resolve), depth + 1);
      }
    }
    for (const [type, slots] of own) {
      const laners = slots.laners && listOf(slots.laners).filter(Boolean);
      if (laners) push(lanerDefinitions, type, laners);
      const defenders = listOf({ ...slots.defenders, count: slots.defenders.count || undefined });
      if (defenders.length && defenders.every(Boolean)) push(definitions, type, { defenders, laners, firstSpawn: slots.firstSpawn, respawn: slots.respawn });
    }
  };

  for (const name of order) if (effectful.has(name)) run(name, [], 0);

  return { consts, definitions, lanerDefinitions };
}

// ------------------------------------------------------------ camp layout

type Fields = Map<string, string>;

// Camp fields keyed by camp index; the index is a counter the hookup trigger
// bumps before each camp. Hanamura lays out a second camp set in the else of
// an `if (flag == true)`, so branches on a known flag are followed; any other
// branch is taken.
function campFields(script: string, flags: Map<string, boolean>): [number, Fields][] {
  const camps = new Map<number, Fields>();
  const counters = new Map<string, number>();
  const branches: { live: boolean; taken: boolean }[] = [];
  let closed: { live: boolean; taken: boolean } | undefined;
  const live = () => branches.every((b) => b.live);
  for (const raw of script.split("\n")) {
    const line = raw.trim();
    let m: RegExpExecArray | null;
    if ((m = /^if \(\((\w+) == (true|false)\)\) \{$/.exec(line))) {
      const flag = flags.get(m[1]!);
      const taken = flag === undefined ? true : flag === (m[2] === "true");
      branches.push({ live: taken, taken });
    } else if (/^(if|while|for) .*\{$/.test(line)) branches.push({ live: true, taken: true });
    else if (line === "else {") branches.push({ live: !closed?.taken, taken: true });
    else if (line.endsWith("{")) branches.push({ live: true, taken: true });
    else if (line === "}") closed = branches.pop();
    else if (!live()) continue;
    else if ((m = /^(lv_\w+) \+= 1;$/.exec(line))) counters.set(m[1]!, (counters.get(m[1]!) ?? 0) + 1);
    else if ((m = /^(lv_\w+) = (\d+);$/.exec(line))) counters.set(m[1]!, Number(m[2]));
    else if ((m = /^libMapM_gv_jungleCreepCamps\[(\w+)\]\.(lv_\w+(?:\[\d+\])?) = (.+);$/.exec(line))) {
      const index = /^\d+$/.test(m[1]!) ? Number(m[1]) : counters.get(m[1]!);
      if (index === undefined) continue;
      if (!camps.has(index)) camps.set(index, new Map());
      camps.get(index)!.set(m[2]!, m[3]!);
    }
  }
  return [...camps].sort(([a], [b]) => a - b);
}

// Laners a map script spawns itself on capture, keyed by camp index, e.g.
// Braxis libSCHO_gf_MMHOSpawnLanerArchangel.
function scriptedLaners(sources: string[]): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const text of sources)
    for (const m of text.matchAll(/^\w+ \w*SpawnLaner\w* \([^)]*\) \{\n([\s\S]*?)^\}/gm)) {
      const index = /== (\d+)\) \{/.exec(m[1]!)?.[1];
      const units = [...m[1]!.matchAll(/CreateUnits\w*\((\d+), "(\w+)"/g)].flatMap((u) => Array(Number(u[1])).fill(u[2]!));
      if (index && units.length) out.set(Number(index), units);
    }
  return out;
}

/** Bool globals as their InitVariables leave them. */
function boolFlags(sources: string[]): Map<string, boolean> {
  const flags = new Map<string, boolean>();
  for (const text of sources)
    for (const m of text.matchAll(/^\s*((?:lib\w+_)?gv_\w+) = (true|false);/gm))
      if (!flags.has(m[1]!)) flags.set(m[1]!, m[2] === "true");
  return flags;
}

const enumName = (expr: string | undefined) => /Types_(\w+)$/.exec(expr ?? "")?.[1] ?? "";

export function mercCamps(
  archive: MPQArchive,
  units: PlacedUnit[],
  sourcesFor: (roots: string[]) => string[]
): Camp[] {
  const read = (name: string) => (readText(archive, name) ?? "").replace(/\r/g, "");
  const script = read("MapScript.galaxy");
  if (!script.includes("libMapM_gv_jungleCreepCamps")) return [];

  const docinfo = readMember(archive, "DocumentInfo");
  const roots = docinfo
    ? dependencies(Buffer.from(docinfo).toString("utf16le") + Buffer.from(docinfo).toString("utf8"))
    : [];
  const sources = [...sourcesFor(roots), script];
  const { consts, definitions, lanerDefinitions } = defenderTable(sources);
  const scripted = scriptedLaners(sources);
  const defenderNames = new Map(
    [...consts]
      .filter(([name]) => name.startsWith("libMapM_ge_JungleCampDefenderTypes_"))
      .map(([name, value]) => [value, name.replace("libMapM_ge_JungleCampDefenderTypes_", "")])
  );

  const points = objectPoints(archive);
  const regionsXml = read("Regions");
  const sconces = units.filter((u) => u.type === "LootBannerSconce");

  const pointOf = (expr: string | undefined) => {
    const id = expr && /^PointFromId\((\d+)\)$/.exec(expr)?.[1];
    return id ? points.get(Number(id)) : undefined;
  };
  const constValue = (expr: string | undefined) => {
    const e = unwrap(expr ?? "");
    return consts.get(e) ?? (/^\d+$/.test(e) ? Number(e) : undefined);
  };

  return campFields(script, boolFlags(sources)).flatMap(([index, fields]): Camp[] => {
    const captain = pointOf(fields.get("lv_mapDataCampCaptainSpawnPoint"));
    if (!captain) return [];
    const missing: string[] = [];
    const defenderExpr = fields.get("lv_mapDataCampDefenderType");
    const defenderType = constValue(defenderExpr);
    const kind = enumName(fields.get("lv_mapDataCampType"));
    const mercType = constValue(fields.get("lv_mapDataMercSpawnType"));
    const custom = [...fields]
      .filter(([k]) => k.startsWith("lv_defenderUnitTypes["))
      .map(([, v]) => v.replace(/"/g, ""));
    // With several definitions, the one that fills exactly the points the
    // map laid out for this camp is the one the map runs.
    const spawnCount = [...fields.keys()].filter((k) => k.startsWith("lv_mapDataDefenderSpawnPoints[")).length;
    const candidates = definitions.get(defenderType ?? -1) ?? [];
    const chosen = [...candidates].reverse().find((c) => c.defenders.length === spawnCount) ?? candidates.at(-1);
    const types = custom.length ? custom : (chosen?.defenders ?? []);
    if (!types.length) missing.push(`defender units for ${defenderExpr}`);

    const defenders = types.flatMap((type, i): CampUnit[] => {
      const spot = pointOf(fields.get(`lv_mapDataDefenderSpawnPoints[${i + 1}]`));
      if (!spot) missing.push(`spawn point ${i + 1}`);
      return spot ? [{ type, ...spot }] : [];
    });

    const splat = /^"(\w+)"$/.exec(fields.get("lv_mapDataCapturePointSplatModel") ?? "")?.[1];
    const small = kind === "DoubloonSmallCamp";
    const beaconModel = splat ?? (small ? "TownMercCampCaptureBeaconSmall" : undefined);
    const beacon = {
      type: "TownMercCampCaptureBeacon",
      x: captain.x,
      y: captain.y,
      rot: beaconModel ? captain.rot : 0,
      ...(beaconModel ? { model: beaconModel } : {}),
      // TownMercCampCaptureBeaconSmall's ScaleMax.
      ...(beaconModel === "TownMercCampCaptureBeaconSmall" ? { scale: 0.6 } : {}),
    };

    const regionId = /^RegionFromId\((\d+)\)$/.exec(fields.get("lv_mapDataDefenderLeashRegion") ?? "")?.[1];
    const region = regionId ? mapRegion(regionsXml, Number(regionId)) : null;
    // Garden of Terror Classic cuts one camp's sconce out with a negative
    // shape, so the positive area alone is the fallback.
    const nearest = (shapes: RegionShape[]) =>
      sconces
        .filter((s) => inRegion(shapes, s.x, s.y))
        .sort((a, b) => Math.hypot(a.x - captain.x, a.y - captain.y) - Math.hypot(b.x - captain.x, b.y - captain.y))[0];
    const sconce = region && (nearest(region.shapes) ?? nearest(region.shapes.filter((s) => !s.negative)));
    if (!sconce) missing.push("banner sconce");

    return [
      {
        name: region?.name ?? "",
        kind,
        defender: defenderNames.get(defenderType ?? -1) ?? enumName(defenderExpr),
        radius: small ? SMALL_CAPTURE_RADIUS : CAPTURE_RADIUS,
        beacon,
        defenders,
        laners: scripted.get(index) ?? (custom.length ? [] : (chosen?.laners ?? lanerDefinitions.get(mercType ?? -1)?.at(-1) ?? [])),
        ...(chosen?.firstSpawn !== undefined ? { firstSpawn: chosen.firstSpawn } : {}),
        ...(chosen?.respawn !== undefined && chosen.respawn >= 0 ? { respawn: chosen.respawn } : {}),
        ...(sconce ? { banner: { x: sconce.x, y: sconce.y, rot: sconce.rot } } : {}),
        ...(missing.length ? { missing } : {}),
      },
    ];
  });
}
