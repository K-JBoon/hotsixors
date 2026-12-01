import { existsSync, readFileSync, readdirSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import * as path from "node:path";
import type { BattlegroundData, BattlegroundTimer, BattlegroundCodeBlock, BattlegroundEffectCard, BattlegroundEffectRow, BattlegroundMechanic, BattlegroundSummon, BattlegroundSummonVariant, BattlegroundAbility, BattlegroundWeapon, AbilityNote, AbilityStats, AbilityStatSource, UnitAbilityText, ScaledNumber, BattlegroundXmlFile, BattlegroundObjective, ScalingBracket, AmountBracket, BattlegroundPlate, BattlegroundUnitImage, Gamestrings } from "./types.ts";
import { BATTLEGROUNDS, type AffixConfig, type BattlegroundConfig, type CatalogFieldConfig, type CoreConfig, type EffectCardConfig, type MechanicCodeBlockSpec, type SummonConfig, type SummonVariantConfig } from "./lib/battlegrounds-config.ts";
import { DATA_ROOT, GAMEDATA_DIR, HEROES_IMAGES_DIR, SITE_CONTENT_BATTLEGROUNDS, SITE_DATA, SITE_DATA_BATTLEGROUNDS, SITE_STATIC_IMAGES, SITE_STATIC_REPLAY, slugify } from "./lib/paths.ts";
import { modDirs, type Camp } from "./lib/merc-camps.ts";
import { loadGamestrings, loadMapGamestringPatches } from "./lib/heroes-data.ts";
import { type GamedataFile, loadGamedataXmlFiles, shouldIncludeGamedataPath } from "./lib/gamedata-paths.ts";
import { buildEffectGraph, type EffectGraph } from "./lib/effect-graph/index.ts";
import { type AbilityGeometry, abilityGeometry, inheritedValue, walk } from "./lib/ability-geometry.ts";
import { abilityNotes, abilitySpeeds, setAbilCooldown } from "./lib/ability-notes.ts";
import { abilityTicks, tickNote } from "./lib/ability-ticks.ts";
import { assignAreas, assignNotes, assignTicks } from "./lib/area-owners.ts";
import { buildReverseRefs, parentChain } from "./lib/effect-graph/walk.ts";
import { parseAbilityStats } from "./lib/abilityxml.ts";
import { block as catalogBlock } from "./lib/catalog-xml.ts";
import { buildCatalogIndex, loadWeaponCatalogFiles, readMissileSpeed } from "./lib/weapon-timing.ts";
import { readFileSafe, writeBinary, writeJson, writeText } from "./lib/fs.ts";
import { decodeDds } from "./lib/dds.ts";
import { encodePngAlpha } from "./lib/png.ts";
import { webpSize } from "./lib/webp.ts";
import { frontmatter } from "./lib/frontmatter.ts";
import { runScript } from "./lib/script.ts";
import { plateCrop } from "./lib/plate-crop.ts";
import { buildAbilityIndex, descHtml, extractAbilities, faceAbils, fillRefs, gameText, markDamage } from "./lib/ability-text.ts";
import { stripMarkup } from "./lib/gamestrings.ts";
import { valueAt } from "../site/static/js/scaling.js";
import { LOCKOUT_COOLDOWN, copyImageIfExists } from "./lib/hero-entries.ts";
import { readLocalizedStrings } from "./lib/hero-select-extras.ts";
import { type CatalogSource, abilityDamage, abilityDamageEffect, arrayLinks, behaviorWeapons, buildConstMap, catalogHas, catalogNumber, catalogValue, collectLinks, damageKind, extractArmor, extractEffectStats, extractScaling, extractUnit, extractWeapons, firstNumberAttr, unitChain, unitPassesValidator, unitPassives, areaCountValidator } from "./lib/battleground-xml.ts";
import { passiveRows } from "./lib/battleground-passives.ts";
import { mapArchive, mapCatalog, readText } from "./lib/stormmap.ts";
import { type ConstEntry, type ScriptAmountScaling, buildConstBlock, galaxyFunctionBody, scriptEffectFields, extractGalaxyConstsTracked, galaxyChainDelay, galaxyValue, scriptAmountScaling, extractPatternContext, extractTimerContext, formatSeconds, headerToImpl, sanitizeGamedataUrl } from "./lib/galaxy-source.ts";

// Source filenames in heroes-images/loadingscreens, keyed by battleground slug.
const LOADING_SCREENS: Record<string, string> = {
  "battlefield-of-eternity": "ui_ingame_mapmechanic_loadscreen_battlefieldofeternity.png",
  "blackhearts-bay": "ui_ingame_mapmechanic_loadscreen_blackheartsbay.png",
  "cursed-hollow": "ui_ingame_mapmechanic_loadscreen_cursedhollow.png",
  "dragon-shire": "ui_ingame_mapmechanic_loadscreen_dragonshire.png",
  "garden-of-terror": "ui_ingame_mapmechanic_loadscreen_gardenofterror.png",
  "hanamura-temple": "ui_ingame_mapmechanic_loadscreen_hanamura_rework.png",
  "haunted-mines": "ui_ingame_mapmechanic_loadscreen_hauntedmines.png",
  "infernal-shrines": "ui_ingame_mapmechanic_loadscreen_shrines.png",
  "sky-temple": "ui_ingame_mapmechanic_loadscreen_skytemple.png",
  "tomb-of-the-spider-queen": "ui_ingame_mapmechanic_loadscreen_tombofthespiderqueen.png",
  "towers-of-doom": "ui_ingame_mapmechanic_loadscreen_towersofdoom.png",
  "alterac-pass": "storm_ui_homescreenbackground_wcav.png",
  "volskaya-foundry": "storm_ui_homescreenbackground_volskaya.png",
  "warhead-junction": "storm_ui_homescreenbackground_warhead.png",
  "braxis-holdout": "storm_ui_homescreenbackground_braxisholdout.png",
};

const coreSummon = (c: CoreConfig): SummonConfig => ({
  label: "Core",
  variants: [{ unitId: "KingsCore", label: "Core", modPaths: c.modPaths, unitXmlRelPath: c.unitXmlRelPath }],
});

const CAMP_TITLES: Array<[RegExp, string]> = [
  [/^siege/i, "Easy"],
  [/^(bruiser|knights)/i, "Hard"],
  [/^(boss|gravegolem)/i, "Boss"],
  [/^doubloons/i, "Doubloon"],
];

const BATTLEGROUND_MODS_DIR = path.join(GAMEDATA_DIR, "heroesmapmods/battlegroundmapmods");
const closureOf = modDirs();

const MAP_MODS_PREFIX = "mods/heroesmapmods/battlegroundmapmods/";

const mapModOf = (p: string): string | null =>
  p.startsWith(MAP_MODS_PREFIX) ? p.slice(MAP_MODS_PREFIX.length).split("/")[0]!.toLowerCase() : null;

const closureNames = (mods: string[]): string[] => closureOf(mods).map(dir => path.basename(dir).toLowerCase());

const ownFiles = (mods: string[]) => {
  const own = new Set(closureNames(mods));
  return (f: GamedataFile): boolean => {
    const mod = mapModOf(f.path);
    return mod === null || own.has(mod);
  };
};

// Configs list a map mod before its data mod; data loads first when documentinfo omits the dependency.
const loadOrder = (mods: string[]) => {
  const order = closureNames([...mods].reverse());
  return (p: string): number => {
    const mod = mapModOf(p);
    return mod === null ? 0 : order.indexOf(mod) + 1;
  };
};

// A summoned unit's lone circle, such as a tornado's search, is the radius of a cast that has none.
const withSummonArea = (graph: EffectGraph, abil: string, { areas, ...geometry }: AbilityGeometry): AbilityGeometry => {
  const [sole, ...rest] = areas;
  const summoned = (id: string) => {
    const visits = walk(graph, abil, inheritedValue(graph, abil, "CursorEffect")).filter(v => v.id === id);
    return visits.length > 0 && visits.every(v => v.summon);
  };
  return geometry.radius === null && geometry.width === null && sole && rest.length === 0 && sole.radius !== null && sole.gates.length === 0 && summoned(sole.source)
    ? { ...geometry, radius: sole.radius, areas: [] }
    : { ...geometry, areas };
};

const xmlFilesCache = new Map<string, string[]>();
const distinct = <T>(xs: T[]): T[] => [...new Set(xs)];
const present = (xs: Array<number | null>): number[] => distinct(xs.filter((x): x is number => x !== null));
const joined = (xs: number[], unit = ""): string | null => xs.length ? xs.map(x => `${x}${unit}`).join("/") : null;

const weaponCells = (weapons: BattlegroundWeapon[], basic: ScalingBracket[] = []): Pick<BattlegroundSummonVariant, "damage" | "period" | "range" | "weapons"> => {
  const damaging = weapons.filter(w => w.damage !== null);
  return {
    damage: present(damaging.map(w => w.damage)).map((value): ScaledNumber => ({ value, brackets: basic })),
    period: joined(present(damaging.map(w => w.period)), "s"),
    range: joined(present(damaging.map(w => w.range))),
    weapons: weapons.map(w => w.id),
  };
};

type UnitAbility = { ab: BattlegroundAbility; units: string[] };
type UnitText = { key: string; text: string; units: string[] };

const MINUTES = Array.from({ length: 31 }, (_, m) => m);
const SCALED_SPAN = /(<span data-base="[^"]*" data-brackets="[^"]*">[^<]*<\/span>)/;
const scaledKey = ({ value, brackets }: ScaledNumber) => MINUTES.map(m => valueAt(value, brackets, m)).join(",");
const spanKey = (span: string): string => {
  const [, base, brackets] = span.match(/data-base="([^"]*)" data-brackets="([^"]*)"/)!;
  return scaledKey({ value: parseFloat(base), brackets: JSON.parse(brackets.replace(/&quot;/g, '"').replace(/&amp;/g, "&")) });
};
const descParts = (html: string | null) => (html ?? "").split(SCALED_SPAN);
const descKey = (html: string | null) => descParts(html).map((part, i) => (i % 2 ? spanKey(part) : part)).join("");

const abilityKey = ({ nameId: _, fullDescHtml, stats, ...rest }: BattlegroundAbility) =>
  JSON.stringify({ ...rest, desc: descKey(fullDescHtml), stats: stats && { ...stats, damage: stats.damage && scaledKey(stats.damage) } });

const groupBy = <T>(items: T[], key: (item: T) => string): T[][] =>
  [...items.reduce((m, item) => m.set(key(item), [...(m.get(key(item)) ?? []), item]), new Map<string, T[]>()).values()];

const perUnit = (items: UnitText[]): string => {
  const groups = groupBy(items, i => i.key).map(g => ({ text: g[0].text, units: g.flatMap(i => i.units) }));
  return groups.length === 1 ? groups[0].text : groups.map(g => `${g.text} (${g.units.join(", ")})`).join(", ");
};

const STAT_TEXT: Array<[string, Array<keyof AbilityStats>, (st: AbilityStats) => string | null]> = [
  ["Cooldown", ["chargeTimeUse", "cooldown"], st => (st.chargeTimeUse || st.cooldown ? `${st.chargeTimeUse || st.cooldown}s` : null)],
  ["Range", ["range"], st => (st.range ? `${st.range}` : null)],
  ["Radius", ["radius"], st => (st.radius ? `${st.radius}` : null)],
  ["Width", ["width"], st => (st.width ? `${st.width}` : null)],
  ["Dash speed", ["dashSpeed"], st => (st.dashSpeed ? `${st.dashSpeed}` : null)],
  ["Missile speed", ["missileSpeed"], st => (st.missileSpeed ? `${st.missileSpeed}` : null)],
  ["Cast time", ["castIntroTime", "castFinishTime"], st => (st.castIntroTime ? `${st.castIntroTime}${st.castFinishTime ? ` + ${st.castFinishTime}` : ""}s` : null)],
];

const COLORED_UNIT_VALUES = /(<span class="storm-color"[^>]*>)((?:<span data-base="[^"]*" data-brackets="[^"]*">[^<]*<\/span> \([^)]*\)(?:, )?)+)<\/span>/g;
const UNIT_VALUE = /(<span data-base="[^"]*" data-brackets="[^"]*">[^<]*<\/span>)( \([^)]*\))/g;
const unitLabelsUncolored = (html: string): string =>
  html.replace(COLORED_UNIT_VALUES, (_, open: string, values: string) => values.replace(UNIT_VALUE, `${open}$1</span>$2`));

