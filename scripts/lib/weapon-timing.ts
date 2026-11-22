// Weapon timing, missile speed, damage modifiers and form buffs, read from the raw XML catalogs.

import { readFile } from "node:fs/promises";
import * as path from "node:path";
import { SaxesParser } from "saxes";
import { resolveNumber, type Constants } from "./catalog-consts.ts";
import { loadGamedataXmlFiles, type GamedataFile } from "./gamedata-paths.ts";
import { DATA_ROOT } from "./paths.ts";
import type { HeroStatsMissilePhase, HeroStatsWeaponTiming } from "../types.ts";

export interface CatalogNode {
  tag: string;
  attrs: Record<string, string>;
  children: CatalogNode[];
}

export interface CatalogIndex {
  entries: Map<string, CatalogNode[]>;
  consts: Constants;
}

export type Family = "CWeapon" | "CEffect" | "CMover" | "CUnit" | "CBehavior" | "CAbil" | "CActor" | "CModel" | "CAttachMethod";

const FAMILY_RE = /^C(Weapon|Effect|Mover|Unit|Behavior|Abil|Actor|Model|AttachMethod)/;

// Effect fields that run on launch, before any missile impact.
const LAUNCH_VALUE_FIELDS = new Set(["EffectArray", "CaseDefault", "InitialEffect", "PeriodicEffectArray"]);

const DEFAULT_MOVER = "MissileDefault";

// Class defaults and shared templates, ahead of the hero catalogs that override them.
const BASE_CATALOGS = [
  "mods/core.stormmod/base.stormdata/gamedata/effectdata.xml",
  "mods/core.stormmod/base.stormdata/gamedata/moverdata.xml",
  "mods/core.stormmod/base.stormdata/gamedata/unitdata.xml",
  "mods/core.stormmod/base.stormdata/gamedata/weapondata.xml",
  "mods/heroesdata.stormmod/base.stormdata/gamedata/moverdata.xml",
  "mods/heroesdata.stormmod/base.stormdata/gamedata/unitdata.xml",
  "mods/heroesdata.stormmod/base.stormdata/gamedata/weapondata.xml",
];

function findLast<T>(items: T[], pred: (item: T) => boolean): T | undefined {
  for (let i = items.length - 1; i >= 0; i--) if (pred(items[i])) return items[i];
  return undefined;
}

function familyOf(tag: string): Family | null {
  const m = FAMILY_RE.exec(tag);
  return m ? (`C${m[1]}` as Family) : null;
}

function pushEntry(entries: Map<string, CatalogNode[]>, key: string, node: CatalogNode): void {
  const list = entries.get(key);
  if (list) list.push(node);
  else entries.set(key, [node]);
}

export async function loadWeaponCatalogFiles(): Promise<GamedataFile[]> {
  const base = await Promise.all(
    BASE_CATALOGS.map(async (rel) => ({ path: rel, content: await readFile(path.join(DATA_ROOT, rel), "utf-8") })),
  );
  const rest = (await loadGamedataXmlFiles()).filter((f) => !BASE_CATALOGS.includes(f.path));
  return [...base, ...rest];
}

export function buildCatalogIndex(files: { content: string }[]): CatalogIndex {
  const entries = new Map<string, CatalogNode[]>();
  const consts: Constants = new Map();

  for (const { content } of files) {
    const parser = new SaxesParser({ fragment: true });
    const stack: CatalogNode[] = [];

    parser.on("opentag", (tag) => {
      const attrs = { ...(tag.attributes as Record<string, string>) };
      if (tag.name === "const" && attrs.id && attrs.value !== undefined && !consts.has(attrs.id)) {
        consts.set(attrs.id, attrs.value);
      }
      stack.push({ tag: tag.name, attrs, children: [] });
    });

    parser.on("closetag", () => {
      const node = stack.pop();
      if (!node) return;
      stack.at(-1)?.children.push(node);
      // Top-level entries sit directly under <Catalog>.
      const family = stack.length === 1 ? familyOf(node.tag) : null;
      if (!family) return;
      if (node.attrs.id) pushEntry(entries, `${family}:${node.attrs.id}`, node);
      else if (node.attrs.default === "1") pushEntry(entries, `${node.tag}#default`, node);
    });

    parser.on("error", () => {});
    try {
      parser.write(content).close();
    } catch {}
  }

  return { entries, consts };
}

// Declarations from most to least specific: own (latest first), parents, class defaults.
export function* chain(index: CatalogIndex, family: Family, id: string): Iterable<CatalogNode> {
  const seen = new Set<string>();
  let tag: string | undefined;
  for (let at: string | undefined = id; at && !seen.has(at); ) {
    seen.add(at);
    const decls: CatalogNode[] = index.entries.get(`${family}:${at}`) ?? [];
    tag ??= decls[0]?.tag;
    yield* [...decls].reverse();
    at = findLast(decls, (d) => Boolean(d.attrs.parent))?.attrs.parent;
  }
  if (!tag) return;
  yield* index.entries.get(`${tag}#default`) ?? [];
  if (tag !== family) yield* index.entries.get(`${family}#default`) ?? [];
}

