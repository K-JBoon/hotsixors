// Keys of AbilityStats that carry numeric stat values (excludes sources).
export type AbilityStatKey =
  | "manaCost"
  | "cooldown"
  | "castIntroTime"
  | "castFinishTime"
  | "chargeCountMax"
  | "chargeTimeUse"
  | "range"
  | "radius"
  | "width";

export interface AbilityStatSource {
  xmlPath: string; // Zola-relative path (e.g. "mods/.../foodata-xml"), used to build gamedata links
  anchor: string;  // element id within that file
}

export interface AbilityArea {
  label: string;
  radius: number | null;
  radiusMax?: number;               // set when steps of one area grow, e.g. stacking talents
  width: number | null;
  length: number | null;
  source: string;                   // effect id of the area search
}

export interface AbilityTick {
  label: string;                    // what one hit does, e.g. "damage", "0.5s stun"
  amount: number | null;            // base damage or heal per hit, before level scaling
  amountMax?: number;               // set when hits grow or shrink
  period: number;
  rate: number;                     // hits per second
  firstAt: number;                  // seconds until the first hit
  count: number | null;             // hits over the effective duration, the t=0 hit included
  lasts?: number;                   // status length when each hit renews it before it ends
  source: string;                   // periodic behavior or persistent id
}

export interface AbilityNote {
  label: string;                    // one mechanic fact, e.g. "Hits each target at most once per 0.3125s."
  source: string;                   // node id the fact comes from
}

export interface AbilityStats {
  manaCost: number | null;
  costKind?: string;
  costText?: string;                // tooltip cost, e.g. "6 per second"
  cooldown: number | null;          // Cooldown.TimeUse, the GCD between charge uses; null when not present
  castIntroTime: number | null;     // seconds before the ability fires
  castFinishTime: number | null;    // seconds of animation lock after firing
  chargeCountMax: number | null;    // max charges storable; >1 means a genuine multi-charge ability
  chargeTimeUse: number | null;     // seconds to recharge one charge; use this as the displayed cooldown
  range: number | null;             // cast range, missile reach, or cone length
  radius: number | null;            // targeting circle, or the first area the cast hits
  width: number | null;             // rectangle width of the targeting guide or hitbox
  dashSpeed: number | null;         // fixed caster speed while a dash buff or caster-carrying missile runs
  missileSpeed: number | null;      // first missile that does not carry the caster
  sources: Partial<Record<AbilityStatKey, AbilityStatSource>>;
}

export interface AbilityCharges {
  countMax: number;
  countStart?: number;
  countUse?: number;
  recastCooldown?: number;
  isCountHidden?: boolean;
}

export interface HeroAbility {
  linkId: string;
  abilityId: string;
  buttonId: string;
  icon: string;
  abilityType: string;
  charges?: AbilityCharges;
  toggleCooldown?: number;
}

export interface HeroTalent {
  linkId: string;
  talentId: string;
  buttonId: string;
  abilityId: string;
  icon: string;
  abilityType: string;
  sort: number;
  isQuest?: boolean;
  upgradesAbilityType?: boolean;
  hasHotkey?: boolean;
  tooltipAbilityLinkIds?: string[];
  prerequisiteTalentIds?: string[];
  toggleCooldown?: number;
}

export interface HeroPortraits {
  heroSelect?: string;
  leaderboard?: string;
  loading?: string;
  partyPanel?: string;
  target?: string;
  draftScreen?: string;
  minimap?: string;
  targetInfo?: string;
  partyFrames?: string[];
}

export interface HeroRatings {
  complexity: number;
  damage: number;
  survivability: number;
  utility: number;
}

export interface HeroUnitData {
  abilities?: Record<string, HeroAbility[]>;
  subAbilities?: Record<string, Record<string, HeroAbility[]>>;
  scalingLinkIds?: string[];
  speed?: number;
  sight?: number;
  radius?: number;
  life?: HeroLifeData;
  shield?: HeroShieldData;
  energy?: HeroResourceData;
  energyType?: string;
  energyTone?: string;
  weapons?: HeroWeaponData[];
  portraits?: HeroPortraits;
}

export interface HeroLifeData {
  amount: number;
  scale?: number;
  regenRate: number;
  regenScale?: number;
}

export interface HeroShieldData extends HeroLifeData {
  regenDelay?: number;
}

export interface HeroResourceData {
  amount: number;
  regenRate?: number;
}