const SCALED_SPANS = /<span data-base="[^"]*" data-brackets="[^"]*">([^<]*)<\/span>/g;
const UNSCALED_SPANS = /<span data-base="[^"]*" data-brackets="\[\]">([^<]*)<\/span>/g;

const plainSpans = (html: string) => {
  const spans: Array<{ at: number; text: string; span: string }> = [];
  let shift = 0;
  const plain = html.replace(SCALED_SPANS, (span, text: string, offset: number) => {
    spans.push({ at: offset - shift, text, span });
    shift += span.length - text.length;
    return text;
  });
  return { plain, spans };
};

/** Marks in every text each number that another text scales; the added marks scale by nothing. */
const alignSpans = (htmls: string[]): string[] => {
  const views = htmls.map(plainSpans);
  if (views.every(v => !v.spans.length) || views.some(v => v.plain !== views[0]!.plain)) return htmls;
  const marks = [...new Map(views.flatMap(v => v.spans).map(s => [s.at, s.text])).entries()].sort(([a], [b]) => b - a);
  return views.map(v => marks.reduce((out, [at, text]) =>
    out.slice(0, at) + (v.spans.find(s => s.at === at)?.span ?? `<span data-base="${text}" data-brackets="[]">${text}</span>`) + out.slice(at + text.length), v.plain));
};

const mergedDesc = (variants: UnitAbility[]): string | null => {
  const parts = alignSpans(variants.map(v => v.ab.fullDescHtml ?? "")).map(descParts);
  const text = (ps: string[]) => ps.filter((_, i) => i % 2 === 0).join("\0");
  if (parts.some(ps => text(ps) !== text(parts[0]))) {
    console.warn(`  WARNING: unit descriptions differ for ${variants[0].ab.id}`);
    return variants[0].ab.fullDescHtml;
  }
  return unitLabelsUncolored(parts[0].map((part, i) => (i % 2 ? perUnit(parts.map((ps, k) => ({ key: spanKey(ps[i]), text: ps[i], units: variants[k].units }))) : part)).join(""))
    .replace(UNSCALED_SPANS, "$1");
};

const mergedStats = (variants: UnitAbility[]): BattlegroundAbility["stats"] & {} | undefined => {
  const base = variants[0].ab.stats;
  if (!base) return undefined;
  const differing = STAT_TEXT.filter(([, , text]) => new Set(variants.map(v => (v.ab.stats ? text(v.ab.stats) : null))).size > 1);
  const damages = groupBy(variants, v => (v.ab.stats?.damage ? scaledKey(v.ab.stats.damage) : ""));
  return {
    ...base,
    ...Object.fromEntries(differing.flatMap(([, fields]) => fields.map(f => [f, null]))),
    ...(damages.length > 1 && {
      damageByUnit: damages.flatMap(g => (g[0].ab.stats?.damage ? [{ ...g[0].ab.stats.damage, unit: g.flatMap(v => v.units).join(", ") }] : [])),
    }),
  };
};

const statNotes = (variants: UnitAbility[]): AbilityNote[] =>
  STAT_TEXT.flatMap(([label, , text]) => {
    const items = variants.map(v => ({ text: (v.ab.stats && text(v.ab.stats)) ?? "none", units: v.units }));
    return new Set(items.map(i => i.text)).size > 1
      ? [{ label: `${label} ${perUnit(items.map(i => ({ ...i, key: i.text })))}`, source: variants[0].ab.id }]
      : [];
  });

const distinctByJson = <T>(xs: T[]): T[] => groupBy(xs, x => JSON.stringify(x)).map(g => g[0]);

const labeledPerUnit = <T extends { label: string }>(variants: UnitAbility[], items: (ab: BattlegroundAbility) => T[]): T[] =>
  groupBy(variants.flatMap(v => items(v.ab).map(item => ({ item, units: v.units }))), e => JSON.stringify(e.item)).map(g =>
    g.length === variants.length ? g[0].item : { ...g[0].item, label: `${g[0].item.label} (${g.flatMap(e => e.units).join(", ")})` });

const mergedCard = (variants: UnitAbility[]): BattlegroundAbility => {
  const base = variants[0].ab;
  if (variants.length === 1) return base;
  const types = new Set(variants.map(v => v.ab.abilityType));
  const xmls = groupBy(variants.filter(v => v.ab.xml), v => JSON.stringify(v.ab.xml));
  return {
    ...base,
    nameId: base.id,
    abilityType: types.size === 1 ? base.abilityType : "",
    ...(xmls.length > 1 && { xmlByUnit: xmls.map(g => ({ ...g[0].ab.xml!, unit: g.flatMap(v => v.units).join(", ") })) }),
    fullDescHtml: mergedDesc(variants),
    stats: mergedStats(variants),
    areas: labeledPerUnit(variants, ab => ab.areas),
    notes: [...statNotes(variants), ...labeledPerUnit(variants, ab => ab.notes)],
  };
};

const reactivationNotes = (lead: BattlegroundAbility, other: BattlegroundAbility): AbilityNote[] =>
  STAT_TEXT.flatMap(([label, , text]) => {
    const [mine, theirs] = [lead, other].map(ab => (ab.stats ? text(ab.stats) : null));
    return mine && theirs && mine !== theirs ? [{ label: `Reactivation ${label.toLowerCase()} ${theirs}`, source: other.id }] : [];
  });

/** Tooltip pairs on one unit (initiate + activate) share a name; the longest text leads. */
const sameNameMerged = (abilities: BattlegroundAbility[]): BattlegroundAbility[] =>
  groupBy(abilities, ab => ab.name).map(group => {
    if (group.length === 1) return group[0];
    const [lead, ...rest] = [...group].sort((a, b) => (b.fullDescHtml?.length ?? 0) - (a.fullDescHtml?.length ?? 0));
    const fill = <T extends object>(obj: T, others: Array<T | undefined>): T =>
      Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, v ?? others.map(o => o?.[k as keyof T]).find(x => x != null) ?? null])) as T;
    return {
      ...lead,
      stats: lead.stats && { ...fill(lead.stats, rest.map(r => r.stats)), sources: Object.assign({}, ...rest.map(r => r.stats?.sources), lead.stats.sources) },
      areas: distinctByJson(group.flatMap(ab => ab.areas)),
      notes: distinctByJson([...group.flatMap(ab => ab.notes), ...rest.flatMap(r => reactivationNotes(lead, r))]),
    };
  });

const unitLabels = (entries: Array<{ group: string; unit: string }>): string[] => {
  const plain = entries.map(e => e.unit);
  const labels = new Set(plain).size === plain.length ? plain : entries.map(e => `${e.group} ${e.unit}`);
  const suffixes = new Set(labels.map(l => l.split(": ")[1] ?? ""));
  return suffixes.size === 1 && !suffixes.has("") ? labels.map(l => l.split(": ")[0]) : labels;
};

const uniqueId = (id: string, taken: Set<string>, n = 1): string => {
  const candidate = n === 1 ? id : `${id}-${n}`;
  return taken.has(candidate) ? uniqueId(id, taken, n + 1) : candidate;
};

const passiveKey = (ab: BattlegroundAbility) => (ab.abilityType === "Passive" ? `${ab.name}\n${ab.fullDescHtml}` : null);

/** Card id per ability; passives with the same name and text share the first id. */
const cardIds = (abilities: BattlegroundAbility[]): ((ab: BattlegroundAbility) => string) => {
  const first = abilities.reduce((m, ab) => {
    const key = passiveKey(ab);
    return key && !m.has(key) ? m.set(key, ab.id) : m;
  }, new Map<string, string>());
  return ab => first.get(passiveKey(ab) ?? "") ?? ab.id;
};

type CampSide = "Defender" | "Laner";
const SIDE_PLAYERS: Record<CampSide, string[]> = {
  Defender: ["libCore_gv_cOMPUTER_Hostile"],
  Laner: ["libCore_gv_cOMPUTER_TeamOrder", "libCore_gv_cOMPUTER_TeamChaos"],
};

/** One card per card id; values that differ between units show per unit. */
const abilityCards = (summons: BattlegroundSummon[], taken: Set<string>): { summons: BattlegroundSummon[]; cards: BattlegroundAbility[] } => {
  const merged = summons.map(s => ({ ...s, variants: s.variants.map(v => ({ ...v, abilities: sameNameMerged(v.abilities) })) }));
  const all = merged.flatMap(s => s.variants.flatMap(v => v.abilities.map(ab => ({ ab, group: s.label, unit: v.label }))));
  const cardId = cardIds(all.map(e => e.ab));
  const cards = groupBy(all, e => cardId(e.ab)).map(entries => {
    const labels = unitLabels(entries);
    const variants = groupBy(entries.map((e, i) => ({ ab: e.ab, units: [labels[i]] })), v => abilityKey(v.ab))
      .map(g => ({ ab: g[0].ab, units: g.flatMap(v => v.units) }));
    const card = mergedCard(variants);
    return { ...card, nameId: uniqueId(card.nameId, taken) };
  });
  const nameId = new Map(cards.map(c => [c.id, c.nameId]));
  return {
    summons: merged.map(s => ({ ...s, variants: s.variants.map(v => ({ ...v, abilities: v.abilities.map(ab => ({ ...ab, nameId: nameId.get(cardId(ab))! })) })) })),
    cards,
  };
};