export function fieldNode(index: CatalogIndex, family: Family, id: string, field: string): CatalogNode | null {
  for (const node of chain(index, family, id)) {
    const hit = findLast(node.children, (c) => c.tag === field);
    if (hit) return hit;
  }
  return null;
}

// Array entries under `path`, merged by index from least to most specific declaration.
function arrayEntries(index: CatalogIndex, family: Family, id: string, path: string[]): Record<string, string>[] {
  const merged = new Map<string, Record<string, string>>();
  let appended = 0;
  for (const decl of [...chain(index, family, id)].reverse()) {
    const hits = path.reduce<CatalogNode[]>((nodes, tag) => nodes.flatMap((n) => n.children.filter((c) => c.tag === tag)), [decl]);
    for (const hit of hits) {
      const key = hit.attrs.index ?? `#${appended++}`;
      merged.set(key, { ...merged.get(key), ...hit.attrs });
    }
  }
  return [...merged.values()].filter((attrs) => attrs.removed !== "1");
}

function numberField(index: CatalogIndex, family: Family, id: string, field: string): number | null {
  return resolveNumber(fieldNode(index, family, id, field)?.attrs.value ?? null, index.consts);
}

/** Numeric field by gamestring catalog name ("Behavior", "Effect", ...). */
export function readCatalogNumber(index: CatalogIndex, catalog: string, id: string, field: string): number | null {
  const family = familyOf(`C${catalog}`);
  return family ? numberField(index, family, id, field) : null;
}

function effectTag(index: CatalogIndex, id: string): string | null {
  return index.entries.get(`CEffect:${id}`)?.[0]?.tag ?? null;
}

function launchChildren(index: CatalogIndex, id: string): string[] {
  const out: string[] = [];
  for (const node of chain(index, "CEffect", id)) {
    for (const child of node.children) {
      if (LAUNCH_VALUE_FIELDS.has(child.tag) && child.attrs.value) out.push(child.attrs.value);
      if (child.tag === "CaseArray" && child.attrs.Effect) out.push(child.attrs.Effect);
    }
  }
  return out;
}

// First missile launched by the weapon's effect tree, breadth first.
function findLaunchMissile(index: CatalogIndex, effectId: string): string | null {
  const seen = new Set<string>();
  const queue = [effectId];
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    if (effectTag(index, id) === "CEffectLaunchMissile") return id;
    queue.push(...launchChildren(index, id));
  }
  return null;
}

// Effect Movers override the ammo unit's Mover; unknown movers fall back to the engine default.
function launchMover(index: CatalogIndex, launchId: string): string {
  const own = fieldNode(index, "CEffect", launchId, "Movers")?.attrs.Link;
  const ammo = fieldNode(index, "CEffect", launchId, "AmmoUnit")?.attrs.value;
  const fromAmmo = ammo ? fieldNode(index, "CUnit", ammo, "Mover")?.attrs.value?.replaceAll("##id##", ammo) : undefined;
  const id = own ?? fromAmmo;
  return id && index.entries.has(`CMover:${id}`) ? id : DEFAULT_MOVER;
}

// Unindexed phases take their position in declaration order.
function motionPhases(index: CatalogIndex, moverId: string): Record<string, string>[] {
  const phases: Record<string, string>[] = [];
  for (const node of [...chain(index, "CMover", moverId)].reverse()) {
    let pos = 0;
    for (const child of node.children) {
      if (child.tag !== "MotionPhases") continue;
      const at = child.attrs.index !== undefined ? Number(child.attrs.index) : pos;
      pos = at + 1;
      const phase = (phases[at] ??= {});
      for (const field of child.children) {
        if (field.attrs.value !== undefined) phase[field.tag] = field.attrs.value;
      }
    }
  }
  return phases;
}

// Accelerating phases report their cap; others their clamped launch speed.
function phaseSpeed(index: CatalogIndex, phase: Record<string, string>): number | null {
  const num = (field: string) => resolveNumber(phase[field] ?? null, index.consts);
  const [speed, min, max] = [num("Speed"), num("MinSpeed"), num("MaxSpeed")];
  if ((num("Acceleration") ?? 0) > 0 && max !== null) return max;
  if (speed === null) return max;
  return Math.min(Math.max(speed, min ?? speed), max ?? speed);
}

// CMoverSkillShot keeps its speed fields at the top level, without MotionPhases.
function skillShotSpeed(index: CatalogIndex, moverId: string): number | null {
  const phase: Record<string, string> = {};
  for (const field of ["Speed", "MinSpeed", "MaxSpeed", "Acceleration"]) {
    const value = fieldNode(index, "CMover", moverId, field)?.attrs.value;
    if (value !== undefined) phase[field] = value;
  }
  return phaseSpeed(index, phase);
}