export interface HeroWeaponData {
  nameId: string;
  isDisabled?: boolean;
  range: number;
  period: number;
  damage: number;
  damageScale?: number;
}

export interface HeroData {
  unitId: string;
  hyperlinkId: string;
  attributeId: string;
  franchise: string;
  gender: string;
  releaseDate: string;
  rarity: string;
  isMelee?: boolean;
  attributes?: string[];
  playstyles?: string[];
  portraits: HeroPortraits;
  ratings: HeroRatings;
  abilities: Record<string, HeroAbility[]>;
  subAbilities?: Record<string, Record<string, HeroAbility[]>>;
  talents: Record<string, HeroTalent[]>;
  heroUnits?: Record<string, HeroUnitData>;
  skinIds?: string[];
  variationSkinIds?: string[];
  scalingLinkIds?: string[];
  speed?: number;
  sight?: number;
  radius?: number;
  life?: HeroLifeData;
  shield?: HeroShieldData;
  energy?: HeroResourceData;
  energyType?: string;
  energyTone?: string;
  weapons?: HeroWeaponData[];
}

export interface HeroStatsResource {
  kind: string; // "Mana" | "Energy" | "Fury" | "Brew" | etc.
  tone: string | null;
  flatPerLevel: boolean;
  amount: number;
  regenRate: number | null;
}

export interface HeroStatsLife {
  amount: number;
  scale: number;
  scalePct: number;
  regenRate: number;
  regenScale: number;
}

export interface HeroStatsShield extends HeroStatsLife {
  regenDelay: number;
}

export interface HeroStatsWeapon {
  damage: number;
  damageScale: number;
  damageScalePct: number;
  range: number;
  period: number;
  attackSpeed: number;
  timing: HeroStatsWeaponTiming | null;
}

export interface HeroStatsWeaponTiming {
  damagePoint: number | null;
  backswing: number | null;
  missilePhases: HeroStatsMissilePhase[] | null;
}

export interface HeroStatsMissilePhase {
  speed: number;
  /** Distance to the target where the blend into this phase starts, then ends if different. */
  fromDistance: number[] | null;
}

export interface HeroStats {
  life: HeroStatsLife;
  shield: HeroStatsShield | null;
  resource: HeroStatsResource | null;
  weapon: HeroStatsWeapon | null;
  speed: number;
  radius: number;
}

export interface HeroUnitStats {
  unitId: string;
  unitName: string;
  // Image path under images/; empty when no art exists.
  portrait: string;
  stats: HeroStats;
}

export interface GamestringsAbilityText {
  name: Record<string, string>;
  shortText: Record<string, string>;
  fullText: Record<string, string>;
  cooldownText?: Record<string, string>;
  energyText?: Record<string, string>;
  lifeText?: Record<string, string>;
}

export interface Gamestrings {
  ability: GamestringsAbilityText;
  talent: GamestringsAbilityText;
  hero: {
    name: Record<string, string>;
    title?: Record<string, string>;
    infoText: Record<string, string>;
    description?: Record<string, string>;
    expandedRole?: Record<string, string>;
    roles?: Record<string, string[]>;
    energyType?: Record<string, string>;
  };
  unit: { name: Record<string, string>; energyType?: Record<string, string> };
  skin: { infoText: Record<string, string> };
}

export interface GamestringsFile {
  meta: Record<string, unknown>;
  items: Gamestrings;
}

export interface AnchorEntry {
  xmlPath: string;
  line: number;
}

export interface AnchorMap {
  [elementId: string]: AnchorEntry;
}

export interface ShortcodeEntry {
  name: string;
  buttonId: string;
  icon: string;
  heroSlug: string;
  heroName: string;
  abilityType: string;
  shortDesc: string;
  manaCost: number | null;
  costKind: string;
  costText: string;
  cooldown: number | null;          // displayed cooldown: chargeTimeUse if present, else cooldown
  xmlPath: string;
  anchor: string;
  type: "ability" | "talent";
}

export interface ShortcodeData {
  [nameId: string]: ShortcodeEntry;
}

export interface FileTreeNode {
  name: string;
  path: string;
  type: "file" | "dir";
  children?: FileTreeNode[];
  lang?: string;
}

export interface BattlegroundTimer {
  label: string;
  display: string; // e.g. "2:30", "50-90s"
  note?: string;
  consts?: string[]; // source galaxy constants
}

export interface BattlegroundWeapon {
  id: string;
  damage: number | null;
  period: number | null;
  range: number | null;
}

