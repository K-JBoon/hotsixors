import type { PassiveBuff, UnitCount, UnitPassive } from "./battleground-xml.ts";

export interface PassiveRow { id: string; name: string; text: string }

type Passive<K extends UnitPassive["kind"]> = Extract<UnitPassive, { kind: K }>;

const num = (n: number) => String(+n.toFixed(2));
const pct = (f: number) => `${+(f * 100).toFixed(2)}%`;
const signed = (f: number) => (f < 0 ? `-${pct(-f)}` : `+${pct(f)}`);
const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

const groupBy = <T>(items: T[], key: (item: T) => string): T[][] =>
  [...items.reduce((m, item) => m.set(key(item), [...(m.get(key(item)) ?? []), item]), new Map<string, T[]>()).values()];

const DAMAGE_KINDS: Record<string, string> = { Basic: "Basic Attack damage", Ability: "Ability damage", Splash: "splash damage" };

const DAMAGE_SOURCES: Record<string, string> = { Hero: "Heroes", Merc: "mercenaries", Minion: "minions", Monster: "monsters", Structure: "Structures", Summon: "summons" };

const TOWERS = ["Gate Towers", "Fort Towers", "Keep Towers"];

const STRUCTURE_EFFECTS: Record<string, string | null> = {
  CannonTowerDamage: "Gate Towers",
  CannonTowerL2Damage: "Fort Towers",
  CannonTowerL3Damage: "Keep Towers",
  TownHallWeaponDamage: null,
  TownHallL2WeaponDamage: "Forts",
  TownHallL3WeaponDamage: "Keeps",
};

const TARGET_FILTERS: Record<string, string> = { "Tower;-": "Towers" };

const BUFF_TARGETS: Record<string, string> = { TargetIsHero: "Heroes", IsMinion: "minions" };

const BUFF_EXCLUDES: Record<string, string> = { TargetIsNotABossUnitCombine: "bosses" };

const AURA_CONDITIONS: Record<string, string> = { CasterNotPassive: "in combat" };

const CONDITIONS: Record<string, string | null> = {
  HasJunglePassive: "out of combat",
  CasterNotHasJungleSoftLeashing: "not leashing",
  SourceLifeNotFull: "below full Health",
  CasterNotStasis: null,
  TargetIsNotABossUnitOrMonsterMinorCombine: null,
};

const NEAR_TARGETS: Record<string, string> = { Structure: "an enemy Structure is", Minion: "enemy minions are", Heroic: "an enemy Hero is" };

const nearTarget = (filters: string | null): string | undefined => {
  const [required = "", excluded = ""] = (filters ?? "").split(";");
  const key = required.split(",").find(t => t && t !== "-") ?? (excluded.split(",").includes("Heroic") ? "Minion" : "");
  return NEAR_TARGETS[key];
};

const DEBUFFS: Record<string, string[]> = {
  DebuffAbilityPower: ["Ability damage"],
  DebuffAutoattackDPS: ["Basic Attack damage", "Attack Speed"],
};

const warn = (id: string, what: string) => console.warn(`  WARNING: passive ${id}: ${what}`);

function damageParts(fractions: Record<string, number>): string[] {
  const kinds = Object.keys(fractions);
  const values = new Set(Object.values(fractions));
  return kinds.includes("Basic") && kinds.includes("Ability") && values.size === 1
    ? [`${signed(fractions.Basic)} damage`]
    : kinds.map(k => `${signed(fractions[k])} ${DAMAGE_KINDS[k] ?? `${k} damage`}`);
}

const buffParts = (b: PassiveBuff): string[] => [
  ...damageParts(b.damageDealt),
  ...(b.moveSpeed ? [`${signed(b.moveSpeed)} Movement Speed`] : []),
  ...(b.moveSpeedMinimum ? [`Movement Speed at least ${num(b.moveSpeedMinimum)}`] : []),
  ...(b.spellArmor ? [`+${num(b.spellArmor)} Spell Armor`] : []),
];

const buffTarget = (b: PassiveBuff) => b.validators.map(v => BUFF_TARGETS[v]).find(Boolean) ?? "units";

function aura(p: Passive<"allyAura">): string {
  const [required = "", excluded = ""] = (p.filters ?? "").split(";");
  const camp = required.split(",").includes("Creep") && excluded.split(",").includes("Ally");
  const when = p.validators.flatMap(v => AURA_CONDITIONS[v] ?? (warn(p.behaviorId, `no text for validator ${v}`), []));
  return groupBy(p.buffs, buffTarget)
    .map(group => {
      const except = group.flatMap(b => b.validators.flatMap(v => BUFF_EXCLUDES[v] ?? []));
      const skipped = except.length ? [...(excluded.split(",").includes("Structure") ? ["Structures"] : []), ...except] : [];
      const who = camp ? "Camp units" : `Allied ${buffTarget(group[0])}`;
      const scope = `${who} within ${num(p.radius)}${skipped.length ? ` except ${list(skipped)}` : ""}`;
      return `${scope}: ${group.flatMap(buffParts).join(", ")}${when.length ? ` while ${list(when)}` : ""}.`;
    })
    .join(" ");
}