// Outro is BlendAt[,StopAt]; negative values count back from the target, positive from launch.
function outroDistance(index: CatalogIndex, phase: Record<string, string>): number[] | null {
  const values = (phase.Outro ?? "").split(",").map((v) => resolveNumber(v, index.consts));
  if (values.some((v) => v === null || v >= 0)) return null;
  return [...new Set(values.map((v) => -v!))];
}

// Phases without a speed, or with the previous phase's speed, are dropped.
function missilePhases(index: CatalogIndex, launchId: string): HeroStatsMissilePhase[] {
  const out: HeroStatsMissilePhase[] = [];
  let fromDistance: number[] | null = null;
  for (const phase of motionPhases(index, launchMover(index, launchId))) {
    if (!phase) continue;
    const speed = phaseSpeed(index, phase);
    if (speed !== null && speed !== out.at(-1)?.speed) out.push({ speed, fromDistance });
    fromDistance = outroDistance(index, phase);
  }
  return out;
}

// A dash whose mover takes over a unit of travel to reach its cap has no single speed.
function steadySpeed(index: CatalogIndex, phase: Record<string, string>): number | null {
  const num = (field: string) => resolveNumber(phase[field] ?? null, index.consts);
  const [accel, max] = [num("Acceleration") ?? 0, num("MaxSpeed")];
  const launch = Math.max(num("Speed") ?? 0, num("MinSpeed") ?? 0);
  if (accel > 0 && max !== null && (max ** 2 - launch ** 2) / (2 * accel) > 1) return null;
  return phaseSpeed(index, phase);
}

export function readMissileSpeed(index: CatalogIndex, launchId: string): number | null {
  const moving = motionPhases(index, launchMover(index, launchId)).filter((p) => p && (phaseSpeed(index, p) ?? 0) > 0);
  if (moving.length === 0) return null;
  // A leading Throw is the launch arc before the missile flies.
  const flight = moving[0].Driver === "Throw" ? moving.find((p) => p.Driver !== "Throw") : undefined;
  return (flight && steadySpeed(index, flight)) ?? steadySpeed(index, moving[0]);
}

export function readWeaponTiming(index: CatalogIndex, weaponId: string): HeroStatsWeaponTiming | null {
  if (!index.entries.has(`CWeapon:${weaponId}`)) return null;
  const effectId = fieldNode(index, "CWeapon", weaponId, "Effect")?.attrs.value;
  const launchId = effectId ? findLaunchMissile(index, effectId) : null;
  const num = (field: string) => numberField(index, "CWeapon", weaponId, field);
  return {
    damagePoint: num("DamagePoint"),
    backswing: num("Backswing"),
    missilePhases: launchId ? missilePhases(index, launchId) : null,
  };
}

// First missile the ability's effect tree launches; speedGuess marks the engine default mover.
export function readAbilityMissile(index: CatalogIndex, abilId: string): { speed: number; speedGuess?: true } | null {
  const effectId = fieldNode(index, "CAbil", abilId, "Effect")?.attrs.value;
  const launchId = effectId ? findLaunchMissile(index, effectId) : null;
  if (!launchId) return null;
  const moverId = launchMover(index, launchId);
  const speed = missilePhases(index, launchId)[0]?.speed ?? skillShotSpeed(index, moverId);
  if (speed === null) return null;
  return moverId === DEFAULT_MOVER ? { speed, speedGuess: true } : { speed };
}

// Modifiers without a validator always apply, e.g. Greymane's Worgen weapon deals 40% more.
export function readWeaponDamageMultiplier(index: CatalogIndex, weaponId: string): number {
  const effectId = fieldNode(index, "CWeapon", weaponId, "DisplayEffect")?.attrs.value;
  if (!effectId) return 1;
  return arrayEntries(index, "CEffect", effectId, ["MultiplicativeModifierArray"])
    .filter((m) => !m.Validator)
    .reduce((total, m) => total + (resolveNumber(m.Modifier ?? null, index.consts) ?? 0), 1);
}

export interface BuffModification {
  lifeMax: number;
  weaponEnable: string[];
  weaponDisable: string[];
}

export function readBuffModification(index: CatalogIndex, behaviorId: string): BuffModification | null {
  if (!index.entries.has(`CBehavior:${behaviorId}`)) return null;
  const entries = (field: string) => arrayEntries(index, "CBehavior", behaviorId, ["Modification", field]);
  const life = entries("VitalMaxArray").find((v) => v.index === "Life");
  return {
    lifeMax: resolveNumber(life?.value ?? null, index.consts) ?? 0,
    weaponEnable: entries("WeaponEnableArray").map((v) => v.value),
    weaponDisable: entries("WeaponDisableArray").map((v) => v.value),
  };
}