/** `fullDesc` is plain text with `markDamage` marks. */
export interface UnitAbilityText {
  id: string;
  name: string | null;
  fullDesc: string | null;
  slot: string | null;
}

/** Shaped like a hero ability for `heroes.ability_card`. */
export interface BattlegroundAbility {
  id: string;
  /** Card anchor; carries the unit when units share `id` with different values. */
  nameId: string;
  name: string;
  icon: string;
  abilityType: string;
  /** Escaped HTML. */
  fullDescHtml: string | null;
  xml: AbilityStatSource | null;
  /** Set when merged units link different records. */
  xmlByUnit?: UnitXml[];
  stats?: AbilityStats & { damage?: ScaledNumber; damageByUnit?: Array<ScaledNumber & { unit: string }> };
  areas: AbilityArea[];
  notes: AbilityNote[];
}

export type UnitXml = AbilityStatSource & { unit: string };

export interface ScaledNumber {
  value: number;
  brackets: AmountBracket[];
}

export interface BattlegroundSummonVariant {
  id: string;
  label: string;
  /** Units of this variant per spawn. */
  count?: number;
  hp: number | null;
  speed: number | null;
  armor: string | null;
  scaling: UnitScaling;
  abilities: BattlegroundAbility[];
  /** Distinct weapon damage values. */
  damage: ScaledNumber[];
  /** Distinct weapon periods and ranges, "/"-joined. */
  period: string | null;
  range: string | null;
  /** Weapon ids, damaging or not. */
  weapons: string[];
  /** Vehicle unit this unit rides in. */
  seat?: string;
  xmlPath: string | null;
  image?: BattlegroundUnitImage;
  xp?: ScaledNumber;
}

export interface BattlegroundUnitImage {
  src: string;
  width: number;
  height: number;
}

export interface BattlegroundSummon {
  label: string;
  /** Unit name a map mod gives the camp. */
  unit?: string;
  variants: BattlegroundSummonVariant[];
  /** Set when every variant renders the same model. */
  image?: BattlegroundUnitImage;
  /** Anchor; camp cards use the camp type. */
  id?: string;
  /** Camps of this type on the map. */
  count?: number;
  /** What a camp gives on capture when it sends no laner. */
  reward?: BattlegroundEffectCard;
  /** m:ss after the gates open. */
  firstSpawn?: string;
  respawn?: string;
  respawnBribed?: string;
  /** Summed defender KillXP. */
  xp?: ScaledNumber;
}

export interface BattlegroundEffectRow {
  label: string;
  value: number;
  note?: string;
  galaxyConst?: string;
}

export interface BattlegroundEffectCard {
  label: string;
  id: string;
  damage: number | null;
  damagePercent: number | null;
  radius: number | null;
  period: number | null;
  rows: BattlegroundEffectRow[];
  xmlPath: string | null;
  codePath: string | null;
}

export interface BattlegroundXmlFile {
  label: string;
  path: string; // Zola gamedata path (e.g. "mods/heroesmapmods/...")
}

export interface BattlegroundCodeBlock {
  label: string;  // e.g. "libmlbd_h.galaxy, constants" or "libmlbd.galaxy, timer start"
  lang: "galaxy" | "xml";
  code: string;
}

export interface BattlegroundFact {
  label: string;
  value: string;
}

export interface BattlegroundMechanic {
  title: string;
  id: string;
  intro?: string;
  rows: BattlegroundFact[];
  codeBlock?: BattlegroundCodeBlock;
}

export interface BattlegroundLoop {
  intro: string;
  camps: string;
}

export interface BattlegroundObjective {
  title: string;
  description: string;
  image: string; // Zola static path, e.g. "images/battlegrounds/objectives/cursed-hollow-1.jpg"
}

export interface BattlegroundData {
  slug: string;
  name: string;
  franchise: string;
  description: string;
  objectives: BattlegroundObjective[];
  loop: BattlegroundLoop;
  mechanics: BattlegroundMechanic[];
  timers: BattlegroundTimer[];
  codeBlocks: BattlegroundCodeBlock[];
  unitCodeBlocks: BattlegroundCodeBlock[];
  summons: BattlegroundSummon[];
  effects: BattlegroundEffectCard[];
  structures: BattlegroundSummon[];
  /** The Core's map ability. */
  core: BattlegroundAbility | null;
  coreLede: string | null;
  timeNote: string | null;
  camps: BattlegroundSummon[];
  /** Distinct abilities across `summons` and `camps`. */
  summonAbilities: BattlegroundAbility[];
  campAbilities: BattlegroundAbility[];
  /** XML link per ability card, keyed by `nameId`. */
  abilityXml: Record<string, AbilityStatSource & { byUnit?: UnitXml[] }>;
  xmlFiles: BattlegroundXmlFile[];
  plate?: BattlegroundPlate;
}

