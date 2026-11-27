// Walking the CUnit / CWeapon / CEffect catalogs for the units a battleground
// spawns. Definitions inherit through a parent chain and a mod can override a
// stub in an earlier catalog, so a lookup collects every block for an id and
// takes the first hit, child first.

import type { BattlegroundWeapon, ScalingBracket, ScalingStat, ScalingSummaryRow, UnitScaling } from "../types.ts";
import { block, esc, veterancyLevelBlocks } from "./catalog-xml.ts";

export function extractUnit(xml: string, unitId: string): string | null {
  const re = new RegExp(`<CUnit\\b[^>]+id="${esc(unitId)}"[^>]*?(?:/>|>[\\s\\S]*?</CUnit>)`, "i");
  const m = xml.match(re);
  return m ? m[0] : null;
}

function extractParent(unitBlock: string): string | null {
  const m = unitBlock.match(/<CUnit\b[^>]*?\bparent="([^"]+)"/);
  return m ? m[1] : null;
}

// Walk the CUnit parent chain across the given XML sources, returning
// blocks ordered child -> ancestor. Multiple definitions of the same id
// across catalogs (e.g. a sparse stub overridden by a rich data mod) are
// all included so per-stat lookups can find values in any of them.
export function unitChain(unitId: string, xmls: string[]): string[] {
  const chain: string[] = [];
  let id: string | null = unitId;
  const visited = new Set<string>();
  while (id && !visited.has(id)) {
    visited.add(id);
    const blocks: string[] = [];
    for (const xml of xmls) {
      const b = extractUnit(xml, id);
      if (b) blocks.push(b);
    }
    if (!blocks.length) break;
    chain.push(...blocks);
    let parent: string | null = null;
    for (const b of blocks) {
      parent = extractParent(b);
      if (parent) break;
    }
    id = parent;
  }
  return chain;
}

export function firstNumberAttr(blocks: string[], tag: string, consts?: Map<string, string>): number | null {
  for (const b of blocks) {
    const m = b.match(new RegExp(`<${tag}\\b[^>]+value="([^"]+)"`));
    if (!m) continue;
    if (/^[\d.]+$/.test(m[1])) return parseFloat(m[1]);
    // Some map catalogs hold the value in a <const>, e.g. LifeMax="$ZerglingHealth".
    const resolved = consts ? resolveConst(m[1], consts) : null;
    if (resolved !== null) return resolved;
  }
  return null;
}

export function firstAttrValue(blocks: string[], tag: string): string | null {
  for (const b of blocks) {
    const m = b.match(new RegExp(`<${tag}\\b[^>]+value="([^"]+)"`));
    if (m) return m[1];
  }
  return null;
}

export function catalogValue(xmls: string[], tagPrefix: string, id: string, tag: string, attrName = "value"): string | null {
  const re = new RegExp(`<${esc(tag)}\\b[^>]*\\b${esc(attrName)}="([^"]+)"`);
  for (const xml of xmls) {
    const m = block(xml, tagPrefix, id)?.match(re);
    if (m) return m[1];
  }
  return null;
}

export function collectLinks(blocks: string[], tag: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const b of blocks) {
    for (const m of b.matchAll(new RegExp(`<${tag}\\b[^>]+Link="([^"]+)"`, "g"))) {
      if (!seen.has(m[1])) { seen.add(m[1]); out.push(m[1]); }
    }
  }
  return out;
}

// Indexed entries replace the inherited slot; an empty Link clears it.
export function arrayLinks(blocks: string[], tag: string): string[] {
  const slots: string[] = [];
  for (const b of [...blocks].reverse()) {
    for (const m of b.matchAll(new RegExp(`<${tag}\\b[^>]*>`, "g"))) {
      const link = m[0].match(/\bLink="([^"]*)"/)?.[1];
      if (link === undefined) continue;
      const index = m[0].match(/\bindex="(\d+)"/)?.[1];
      if (index === undefined) slots.push(link);
      else slots[Number(index)] = link;
    }
  }
  return [...new Set(slots.filter(Boolean))];
}

// Walk the CWeapon* parent chain across the given XML sources. Multiple
// definitions of the same id (e.g. an override + a base) are all included.
function weaponChain(weaponXmls: string[], weaponId: string): string[] {
  const chain: string[] = [];
  let id: string | null = weaponId;
  const visited = new Set<string>();
  while (id && !visited.has(id)) {
    visited.add(id);
    const blocks: string[] = [];
    for (const xml of weaponXmls) {
      const re = new RegExp(`<(CWeapon\\w*)\\b[^>]+id="${esc(id)}"[^>]*?(?:/>|>[\\s\\S]*?</\\1>)`, "i");
      const m = xml.match(re);
      if (m) blocks.push(m[0]);
    }
    if (!blocks.length) break;
    chain.push(...blocks);
    let parent: string | null = null;
    for (const b of blocks) {
      const pm = b.match(/<CWeapon\w*\b[^>]*?\bparent="([^"]+)"/);
      if (pm) { parent = pm[1]; break; }
    }
    id = parent;
  }
  return chain;
}

// Unnamed <CWeaponX default="1"> entries are what a root weapon inherits from.
function classDefaults(weaponXmls: string[], rootBlock: string | undefined): string[] {
  const tag = rootBlock?.match(/^<(CWeapon\w*)/)?.[1];
  if (!tag) return [];
  return [...new Set([tag, "CWeapon"])].flatMap(t => weaponXmls
    .map(xml => xml.match(new RegExp(`<${t}\\s+default="1"\\s*>[\\s\\S]*?</${t}>`))?.[0])
    .filter((b): b is string => Boolean(b)));
}

function extractWeapon(weaponXmls: string[], effects: CatalogSource[], weaponId: string, consts: Map<string, string>): BattlegroundWeapon & { ancestors: string[] } {
  const blocks = weaponChain(weaponXmls, weaponId);
  const periodM = blocks.map(b => b.match(/<Period\b[^>]+value="([\d.]+)"/)).find(Boolean);
  const rangeM = [...blocks, ...classDefaults(weaponXmls, blocks.at(-1))]
    .map(b => b.match(/<Range\b[^>]+value="([\d.]+)"/)).find(Boolean);
  const roots = blocks.flatMap(b => [
    b.match(/<DisplayEffect\b[^>]+value="([^"]+)"/)?.[1],
    b.match(/<Effect\b[^>]+value="([^"]+)"/)?.[1],
  ]).filter((id): id is string => Boolean(id));
  const damage = roots.reduce<number | null>((found, root) => {
    if (found !== null) return found;
    const stats: EffectStats = { damage: null, damagePercent: null, radius: null, period: null };
    walkEffect(effects, root, stats, new Set(), consts);
    return stats.damage;
  }, null);
  return {
    id: weaponId,
    damage,
    period: periodM ? parseFloat(periodM[1]) : null,
    range: rangeM ? parseFloat(rangeM[1]) : null,
    ancestors: blocks.map(b => b.match(/\bid="([^"]+)"/)?.[1]).filter((id): id is string => Boolean(id) && id !== weaponId),
  };
}

