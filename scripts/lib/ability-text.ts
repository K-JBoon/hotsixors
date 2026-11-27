// Ability names and descriptions for battleground-spawned units.

import type { AmountBracket, Gamestrings, UnitAbilityText } from "../types.ts";
import type { MapGamestringPatch } from "./heroes-data.ts";
import { applyJsonPatch } from "./json-patch.ts";
import { escapeHtml, renderGameStringMarkup, stripMarkup } from "./gamestrings.ts";
import { esc } from "./catalog-xml.ts";

type AbilityText = { name: Record<string, string>; fullText: Record<string, string> };

function indexAbilityText(out: Map<string, { name: string; full: string }>, sections: AbilityText[]): void {
  for (const section of sections) {
    for (const k of Object.keys(section.name)) {
      const buttonId = k.split("|")[1];
      if (!buttonId) continue;
      if (out.has(buttonId)) continue;
      out.set(buttonId, {
        name: section.name[k] ?? buttonId,
        full: section.fullText[k] ?? "",
      });
    }
  }
}

const OVERLAY_PATHS = /^\/items\/(ability|talent)\/(name|fullText)\//;

function abilityTextDoc(gs: Gamestrings): { items: { ability: AbilityText; talent: AbilityText } } {
  return structuredClone({
    items: {
      ability: { name: gs.ability.name, fullText: gs.ability.fullText },
      talent: { name: gs.talent.name, fullText: gs.talent.fullText },
    },
  });
}

// Build a lookup table from buttonId -> ability metadata.
export function buildAbilityIndex(gs: Gamestrings, mapPatches: MapGamestringPatch[]): Map<string, { name: string; full: string }> {
  const out = new Map<string, { name: string; full: string }>();
  indexAbilityText(out, [gs.ability, gs.talent]);

  for (const { map, patch } of mapPatches) {
    const doc = abilityTextDoc(gs);
    try {
      applyJsonPatch(doc, patch.filter((op) => OVERLAY_PATHS.test(op.path)));
    } catch (e) {
      console.warn(`gen-battlegrounds: skipping gamestring overlay for ${map}: ${(e as Error).message}`);
      continue;
    }
    indexAbilityText(out, [doc.items.ability, doc.items.talent]);
  }

  return out;
}

/** Game text with markup, or null when it shows nothing. */
export const gameText = (text: string | undefined): string | null => text && stripMarkup(text) ? text : null;

const SLOT_ORDER = ["Ability1", "Ability2", "Ability3", "Heroic", "Heroic1", "Heroic2", "Trait", "Mount"];
const SLOT_LABEL: Record<string, string> = {
  Ability1: "Q",
  Ability2: "W",
  Ability3: "E",
  Heroic: "R",
  Heroic1: "R",
  Heroic2: "R",
  Trait: "D",
  Mount: "Z",
};

export function extractAbilities(
  blocks: string[],
  abilityIndex: Map<string, { name: string; full: string }>,
  visible: (face: string) => boolean = () => true,
): UnitAbilityText[] {
  const seen = new Set<string>();
  const collected: { face: string; slot: string }[] = [];
  for (const block of blocks) {
    for (const m of block.matchAll(/<LayoutButtons\b[^>]*?Face="([^"]+)"[^>]*?Slot="([^"]+)"/g)) {
      const face = m[1];
      const slot = m[2];
      if (!SLOT_ORDER.includes(slot)) continue;
      if (seen.has(face)) continue;
      seen.add(face);
      if (!visible(face)) continue;
      collected.push({ face, slot });
    }
  }
  collected.sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
  const out: UnitAbilityText[] = [];
  for (const { face, slot } of collected) {
    const entry = abilityIndex.get(face);
    if (!entry) continue;
    out.push({
      id: face,
      name: entry.name,
      fullDesc: gameText(entry.full),
      slot: SLOT_LABEL[slot] ?? null,
    });
  }
  return out;
}

/** Ability id behind each layout button face. */
export function faceAbils(blocks: string[]): Map<string, string> {
  const pairs = blocks.flatMap(b => [...b.matchAll(/<LayoutButtons\b[^>]*>/g)].map(m => [
    m[0].match(/\bFace="([^"]+)"/)?.[1],
    m[0].match(/\bAbilCmd="([^",]+)/)?.[1],
  ]));
  return new Map(pairs.filter((p): p is [string, string] => Boolean(p[0] && p[1])).reverse());
}