const abilityXml = (abilities: BattlegroundAbility[]): BattlegroundData["abilityXml"] =>
  Object.fromEntries(abilities.flatMap(ab => (ab.xml ? [[ab.nameId, { ...ab.xml, ...(ab.xmlByUnit && { byUnit: ab.xmlByUnit }) }]] : [])));

const ABILITY_TYPE: Record<string, string> = { R: "Heroic", D: "Trait" };
const abilityType = (slot: string | null): string => (slot && ABILITY_TYPE[slot]) ?? slot ?? "Passive";

const buttonIcon = (files: string[], face: string): string | null => {
  const value = files.map(f => catalogBlock(fileText(f), "CButton", face)?.match(/<Icon\s+value="([^"]+)"/)?.[1]).find(Boolean);
  return value ? path.win32.basename(value).toLowerCase().replace(/\.dds$/, ".png") : null;
};

const TEXTURE_DIRS = ["heroes.stormmod", "core.stormmod"].map(mod => path.join(GAMEDATA_DIR, mod, "base.stormassets/assets/textures"));

const convertedTexture = async (file: string, dest: string): Promise<boolean> => {
  const src = TEXTURE_DIRS.map(dir => path.join(dir, file.replace(/\.png$/, ".dds"))).find(existsSync);
  if (!src) return false;
  await writeBinary(dest, encodePngAlpha(decodeDds(await readFile(src))));
  return true;
};

const iconCache = new Map<string, Promise<string>>();
const copiedIcon = (file: string | null): Promise<string> => {
  if (!file) return Promise.resolve("");
  const dest = path.join(SITE_STATIC_IMAGES, "abilitytalents", file);
  if (!iconCache.has(file)) iconCache.set(file, copyImageIfExists(path.join(HEROES_IMAGES_DIR, "abilitytalents", file), dest)
    .then(ok => ok || convertedTexture(file, dest))
    .then(ok => (ok ? file : "")));
  return iconCache.get(file)!;
};

const gamedataRel = (file: string) => `mods/${path.relative(GAMEDATA_DIR, file)}`;

/** Linkable file that declares `id`, base mods first. */
const declXml = (files: string[], catalog: string, id: string): AbilityStatSource | null => {
  const file = [...files].reverse().find(f => shouldIncludeGamedataPath(gamedataRel(f)) && catalogBlock(fileText(f), catalog, id));
  return file ? { xmlPath: sanitizeGamedataUrl(gamedataRel(file)), anchor: id } : null;
};

/** Drops amountless hits that run beside a real hit of the same kind, e.g. visual missiles. */
const withoutDummyHits = <T extends { label: string; amount: number | null }>(ticks: T[]): T[] =>
  ticks.filter(t => t.amount !== null || !ticks.some(u => u.label === t.label && u.amount !== null));

const PLACEHOLDER_TEXT = /^(\w+)(?: \1)+$/i;

const timerTime = (s: number) => s >= 90 ? formatSeconds(s) : `${s}s`;
const timerDisplay = (min: number, max?: number) =>
  max === undefined ? timerTime(min)
  : min >= 90 ? `${formatSeconds(min)}-${formatSeconds(max)}`
  : `${min}-${max}s`;

async function specCodeBlock(label: string, spec?: MechanicCodeBlockSpec): Promise<BattlegroundCodeBlock | undefined> {
  if (!spec) return undefined;
  const { galaxyFile, matchPattern, contextLines = 8 } = spec;
  const src = await readFileSafe(path.join(GAMEDATA_DIR, galaxyFile));
  if (!src) {
    console.warn(`  WARNING: code block source file not found: ${galaxyFile}`);
    return undefined;
  }
  const code = extractPatternContext(src, matchPattern, contextLines);
  if (!code) console.warn(`  WARNING: pattern not found in ${galaxyFile}: ${matchPattern}`);
  return code ? { label, lang: galaxyFile.endsWith(".xml") ? "xml" : "galaxy", code } : undefined;
}

function gamedataXmls(modDir: string): string[] {
  if (!xmlFilesCache.has(modDir)) {
    const root = path.join(modDir, "base.stormdata/gamedata");
    const files = existsSync(root)
      ? readdirSync(root, { recursive: true, encoding: "utf8" }).filter(f => f.endsWith(".xml")).sort().map(f => path.join(root, f))
      : [];
    xmlFilesCache.set(modDir, files);
  }
  return xmlFilesCache.get(modDir)!;
}

const textCache = new Map<string, string>();
const fileText = (file: string): string => {
  if (!textCache.has(file)) textCache.set(file, readFileSync(file, "utf8"));
  return textCache.get(file)!;
};