const sameStats = (a: BattlegroundWeapon, b: BattlegroundWeapon) =>
  a.damage === b.damage && a.period === b.period && a.range === b.range;

/** Weapons in `ids`, minus children that only re-target a listed parent. */
export function extractWeapons(weaponXmls: string[], effectXmls: string[], ids: string[], consts: Map<string, string> = new Map()): BattlegroundWeapon[] {
  const effects = effectXmls.map(xml => ({ relPath: "", xml }));
  const weapons = ids.map(id => extractWeapon(weaponXmls, effects, id, consts));
  return weapons
    .filter(w => !weapons.some(o => w.ancestors.includes(o.id) && sameStats(w, o)))
    .map(({ ancestors: _, ...w }) => w);
}

// Parse <const id="$X" value="..."/> definitions out of all behavior XMLs.
// Galaxy Editor constants can reference each other and use prefix-notation
// expressions like `*($VehicleBasicAttackScaling1to5 1.5)`.
export function buildConstMap(behaviorXmls: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const xml of behaviorXmls) {
    for (const m of xml.matchAll(/<const\s+id="(\$\w+)"[^>]+value="([^"]+)"/g)) {
      if (!out.has(m[1])) out.set(m[1], m[2]);
    }
  }
  return out;
}

function splitExprArgs(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const c of s) {
    if (c === "(") { depth++; cur += c; }
    else if (c === ")") { depth--; cur += c; }
    else if (/\s/.test(c) && depth === 0) { if (cur) { out.push(cur); cur = ""; } }
    else cur += c;
  }
  if (cur) out.push(cur);
  return out;
}

function resolveConst(raw: string, consts: Map<string, string>, depth = 0): number | null {
  if (depth > 20) return null;
  const v = raw.trim();
  if (/^[-+]?[\d.]+$/.test(v)) return parseFloat(v);
  if (v.startsWith("$")) {
    const def = consts.get(v);
    if (!def) return null;
    return resolveConst(def, consts, depth + 1);
  }
  const m = v.match(/^([+\-*/])\((.+)\)$/);
  if (m) {
    const op = m[1];
    const nums = splitExprArgs(m[2]).map(a => resolveConst(a, consts, depth + 1));
    if (nums.some(n => n === null)) return null;
    let result = nums[0] as number;
    for (let i = 1; i < nums.length; i += 1) {
      const n = nums[i] as number;
      if (op === "+") result += n;
      else if (op === "-") result -= n;
      else if (op === "*") result *= n;
      else if (op === "/") result /= n;
    }
    return result;
  }
  return null;
}

const SCALING_FIELDS: Array<[ScalingStat, RegExp]> = [
  ["life", /<VitalMaxArray\b[^>]+index="Life"[^>]+value="([^"]+)"/i],
  ["basic", /<DamageDealtScaled\b[^>]+index="Basic"[^>]+value="([^"]+)"/i],
  ["ability", /<DamageDealtScaled\b[^>]+index="Ability"[^>]+value="([^"]+)"/i],
  ["abilityFraction", /<DamageDealtFraction\b[^>]+index="Ability"[^>]+value="([^"]+)"/i],
  ["killXp", /<Modification\b[^>]*\bKillXPBonus="([^"]+)"/i],
];

function toBrackets(perMinute: number[]): ScalingBracket[] {
  const brackets: ScalingBracket[] = [];
  for (let from = 0; from < perMinute.length;) {
    let to = from;
    while (to + 1 < perMinute.length && perMinute[to + 1] === perMinute[from]) to += 1;
    if (perMinute[from]) brackets.push({ fromMinute: from, toMinute: to === perMinute.length - 1 ? null : to, perMinute: perMinute[from] });
    from = to + 1;
  }
  return brackets;
}

// Entry k applies once XP reaches the running sum of MinVeterancyXP; the scaling timer grants 1 XP per game minute.
const entryMinutes = (levels: string[]) =>
  levels.reduce<number[]>((acc, level) =>
    [...acc, (acc.at(-1) ?? 0) + Number(/\bMinVeterancyXP="([\d.]+)"/.exec(level)?.[1] ?? 0)], []);

const perMinute = (levels: string[], re: RegExp, consts: Map<string, string>) => {
  const minutes = entryMinutes(levels);
  const out = Array<number>((minutes.at(-1) ?? -1) + 1).fill(0);
  levels.forEach((level, i) => {
    const raw = re.exec(level)?.[1];
    out[minutes[i]] += raw ? resolveConst(raw, consts) ?? 0 : 0;
  });
  return out;
};

const sumByMinute = (a: number[], b: number[]) =>
  Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? 0) + (b[i] ?? 0));

const levelIndex = (level: string) => /^<VeterancyLevelArray\b[^>]*\bindex="(\d+)"/.exec(level)?.[1];

// Defs with indexed entries patch the full array; patch fields shadow base fields because regexes take the first match.
const veterancyEntries = (defs: string[]): string[] => {
  const levels = defs.map(veterancyLevelBlocks).filter(l => l.length);
  const base = levels.find(l => !l.some(levelIndex)) ?? [];
  const patches = levels.filter(l => l.some(levelIndex))
    .map(l => new Map(l.map((level, i) => [Number(levelIndex(level) ?? i), level])));
  return base.map((level, i) => [...patches.map(p => p.get(i) ?? ""), level].join(""));
};

const scalingDefs = (behaviorXmls: string[], id: string) => {
  const re = new RegExp(`<(CBehavior\\w*)\\b[^>]+id="${esc(id)}"[^>]*?(?:/>|>[\\s\\S]*?</\\1>)`, "i");
  return [...new Set(behaviorXmls.map(xml => xml.match(re)?.[0]).filter((b): b is string => Boolean(b)))];
};