function structureSources(p: Passive<"damageTaken">): string[] {
  const labels = p.effects.flatMap(e => {
    if (!(e in STRUCTURE_EFFECTS)) warn(p.behaviorId, `no label for effect ${e}`);
    return STRUCTURE_EFFECTS[e] ?? [];
  });
  return TOWERS.every(t => labels.includes(t)) ? ["Towers", ...labels.filter(l => !TOWERS.includes(l))] : labels;
}

function damageTaken(p: Passive<"damageTaken">): string {
  if (p.kinds.length || p.excludedEffects.length) warn(p.behaviorId, "kinds and excluded effects are not shown");
  const sources = p.targetFilters ? [TARGET_FILTERS[p.targetFilters]]
    : p.effects.length ? structureSources(p)
    : p.damageTypes.length < Object.keys(DAMAGE_SOURCES).length ? p.damageTypes.map(t => DAMAGE_SOURCES[t] ?? t)
    : [];
  const amount = p.fraction < 1 ? `Takes ${pct(1 - p.fraction)} less damage` : `Takes ${num(p.fraction)}x damage`;
  return `${amount}${sources.length ? ` from ${list(sources)}` : ""}.`;
}

const debuffImmunity = (p: Passive<"debuffImmunity">): string => {
  const reductions = p.categories.filter(c => c !== "Slow").flatMap(c => DEBUFFS[c] ?? (warn(p.behaviorId, `no label for ${c}`), [c]));
  return [
    ...(p.categories.includes("Slow") ? ["Immune to Slows."] : []),
    ...(reductions.length ? [`Immune to reductions in ${list(reductions)}.`] : []),
  ].join(" ");
};

const conditions = (id: string, validators: string[], counted: (v: string) => UnitCount | null): string[] =>
  validators.flatMap(v => {
    if (v in CONDITIONS) return CONDITIONS[v] ?? [];
    if (!counted(v)) warn(id, `no text for validator ${v}`);
    return [];
  });

function countPrefix(validators: string[], counted: (v: string) => UnitCount | null): string | null {
  const c = validators.map(counted).find((u): u is UnitCount => u !== null);
  if (!c) return null;
  const [required = "", excluded = ""] = (c.filters ?? "").split(";");
  const side = excluded.split(",").includes("Enemy") ? "allied " : excluded.split(",").includes("Ally") ? "enemy " : "";
  const noun = required.split(",").includes("Heroic") ? plural(c.count, "Hero", "Heroes") : plural(c.count, "unit", "units");
  return `${num(c.count)}${c.compare === "GE" ? " or more" : ""} ${side}${noun} within ${num(c.radius)}`;
}

type AmountGrowth = (effect: string) => number;

function lifeOverTime(p: Passive<"lifeOverTime">, nameOf: (id: string) => string | undefined, counted: (v: string) => UnitCount | null, amountGrowth: AmountGrowth): string {
  const rate = p.fractionPerSecond ? `${pct(Math.abs(p.fractionPerSecond))} of max Health` : `${num(Math.abs(p.perSecond ?? 0))} Health`;
  const verb = (p.fractionPerSecond ?? p.perSecond ?? 0) < 0 ? "Loses" : "Heals";
  const growth = p.damageEffects.reduce((sum, e) => sum + amountGrowth(e), 0) / p.period;
  const grows = growth ? `, +${num(growth)} per second for each minute of game time` : "";
  const when = conditions(p.behaviorId, p.validators, counted);
  const except = p.disabledBy.map(nameOf).filter((n): n is string => Boolean(n));
  return `${verb} ${rate} per second${grows}${when.length ? ` when ${list(when)}` : ""}${except.length ? `, except during ${list(except)}` : ""}.`;
}

function speedPart(p: Passive<"moveSpeed">): string[] {
  if (p.minimum && p.minimum === p.maximum) return [`${num(p.minimum)} Movement Speed`];
  return [
    ...(p.factor ? [`${signed(p.factor)} Movement Speed`] : []),
    ...(p.bonus ? [`${p.bonus < 0 ? "-" : "+"}${num(Math.abs(p.bonus))} Movement Speed`] : []),
    ...(p.minimum ? [`Movement Speed at least ${num(p.minimum)}`] : []),
    ...(p.maximum ? [`Movement Speed at most ${num(p.maximum)}`] : []),
  ];
}