const HERO_BUTTONS = new Set(
  gamedataXmls(path.join(GAMEDATA_DIR, "heroesdata.stormmod"))
    .filter(f => f.includes(`${path.sep}heroes${path.sep}`))
    .flatMap(f => [...fileText(f).matchAll(/<CButton\b[^>]*\bid="([^"]+)"/g)].map(m => m[1])),
);

/** Unit counts in first-seen order. */
const tally = (ids: string[]): Array<[string, number]> =>
  [...ids.reduce((m, id) => m.set(id, (m.get(id) ?? 0) + 1), new Map<string, number>())];
const HEROESDATA_MOD_DIR = path.join(GAMEDATA_DIR, "heroesdata.stormmod");
const HEROES_GAMEDATA_DIR = path.join(HEROESDATA_MOD_DIR, "base.stormdata/gamedata");
const localizedCache = new Map<string, Promise<Map<string, string>>>();
const localizedStrings = (dir: string): Promise<Map<string, string>> => {
  if (!localizedCache.has(dir)) localizedCache.set(dir, readLocalizedStrings(path.relative(DATA_ROOT, dir)));
  return localizedCache.get(dir)!;
};

interface DetailContext {
  graph: EffectGraph;
  reverseRefs: ReturnType<typeof buildReverseRefs>;
  missileSpeed: (launchId: string) => number | null;
}

type XmlStats = ReturnType<typeof parseAbilityStats>;

const NO_XML_STATS: XmlStats = { manaCost: null, cooldown: null, castIntroTime: null, castFinishTime: null, chargeCountMax: null, chargeTimeUse: null, sources: {} };

/** Per field, the first non-null value; override blocks in map mods carry only the fields they change. */
const mergeXmlStats = (layers: XmlStats[]): XmlStats =>
  layers.reduceRight<XmlStats>((acc, layer) => ({
    ...acc,
    ...Object.fromEntries(Object.entries(layer).filter(([key, value]) => key !== "sources" && value !== null)),
    sources: { ...acc.sources, ...layer.sources },
  }), NO_XML_STATS);

const NO_STATS: AbilityStats = { ...NO_XML_STATS, range: null, radius: null, width: null, dashSpeed: null, missileSpeed: null };

const showsDamage = (text: string | null): boolean =>
  text !== null && /\d[\d.,]*%?\s+(?:\w+\s+)?damage/i.test(stripMarkup(text).replace(/\uE000([^\uE001\uE002]*)[^\uE001]*\uE001/g, "$1"));

const hasStats = (stats: AbilityStats): boolean =>
  Object.entries(stats).some(([key, value]) => key !== "sources" && value !== null);

async function processMap(cfg: BattlegroundConfig, abilityIndex: Map<string, { name: string; full: string }>, camps: Camp[], contextFor: (mods: string[]) => DetailContext): Promise<BattlegroundData> {
  console.log(`  Processing: ${cfg.name}`);

  const allConsts = new Map<string, ConstEntry>();
  const scriptSrcs: string[] = [];
  const xmlFiles: BattlegroundXmlFile[] = [];
  // Track header files for later code blocks.
  const headerFiles: Array<{ absPath: string; name: string; src: string }> = [];
  const amountScaling = new Map<string, ScriptAmountScaling & { src: string }>();

  const sharedHeaderPath = path.join(
    GAMEDATA_DIR,
    "heroesdata.stormmod/base.stormdata/triggerlibs/mapmechanicslib_h.galaxy"
  );
  const sharedSrc = await readFileSafe(sharedHeaderPath);
  if (sharedSrc) {
    extractGalaxyConstsTracked(sharedSrc, sharedHeaderPath, "mapmechanicslib_h.galaxy", allConsts);
    headerFiles.push({ absPath: sharedHeaderPath, name: "mapmechanicslib_h.galaxy", src: sharedSrc });
  } else {
    console.warn("  WARNING: mapmechanicslib_h.galaxy not found");
  }

  const readScaling = (src: string, entry: string) => {
    for (const [effect, scaling] of scriptAmountScaling(src)) {
      if (scaling.unknownGuards.length) console.warn(`  WARNING: ${effect}: unrecognized scaling guard ${scaling.unknownGuards.join(", ")} in ${entry}, using minute 1+`);
      amountScaling.set(effect, { ...scaling, src });
    }
  };
  const own = new Set(cfg.modPaths.map(m => m.toLowerCase()));
  const dependencies = closureOf(cfg.modPaths).filter(dir => path.dirname(dir) === BATTLEGROUND_MODS_DIR && !own.has(path.basename(dir).toLowerCase()));
  for (const dir of dependencies) {
    const baseDir = path.join(dir, "base.stormdata");
    const entries = await readdir(baseDir).catch(() => [] as string[]);
    for (const entry of entries.filter(e => e.endsWith(".galaxy") && !e.endsWith("_h.galaxy"))) {
      const src = await readFileSafe(path.join(baseDir, entry));
      if (src) readScaling(src, entry);
    }
  }

  for (const modPath of cfg.modPaths) {
    const modDir = path.join(BATTLEGROUND_MODS_DIR, modPath);
    const gamedataDir = path.join(modDir, "base.stormdata/gamedata");
    const baseDir = path.join(modDir, "base.stormdata");

    let baseEntries: string[] = [];
    try { baseEntries = await readdir(baseDir); } catch { /* skip */ }
    for (const entry of baseEntries) {
      const relPath = `mods/heroesmapmods/battlegroundmapmods/${modPath}/base.stormdata/${entry}`;
      if (entry.endsWith("_h.galaxy")) {
        const absPath = path.join(baseDir, entry);
        const src = await readFileSafe(absPath);
        if (src) {
          extractGalaxyConstsTracked(src, absPath, entry, allConsts);
          headerFiles.push({ absPath, name: entry, src });
          if (shouldIncludeGamedataPath(relPath))
            xmlFiles.push({ label: entry, path: sanitizeGamedataUrl(relPath) });
        }
      } else if (entry.endsWith(".galaxy")) {
        const src = await readFileSafe(path.join(baseDir, entry));
        if (src) { readScaling(src, entry); scriptSrcs.push(src); }
        if (shouldIncludeGamedataPath(relPath)) xmlFiles.push({ label: entry, path: sanitizeGamedataUrl(relPath) });
      }
    }

    let gamedataEntries: string[] = [];
    try { gamedataEntries = await readdir(gamedataDir); } catch { /* skip */ }
    for (const entry of gamedataEntries) {
      const relPath = `mods/heroesmapmods/battlegroundmapmods/${modPath}/base.stormdata/gamedata/${entry}`;
      if (shouldIncludeGamedataPath(relPath)) {
        xmlFiles.push({ label: `${modPath}/${entry}`, path: sanitizeGamedataUrl(relPath) });
      }
    }
  }

  const scriptBrackets = (effect: string, side?: CampSide): AmountBracket[] => {
    const s = amountScaling.get(effect);
    const value = s && (allConsts.get(s.name)?.value ?? galaxyValue(s.src, s.name));
    if (!s || !value || (side && !s.players.some(p => SIDE_PLAYERS[side].includes(p)))) return [];
    const span = { fromMinute: s.fromMinute, toMinute: s.toMinute };
    return [s.op === "*" ? { ...span, factor: +(1 + value).toFixed(6) } : { ...span, perMinute: value }];
  };

  const timers: BattlegroundTimer[] = [];
  for (const tc of cfg.timers) {
    const chainSrcs = await Promise.all((tc.chain ?? []).map(step => readFileSafe(path.join(GAMEDATA_DIR, step.file))));
    const constValue = (c: string) => allConsts.get(c)?.value ?? chainSrcs.map(src => src && galaxyValue(src, c)).find(v => typeof v === "number");
    const delays = (tc.chain ?? []).map((step, i) => {
      const d = chainSrcs[i] ? galaxyChainDelay(chainSrcs[i], step.fn, step.until) : null;
      if (d === null) console.warn(`  WARNING: timer "${tc.label}": chain step ${step.fn} not found`);
      return d ?? 0;
    });
    const delay = delays.reduce((a, d) => a + d, 0);
    const total = (names?: string[]) => {
      const vals = names?.map(constValue).filter((v): v is number => v !== undefined);
      return vals && vals.length === names?.length ? vals.reduce((a, v) => a + v, delay) : undefined;
    };
    const spread = tc.spread ? constValue(tc.spread) ?? 0 : 0;
    const base = tc.seconds ?? total(tc.sum) ?? (tc.galaxyConst ? constValue(tc.galaxyConst) : undefined);
    const val = base === undefined ? undefined : base - spread;
    const max = tc.max ?? total(tc.maxSum) ?? (spread && base !== undefined ? base + spread : undefined);
    if (val === undefined) {
      console.warn(`  WARNING: timer "${tc.label}" has no value`);
      continue;
    }
    const consts = [...new Set([tc.galaxyConst, ...(tc.sum ?? []), ...(tc.maxSum ?? []), tc.spread, ...(tc.consts ?? [])])].filter((c): c is string => {
      if (c && constValue(c) === undefined) console.warn(`  WARNING: constant not found: ${c}`);
      return !!c && allConsts.has(c);
    });
    timers.push({
      label: tc.label,
      display: timerDisplay(val, max),
      ...(tc.note ? { note: tc.note } : {}),
      ...(consts.length ? { consts } : {}),
    });
  }

  const configuredConsts = [...new Set(timers.flatMap(t => t.consts ?? []))];

  const codeBlocks: BattlegroundCodeBlock[] = [];

  if (configuredConsts.length > 0) {
    // Group configured constants by the header file they came from.
    const byHeader = new Map<string, { name: string; absPath: string; constNames: string[] }>();
    for (const constName of configuredConsts) {
      const entry = allConsts.get(constName);
      if (!entry) continue;
      let group = byHeader.get(entry.headerFile);
      if (!group) {
        group = { name: entry.headerName, absPath: entry.headerFile, constNames: [] };
        byHeader.set(entry.headerFile, group);
      }
      group.constNames.push(constName);
    }

    for (const { name, absPath, constNames, src: headerSrc } of
      [...byHeader.values()].map(g => ({ ...g, src: headerFiles.find(h => h.absPath === g.absPath)?.src ?? '' }))
    ) {
      // 1. Constant definitions block from the header.
      const constBlock = buildConstBlock(headerSrc, constNames);
      if (constBlock) {
        codeBlocks.push({ label: `${name}: constants`, lang: "galaxy", code: constBlock });
      }

      // 2. Timer-start context from the corresponding implementation file.
      const implPath = headerToImpl(absPath);
      const implSrc = await readFileSafe(implPath);
      if (implSrc) {
        const implName = path.basename(implPath);
        const context = extractTimerContext(implSrc, constNames);
        if (context) {
          codeBlocks.push({ label: `${implName}: timer start`, lang: "galaxy", code: context });
        }
      }
    }
  }
  for (const tc of cfg.timers) {
    const block = await specCodeBlock(tc.label, tc.codeBlockSpec);
    if (block) codeBlocks.push(block);
  }

  // Pre-load XML sources from the configured mod paths plus the base heroesdata
  // catalog. Stats often live on parent CUnits defined in the base catalog.
  const coreUnit = cfg.core && coreSummon(cfg.core);
  const unitConfigs = [...cfg.summons, ...(cfg.structures ?? []), ...(coreUnit ? [coreUnit] : [])];
  const summonModPaths = unitConfigs.flatMap(sc => [
    ...(sc.modPaths ?? []),
    ...sc.variants.flatMap(v => v.modPaths ?? []),
  ]);
  const uniqueModPaths = [...new Set([...cfg.modPaths, ...summonModPaths])];
  const ctx = contextFor(uniqueModPaths);
  const unitXmls: string[] = [];
  const weaponXmls: string[] = [];
  const effectXmls: string[] = [];
  const behaviorXmls: string[] = [];
  const armorXmls: string[] = [];
  const validatorXmls: string[] = [];
  const abilXmls: string[] = [];
  for (const modDir of [...closureOf(uniqueModPaths)].reverse().filter(d => d !== HEROESDATA_MOD_DIR)) {
    const dir = path.join(modDir, "base.stormdata/gamedata");
    const u = await readFileSafe(path.join(dir, "unitdata.xml")); if (u) { unitXmls.push(u); armorXmls.push(u); }
    const w = await readFileSafe(path.join(dir, "weapondata.xml")); if (w) weaponXmls.push(w);
    const e = await readFileSafe(path.join(dir, "effectdata.xml")); if (e) effectXmls.push(e);
    const b = await readFileSafe(path.join(dir, "behaviordata.xml")); if (b) behaviorXmls.push(b);
    const v = await readFileSafe(path.join(dir, "validatordata.xml")); if (v) validatorXmls.push(v);
    const a = await readFileSafe(path.join(dir, "abildata.xml")); if (a) abilXmls.push(a);
  }
  const mapFile = mapArchive(cfg.slug);
  if (!mapFile) console.warn(`  WARNING: no packaged map for ${cfg.slug}`);
  const mapLayer = (file: string, ...into: string[][]) => {
    const xml = mapFile && mapCatalog(mapFile, file);
    if (xml) for (const xmls of into) xmls.unshift(xml);
  };
  mapLayer("UnitData.xml", unitXmls, armorXmls);
  mapLayer("WeaponData.xml", weaponXmls);
  mapLayer("EffectData.xml", effectXmls);
  mapLayer("BehaviorData.xml", behaviorXmls);
  mapLayer("ValidatorData.xml", validatorXmls);
  mapLayer("AbilData.xml", abilXmls);
  const baseUnit = await readFileSafe(path.join(HEROES_GAMEDATA_DIR, "unitdata.xml"));
  if (baseUnit) { unitXmls.push(baseUnit); armorXmls.push(baseUnit); }
  // Some battlegrounds keep their unit definitions in non-standard XMLs
  // (e.g. cavalry.xml, maps/protectors.xml). Pre-load any explicitly
  // referenced files so parent-chain resolution can find them.
  const extraUnitPaths = new Set<string>();
  for (const sc of unitConfigs) for (const v of sc.variants) if (v.unitXmlRelPath) extraUnitPaths.add(v.unitXmlRelPath);
  for (const rel of extraUnitPaths) {
    const src = await readFileSafe(path.join(GAMEDATA_DIR, rel));
    if (src) {
      unitXmls.push(src);
      armorXmls.push(src);
      // Some custom XMLs (e.g. cavalry.xml, protectors.xml) bundle weapons,
      // effects, and behaviors alongside the unit definition.
      weaponXmls.push(src);
      effectXmls.push(src);
      behaviorXmls.push(src);
      abilXmls.push(src);
    }
  }
  const baseWeapon = await readFileSafe(path.join(HEROES_GAMEDATA_DIR, "weapondata.xml"));
  if (baseWeapon) weaponXmls.push(baseWeapon);
  const coreWeapon = await readFileSafe(path.join(GAMEDATA_DIR, "core.stormmod/base.stormdata/gamedata/weapondata.xml"));
  if (coreWeapon) weaponXmls.push(coreWeapon);
  const baseEffect = await readFileSafe(path.join(HEROES_GAMEDATA_DIR, "effectdata.xml"));
  if (baseEffect) effectXmls.push(baseEffect);
  const baseBehavior = await readFileSafe(path.join(HEROES_GAMEDATA_DIR, "behaviordata.xml"));
  if (baseBehavior) behaviorXmls.push(baseBehavior);
  const baseValidator = await readFileSafe(path.join(HEROES_GAMEDATA_DIR, "validatordata.xml"));
  if (baseValidator) validatorXmls.push(baseValidator);
  const baseAbil = await readFileSafe(path.join(HEROES_GAMEDATA_DIR, "abildata.xml"));
  if (baseAbil) abilXmls.push(baseAbil);
  const constMap = buildConstMap(behaviorXmls);
  const catalogs: Record<string, string[]> = { Effect: effectXmls, Behavior: behaviorXmls, Validator: validatorXmls, Abil: abilXmls, Unit: unitXmls, Weapon: weaponXmls };

  const placeholderValue = (cat: string, id: string, tag?: string, at?: string, xmls?: string[]): string | null =>
    cat === "Galaxy" ? allConsts.get(id)?.value.toString() ?? null
      : cat === "Persistent" ? persistentDuration(id)
      : tag && (xmls ?? catalogs[cat]) ? catalogValue(xmls ?? catalogs[cat]!, `C${cat}`, id, tag, at) : null;

  const persistentDuration = (id: string): string | null => {
    const count = catalogValue(effectXmls, "CEffect", id, "PeriodCount");
    const period = catalogValue(effectXmls, "CEffect", id, "PeriodicPeriodArray");
    return count && period ? String(+(parseFloat(count) * parseFloat(period)).toFixed(4)) : null;
  };

  const validatorLeaves = (id: string): Array<{ id: string; kind: string | null }> => {
    const re = new RegExp(`<(CValidator\\w+)\\b[^>]*\\bid="${id}"[^>]*?(?:/>|>([\\s\\S]*?)</\\1>)`);
    const m = validatorXmls.map(x => x.match(re)).find(Boolean);
    if (m?.[1] !== "CValidatorCombine") return [{ id, kind: m?.[1] ?? null }];
    return [...(m[2] ?? "").matchAll(/<CombineArray value="([^"]+)"/g)].flatMap(c => validatorLeaves(c[1]));
  };

  const mapScript = mapFile && readText(mapFile, "MapScript.galaxy");
  const channelRows = (effect: string, script?: { galaxyFile: string; fn: string }): [string, string][] => {
    const shared = script && galaxyFunctionBody(readFileSync(path.join(GAMEDATA_DIR, script.galaxyFile), "utf8"), script.fn);
    if (script && !shared) console.warn(`  WARNING: ${script.fn} not found in ${script.galaxyFile}`);
    const sets = scriptEffectFields([...scriptSrcs, mapScript ?? "", shared ?? ""], effect);
    const field = (tag: string) => sets.get(tag) ?? catalogValue(effectXmls, "CEffect", effect, tag);
    const leaves = validatorLeaves(field("PeriodicValidator") ?? "");
    const breaks = (yes: boolean) => yes ? "Interrupts it" : "Does not interrupt it";
    return [
      ["Channel", `${+(Number(field("PeriodCount")) * Number(field("PeriodicPeriodArray"))).toFixed(4)}s`],
      ["Taking damage", breaks(leaves.some(l => l.kind === "CValidatorUnitCompareDamageTakenTime"))],
      ["Moving", breaks(leaves.some(l => l.id === "CasterIsStationary"))],
    ];
  };

  // Values print as magnitudes; a trailing % prints a factor as a percent.
  const fillCatalogText = (text: string, where: string, scales: (effect: string) => boolean = () => false, xmls?: string[]): string =>
    text.replace(/\{(\w+):(\w+)(?:\.(\w+)(?:@(\w+))?)?(%?)\}/g, (whole, cat: string, id: string, tag?: string, at?: string, pct?: string) => {
      const value = placeholderValue(cat, id, tag, at, xmls);
      if (value === null) {
        console.warn(`  WARNING: ${where}: no value for ${whole}`);
        return whole;
      }
      const n = parseFloat(value);
      if (cat === "Effect" && tag === "Amount" && !at && !pct && n > 0 && scales(id)) return markDamage(value, id);
      if (Number.isNaN(n) || (!pct && n >= 0)) return value;
      return String(pct ? Math.abs(n) * 100 : -n);
    });

  const affixAbility = async (a: AffixConfig, modPaths: string[], scales: (effect: string) => boolean): Promise<{ text: UnitAbilityText; face: string | null }> => {
    const face = catalogValue(behaviorXmls, "CBehavior", a.behaviorId, "Face");
    const strings = await Promise.all(modPaths.map(m => readLocalizedStrings(path.relative(DATA_ROOT, path.join(BATTLEGROUND_MODS_DIR, m)))));
    const name = (face ? strings.map(s => s.get(`Button/Name/${face}`)).find(Boolean) : undefined) ?? a.name ?? null;
    if (!name) console.warn(`  WARNING: no name for affix ${a.behaviorId}`);
    return { text: { id: a.behaviorId, name, fullDesc: fillCatalogText(a.text, a.behaviorId, scales), slot: null }, face: face ?? null };
  };

  const pickedText = (id: string, xmls: string[], strings: Map<string, string>[]): { abil: string; text: UnitAbilityText } => {
    const inherited = (tag: string, field: string, attr?: string) =>
      parentChain(ctx.graph, id).map(a => catalogValue(xmls, tag, a, field, attr)).find(Boolean);
    const face = inherited("CAbil", "CmdButtonArray", "DefaultButtonFace") ?? inherited("CBehavior", "Face") ?? id;
    const button = (field: string) => strings.map(s => s.get(`Button/${field}/${face}`)).find(Boolean);
    const entry = abilityIndex.get(face);
    return { abil: id, text: { id: face, name: (entry?.name ?? button("Name"))?.trim() ?? null, fullDesc: gameText(entry?.full ?? button("Tooltip")), slot: null } };
  };

  const processVariant = async (
    vc: SummonVariantConfig,
    parentModPaths: string[] | undefined,
    extraXmls: string[] = [],
    catalogXmls: string[] = [],
    { picks, passives: withPassives = false, side }: { picks?: string[]; passives?: boolean; side?: CampSide } = {},
  ): Promise<BattlegroundSummonVariant> => {
    let directBlock: string | null = null;
    let unitXmlPath: string | null = null;
    const searchPaths = vc.modPaths ?? parentModPaths ?? cfg.modPaths;

    if (vc.unitXmlRelPath) {
      const absPath = path.join(GAMEDATA_DIR, vc.unitXmlRelPath);
      const src = await readFileSafe(absPath);
      if (src) {
        directBlock = extractUnit(src, vc.unitId);
        if (directBlock) unitXmlPath = sanitizeGamedataUrl(`mods/${vc.unitXmlRelPath}`);
      }
    } else {
      for (const modPath of searchPaths) {
        const xmlPath = path.join(BATTLEGROUND_MODS_DIR, modPath, "base.stormdata/gamedata/unitdata.xml");
        const src = await readFileSafe(xmlPath);
        if (src) {
          directBlock = extractUnit(src, vc.unitId);
          if (directBlock) {
            unitXmlPath = sanitizeGamedataUrl(`mods/heroesmapmods/battlegroundmapmods/${modPath}/base.stormdata/gamedata/unitdata.xml`);
            break;
          }
        }
      }
    }

    if (!directBlock) {
      console.warn(`  WARNING: unit not found: ${vc.unitId}`);
      return { id: vc.unitId, label: vc.label, hp: null, speed: null, armor: null, scaling: {}, abilities: [], ...weaponCells([]), xmlPath: null };
    }

    const chain = unitChain(vc.unitId, [...extraXmls, ...unitXmls]);
    const blocks = chain.length ? chain : [directBlock];

    const hp = firstNumberAttr(blocks, "LifeMax", constMap);
    const speed = firstNumberAttr(blocks, "Speed", constMap);
    const killXp = firstNumberAttr(blocks, "KillXP", constMap) ?? 0;

    const scalingIds = collectLinks(blocks, "BehaviorArray").filter(id => /scaling/i.test(id));
    const { killXp: xpBrackets, ...scaling } = extractScaling([...extraXmls, ...behaviorXmls], scalingIds, constMap);

    const modClosure = [...closureOf(searchPaths)].reverse();
    const abilSources = [...extraXmls, ...modClosure.flatMap(gamedataXmls).map(fileText), ...effectXmls, ...abilXmls, ...validatorXmls].map(xml => ({ relPath: "", xml }));
    const caster = blocks.map(b => b.match(/\bid="([^"]+)"/)?.[1]).filter((id): id is string => Boolean(id));
    const strings = await Promise.all(modClosure.map(localizedStrings));
    const abilFiles = [...modClosure.flatMap(gamedataXmls), ...[...extraUnitPaths].map(rel => path.join(GAMEDATA_DIR, rel))];
    const picked = (picks ?? []).map(id => pickedText(id, abilFiles.map(fileText), strings));
    const abils = new Map([...faceAbils(blocks), ...picked.map(p => [p.text.id, p.abil] as const)]);
    const deadRefValue = (abil: string) => (ref: string): string | null => {
      const effect = ref.match(/^Effect,(\w+),Amount\b/)?.[1];
      if (!effect || catalogHas(abilSources, "CEffect", effect)) return null;
      const damage = abilityDamage(abilSources, abil, caster, constMap);
      return damage === null ? null : String(damage);
    };
    const upgrade = modClosure.flatMap(gamedataXmls).map(f => catalogBlock(fileText(f), "CUpgrade", `${vc.unitId}Upgrade`)).find(Boolean) ?? "";
    const upgradeAmounts = new Map([...upgrade.matchAll(/<EffectArray Reference="Effect,(\w+),Amount" Value="([\d.]+)"/g)].map(m => [m[1]!, parseFloat(m[2]!)]));
    const upgradeBrackets = (base: number, effect: string): AmountBracket[] => {
      const step = upgradeAmounts.get(effect);
      const amount = catalogNumber(abilSources, effect, "Amount", "value", "CEffect");
      return step && amount ? [{ fromMinute: 1, toMinute: null, perMinute: +(step * base / amount).toFixed(4) }] : [];
    };
    const scalesEffect = (effect: string) => Boolean(scaling.ability || scaling.abilityFraction) && damageKind(abilSources, effect) === "Ability";
    const marksEffect = (effect: string) => scalesEffect(effect) || upgradeAmounts.has(effect) || scriptBrackets(effect, side).length > 0;
    const scalesRef = (abil: string | undefined) => (ref: string): string | null => {
      const total = ref.match(/^Effect,(\w+),Amount \* Effect,\w+,PeriodCount$/)?.[1];
      if (total && upgradeAmounts.has(total)) return total;
      const effect = ref.match(/^Effect,(\w+),Amount(?:\[0\])?$/)?.[1];
      if (!effect) return null;
      const source = catalogHas(abilSources, "CEffect", effect) ? effect : abil && abilityDamageEffect(abilSources, abil, caster, constMap);
      return source && marksEffect(source) ? source : null;
    };
    const button = (field: string, face: string) => strings.map(s => s.get(`Button/${field}/${face}`)).find(Boolean);
    const placeholder = (ab: UnitAbilityText) => PLACEHOLDER_TEXT.test(stripMarkup(ab.fullDesc ?? ""));
    const withRefs = (ab: UnitAbilityText): UnitAbilityText => {
      const raw = strings.map(s => s.get(`Button/Tooltip/${ab.id}`)).find(Boolean);
      const abil = abils.get(ab.id);
      const value = abil ? deadRefValue(abil) : () => null;
      return raw && ab.fullDesc ? { ...ab, fullDesc: fillRefs(raw, ab.fullDesc, value, scalesRef(abil)) } : ab;
    };
    const affixes = await Promise.all((vc.affixes ?? []).map(a => affixAbility(a, searchPaths, marksEffect)));
    const catalogSources = [...extraXmls, ...modClosure.flatMap(gamedataXmls).map(fileText), ...behaviorXmls, ...effectXmls, ...validatorXmls].map(xml => ({ relPath: "", xml }));
    const affixIds = new Set((vc.affixes ?? []).map(a => a.behaviorId));
    const passives = !withPassives || vc.seat ? [] : passiveRows(
      unitPassives(blocks, catalogSources, constMap).filter(p => !affixIds.has(p.behaviorId)),
      id => areaCountValidator(catalogSources, id, constMap),
      effect => scriptBrackets(effect, side).reduce((sum, b) => sum + ("perMinute" in b ? b.perMinute : 0), 0),
    );
    const visible = (face: string) => !HERO_BUTTONS.has(face)
      && Boolean(vc.abilityText?.[face] || abilityIndex.get(face)?.full || strings.some(s => s.has(`Button/SimpleDisplayText/${face}`)));
    const brackets = (base: number, effect?: string) => [
      ...(effect === undefined || scalesEffect(effect) ? [
        ...scaling.ability ?? [],
        ...(scaling.abilityFraction ?? []).map(b => ({ ...b, perMinute: +(b.perMinute * base).toFixed(4) })),
      ] : []),
      ...effect ? [...upgradeBrackets(base, effect), ...scriptBrackets(effect, side)] : [],
    ];
    const abilOf = (face: string) => abils.get(face) ?? face;
    const abilityDetails = (face: string) => {
      const abil = abilOf(face);
      const xmlStats = mergeXmlStats(parentChain(ctx.graph, abil).flatMap(id => abilFiles
        .filter(f => catalogBlock(fileText(f), "CAbil", id))
        .map(f => parseAbilityStats(fileText(f), id, face, `mods/${path.relative(GAMEDATA_DIR, f)}`))));
      const lockout = xmlStats.chargeTimeUse === null && (xmlStats.cooldown ?? 0) <= LOCKOUT_COOLDOWN;
      const setCd = lockout ? setAbilCooldown(ctx.graph, abil) : null;
      const { areas, ...geometry } = withSummonArea(ctx.graph, abil, abilityGeometry(ctx.graph, abil));
      const stats: AbilityStats = {
        ...xmlStats,
        ...geometry,
        ...abilitySpeeds(ctx.graph, abil, ctx.missileSpeed),
        ...(setCd !== null && setCd > (xmlStats.cooldown ?? 0) && { cooldown: setCd }),
      };
      return { abil, areas, stats: hasStats(stats) ? stats : null };
    };
    const extracted = picks ? picked.map(p => p.text) : extractAbilities(blocks, abilityIndex, visible);
    const details = new Map(extracted.map(ab => [ab.id, abilityDetails(ab.id)]));
    const faceOf = new Map([...details].map(([face, d]) => [d.abil, face]));
    const areasOf = new Map([...details.values()].map(d => [d.abil, d.areas]));
    const damageOf = new Map([...details.values()].map(d => {
      const value = abilityDamage(abilSources, d.abil, caster, constMap);
      return [d.abil, value === null ? null : { value, effect: abilityDamageEffect(abilSources, d.abil, caster, constMap) }];
    }));
    const sharedDamage = (abil: string) =>
      [...damageOf].some(([other, d]) => other !== abil && d?.effect && d.effect === damageOf.get(abil)?.effect);
    const unit = {
      slug: cfg.slug,
      name: vc.label,
      abilities: extracted.map(ab => ({ nameId: abilOf(ab.id), name: ab.name ?? ab.id, icon: "", stats: details.get(ab.id)!.stats })),
      talents: [],
    };
    const found = <T>(list: (abil: string) => T[]) =>
      new Map(unit.abilities.map(e => [e.nameId, list(e.nameId)] as const).filter(([, l]) => l.length > 0));
    const nameOf = (abil: string) => abilityIndex.get(faceOf.get(abil) ?? abil)?.name;
    const areas = assignAreas(ctx.graph, ctx.reverseRefs, unit, found(abil => areasOf.get(abil) ?? []));
    const ticks = assignTicks(ctx.graph, ctx.reverseRefs, unit, found(abil => abilityTicks(ctx.graph, abil)));
    const notes = assignNotes(ctx.graph, ctx.reverseRefs, unit, found(abil => abilityNotes(ctx.graph, abil, nameOf)));
    const card = async (ab: UnitAbilityText, face: string | null, xml: AbilityStatSource | null, details: Partial<Pick<BattlegroundAbility, "stats" | "areas" | "notes">> = {}): Promise<BattlegroundAbility> => ({
      id: ab.id,
      nameId: ab.id,
      name: ab.name ?? ab.id,
      icon: await copiedIcon(face && buttonIcon(abilFiles, face)),
      abilityType: abilityType(ab.slot),
      fullDescHtml: ab.fullDesc ? descHtml(ab.fullDesc, brackets) : null,
      xml,
      areas: [],
      notes: [],
      ...details,
    });
    const abilities = await Promise.all([
      ...extracted.map(ab => {
        const text = vc.abilityText?.[ab.id];
        const abil = abilOf(ab.id);
        const stats = details.get(ab.id)!.stats;
        const named = { ...ab, name: button("Name", ab.id)?.trim() || ab.name };
        const filled = text ? { ...named, fullDesc: fillCatalogText(text, ab.id, marksEffect) }
          : placeholder(ab) ? { ...named, fullDesc: gameText(button("SimpleDisplayText", ab.id)) }
          : withRefs(named);
        const damage = damageOf.get(abil);
        const chip = damage && damage.value > 0 && !showsDamage(filled.fullDesc) && !sharedDamage(abil)
          ? { value: damage.value, brackets: brackets(damage.value, damage.effect ?? undefined) }
          : null;
        const extra = (vc.abilityNotes?.[ab.id] ?? []).map(label => ({ label: fillCatalogText(label, ab.id), source: ab.id }));
        const abNotes = [...withoutDummyHits(ticks.get(abil) ?? []).map(tickNote), ...(notes.get(abil) ?? []), ...extra]
          .filter((note, i, all) => all.findIndex(n => n.label === note.label) === i);
        return card(filled, ab.id, declXml(abilFiles, "CAbil", abil) ?? declXml(abilFiles, "CButton", ab.id), {
          ...((stats || chip) && { stats: { ...(stats ?? NO_STATS), ...(chip && { damage: chip }) } }),
          areas: areas.get(abil) ?? [],
          notes: abNotes,
        });
      }),
      ...affixes.map(({ text, face }) => card(text, face, declXml(abilFiles, "CBehavior", text.id))),
      ...passives.map(row => card({ id: row.id, name: row.name, fullDesc: row.text, slot: null }, null, declXml(abilFiles, "CBehavior", row.id) ?? declXml(abilFiles, "CUnit", row.id))),
    ]);

    const behaviorSources = [...extraXmls, ...modClosure.flatMap(gamedataXmls).map(fileText), ...behaviorXmls].map(xml => ({ relPath: "", xml }));
    const weaponIds = distinct([...arrayLinks(blocks, "WeaponArray"), ...behaviorWeapons(behaviorSources, [...collectLinks(blocks, "BehaviorArray"), ...vc.scriptBehaviors ?? []])]);
    const weapons = extractWeapons([...extraXmls, ...catalogXmls, ...weaponXmls], [...extraXmls, ...catalogXmls, ...effectXmls], weaponIds, constMap);
    const armor = extractArmor(blocks, [...extraXmls, ...armorXmls], behaviorSources);

    if (vc.seat) return { id: vc.unitId, label: vc.label, hp: null, speed: null, armor: null, scaling: {}, abilities, ...weaponCells([]), seat: vc.seat, xmlPath: unitXmlPath };
    return { id: vc.unitId, label: vc.label, hp, speed, armor, scaling, abilities, ...weaponCells(weapons, scaling.basic), xmlPath: unitXmlPath, ...(side === "Defender" && { xp: { value: killXp, brackets: xpBrackets ?? [] } }) };
  };

  const processSummon = async (sc: SummonConfig): Promise<BattlegroundSummon> => {
    const variants: BattlegroundSummonVariant[] = [];
    for (const vc of sc.variants) variants.push(await processVariant(vc, sc.modPaths, [], [], { passives: true }));
    return { label: sc.label, variants };
  };

  const summons: BattlegroundSummon[] = [];
  for (const sc of cfg.summons) summons.push({ ...await processSummon(sc), id: `unit-${slugify(sc.label)}` });

  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

  const sumScaled = (parts: ScaledNumber[]): ScaledNumber => {
    const byRange = new Map<string, ScalingBracket>();
    for (const b of parts.flatMap(p => p.brackets as ScalingBracket[])) {
      const key = `${b.fromMinute}-${b.toMinute}`;
      const prev = byRange.get(key);
      byRange.set(key, { ...b, perMinute: (prev?.perMinute ?? 0) + b.perMinute });
    }
    return { value: parts.reduce((sum, p) => sum + p.value, 0), brackets: [...byRange.values()].sort((a, b) => a.fromMinute - b.fromMinute) };
  };

  async function buildCampCards(mapCamps: Camp[]): Promise<BattlegroundSummon[]> {
    if (!mapCamps.length) return [];
    const closure = closureOf(cfg.modPaths);
    const specificFirst = [...closure].reverse();
    const strings = await Promise.all(specificFirst.map(dir => readLocalizedStrings(path.relative(DATA_ROOT, dir))));
    const unitName = (id: string) => strings.map(s => s.get(`Unit/Name/${id}`)).find(Boolean) ?? id;
    const mapMods = specificFirst.filter(dir => path.dirname(dir) === BATTLEGROUND_MODS_DIR);
    const mapStrings = strings.filter((_, i) => mapMods.includes(specificFirst[i]!));
    const pingNames = new Map(mapMods.flatMap(dir => readdirSync(path.join(dir, "base.stormdata")).filter(f => f.endsWith(".galaxy"))
      .flatMap(f => [...fileText(path.join(dir, "base.stormdata", f)).matchAll(/PingCreateNewPingTarget\("(\w+)", \w+, StringExternal\("([^"]+)"\)/g)])
      .map(m => [m[1]!, m[2]!] as const)).reverse());
    const overrides = mapMods.flatMap(gamedataXmls).filter(f => /override\.xml$/i.test(f)).map(fileText);
    const renamed = (id: string) => overrides.some(x => x.includes(`id="${id}"`))
      ? mapStrings.map(s => s.get(`Unit/Name/${id}`) ?? s.get(pingNames.get(id) ?? "")).find(Boolean)
      : undefined;
    const campTitle = (type: string, unitId: string) =>
      cfg.campNames?.[type] ?? CAMP_TITLES.find(([re]) => re.test(type))?.[1] ?? unitName(unitId);
    const files = specificFirst.flatMap(gamedataXmls);
    const catalogXmls = files.filter(f => /\/(weapon|effect)data\.xml$/.test(f)).map(fileText);
    const defining = (id: string) => files.filter(f => fileText(f).includes(`id="${id}"`) && extractUnit(fileText(f), id));
    const texts = files.map(fileText);
    const bribable = (id: string) => unitPassesValidator("TargetisBribable", id, unitChain(id, texts), texts);
    const rewardTypes = Object.keys(cfg.campRewards ?? {});
    const rewards = await buildEffectCards(Object.values(cfg.campRewards ?? {}), uniqueModPaths, allConsts);

    const byType = new Map<string, Camp[]>();
    for (const camp of mapCamps) byType.set(camp.defender, [...(byType.get(camp.defender) ?? []), camp]);

    const cards: BattlegroundSummon[] = [];
    for (const [type, group] of byType) {
      const camp = group[0];
      const sides: Array<[CampSide, string[]]> = [["Defender", camp.defenders.map(d => d.type)], ["Laner", camp.laners]];
      const variants: BattlegroundSummonVariant[] = [];
      const xpParts: ScaledNumber[] = [];
      for (const [side, ids] of sides) {
        const firstId = new Map<string, string>();
        for (const id of ids) if (!firstId.has(unitName(id))) firstId.set(unitName(id), id);
        const counts = tally(ids.map(unitName));
        for (const [name, n] of counts) {
          const unitId = firstId.get(name)!;
          const sources = defining(unitId);
          const label = `${side}${counts.length > 1 ? `: ${name}` : ""}`;
          const relPaths = sources.map(f => path.relative(GAMEDATA_DIR, f));
          const linkable = relPaths.find(r => shouldIncludeGamedataPath(`mods/${r}`));
          const variant = await processVariant({ unitId, label, unitXmlRelPath: linkable ?? relPaths[0], abilityText: cfg.campAbilityText }, undefined, sources.map(fileText), catalogXmls, { passives: true, side });
          const { xp, ...rest } = variant;
          if (xp) xpParts.push({ value: xp.value * n, brackets: (xp.brackets as ScalingBracket[]).map(b => ({ ...b, perMinute: b.perMinute * n })) });
          variants.push({ ...rest, ...(n > 1 && { count: n }), ...(!linkable && { xmlPath: null }) });
        }
      }
      const rewardIndex = rewardTypes.indexOf(type);
      const unit = sides.flatMap(([, ids]) => ids).map(renamed).find(Boolean);
      cards.push({
        id: `camp-${type.toLowerCase()}`,
        label: campTitle(type, camp.defenders[0]?.type ?? type),
        ...(unit && { unit }),
        count: group.length,
        variants,
        ...(rewardIndex >= 0 ? { reward: rewards[rewardIndex] } : {}),
        ...(camp.firstSpawn !== undefined ? { firstSpawn: clock(camp.firstSpawn) } : {}),
        ...(camp.respawn !== undefined ? { respawn: clock(camp.respawn) } : {}),
        ...(camp.respawn !== undefined && camp.defenders.every(d => bribable(d.type)) && { respawnBribed: clock(camp.respawn / 2) }),
        ...(xpParts.some(p => p.value || p.brackets.length) && { xp: sumScaled(xpParts) }),
      });
    }
    for (const type of rewardTypes) if (!byType.has(type)) console.warn(`  WARNING: camp reward for missing camp type ${type}`);
    return cards;
  }

  const effects = await buildEffectCards(cfg.effects ?? [], uniqueModPaths, allConsts);
  const structures: BattlegroundSummon[] = [];
  for (const c of cfg.structures ?? []) structures.push(await processSummon(c));

  const coreAbility = async (c: CoreConfig, unit: SummonConfig): Promise<BattlegroundAbility | null> => {
    const variant = await processVariant(unit.variants[0]!, unit.modPaths, [], [], { picks: [c.abilId] });
    const ab = variant.abilities[0];
    if (!ab) {
      console.warn(`  WARNING: no Core ability ${c.abilId}`);
      return null;
    }
    const xmls = [...closureOf(unit.variants[0]!.modPaths ?? cfg.modPaths)].reverse().flatMap(gamedataXmls).map(fileText);
    const field = (f: CatalogFieldConfig | null) => f && parseFloat(catalogValue(xmls, f.tag ?? "C", f.id, f.field, f.attr) ?? "NaN");
    const stats = Object.fromEntries(Object.entries(c.stats ?? {}).map(([key, f]) => [key, field(f)]));
    return {
      ...ab,
      abilityType: "",
      ...(c.stats && { stats: { ...(ab.stats ?? NO_STATS), ...stats } }),
      notes: c.notes ? c.notes.map(label => ({ label: fillCatalogText(label, c.abilId, undefined, xmls), source: c.abilId })) : ab.notes,
    };
  };
  const core = cfg.core && coreUnit ? await coreAbility(cfg.core, coreUnit) : null;

  const fixedIds = new Set([...structures.flatMap(c => c.variants.flatMap(v => v.abilities.map(ab => ab.nameId))), ...(core ? [core.nameId] : [])]);
  const summonTable = abilityCards(summons, fixedIds);
  const campTable = abilityCards(await buildCampCards(camps), new Set([...fixedIds, ...summonTable.cards.map(c => c.nameId)]));

  const unitCodeBlocks: BattlegroundCodeBlock[] = [];
  for (const a of (cfg.structures ?? []).flatMap(c => c.variants.flatMap(v => v.affixes ?? []))) {
    const block = await specCodeBlock(a.name ?? a.behaviorId, a.codeBlockSpec);
    if (block) unitCodeBlocks.push(block);
  }

  const mechanics: BattlegroundMechanic[] = [];
  for (const ms of cfg.mechanics) {
    const codeBlock = await specCodeBlock(ms.title, ms.codeBlockSpec);
    mechanics.push({
      title: ms.title,
      id: `mechanic-${slugify(ms.title)}`,
      intro: ms.intro,
      rows: [...ms.rows, ...(ms.channel ? channelRows(ms.channel, ms.channelScript) : [])].map(([label, value]) => ({ label, value: fillCatalogText(value, ms.title) })),
      codeBlock,
    });
  }

  const seen = new Set<string>();
  const uniqueXmlFiles = xmlFiles.filter(f => {
    if (seen.has(f.path)) return false;
    seen.add(f.path);
    return true;
  });

  const objectives: BattlegroundObjective[] = cfg.objectives.map(o => ({
    title: o.title,
    description: o.description,
    image: `images/battlegrounds/objectives/${o.image}`,
  }));

  return {
    slug: cfg.slug,
    name: cfg.name,
    franchise: cfg.franchise,
    description: cfg.description,
    objectives,
    loop: cfg.loop,
    mechanics,
    timers,
    codeBlocks,
    unitCodeBlocks,
    summons: summonTable.summons,
    effects,
    structures,
    core,
    coreLede: cfg.coreLede ? fillCatalogText(cfg.coreLede, "coreLede") : null,
    timeNote: cfg.timeNote ?? null,
    camps: campTable.summons,
    summonAbilities: summonTable.cards,
    campAbilities: campTable.cards,
    abilityXml: abilityXml([...summonTable.cards, ...campTable.cards, ...structures.flatMap(c => c.variants.flatMap(v => v.abilities)), ...(core ? [core] : [])]),
    xmlFiles: uniqueXmlFiles,
  };
}

const EFFECT_CATALOGS = ["effectdata.xml", "weapondata.xml", "abildata.xml", "behaviordata.xml", "unitdata.xml"];

async function loadSources(relPaths: string[]): Promise<CatalogSource[]> {
  const loaded = await Promise.all(relPaths.map(async relPath => ({ relPath, xml: await readFileSafe(path.join(GAMEDATA_DIR, relPath)) })));
  return loaded.filter((s): s is CatalogSource => Boolean(s.xml));
}

const gamedataLink = (relPath: string, anchor: string): string | null =>
  shouldIncludeGamedataPath(`mods/${relPath}`) ? `${sanitizeGamedataUrl(`mods/${relPath}`)}/#${anchor}` : null;

async function buildEffectCards(configs: EffectCardConfig[], modPaths: string[], consts: Map<string, ConstEntry>): Promise<BattlegroundEffectCard[]> {
  if (!configs.length) return [];
  const sources = await loadSources([
    ...configs.flatMap(c => c.xmlRelPath ?? []),
    ...[...new Set([...modPaths, ...configs.flatMap(c => c.modPaths ?? [])])].flatMap(m => EFFECT_CATALOGS.map(f => `heroesmapmods/battlegroundmapmods/${m}/base.stormdata/gamedata/${f}`)),
    ...EFFECT_CATALOGS.map(f => `heroesdata.stormmod/base.stormdata/gamedata/${f}`),
  ]);
  return configs.map(c => {
    const { damage, damagePercent, radius, period: derivedPeriod, anchorId, source } = extractEffectStats(sources, c.startId);
    if (!source) console.warn(`  WARNING: effect start not found: ${c.startId}`);
    else if (damage === null && damagePercent === null && !c.noDamage) console.warn(`  WARNING: no damage below ${c.startId}`);
    const field = (f: { id: string; field: string; attr?: string; tag?: string }) => {
      const v = catalogNumber(sources, f.id, f.field, f.attr, f.tag);
      if (v === null) console.warn(`  WARNING: ${f.field} not found on ${f.id}`);
      return v;
    };
    const period = c.period ? field(c.period) : derivedPeriod;
    const xmlRows = (c.xmlRows ?? []).flatMap(r => { const value = field(r); return value === null ? [] : [{ label: r.label, value: r.scale ? +(value * r.scale).toFixed(4) : value, ...(r.note ? { note: r.note } : {}) }]; });
    const galaxyRows: BattlegroundEffectRow[] = (c.rows ?? []).flatMap(r => {
      const entry = consts.get(r.galaxyConst);
      if (!entry) { console.warn(`  WARNING: constant not found: ${r.galaxyConst}`); return []; }
      return [{ label: r.label, value: entry.value, galaxyConst: r.galaxyConst, ...(r.note ? { note: r.note } : {}) }];
    });
    return {
      label: c.label,
      id: c.startId,
      damage,
      damagePercent,
      radius,
      period,
      rows: [...galaxyRows, ...xmlRows],
      xmlPath: source ? gamedataLink(source.relPath, anchorId) : null,
      codePath: c.code ? gamedataLink(c.code.galaxyFile, c.code.fn) : null,
    };
  });
}

const PLATE_SCALE = 8;
const OBJECTIVE_LINKS: Record<string, RegExp> = { core: /core/i, statue: /dragon knight/i };
const SPAWN_LINKS: Record<string, RegExp> = {
  tribute: /tribute spawn/i,
  seed: /seed spawn/i,
  chest: /chest spawn/i,
  warhead: /warhead waves/i,
  "mine entrance": /skull collection/i,
  golem: /grave golem \(lane\)/i,
  "capture point": /capture point/i,
};

interface BattlegroundObjects {
  camps: Camp[];
  objectives: Array<{ kind: string; x: number; y: number }>;
  spawns: Array<{ kind: string; x: number; y: number }>;
  watchtowers: Array<{ x: number; y: number }>;
}

const WATCHTOWER_HEADERS = ["heroeslib_h.galaxy", "gamelib_h.galaxy"];

async function watchtowerMechanic(): Promise<BattlegroundMechanic> {
  const consts = new Map<string, ConstEntry>();
  for (const name of WATCHTOWER_HEADERS) {
    const file = path.join(GAMEDATA_DIR, "heroesdata.stormmod/base.stormdata/triggerlibs", name);
    extractGalaxyConstsTracked(await readFileSafe(file) ?? "", file, name, consts);
  }
  const v = (name: string) => {
    const entry = consts.get(name);
    if (!entry) throw new Error(`constant not found: ${name}`);
    return entry.value;
  };
  const start = v("libGame_gv_TimeToStartDecay_C");
  const decay = v("libGame_gv_TimeToDecay_C2");
  return {
    title: "Watchtowers",
    id: "mechanic-watchtowers",
    intro: "Stand on a Watchtower to capture it.",
    rows: [
      { label: "Capture", value: `${v("libCore_gv_data_WatchTower_CaptureTime_C")}s within radius ${v("libCore_gv_data_WatchTower_CaptureRadius_C")}` },
      { label: "Turns neutral", value: `${start + decay}s after capture` },
    ],
  };
}

function buildPlate(data: BattlegroundData, objects: BattlegroundObjects, size: { mapWidth: number; mapHeight: number }): BattlegroundPlate {
  const crop = plateCrop(data.slug, size.mapWidth, size.mapHeight);
  const cropW = crop.right - crop.left;
  const cropH = crop.top - crop.bottom;
  const at = (x: number, y: number) => {
    if (x < crop.left || x > crop.right || y < crop.bottom || y > crop.top) console.warn(`  WARNING: ${data.slug} marker at ${x},${y} outside plate crop`);
    return {
      left: +((x - crop.left) / cropW * 100).toFixed(2),
      top: +((crop.top - y) / cropH * 100).toFixed(2),
    };
  };
  const mechanicHref = (kind: string) => {
    const match = OBJECTIVE_LINKS[kind] ?? new RegExp(kind, "i");
    const target = data.mechanics.find(m => match.test(m.title)) ?? data.summons.find(s => s.id && match.test(s.label));
    return target ? `#${target.id}` : undefined;
  };
  const objectiveHref = (kind: string) =>
    kind === "core"
      ? "#core"
      : mechanicHref(kind) ?? (data.mechanics[0] && `#${data.mechanics[0].id}`);
  const camps = objects.camps.map(c => {
    const id = `camp-${c.defender.toLowerCase()}`;
    const card = data.camps.find(card => card.id === id);
    return { label: card?.label ?? c.defender, ...at(c.beacon.x, c.beacon.y), ...(card ? { href: `#${id}` } : {}) };
  });
  const objectives = objects.objectives.map(o => {
    const href = objectiveHref(o.kind);
    return { label: o.kind[0]!.toUpperCase() + o.kind.slice(1), ...at(o.x, o.y), ...(href ? { href } : {}) };
  });
  const spawns = objects.spawns.map(s => {
    const m = data.mechanics.find(m => SPAWN_LINKS[s.kind]?.test(m.title));
    if (!m) console.warn(`  WARNING: no mechanic for ${s.kind} spawns`);
    return { label: s.kind[0]!.toUpperCase() + s.kind.slice(1), ...at(s.x, s.y), spawn: true as const, ...(m ? { href: `#${m.id}` } : {}) };
  });
  const towers = objects.watchtowers.map(t => ({ label: "Watchtower", ...at(t.x, t.y), href: "#mechanic-watchtowers" }));
  return {
    src: `/images/battlegrounds/plates/${data.slug}.webp`,
    width: cropW * PLATE_SCALE,
    height: cropH * PLATE_SCALE,
    markers: separateMarkers(data.slug, [...spawns, ...objectives, ...towers], camps, cropH / cropW),
  };
}

/** Marker font size in percent of plate width; matches `.bg-plate__marker` in battlegrounds.css. */
const MARKER_FONT_PCT = 2.4;
const MARKER_GAP_EM = 0.25;

type PlateMarker = BattlegroundPlate["markers"][number];

const markerBox = (m: PlateMarker) => (m.spawn ? { w: 1, h: 1 } : { w: 0.66 * m.label.length + 1, h: 1.6 });

/** Camps move before anchored markers; em layout holds at any width since markers scale with the plate. */
function separateMarkers(slug: string, anchored: PlateMarker[], camps: PlateMarker[], aspect: number): PlateMarker[] {
  const emW = 100 / MARKER_FONT_PCT;
  const emH = emW * aspect;
  const markers = [...anchored, ...camps];
  const pts = markers.map((m, i) => ({ x: m.left / 100 * emW, y: m.top / 100 * emH, ...markerBox(m), fixed: i < anchored.length }));
  for (let pass = 0; pass < 50; pass++) {
    let moved = false;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i]!, b = pts[j]!;
        const ox = (a.w + b.w) / 2 + MARKER_GAP_EM - Math.abs(a.x - b.x);
        const oy = (a.h + b.h) / 2 + MARKER_GAP_EM - Math.abs(a.y - b.y);
        if (ox <= 0 || oy <= 0) continue;
        const [movers, share] = a.fixed === b.fixed ? [[a, b], 0.5] as const : [[a.fixed ? b : a], 1] as const;
        const axis = ox < oy ? "x" : "y";
        const push = (ox < oy ? ox : oy) * share;
        for (const p of movers) {
          const away = Math.sign(p[axis] - (p === a ? b : a)[axis]) || (p === a ? -1 : 1);
          p[axis] += away * push;
        }
        moved = true;
      }
    }
    if (!moved) break;
  }
  return markers.map((m, i) => {
    const p = pts[i]!;
    const left = +(p.x / emW * 100).toFixed(2);
    const top = +(p.y / emH * 100).toFixed(2);
    const box = markerBox(m);
    if (Math.abs(left - m.left) / 100 * emW > box.w || Math.abs(top - m.top) / 100 * emH > box.h) console.warn(`  WARNING: ${slug} ${m.label} marker moved more than its size`);
    return { ...m, left, top };
  });
}

function withUnitImages(data: BattlegroundData): BattlegroundData {
  const file = (id: string) => path.join(SITE_STATIC_IMAGES, "battlegrounds/units", data.slug, `${id}.webp`);
  const image = (id: string): [Buffer, BattlegroundUnitImage] | null => {
    if (!existsSync(file(id))) return null;
    const buf = readFileSync(file(id));
    return [buf, { src: `/images/battlegrounds/units/${data.slug}/${id}.webp`, ...webpSize(buf) }];
  };
  const card = (c: BattlegroundSummon): BattlegroundSummon => {
    const images = c.variants.map(v => image(v.seat ?? v.id));
    const [first] = images;
    if (first && images.every(i => i && i[0].equals(first[0]))) return { ...c, image: first[1] };
    return { ...c, variants: c.variants.map((v, i) => (images[i] ? { ...v, image: images[i]![1] } : v)) };
  };
  return {
    ...data,
    summons: data.summons.map(card),
    camps: data.camps.map(card),
    structures: data.structures.map(card),
  };
}

async function main() {
  const gsFile = await loadGamestrings<Gamestrings>();
  const mapPatches = await loadMapGamestringPatches();
  const abilityIndex = buildAbilityIndex(gsFile.items, mapPatches);
  const graphFiles = await loadGamedataXmlFiles();
  const weaponFiles = await loadWeaponCatalogFiles();
  const contextFor = (mods: string[]): DetailContext => {
    const own = ownFiles(mods);
    const graph = buildEffectGraph(graphFiles.filter(own), { layer: loadOrder(mods) });
    const catalogIndex = buildCatalogIndex(weaponFiles.filter(own));
    return { graph, reverseRefs: buildReverseRefs(graph), missileSpeed: id => readMissileSpeed(catalogIndex, id) };
  };

  await writeText(
    path.join(SITE_CONTENT_BATTLEGROUNDS, "_index.md"),
    frontmatter({
      title: "Battlegrounds",
      description: "Every Heroes of the Storm battleground, with map objectives and timers.",
      template: "battlegrounds/list.html",
      sort_by: "title",
    }),
  );

  const objects = JSON.parse(readFileSync(path.join(SITE_DATA, "battleground-objects.json"), "utf8")) as Record<string, BattlegroundObjects>;
  const mapSizes = new Map(
    Object.values(JSON.parse(readFileSync(path.join(SITE_STATIC_REPLAY, "maps.json"), "utf8")) as Array<{ slug: string; mapWidth: number; mapHeight: number }>)
      .map(m => [m.slug, m]),
  );

  const towerMechanic = await watchtowerMechanic();
  for (const cfg of BATTLEGROUNDS) {
    const processed = withUnitImages(await processMap(cfg, abilityIndex, objects[cfg.slug]?.camps ?? [], contextFor));
    const mapData = objects[cfg.slug]?.watchtowers.length ? { ...processed, mechanics: [...processed.mechanics, towerMechanic] } : processed;
    const size = mapSizes.get(cfg.slug);
    const data = existsSync(path.join(SITE_STATIC_IMAGES, "battlegrounds/plates", `${cfg.slug}.webp`)) && size && objects[cfg.slug] ? { ...mapData, plate: buildPlate(mapData, objects[cfg.slug]!, size) } : mapData;

    await writeJson(path.join(SITE_DATA_BATTLEGROUNDS, `${cfg.slug}.json`), data, 2);

    const loadingScreenSrc = LOADING_SCREENS[cfg.slug];
    const hasLoadingScreen = loadingScreenSrc
      ? await copyImageIfExists(
          path.join(HEROES_IMAGES_DIR, "loadingscreens", loadingScreenSrc),
          path.join(SITE_STATIC_IMAGES, "battlegrounds", `${cfg.slug}.png`),
        )
      : false;
    if (loadingScreenSrc && !hasLoadingScreen) {
      console.warn(`  WARNING: loading screen not found: ${loadingScreenSrc}`);
    }

    await writeText(
      path.join(SITE_CONTENT_BATTLEGROUNDS, `${cfg.slug}.md`),
      frontmatter(
        {
          title: cfg.name,
          slug: cfg.slug,
          template: "battlegrounds/single.html",
          description: `${cfg.name} battleground in Heroes of the Storm. ${cfg.description.replace(/\s+/g, " ")}`.trim(),
        },
        { battleground_slug: cfg.slug, franchise: cfg.franchise, loading_screen: hasLoadingScreen },
      ),
    );
  }

  console.log(`gen-battlegrounds: wrote ${BATTLEGROUNDS.length} battlegrounds`);
}

runScript(import.meta.url, main);