export function extractScaling(behaviorXmls: string[], scalingIds: string[], consts: Map<string, string>): UnitScaling {
  const behaviors = scalingIds.map(id => veterancyEntries(scalingDefs(behaviorXmls, id)));
  return Object.fromEntries(SCALING_FIELDS
    .map(([stat, re]) => [stat, toBrackets(behaviors.map(levels => perMinute(levels, re, consts)).reduce(sumByMinute, []))] as const)
    .filter(([, brackets]) => brackets.length));
}

const SUMMARY_LABELS: Array<[ScalingStat, string]> = [["life", "Life"], ["basic", "Basic damage"]];

const minuteRange = ({ fromMinute, toMinute }: ScalingBracket) =>
  toMinute === null ? `${fromMinute}+` : fromMinute === toMinute ? `${fromMinute}` : `${fromMinute}-${toMinute}`;

const summarizeBrackets = (brackets: ScalingBracket[]) => {
  const rate = (b: ScalingBracket) => `+${parseFloat(b.perMinute.toFixed(4))}/min`;
  const [only] = brackets;
  return brackets.length === 1 && only.fromMinute === 1 && only.toMinute === null
    ? rate(only)
    : brackets.map(b => `${rate(b)} ${minuteRange(b)}`).join(", ");
};

export const scalingRows = (scaling: UnitScaling): ScalingSummaryRow[] =>
  SUMMARY_LABELS.flatMap(([stat, label]) => scaling[stat] ? [{ label, summary: summarizeBrackets(scaling[stat]) }] : []);

type ArmorEntry = [set: string, category: string, value: number];

const ARMOR_SETS = ["Hero", "Merc", "Minion", "Monster", "Structure", "Summon"];

const armorEntries = (block: string): ArmorEntry[] =>
  [...block.matchAll(/<ArmorSet\b[^>]+index="([^"]+)"[^>]*>([\s\S]*?)<\/ArmorSet>/gi)].flatMap(set =>
    [...set[2].matchAll(/<ArmorMitigationTable\b[^>]+index="([^"]+)"[^>]+value="(-?[\d.]+)"/gi)]
      .map((m): ArmorEntry => [set[1], m[1], Number(m[2])]));

const behaviorArmor = (sources: CatalogSource[], id: string): ArmorEntry[] =>
  defChain(sources, "CBehavior", id)
    .map(d => d.block.match(/<ArmorModification\b[^>]*>[\s\S]*?<\/ArmorModification>/)?.[0])
    .filter((b): b is string => Boolean(b))
    .map(armorEntries)
    .find(e => e.length) ?? [];

const formatArmor = (entries: ArmorEntry[]): string => {
  const sets = new Map<string, Map<string, number>>();
  for (const [set, category, value] of entries) {
    const cats = sets.get(set) ?? new Map<string, number>();
    cats.set(category, (cats.get(category) ?? 0) + value);
    sets.set(set, cats);
  }
  const grouped = new Map<string, string[]>();
  for (const [set, cats] of sets) {
    const values = [...cats].map(([c, v]) => `${c} ${v}`).join(", ");
    grouped.set(values, [...(grouped.get(values) ?? []), set]);
  }
  return [...grouped]
    .map(([values, names]) => (ARMOR_SETS.every(set => names.includes(set)) ? values : `${names.join(", ")}: ${values}`))
    .join("; ");
};

/** Weapons that `ids` add through `Modification`. */
export const behaviorWeapons = (sources: CatalogSource[], ids: string[]): string[] =>
  ids.flatMap(id => defChain(sources, "CBehavior", id).flatMap(d =>
    [...(d.block.match(/<Modification\b[^>]*>[\s\S]*?<\/Modification>/)?.[0] ?? "").matchAll(/<WeaponArray\b[^>]*\bLink="([^"]+)"/g)].map(m => m[1])));

export function extractArmor(unitBlocks: string[], armorXmls: string[], behaviorSources: CatalogSource[] = []): string | null {
  const armorId = firstAttrValue(unitBlocks, "ArmorLink");
  const block = armorId
    ? armorXmls.map(xml => xml.match(new RegExp(`<CArmor\\b[^>]+id="${esc(armorId)}"[^>]*?(?:/>|>[\\s\\S]*?</CArmor>)`, "i"))?.[0]).find(Boolean)
    : undefined;
  const entries = [
    ...(block ? armorEntries(block) : []),
    ...collectLinks(unitBlocks, "BehaviorArray").flatMap(id => behaviorArmor(behaviorSources, id)),
  ];
  return entries.length ? formatArmor(entries) : armorId;
}


export interface CatalogSource { relPath: string; xml: string }

interface CatalogDef { block: string; tag: string; source: CatalogSource }

function catalogDefs(sources: CatalogSource[], tagPrefix: string, id: string): CatalogDef[] {
  const re = new RegExp(`<(${esc(tagPrefix)}\\w*)\\b[^>]*\\bid="${esc(id)}"[^>]*?(?:/>|>[\\s\\S]*?</\\1>)`);
  return sources.flatMap(source => {
    const m = source.xml.match(re);
    return m ? [{ block: m[0], tag: m[1], source }] : [];
  });
}

function defChain(sources: CatalogSource[], tagPrefix: string, id: string): CatalogDef[] {
  const out: CatalogDef[] = [];
  const seen = new Set<string>();
  for (let cur: string | undefined = id; cur && !seen.has(cur);) {
    seen.add(cur);
    const defs = catalogDefs(sources, tagPrefix, cur);
    out.push(...defs);
    cur = defs.map(d => d.block.match(/^<\w+\b[^>]*?\bparent="([^"]+)"/)?.[1]).find(Boolean);
  }
  return out;
}

const firstNumber = (defs: CatalogDef[], tag: string, attr = "value") =>
  defs.map(d => d.block.match(new RegExp(`<${tag}\\b[^>]*\\b${attr}="(-?[\\d.]+)"`))?.[1]).find(Boolean);

const valuesOf = (defs: CatalogDef[], re: RegExp) =>
  [...new Set(defs.flatMap(d => [...d.block.matchAll(re)].map(m => m[1])))];

// Switch defaults come before cases: cases are conditional.
const EFFECT_REFS = [
  /<CaseDefault\b[^>]*\bvalue="([^"]+)"/g,
  /<CaseArray\b[^>]*\bEffect="([^"]+)"/g,
  /<EffectArray\b[^>]*\bvalue="([^"]+)"/g,
  /<ImpactEffect\b[^>]*\bvalue="([^"]+)"/g,
  /<InitialEffect\b[^>]*\bvalue="([^"]+)"/g,
  /<PeriodicEffectArray\b[^>]*\bvalue="([^"]+)"/g,
  /<AreaArray\b[^>]*\bEffect="([^"]+)"/g,
  /<ExpireEffect\b[^>]*\bvalue="([^"]+)"/g,
  /<Effect\b[^>]*\bvalue="([^"]+)"/g,
];