/** Top-down plate; marker positions are percentages of its size. */
export interface BattlegroundPlate {
  src: string;
  width: number;
  height: number;
  markers: Array<{ label: string; left: number; top: number; href?: string; spawn?: true }>;
}

/** One weapon as the unit catalogs describe it. */
export interface CatalogWeapon {
  id: string;
  damage: number | null;
  period: number | null;
  range: number | null;
}

export type MinionMercWeapon = CatalogWeapon;

export interface ScalingSummaryRow {
  label: string;
  summary: string;
}

export interface ScalingBracket {
  fromMinute: number;
  toMinute: number | null;
  perMinute: number;
}

/** Compounding: each active minute multiplies the value by `factor`, truncated to an integer. */
export interface FactorBracket {
  fromMinute: number;
  toMinute: number | null;
  factor: number;
}

export type AmountBracket = ScalingBracket | FactorBracket;

export type ScalingStat = "life" | "basic" | "ability" | "abilityFraction" | "killXp";

export type UnitScaling = Partial<Record<ScalingStat, ScalingBracket[]>>;

export interface MinionMercStats {
  id: string;
  name: string;
  role: string;
  context: string;
  hp: number | null;
  speed: number | null;
  killXp: number | null;
  xpScaling: string | null;
  xpScalingSummary: string | null;
  scaling: string | null;
  scalingRows: ScalingSummaryRow[];
  armor: string | null;
  weapons: MinionMercWeapon[];
}

export interface MinionMercGroup {
  id: string;
  title: string;
  units: MinionMercStats[];
}

export interface TimingRow {
  label: string;
  /** Already formatted: "0:30", "every 3rd wave". */
  value: string;
  note?: string;
}

export interface TimingGroup {
  id: string;
  title: string;
  rows: TimingRow[];
}

export interface MinionMercsData {
  groups: MinionMercGroup[];
  timings: TimingGroup[];
}

export type StructureWeapon = CatalogWeapon;

export interface StructureStats {
  id: string;
  name: string;
  role: string;
  hp: number | null;
  shields: number | null;
  killXp: number | null;
  killXpRows: ScalingSummaryRow[];
  killXpNote: string | null;
  scaling: string | null;
  scalingRows: ScalingSummaryRow[];
  weapons: StructureWeapon[];
}

export interface StructureGroup {
  id: string;
  title: string;
  units: StructureStats[];
}

export interface StructuresData {
  groups: StructureGroup[];
}

export interface ExperienceLevel {
  level: number;
  xpForLevel: number;
  cumulativeXp: number;
  xpSincePreviousTalentTier?: number;
  previousTalentTierLevel?: number;
}

export interface UnderdogTableRow {
  levelGap: number;
  truncMod: number;
  moduloMod: number;
}

export interface ExperienceData {
  maxLevel: number;
  levels: ExperienceLevel[];
  killXpFormula: { base: number; levelOffset: number };
  underdogTable: UnderdogTableRow[];
  clamp: { min: number; max: number };
}

export type DraftHero = {
  id: string;
  slug: string;
  name: string;
  role: string;
  portrait: string;
  franchise: string;
};

export type DraftBattleground = {
  slug: string;
  name: string;
  background?: string;
};

export type DraftDataFile = {
  heroes: DraftHero[];
  battlegrounds: DraftBattleground[];
};

export type BoardAbilityKind = "line" | "cone" | "point" | "self" | "unit";

export interface BoardAbility {
  id: string;
  kind: BoardAbilityKind;
  slot: string;
  name: string;
  icon: string;
  range: number | null;
  radius: number | null;
  width: number | null;
  castIntroTime: number | null;
  speed?: number;                   // line missiles only
  speedGuess?: true;                // speed is the engine default mover's
}

export interface BoardAbilityFile {
  heroes: Record<string, { attackRange: number | null; abilities: BoardAbility[] }>;
  units: Record<string, BoardAbility[]>; // hero units with their own bar, e.g. HeroDVaPilot
}