function moveSpeed(p: Passive<"moveSpeed">, counted: (v: string) => UnitCount | null): string {
  const when = conditions(p.behaviorId, p.validators, counted);
  const parts = [...speedPart(p), ...(p.invulnerable ? ["Invulnerable"] : []), ...(p.weaponsDisabled ? ["cannot attack"] : [])].join(", ")
    + (when.length ? ` when ${list(when)}` : "");
  const near = p.endsNear.flatMap(a => {
    const target = nearTarget(a.filters);
    if (!target) warn(p.behaviorId, `no text for area ${a.filters}`);
    return target ? [`${target} within ${num(a.radius)}`] : [];
  });
  const prefix = near.length ? `After spawning, until ${near.join(" or ")}` : countPrefix(p.validators, counted);
  return prefix ? `${prefix}: ${parts}.` : `${parts[0].toUpperCase()}${parts.slice(1)}.`;
}

function passiveName(p: UnitPassive): string {
  switch (p.kind) {
    case "allyAura": return "Aura";
    case "damageTaken": return p.fraction < 1 ? "Damage reduction" : "Damage taken";
    case "damageDealt": return "Damage bonus";
    case "ccReduction": return "Crowd control reduction";
    case "unstoppable": return "Unstoppable";
    case "debuffImmunity": return "Debuff immunity";
    case "truesight": return "Truesight";
    case "attributeBonus": return "Damage bonus";
    case "onHitArmor": return "Armor reduction";
    case "armor": return "Armor";
    case "lifeOverTime": return (p.fractionPerSecond ?? p.perSecond ?? 0) < 0 ? "Health decay" : "Regeneration";
    case "moveSpeed": return p.endsNear.length ? "Spawn rush" : "Movement Speed";
  }
}

function passiveText(p: UnitPassive, nameOf: (id: string) => string | undefined, counted: (v: string) => UnitCount | null, amountGrowth: AmountGrowth): string {
  switch (p.kind) {
    case "allyAura": return aura(p);
    case "damageTaken": return damageTaken(p);
    case "damageDealt": return `${damageParts(p.damageDealt).join(", ")}.`;
    case "ccReduction": return `Reduces crowd control by ${pct(p.fraction)}.`;
    case "unstoppable": return "Immune to crowd control.";
    case "debuffImmunity": return debuffImmunity(p);
    case "truesight": return `Reveals Stealthed enemies within ${num(p.radius)}.`;
    case "attributeBonus": return `${Object.entries(p.factors).map(([a, f]) => `${signed(f)} damage to ${DAMAGE_SOURCES[a] ?? a}`).join(", ")}.`;
    case "onHitArmor": return `Basic Attacks: ${p.armor < 0 ? "-" : "+"}${num(Math.abs(p.armor))} Armor per hit, up to ${num(p.stacks)} stacks${p.duration ? `, ${num(p.duration)}s` : ""}.`;
    case "armor": return `${num(p.value)} ${p.table} Armor against ${DAMAGE_SOURCES[p.armorSet] ?? p.armorSet}.`;
    case "lifeOverTime": return lifeOverTime(p, nameOf, counted, amountGrowth);
    case "moveSpeed": return moveSpeed(p, counted);
  }
}

/** Unstoppable covers Slows, so debuff immunity drops them. */
const withoutCoveredSlows = (passives: UnitPassive[]): UnitPassive[] =>
  passives.some(p => p.kind === "unstoppable")
    ? passives.flatMap((p): UnitPassive[] => {
      if (p.kind !== "debuffImmunity") return [p];
      const categories = p.categories.filter(c => c !== "Slow");
      return categories.length ? [{ ...p, categories }] : [];
    })
    : passives;

const worded = (p: UnitPassive): boolean =>
  p.kind !== "damageTaken" || !p.targetFilters || p.targetFilters in TARGET_FILTERS || (warn(p.behaviorId, `no text for target filters ${p.targetFilters}`), false);

/** One row per passive name; rows that share a name join into one. `counted` reads unit-count validators; `amountGrowth` gives an effect's per-minute `Amount` increase. */
export function passiveRows(all: UnitPassive[], counted: (validator: string) => UnitCount | null = () => null, amountGrowth: AmountGrowth = () => 0): PassiveRow[] {
  const passives = withoutCoveredSlows(all).filter(worded);
  const nameOf = (id: string) => {
    const p = passives.find(q => q.behaviorId === id);
    return p && passiveName(p);
  };
  return groupBy(passives.map(p => ({ id: p.behaviorId, name: passiveName(p), text: passiveText(p, nameOf, counted, amountGrowth) })), r => r.name)
    .map(rows => ({ ...rows[0], text: rows.map(r => r.text).join(" ") }));
}