export interface EffectStats { damage: number | null; damagePercent: number | null; radius: number | null; period: number | null; damageEffect?: string }

const casterUnitType = (sources: CatalogSource[], validator: string): string | null => {
  const defs = defChain(sources, "CValidatorUnitType", validator);
  if (!defs.some(d => /<WhichUnit\b[^>]*\bValue="Caster"/.test(d.block))) return null;
  return defs.map(d => d.block.match(/<Value\b[^>]*\bvalue="([^"]+)"/)?.[1]).find(Boolean) ?? null;
};

// Picks the case whose caster unit-type validator matches; drops cases for other casters.
function switchRefs(sources: CatalogSource[], defs: CatalogDef[], caster: string[]): string[] {
  const cases = defs.flatMap(d => [...d.block.matchAll(/<CaseArray\b([^>]*)>/g)].map(m => ({
    effect: m[1].match(/\bEffect="([^"]+)"/)?.[1],
    unit: casterUnitType(sources, m[1].match(/\bValidator="([^"]+)"/)?.[1] ?? ""),
  })));
  const hit = cases.find(c => c.unit && caster.includes(c.unit));
  const refs = hit ? [hit.effect] : [...valuesOf(defs, EFFECT_REFS[0]), ...cases.filter(c => !c.unit).map(c => c.effect)];
  return refs.filter((r): r is string => Boolean(r));
}

function walkEffect(sources: CatalogSource[], id: string, stats: EffectStats, seen: Set<string>, consts: Map<string, string> = new Map(), caster: string[] = []): boolean {
  if (seen.has(id)) return false;
  seen.add(id);
  const defs = defChain(sources, "CEffect", id);
  const num = (tag: string) => { const v = firstNumber(defs, tag); return v ? parseFloat(v) : null; };
  const tag = defs[0]?.tag;
  let damages = false;
  if (tag === "CEffectDamage" && stats.damage === null && stats.damagePercent === null) {
    stats.damage = defs.map(d => d.block.match(/<Amount\b[^>]*\bvalue="([^"]+)"/)?.[1]).map(v => v ? resolveConst(v, consts) : null).find(v => v !== null) || null;
    const fraction = defs.map(d => d.block.match(/<VitalFractionMax\b[^>]*\bindex="Life"[^>]*\bvalue="([\d.]+)"/)?.[1]).find(Boolean);
    stats.damagePercent = fraction ? Math.round(parseFloat(fraction) * 1000) / 10 : null;
    damages = stats.damage !== null || stats.damagePercent !== null;
    if (damages) stats.damageEffect = id;
  }
  if (tag === "CEffectCreatePersistent") stats.period ??= num("PeriodicPeriodArray");
  const refs = tag === "CEffectSwitch" && caster.length ? switchRefs(sources, defs, caster) : EFFECT_REFS.flatMap(re => valuesOf(defs, re));
  for (const ref of refs) damages = walkEffect(sources, ref, stats, seen, consts, caster) || damages;
  if (tag === "CEffectEnumArea" && damages) stats.radius ??= num("Radius");
  return damages;
}

export const catalogHas = (sources: CatalogSource[], tagPrefix: string, id: string): boolean =>
  catalogDefs(sources, tagPrefix, id).length > 0;

function abilityStats(sources: CatalogSource[], abilId: string, caster: string[], consts: Map<string, string>): EffectStats {
  const stats: EffectStats = { damage: null, damagePercent: null, radius: null, period: null };
  const seen = new Set<string>();
  for (const root of valuesOf(defChain(sources, "CAbil", abilId), /<Effect\b[^>]*\bvalue="([^"]+)"/g)) walkEffect(sources, root, stats, seen, consts, caster);
  return stats;
}

/** First damage amount below ability `abilId` when a unit in `caster` casts it. */
export const abilityDamage = (sources: CatalogSource[], abilId: string, caster: string[], consts: Map<string, string> = new Map()): number | null =>
  abilityStats(sources, abilId, caster, consts).damage;

/** Id of the effect that `abilityDamage` reads. */
export const abilityDamageEffect = (sources: CatalogSource[], abilId: string, caster: string[], consts: Map<string, string> = new Map()): string | null =>
  abilityStats(sources, abilId, caster, consts).damageEffect ?? null;

/** Damage kind of a CEffectDamage, or null for other effects. Unset kinds inherit the engine default, Basic. */
export function damageKind(sources: CatalogSource[], effectId: string): string | null {
  const defs = defChain(sources, "CEffect", effectId);
  if (defs[0]?.tag !== "CEffectDamage") return null;
  return defs.map(d => d.block.match(/<Kind\b[^>]*\bvalue="([^"]+)"/)?.[1]).find(Boolean) ?? "Basic";
}

/** First numeric `attr` of `field` in the catalog entry `id` or its parents. */
export function catalogNumber(sources: CatalogSource[], id: string, field: string, attr = "value", tag = "C"): number | null {
  const v = firstNumber(defChain(sources, tag, id), field, attr);
  return v ? parseFloat(v) : null;
}

/**
 * Damage, the radius of the area that deals it, and period below a weapon,
 * ability, effect, behavior or missile unit. The first value found
 * depth-first wins; a weapon or behavior period beats any effect period.
 */
export function extractEffectStats(sources: CatalogSource[], startId: string): EffectStats & { anchorId: string; source: CatalogSource | null } {
  const stats: EffectStats = { damage: null, damagePercent: null, radius: null, period: null };
  const weapon = defChain(sources, "CWeapon", startId);
  const abil = weapon.length ? [] : defChain(sources, "CAbil", startId);
  const effect = weapon.length || abil.length ? [] : catalogDefs(sources, "CEffect", startId);
  const behavior = weapon.length || abil.length || effect.length ? [] : defChain(sources, "CBehavior", startId);
  const launchers = weapon.length || abil.length || effect.length || behavior.length ? [] : sources.flatMap(source =>
    [...source.xml.matchAll(/<CEffectLaunchMissile\b[^>]*\bid="([^"]+)"[^>]*>[\s\S]*?<\/CEffectLaunchMissile>/g)]
      .filter(m => m[0].includes(`<AmmoUnit value="${startId}"`))
      .map(m => ({ block: m[0], tag: "CEffectLaunchMissile", source, id: m[1] })));
  const period = firstNumber(weapon, "Period") ?? firstNumber(behavior, "Period");
  if (period) stats.period = parseFloat(period);
  const roots = weapon.length || abil.length
    ? valuesOf([...weapon, ...abil], /<Effect\b[^>]*\bvalue="([^"]+)"/g)
    : effect.length ? [startId]
    : behavior.length ? valuesOf(behavior, /<PeriodicEffect\b[^>]*\bvalue="([^"]+)"/g)
    : launchers.map(l => l.id);
  const seen = new Set<string>();
  for (const root of roots) walkEffect(sources, root, stats, seen);
  const anchor = [...weapon, ...abil, ...effect, ...behavior][0] ?? launchers[0];
  return { ...stats, anchorId: launchers[0]?.id ?? startId, source: anchor?.source ?? null };
}

