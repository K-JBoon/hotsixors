// Walking the CUnit / CWeapon / CEffect catalogs for the units a battleground
// spawns. Definitions inherit through a parent chain and a mod can override a
// stub in an earlier catalog, so a lookup collects every block for an id and
// takes the first hit, child first.

import type { BattlegroundWeapon, ScalingSummaryRow } from "../types.ts";
import { block, esc, summarizeMinuteBands, veterancyLevelBlocks } from "./catalog-xml.ts";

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

export function extractWeapon(weaponXmls: string[], effectXmls: string[], weaponId: string): BattlegroundWeapon {
  const blocks = weaponChain(weaponXmls, weaponId);
  const periodM = blocks.map(b => b.match(/<Period\b[^>]+value="([\d.]+)"/)).find(Boolean);
  const rangeM = blocks.map(b => b.match(/<Range\b[^>]+value="([\d.]+)"/)).find(Boolean);
  let damage: number | null = null;
  for (const b of blocks) {
    const effectId = (b.match(/<DisplayEffect\b[^>]+value="([^"]+)"/)?.[1])
      ?? (b.match(/<Effect\b[^>]+value="([^"]+)"/)?.[1])
      ?? null;
    if (effectId) {
      damage = lookupEffectAmount(effectXmls, effectId);
      if (damage !== null) break;
    }
  }
  return {
    id: weaponId,
    damage,
    period: periodM ? parseFloat(periodM[1]) : null,
    range: rangeM ? parseFloat(rangeM[1]) : null,
  };
}

// Resolve an effect's basic damage Amount. Walks CEffectDamage directly,
// follows CEffectSet sub-effects shallowly, and also walks the parent chain
// (e.g. AllianceSuperCavalryWeaponDamage parent="AlteracSuperCavalryWeaponDamage")
// since the Amount often lives only on the parent.
function lookupEffectAmount(effectXmls: string[], effectId: string, depth = 0, visited = new Set<string>()): number | null {
  if (depth > 6 || visited.has(effectId)) return null;
  visited.add(effectId);
  for (const xml of effectXmls) {
    const re = new RegExp(`<(CEffect\\w*)\\b[^>]+id="${esc(effectId)}"[^>]*?(?:/>|>[\\s\\S]*?</\\1>)`, "i");
    const m = xml.match(re);
    if (!m) continue;
    const block = m[0];
    const tag = m[1];
    if (tag === "CEffectDamage") {
      const am = block.match(/<Amount[^>]+value="([\d.]+)"/);
      if (am) return parseFloat(am[1]);
    }
    const refs = [
      ...block.matchAll(/<EffectArray\b[^>]+value="([^"]+)"/g),
      ...block.matchAll(/<CaseArray\b[^>]+Effect="([^"]+)"/g),
      ...block.matchAll(/<CaseDefault[^>]+value="([^"]+)"/g),
    ].map(x => x[1]);
    for (const r of refs) {
      const val = lookupEffectAmount(effectXmls, r, depth + 1, visited);
      if (val !== null) return val;
    }
    const parentM = block.match(/<CEffect\w*\b[^>]*?\bparent="([^"]+)"/);
    if (parentM) {
      const val = lookupEffectAmount(effectXmls, parentM[1], depth + 1, visited);
      if (val !== null) return val;
    }
  }
  return null;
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

function parseScalingValue(raw: string, consts: Map<string, string>): string | null {
  if (/^[-+]?[\d.]+$/.test(raw)) return raw;
  const resolved = resolveConst(raw, consts);
  if (resolved === null) return null;
  // Trim trailing zeros; keep at most 4 fractional digits.
  return Number.isInteger(resolved) ? String(resolved) : String(parseFloat(resolved.toFixed(4)));
}