const D_REF = /<d\s+ref="([^"]+)"[^>]*\/>/g;
const DAMAGE = /\uE000([^\uE001\uE002]*)(?:\uE002([^\uE001]*))?\uE001/g;
const MARKUP = /(<+\/?[a-z][^<>]*>|~~[0-9.]+~~)/i;

/** Wraps a damage number so `descHtml` can scale it. `effect` names its source effect. */
export const markDamage = (value: string, effect?: string): string => `\uE000${value}${effect ? `\uE002${effect}` : ""}\uE001`;

type PlainEdit = { start: number; end: number; value: string };

/** `stripMarkup` view of game text, and a splice that edits plain ranges in place; null when a range crosses markup. */
function plainView(text: string): { plain: string; edit: (edits: PlainEdit[]) => string | null } {
  const parts = text.split(MARKUP);
  const plains = parts.map((p, i) => i % 2 ? stripMarkup(p) : p);
  const starts = plains.reduce<number[]>((acc, p, i) => [...acc, acc[i] + p.length], [0]);
  const owner = (e: PlainEdit) => parts.findIndex((_, i) => i % 2 === 0 && starts[i] <= e.start && e.end <= starts[i + 1]);
  const edit = (edits: PlainEdit[]) => {
    const owners = edits.map(owner);
    return owners.includes(-1) ? null : parts.map((p, i) => edits
      .filter((_, k) => owners[k] === i)
      .sort((a, b) => b.start - a.start)
      .reduce((s, e) => s.slice(0, e.start - starts[i]) + e.value + s.slice(e.end - starts[i]), p)).join("");
  };
  return { plain: plains.join(""), edit };
}

/**
 * HDP renders a `<d ref>` to an undefined catalog entry as 0. Replaces each
 * such 0 in `text` with `value(ref)`, locating it through the raw tooltip,
 * and wraps the values of refs that `scales` names an effect for in `markDamage`.
 * Keeps the game markup of `text` unless a value crosses it.
 */
export function fillRefs(raw: string, text: string, value: (ref: string) => string | null, scales: (ref: string) => string | null = () => null): string {
  const refs = [...raw.matchAll(D_REF)].map(m => m[1]);
  const values = refs.map(value);
  const marks = refs.map(scales);
  if (values.every(v => v === null) && marks.every(m => m === null)) return text;
  const literals = raw.split(/<d\s+ref="[^"]+"[^>]*\/>/).map(stripMarkup);
  const { plain, edit } = plainView(text);
  const m = plain.match(new RegExp(`^${literals.map(esc).join("(.*?)")}$`, "sd"));
  if (!m?.indices) {
    console.warn(`  WARNING: tooltip does not match text: ${plain}`);
    return text;
  }
  const filled = (i: number) => {
    const v = m[i] === "0" ? values[i - 1] ?? m[i] : m[i];
    const effect = marks[i - 1];
    return effect && /^\d+(\.\d+)?$/.test(v) && parseFloat(v) > 0 ? markDamage(v, effect) : v;
  };
  const edits = refs
    .map((_, k) => ({ start: m.indices![k + 1][0], end: m.indices![k + 1][1], value: filled(k + 1) }))
    .filter((e, k) => e.value !== m[k + 1]);
  return edit(edits) ?? literals.reduce((out, lit, i) => out + (i ? filled(i) : "") + lit, "");
}

/** Game text as HTML. Marked damage numbers become slider targets when `brackets` returns any. */
export function descHtml(text: string, brackets: (base: number, effect?: string) => AmountBracket[]): string {
  return renderGameStringMarkup(text).replace(DAMAGE, (_, value: string, effect?: string) => {
    const b = brackets(parseFloat(value), effect);
    return b.length
      ? `<span data-base="${escapeHtml(value)}" data-brackets="${escapeHtml(JSON.stringify(b))}">${escapeHtml(value)}</span>`
      : escapeHtml(value);
  });
}