export interface PassiveBuff {
  behaviorId: string;
  validators: string[];
  damageDealt: Record<string, number>;
  moveSpeed: number | null;
  moveSpeedMinimum: number | null;
  spellArmor: number | null;
}

export type PassiveValues =
  | { kind: "allyAura"; radius: number; buffs: PassiveBuff[]; filters: string | null; validators: string[] }
  | { kind: "damageTaken"; fraction: number; damageTypes: string[]; kinds: string[]; effects: string[]; excludedEffects: string[]; targetFilters: string | null }
  | { kind: "damageDealt"; damageDealt: Record<string, number> }
  | { kind: "ccReduction"; fraction: number }
  | { kind: "unstoppable" }
  | { kind: "debuffImmunity"; categories: string[] }
  | { kind: "truesight"; radius: number }
  | { kind: "attributeBonus"; factors: Record<string, number> }
  | { kind: "onHitArmor"; armor: number; stacks: number; duration: number | null }
  | { kind: "armor"; armorSet: string; table: string; value: number }
  | { kind: "lifeOverTime"; perSecond: number | null; fractionPerSecond: number | null; period: number; damageEffects: string[]; validators: string[]; disabledBy: string[] }
  | { kind: "moveSpeed"; factor: number | null; minimum: number | null; maximum: number | null; bonus: number | null; invulnerable: boolean; weaponsDisabled: boolean; validators: string[]; endsNear: AreaSearch[] };

export interface AreaSearch { radius: number; filters: string | null }

export type UnitPassive = { behaviorId: string; name: string } & PassiveValues;

const modifications = (defs: CatalogDef[]): string[] =>
  defs.filter(d => !d.tag.startsWith("CBehaviorVeterancy"))
    .flatMap(d => [...d.block.matchAll(/<Modification\b[^>]*(?<!\/)>([\s\S]*?)<\/Modification>/g)].map(m => m[1]));

// Child entries come first, so the first value per index wins.
const indexedNumbers = (blocks: string[], tag: string, consts: Map<string, string>): Record<string, number> =>
  blocks.flatMap(b => [...b.matchAll(new RegExp(`<${tag}\\b[^>]*\\bindex="([^"]+)"[^>]*\\bvalue="([^"]+)"`, "g"))])
    .reduce<Record<string, number>>((out, [, index, raw]) => {
      const n = resolveConst(raw, consts);
      return index in out || n === null ? out : { ...out, [index]: n };
    }, {});

const nonZero = (values: Record<string, number>) => Object.fromEntries(Object.entries(values).filter(([, v]) => v !== 0));

const numberIn = (blocks: string[], tag: string, consts: Map<string, string>): number | null =>
  blocks.map(b => b.match(new RegExp(`<${tag}\\b[^>]*\\bvalue="([^"]+)"`))?.[1]).filter((v): v is string => Boolean(v))
    .map(v => resolveConst(v, consts)).find(n => n !== null) ?? null;

const effectRefs = (defs: CatalogDef[]) => EFFECT_REFS.flatMap(re => valuesOf(defs, re));

function reachableEffects(sources: CatalogSource[], roots: string[], follow: (defs: CatalogDef[]) => string[] = effectRefs, seen = new Set<string>()): CatalogDef[][] {
  return roots.flatMap(id => {
    if (seen.has(id)) return [];
    seen.add(id);
    const defs = defChain(sources, "CEffect", id);
    return defs.length ? [defs, ...reachableEffects(sources, follow(defs), follow, seen)] : [];
  });
}

function readBuff(sources: CatalogSource[], apply: CatalogDef[], consts: Map<string, string>): PassiveBuff | null {
  const behaviorId = apply.map(d => d.block.match(/<Behavior\b[^>]*\bvalue="([^"]+)"/)?.[1]).find(Boolean);
  if (!behaviorId) return null;
  const behavior = defChain(sources, "CBehavior", behaviorId);
  const mods = modifications(behavior);
  const buff = {
    behaviorId,
    validators: valuesOf(apply, /<ValidatorArray\b[^>]*\bvalue="([^"]+)"/g),
    damageDealt: nonZero(indexedNumbers(mods, "DamageDealtFraction", consts)),
    moveSpeed: numberIn(mods, "UnifiedMoveSpeedFactor", consts),
    moveSpeedMinimum: numberIn(mods, "MoveSpeedMinimum", consts),
    spellArmor: numberIn(blocksOf(behavior).flatMap(b => b.match(/<ArmorMitigationTable\b[^>]*\bindex="Ability"[^>]*>/g) ?? []), "ArmorMitigationTable", consts),
  };
  return Object.keys(buff.damageDealt).length || buff.moveSpeed || buff.moveSpeedMinimum || buff.spellArmor ? buff : null;
}

const periodicRoots = (defs: CatalogDef[]) => valuesOf(defs, /<PeriodicEffect\b[^>]*\bvalue="([^"]+)"/g);

const searchFilters = (area: CatalogDef[]) => area.map(d => d.block.match(/<SearchFilters\b[^>]*\bvalue="([^"]*)"/)?.[1]).find(Boolean) ?? null;