export function extractScalingRows(behaviorXmls: string[], scalingIds: string[], consts: Map<string, string>): ScalingSummaryRow[] {
  const valuesByLabel = new Map<string, string[]>();
  for (const id of scalingIds) {
    let block: string | null = null;
    for (const xml of behaviorXmls) {
      const re = new RegExp(`<(CBehavior\\w*)\\b[^>]+id="${esc(id)}"[^>]*?(?:/>|>[\\s\\S]*?</\\1>)`, "i");
      const m = xml.match(re);
      if (m) { block = m[0]; break; }
    }
    if (!block) continue;
    for (const level of veterancyLevelBlocks(block)) {
      const lifeRaw = /<VitalMaxArray\b[^>]+index="Life"[^>]+value="([^"]+)"/i.exec(level)?.[1];
      const damageRaw = /<DamageDealtScaled\b[^>]+index="Basic"[^>]+value="([^"]+)"/i.exec(level)?.[1];
      const life = lifeRaw ? parseScalingValue(lifeRaw, consts) : null;
      const damage = damageRaw ? parseScalingValue(damageRaw, consts) : null;
      if (life) valuesByLabel.set("Life", [...(valuesByLabel.get("Life") ?? []), life]);
      if (damage) valuesByLabel.set("Basic damage", [...(valuesByLabel.get("Basic damage") ?? []), damage]);
    }
  }
  return [...valuesByLabel.entries()]
    .map(([label, values]) => ({ label, summary: summarizeMinuteBands(values) }))
    .filter((row): row is ScalingSummaryRow => row.summary !== null);
}


export function extractArmor(unitBlocks: string[], armorXmls: string[]): string | null {
  const armorId = firstAttrValue(unitBlocks, "ArmorLink");
  if (!armorId) return null;
  let block: string | null = null;
  for (const xml of armorXmls) {
    const re = new RegExp(`<CArmor\\b[^>]+id="${esc(armorId)}"[^>]*?(?:/>|>[\\s\\S]*?</CArmor>)`, "i");
    const m = xml.match(re);
    if (m) { block = m[0]; break; }
  }
  if (!block) return armorId;
  const sets: string[] = [];
  for (const set of block.matchAll(/<ArmorSet\b[^>]+index="([^"]+)"[^>]*>([\s\S]*?)<\/ArmorSet>/gi)) {
    const values = [...set[2].matchAll(/<ArmorMitigationTable\b[^>]+index="([^"]+)"[^>]+value="([\d.]+)"/gi)]
      .map((m) => `${m[1]} ${m[2]}`);
    if (values.length) sets.push(`${set[1]}: ${values.join(", ")}`);
  }
  return sets.length ? sets.join("; ") : armorId;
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
];

export interface EffectStats { damage: number | null; damagePercent: number | null; radius: number | null; period: number | null }

function walkEffect(sources: CatalogSource[], id: string, stats: EffectStats, seen: Set<string>): boolean {
  if (seen.has(id)) return false;
  seen.add(id);
  const defs = defChain(sources, "CEffect", id);
  const num = (tag: string) => { const v = firstNumber(defs, tag); return v ? parseFloat(v) : null; };
  const tag = defs[0]?.tag;
  let damages = false;
  if (tag === "CEffectDamage" && stats.damage === null && stats.damagePercent === null) {
    stats.damage = num("Amount") || null;
    const fraction = defs.map(d => d.block.match(/<VitalFractionMax\b[^>]*\bindex="Life"[^>]*\bvalue="([\d.]+)"/)?.[1]).find(Boolean);
    stats.damagePercent = fraction ? Math.round(parseFloat(fraction) * 1000) / 10 : null;
    damages = stats.damage !== null || stats.damagePercent !== null;
  }
  if (tag === "CEffectCreatePersistent") stats.period ??= num("PeriodicPeriodArray");
  for (const re of EFFECT_REFS) for (const ref of valuesOf(defs, re)) damages = walkEffect(sources, ref, stats, seen) || damages;
  if (tag === "CEffectEnumArea" && damages) stats.radius ??= num("Radius");
  return damages;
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