const excludesEnemies = (area: CatalogDef[]) => /;[^"]*\bEnemy\b/.test(searchFilters(area) ?? "");

function allyAura(sources: CatalogSource[], defs: CatalogDef[], unitRadius: number, consts: Map<string, string>): PassiveValues | null {
  const areas = reachableEffects(sources, periodicRoots(defs))
    .filter(area => area[0].tag === "CEffectEnumArea" && excludesEnemies(area));
  for (const area of areas) {
    const buffs = reachableEffects(sources, effectRefs(area))
      .filter(e => e[0].tag === "CEffectApplyBehavior")
      .map(e => readBuff(sources, e, consts))
      .filter((b): b is PassiveBuff => b !== null);
    const radius = areaRadius(area, unitRadius, consts);
    if (!buffs.length || radius === null) continue;
    return { kind: "allyAura", radius, buffs, filters: searchFilters(area), validators: disableValidators(defs) };
  }
  return null;
}

function areaRadius(area: CatalogDef[], unitRadius: number, consts: Map<string, string>): number | null {
  const radius = numberIn(area.map(d => d.block), "Radius", consts);
  const extend = area.some(d => /<SearchFlags\b[^>]*\bindex="ExtendByUnitRadius"[^>]*\bvalue="1"/.test(d.block));
  return radius !== null && extend ? radius + unitRadius : radius;
}

const responseField = (response: string, field: string): string | null =>
  response.match(new RegExp(`^<DamageResponse\\b[^>]*\\b${field}="([^"]*)"`))?.[1]
  ?? response.match(new RegExp(`<${field}\\b[^>]*\\bvalue="([^"]*)"`))?.[1] ?? null;

const flagsOn = (response: string, tag: string, on: boolean) =>
  [...response.matchAll(new RegExp(`<${tag}\\b[^>]*\\bindex="([^"]+)"[^>]*\\bvalue="(\\d)"`, "g"))]
    .filter(m => (m[2] === "1") === on).map(m => m[1]);

// Fatal responses and shields (ModifyLimit) are not flat damage modifiers.
function damageTaken(defs: CatalogDef[]): PassiveValues | null {
  const response = defs.map(d => d.block.match(/<DamageResponse\b[^>]*?(?:\/>|>[\s\S]*?<\/DamageResponse>)/)?.[0]).find(Boolean);
  const fraction = response ? Number(responseField(response, "ModifyFraction") ?? NaN) : NaN;
  if (!response || Number.isNaN(fraction) || fraction === 1 || responseField(response, "Fatal") === "1" || responseField(response, "ModifyLimit")) return null;
  const excluded = flagsOn(response, "UnitDamageType", false);
  return {
    kind: "damageTaken",
    fraction,
    damageTypes: ARMOR_SETS.filter(t => !excluded.includes(t)),
    kinds: flagsOn(response, "Kind", true),
    effects: [...response.matchAll(/<RequireEffectArray\b[^>]*\bvalue="([^"]+)"/g)].map(m => m[1]),
    excludedEffects: [...response.matchAll(/<ExcludeEffectArray\b[^>]*\bvalue="([^"]+)"/g)].map(m => m[1]),
    targetFilters: responseField(response, "TargetFilters"),
  };
}

function damageDealt(defs: CatalogDef[], consts: Map<string, string>): PassiveValues | null {
  const fractions = nonZero(indexedNumbers(modifications(defs), "DamageDealtFraction", consts));
  return Object.keys(fractions).length ? { kind: "damageDealt", damageDealt: fractions } : null;
}

const blocksOf = (defs: CatalogDef[]) => defs.map(d => d.block);

const flagOn = (blocks: string[], tag: string, index: string): boolean =>
  blocks.map(b => b.match(new RegExp(`<${tag}\\b[^>]*\\bindex="${index}"[^>]*\\bvalue="(\\d)"`))?.[1]).find(v => v !== undefined) === "1";

// The engine keys CC reduction on the behavior id; no field holds the amount.
function ccReduction(defs: CatalogDef[]): PassiveValues | null {
  const percent = defs.map(d => d.block.match(/^<\w+\b[^>]*\bid="(\d+)PercentCCReduction"/)?.[1]).find(Boolean);
  return percent ? { kind: "ccReduction", fraction: Number(percent) / 100 } : null;
}

const unstoppable = (defs: CatalogDef[]): PassiveValues | null =>
  flagOn(modifications(defs), "StateFlags", "Unstoppable") && flagOn(blocksOf(defs), "BehaviorCategories", "BuffUnstoppable") ? { kind: "unstoppable" } : null;

function debuffImmunity(defs: CatalogDef[], consts: Map<string, string>): PassiveValues | null {
  const categories = Object.entries(indexedNumbers(modifications(defs), "BehaviorCategoriesDisable", consts)).filter(([, v]) => v === 1).map(([c]) => c);
  return categories.length ? { kind: "debuffImmunity", categories } : null;
}

function truesight(defs: CatalogDef[], consts: Map<string, string>): PassiveValues | null {
  const raw = defs.map(d => d.block.match(/<Modification\b[^>]*\bDetect="([^"]+)"/)?.[1]).find(Boolean);
  const radius = raw ? resolveConst(raw, consts) : null;
  return radius ? { kind: "truesight", radius } : null;
}

function selfEffects(sources: CatalogSource[], roots: string[], seen = new Set<string>()): CatalogDef[][] {
  return roots.flatMap(id => {
    if (seen.has(id)) return [];
    seen.add(id);
    const defs = defChain(sources, "CEffect", id);
    if (!defs.length) return [];
    return defs[0].tag === "CEffectSet" ? selfEffects(sources, valuesOf(defs, /<EffectArray\b[^>]*\bvalue="([^"]+)"/g), seen) : [defs];
  });
}

const lifeVital = (effect: CatalogDef[], tag: string, consts: Map<string, string>) =>
  numberIn(effect.map(d => d.block.match(/<VitalArray\b[^>]*\bindex="Life"[^>]*>([\s\S]*?)<\/VitalArray>/)?.[1] ?? ""), tag, consts) ?? 0;

const lifeChange = (effect: CatalogDef[], consts: Map<string, string>) =>
  effect[0].tag === "CEffectDamage" ? -(numberIn(blocksOf(effect), "Amount", consts) ?? 0)
  : effect[0].tag === "CEffectModifyUnit" ? lifeVital(effect, "Change", consts) : 0;

const lifeFraction = (effect: CatalogDef[], consts: Map<string, string>) =>
  effect[0].tag === "CEffectModifyUnit" ? lifeVital(effect, "ChangeFraction", consts) : 0;

const perSecond = (effects: CatalogDef[][], period: number, value: (e: CatalogDef[]) => number) =>
  Math.round(effects.reduce((sum, e) => sum + value(e), 0) / period * 1e6) / 1e6 || null;

function lifeOverTime(sources: CatalogSource[], defs: CatalogDef[], consts: Map<string, string>, disabledBy: string[]): PassiveValues | null {
  const period = numberIn(blocksOf(defs), "Period", consts);
  const effects = selfEffects(sources, periodicRoots(defs));
  if (!period) return null;
  const flat = perSecond(effects, period, e => lifeChange(e, consts));
  const fraction = perSecond(effects, period, e => lifeFraction(e, consts));
  return flat || fraction ? {
    kind: "lifeOverTime",
    perSecond: flat,
    fractionPerSecond: fraction,
    period,
    damageEffects: effects.filter(e => e[0].tag === "CEffectDamage").flatMap(e => e[0].block.match(/\bid="([^"]+)"/)?.[1] ?? []),
    validators: disableValidators(defs),
    disabledBy,
  } : null;
}

const disableValidators = (defs: CatalogDef[]) => valuesOf(defs, /<DisableValidatorArray\b[^>]*\bvalue="([^"]+)"/g);

const BEHAVIOR_EFFECT = /<(?:Initial|Periodic|Expire|Final)Effect\b[^>]*\bvalue="([^"]+)"/g;

const throughBehaviors = (sources: CatalogSource[]) => (defs: CatalogDef[]) => [
  ...effectRefs(defs),
  ...(defs[0].tag === "CEffectApplyBehavior" ? valuesOf(defs, /<Behavior\b[^>]*\bvalue="([^"]+)"/g).flatMap(b => valuesOf(defChain(sources, "CBehavior", b), BEHAVIOR_EFFECT)) : []),
];

const removes = (effects: CatalogDef[][], behaviorId: string) =>
  effects.some(e => e[0].tag === "CEffectRemoveBehavior" && valuesOf(e, /<BehaviorLink\b[^>]*\bvalue="([^"]+)"/g).includes(behaviorId));

const scriptHook = (effect: CatalogDef[]) => effect.every(d => /^<[^>]*\/>$/.test(d.block));

const endsBehavior = (sources: CatalogSource[], behaviorId: string) => (area: CatalogDef[]) => {
  const effects = reachableEffects(sources, effectRefs(area), throughBehaviors(sources));
  return removes(effects, behaviorId) || (effects.length > 0 && effects.every(scriptHook));
};

function endsNear(sources: CatalogSource[], defs: CatalogDef[], behaviorId: string, unitRadius: number, consts: Map<string, string>): AreaSearch[] {
  return reachableEffects(sources, periodicRoots(defs))
    .filter(e => e[0].tag === "CEffectEnumArea" && endsBehavior(sources, behaviorId)(e))
    .flatMap(area => {
      const radius = areaRadius(area, unitRadius, consts);
      return radius === null ? [] : [{ radius, filters: area.map(d => d.block.match(/<SearchFilters\b[^>]*\bvalue="([^"]*)"/)?.[1]).find(Boolean) ?? null }];
    })
    .sort((a, b) => b.radius - a.radius);
}

function moveSpeed(sources: CatalogSource[], defs: CatalogDef[], behaviorId: string, unitRadius: number, consts: Map<string, string>): PassiveValues | null {
  const mods = modifications(defs);
  const [factor, minimum, maximum, bonus] = ["UnifiedMoveSpeedFactor", "MoveSpeedMinimum", "MoveSpeedMaximum", "MoveSpeedBonus"].map(tag => numberIn(mods, tag, consts) || null);
  return factor || minimum || bonus ? {
    kind: "moveSpeed",
    factor,
    minimum,
    maximum,
    bonus,
    invulnerable: flagOn(mods, "StateFlags", "Invulnerable"),
    weaponsDisabled: flagOn(mods, "ModifyFlags", "DisableWeapons"),
    validators: disableValidators(defs),
    endsNear: endsNear(sources, defs, behaviorId, unitRadius, consts),
  } : null;
}

function unstoppableFlag(unitBlocks: string[]): UnitPassive | null {
  const holder = unitBlocks.find(b => /<FlagArray\b[^>]*\bindex="Unstoppable"/.test(b));
  const unitId = holder?.match(/\bid="([^"]+)"/)?.[1];
  const structure = flagOn(unitBlocks, "Attributes", "Structure");
  return unitId && !structure && flagOn([holder!], "FlagArray", "Unstoppable") ? { behaviorId: unitId, name: "Unstoppable", kind: "unstoppable" } : null;
}

function weaponPassives(unitBlocks: string[], sources: CatalogSource[], consts: Map<string, string>): UnitPassive[] {
  const roots = arrayLinks(unitBlocks, "WeaponArray").flatMap(w => valuesOf(defChain(sources, "CWeapon", w), /<Effect\b[^>]*\bvalue="([^"]+)"/g));
  return reachableEffects(sources, roots).flatMap((defs): UnitPassive[] => {
    const id = defs[0].block.match(/\bid="([^"]+)"/)![1];
    if (defs[0].tag === "CEffectDamage") {
      if (!defs.some(d => /^<\w+\b[^>]*\bparent="StormWeapon"/.test(d.block))) return [];
      const factors = nonZero(indexedNumbers(blocksOf(defs), "AttributeFactor", consts));
      return Object.keys(factors).join() === "Structure" ? [{ behaviorId: id, name: id, kind: "attributeBonus", factors }] : [];
    }
    if (defs[0].tag !== "CEffectApplyBehavior") return [];
    const behaviorId = defs.map(d => d.block.match(/<Behavior\b[^>]*\bvalue="([^"]+)"/)?.[1]).find(Boolean);
    const behavior = behaviorId ? blocksOf(defChain(sources, "CBehavior", behaviorId)) : [];
    const armor = numberIn(behavior.flatMap(b => b.match(/<ArmorModification\b[\s\S]*?<\/ArmorModification>/g) ?? []), "AllArmorBonus", consts);
    return behaviorId && armor ? [{ behaviorId, name: behaviorId, kind: "onHitArmor", armor, stacks: numberIn(behavior, "MaxStackCount", consts) ?? 1, duration: numberIn(behavior, "Duration", consts) }] : [];
  });
}

function armorPassives(unitBlocks: string[], sources: CatalogSource[], consts: Map<string, string>): UnitPassive[] {
  const unitId = unitBlocks[0]?.match(/\bid="([^"]+)"/)?.[1];
  const armorId = unitBlocks.filter(b => b.match(/\bid="([^"]+)"/)?.[1] === unitId).map(b => b.match(/<ArmorLink\b[^>]*\bvalue="([^"]+)"/)?.[1]).find(Boolean);
  if (!unitId || !armorId) return [];
  return blocksOf(catalogDefs(sources, "CArmor", armorId).slice(0, 1)).flatMap(b => [...b.matchAll(/<ArmorSet\b[^>]*\bindex="([^"]+)"[^>]*>([\s\S]*?)<\/ArmorSet>/g)])
    .flatMap(([, armorSet, body]) => Object.entries(nonZero(indexedNumbers([body], "ArmorMitigationTable", consts)))
      .map(([table, value]): UnitPassive => ({ behaviorId: unitId, name: unitId, kind: "armor", armorSet, table, value })));
}

export interface UnitCount { count: number; compare: string; radius: number; filters: string | null }

/** Unit count that a `CValidatorLocationEnumArea` checks around its location. */
export function areaCountValidator(sources: CatalogSource[], id: string, consts: Map<string, string> = new Map()): UnitCount | null {
  const defs = defChain(sources, "CValidatorLocationEnumArea", id);
  const blocks = blocksOf(defs);
  const count = numberIn(blocks, "Count", consts);
  const radius = numberIn(blocks, "Radius", consts);
  if (count === null || radius === null) return null;
  const field = (tag: string) => blocks.map(b => b.match(new RegExp(`<${tag}\\b[^>]*\\bvalue="([^"]*)"`))?.[1]).find(v => v !== undefined) ?? null;
  return { count, compare: field("Compare") ?? "GE", radius, filters: field("SearchFilters") };
}

/**
 * One entry per passive kind on each behavior in the unit's `BehaviorArray`.
 * Timed behaviors (`Duration`) are not passives.
 * `nameOf` maps a button face to its name; the face, then the behavior id, are fallbacks.
 * Weapon effects add a Structure-only damage bonus and on-hit Armor debuffs; the unit's own `ArmorLink` adds Armor rows.
 * A non-structure unit's `Unstoppable` flag adds an entry keyed by its CUnit id when no behavior grants it.
 */
export function unitPassives(unitBlocks: string[], sources: CatalogSource[], consts: Map<string, string> = new Map(), nameOf: (face: string) => string | undefined = () => undefined): UnitPassive[] {
  const unitRadius = firstNumberAttr(unitBlocks, "Radius", consts) ?? 0;
  const chains = arrayLinks(unitBlocks, "BehaviorArray")
    .map(behaviorId => ({ behaviorId, defs: defChain(sources, "CBehavior", behaviorId) }))
    .filter(c => c.defs.length && !numberIn(blocksOf(c.defs), "Duration", consts));
  const disabledBy = (behaviorId: string) => chains
    .filter(c => modifications(c.defs).some(m => [...m.matchAll(/<BehaviorLinkDisableArray\b[^>]*\bvalue="([^"]+)"/g)].some(([, id]) => id === behaviorId)))
    .map(c => c.behaviorId);
  const passives = chains.flatMap(({ behaviorId, defs }) => {
    const face = defs.map(d => d.block.match(/<Face\b[^>]*\bvalue="([^"]+)"/)?.[1]).find(Boolean);
    const name = (face && nameOf(face)) || face || behaviorId;
    return [
      allyAura(sources, defs, unitRadius, consts),
      damageTaken(defs),
      damageDealt(defs, consts),
      ccReduction(defs),
      unstoppable(defs),
      debuffImmunity(defs, consts),
      truesight(defs, consts),
      lifeOverTime(sources, defs, consts, disabledBy(behaviorId)),
      moveSpeed(sources, defs, behaviorId, unitRadius, consts),
    ]
      .filter((p): p is PassiveValues => p !== null)
      .map((p): UnitPassive => ({ behaviorId, name, ...p }));
  });
  const flag = unstoppableFlag(unitBlocks);
  const all = [...passives, ...weaponPassives(unitBlocks, sources, consts), ...armorPassives(unitBlocks, sources, consts)];
  return flag && !passives.some(p => p.kind === "unstoppable") ? [...all, flag] : all;
}

const validatorBlocks = (xmls: string[], id: string): Array<{ kind: string; body: string }> => {
  const re = new RegExp(`<(CValidator\\w+)\\b[^>]*\\bid="${esc(id)}"[^>]*?(?:/>|>([\\s\\S]*?)</\\1>)`, "g");
  return xmls.flatMap(x => [...x.matchAll(re)].map(m => ({ kind: m[1]!, body: m[2] ?? "" })));
};

const firstValue = (bodies: string[], tag: string): string | undefined =>
  bodies.map(b => b.match(new RegExp(`<${tag}\\b[^>]*\\bvalue="([^"]*)"`))?.[1]).find(v => v !== undefined);

// Evaluates a target validator against a unit. Map catalogs append to a base
// CValidatorCombine, so CombineArray entries merge across all definitions.
// Kinds not modeled, and required unit filters, pass.
export function unitPassesValidator(id: string, unitId: string, chain: string[], xmls: string[]): boolean {
  const defs = validatorBlocks(xmls, id);
  const kind = defs[0]?.kind;
  const bodies = defs.map(d => d.body);
  const attr = (name: string) => firstValue(chain, `Attributes index="${name}"`) === "1";
  switch (kind) {
    case "CValidatorCombine": {
      const parts = [...new Set(bodies.flatMap(b => [...b.matchAll(/<CombineArray\b[^>]*\bvalue="([^"]+)"/g)].map(m => m[1]!)))];
      const results = parts.map(p => unitPassesValidator(p, unitId, chain, xmls));
      return firstValue(bodies, "Type") === "Or" ? results.some(Boolean) : results.every(Boolean);
    }
    case "CValidatorUnitType":
      return (firstValue(bodies, "Value") === unitId) === (firstValue(bodies, "Find") !== "0");
    case "CValidatorUnitFilters": {
      const exclude = (firstValue(bodies, "Filters") ?? "").split(";")[1] ?? "";
      return !exclude.split(",").filter(Boolean).some(attr);
    }
    case "CValidatorUnitCompareBehaviorCount": {
      const behavior = firstValue(bodies, "Behavior");
      const count = behavior && collectLinks(chain, "BehaviorArray").includes(behavior) ? 1 : 0;
      const value = Number(firstValue(bodies, "Value") ?? 0);
      const cmp = firstValue(bodies, "Compare") ?? "EQ";
      return { EQ: count === value, NE: count !== value, GT: count > value, GE: count >= value, LT: count < value, LE: count <= value }[cmp] ?? true;
    }
    default:
      return true;
  }
}
