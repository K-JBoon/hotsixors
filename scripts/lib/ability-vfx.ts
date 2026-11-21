// Actor models the game creates for an ability, found from the effects its cast reaches.

import { readFile } from "node:fs/promises";
import * as path from "node:path";
import type { EffectGraph } from "./effect-graph/index.ts";
import { walk } from "./ability-geometry.ts";
import { chain, fieldNode, type CatalogIndex, type CatalogNode } from "./weapon-timing.ts";
import { resolveNumber } from "./catalog-consts.ts";
import { DATA_ROOT } from "./paths.ts";
import { walkFiles } from "./fs.ts";
import type { GamedataFile } from "./gamedata-paths.ts";

export type VfxEvent = "cast" | "missile" | "effect" | "behavior";

export interface AbilityVfx {
  actor: string;
  model: string;      // CModel id
  file: string;       // .m3 path inside the game archive
  event: VfxEvent;
  trigger: string;    // the record whose event creates the actor
  at: "caster" | "target" | null;
  site: string[] | null;   // attach point keywords on the host, e.g. Weapon Left
  siteFallback: string[] | null; // keywords tried when the host has no `site` point
  hosted: string[] | null; // keywords of the model's own attach point that rides the missile
  loop: boolean;           // runs its Stand until the behavior ends
}

// Caster clips as anim props, played in order; a bracket holds its last clip.
export interface CastAnim {
  clips: string[][];
  bracket: boolean;
}

const VFX_ROOTS = [
  "mods/core.stormmod/base.stormdata/gamedata",
  "mods/heroesdata.stormmod/base.stormdata/gamedata",
  "mods/heromods",
  "mods/heroesmapmods/battlegroundmapmods",
];
// Hero folders hold every skin; `<hero>skindata/<hero>basedata/` is the base one.
const SKIN_RE = /skindata\//i;
const BASE_SKIN_RE = /\/(\w+)skindata\/\1basedata\//i;
const SKIP_RE = /sound|lootbox|mounts|banner|spray|voice|announcer|portrait|emoticon|var\d+data\.xml$/i;

export async function loadVfxCatalogFiles(): Promise<GamedataFile[]> {
  const out: GamedataFile[] = [];
  for (const root of VFX_ROOTS) {
    for await (const file of walkFiles(path.join(DATA_ROOT, root))) {
      const rel = path.relative(DATA_ROOT, file.abs);
      if (!rel.endsWith(".xml") || SKIP_RE.test(rel)) continue;
      if (SKIN_RE.test(rel) && !BASE_SKIN_RE.test(rel)) continue;
      if (rel.startsWith("mods/core.stormmod") && !/(actor|model|attachmethod)data\.xml$/.test(rel)) continue;
      out.push({ path: rel, content: await readFile(file.abs, "utf-8") });
    }
  }
  return out;
}

interface ActorOn {
  actor: string;
  kind: string;       // Effect, Abil, Behavior
  id: string;
  at: "caster" | "target" | null;
}

export interface VfxIndex {
  index: CatalogIndex;
  byTrigger: Map<string, ActorOn[]>; // "Effect:<id>" -> actors created by it
  creates: Map<string, string[]>;    // actor -> actors it creates
  missiles: Map<string, string[]>;   // missile unit -> CActorMissile ids
}

const EVENT_RE = /^(Effect|Abil|Behavior)\.([^.;\s]+)/;

export function buildVfxIndex(index: CatalogIndex): VfxIndex {
  const byTrigger = new Map<string, ActorOn[]>();
  const creates = new Map<string, string[]>();
  const missiles = new Map<string, string[]>();
  const push = <T>(map: Map<string, T[]>, key: string, value: T) => map.set(key, [...(map.get(key) ?? []), value]);
  for (const [key, nodes] of index.entries) {
    if (!key.startsWith("CActor:")) continue;
    const actor = key.slice("CActor:".length);
    for (const node of nodes) {
      if (node.tag === "CActorMissile") push(missiles, node.attrs.unitName ?? actor, actor);
      for (const on of node.children) {
        if (on.tag !== "On") continue;
        const send = on.attrs.Send ?? "";
        const created = /^Create\s+(\S+)/.exec(send)?.[1];
        if (created) push(creates, actor, created);
        if (send !== "Create") continue;
        const terms = on.attrs.Terms ?? "";
        const event = EVENT_RE.exec(terms);
        if (!event) continue;
        const at = /At Target/.test(terms) ? "target" : /At Caster/.test(terms) ? "caster" : null;
        push(byTrigger, `${event[1]}:${event[2]}`, { actor, kind: event[1], id: event[2], at });
      }
    }
  }
  return { index, byTrigger, creates, missiles };
}

export function unitAbilities(index: CatalogIndex, unit: string): string[] {
  const links = [...chain(index, "CUnit", unit)].flatMap((n) => n.children.filter((c) => c.tag === "AbilArray").map((c) => c.attrs.Link));
  return [...new Set(links.filter(Boolean))];
}

const isGuide = (index: CatalogIndex, actor: string) =>
  /Guide|Cursor/.test(actor) ||
  [...chain(index, "CActor", actor)].some((n: CatalogNode) => n.attrs.abil || /^Storm(Guide|Range)/.test(n.attrs.parent ?? ""));

// An actor without a Model field shows the CModel that shares its id.
export function modelFile(index: CatalogIndex, actor: string): { model: string; file: string } | null {
  const unitName = [...chain(index, "CActor", actor)].find((n) => n.attrs.unitName)?.attrs.unitName ?? actor;
  const model = (fieldNode(index, "CActor", actor, "Model")?.attrs.value ?? actor)
    .replaceAll("##id##", actor)
    .replaceAll("##unitName##", unitName);
  if (/\.m3$/i.test(model)) return { model, file: model };
  const file = fieldNode(index, "CModel", model, "Model")?.attrs.value;
  if (!file || /invisible|_cursor|splat_cursor/i.test(file)) return null;
  return { model, file };
}

// Attach methods name keyword filters or are keywords themselves, e.g. Center.
function methodKeywords(index: CatalogIndex, methods: string): string[] {
  return methods.split(/\s+/).filter(Boolean).flatMap((method) => {
    const keys = [...chain(index, "CAttachMethod", method)].flatMap((n) => n.children.filter((c) => c.tag === "Keys"));
    return keys.length ? keys.flatMap((k) => (k.attrs.Keyword ? [k.attrs.Keyword] : [])) : [method];
  });
}

// An attach op names the host's point; a delta op, like Blaze's SOpOffsetLaunch,
// moves the actor from the host's origin to one, with a fallback.
function hostSite(index: CatalogIndex, actor: string): { site: string[] | null; siteFallback: string[] | null } {
  const ops = fieldNode(index, "CActor", actor, "HostSiteOps")?.attrs.Ops ?? "";
  for (const op of ops.split(/\s+/).filter(Boolean)) {
    const methods = fieldNode(index, "CActor", op, "AttachQuery")?.attrs.Methods;
    if (methods) return { site: methodKeywords(index, methods), siteFallback: null };
    const target = fieldNode(index, "CActor", op, "Deltas")?.children.find((c) => c.tag === "AttachQueryTarget");
    if (target?.attrs.Methods) {
      return {
        site: target.attrs.Methods.split(/\s+/).filter(Boolean),
        siteFallback: target.attrs.Fallback ? methodKeywords(index, target.attrs.Fallback) : null,
      };
    }
  }
  return { site: null, siteFallback: null };
}

function hostedSite(index: CatalogIndex, actor: string): string[] | null {
  const hosted = fieldNode(index, "CActor", actor, "HostedAttaches");
  const methods = hosted?.children.find((c) => c.tag === "AttachQuery")?.attrs.Methods;
  return methods ? methodKeywords(index, methods) : null;
}

const isContinuous = (index: CatalogIndex, actor: string) =>
  [...chain(index, "CActor", actor)].some((n) => /Continuous/.test(n.attrs.parent ?? ""));

// The unit a behavior lands on, from the effects of this cast that apply it.
function behaviorHost(index: CatalogIndex, reached: string[], behavior: string): "caster" | "target" {
  const caster = reached.some((id) =>
    fieldNode(index, "CEffect", id, "Behavior")?.attrs.value === behavior &&
    fieldNode(index, "CEffect", id, "WhichUnit")?.attrs.Value === "Caster");
  return caster ? "caster" : "target";
}

export function abilityVfx(graph: EffectGraph, vfx: VfxIndex, abilId: string): AbilityVfx[] {
  const { index } = vfx;
  const reached = reachedEffects(graph, abilId);
  const found = new Map<string, AbilityVfx>();
  const add = (actor: string, event: VfxEvent, trigger: string, at: AbilityVfx["at"], depth = 0) => {
    if (found.has(actor) || depth > 3 || isGuide(index, actor)) return;
    const model = modelFile(index, actor);
    if (model) {
      found.set(actor, {
        actor, ...model, event, trigger, at,
        ...hostSite(index, actor), hosted: hostedSite(index, actor), loop: isContinuous(index, actor),
      });
    }
    for (const next of vfx.creates.get(actor) ?? []) add(next, event, trigger, at, depth + 1);
  };
  for (const on of vfx.byTrigger.get(`Abil:${abilId}`) ?? []) add(on.actor, "cast", abilId, "caster");
  for (const id of reached) {
    for (const on of vfx.byTrigger.get(`Effect:${id}`) ?? []) add(on.actor, "effect", id, on.at);
    for (const on of vfx.byTrigger.get(`Behavior:${id}`) ?? []) add(on.actor, "behavior", id, behaviorHost(index, reached, id));
    const ammo = fieldNode(index, "CEffect", id, "AmmoUnit")?.attrs.value;
    for (const actor of (ammo && vfx.missiles.get(ammo)) || []) add(actor, "missile", id, null);
  }
  return [...found.values()];
}

const CAST_TERMS = ["SourceCastStart", "SourcePrecast", "SourceChannelStart"];

export const reachedEffects = (graph: EffectGraph, abilId: string): string[] =>
  walk(graph, abilId, null).filter((v) => v.gates.length === 0).map((v) => v.id);

const props = (raw: string) => raw.split(",").filter(Boolean);

// Clips an actor plays when effects of an ability start, in the order the cast
// reaches them, e.g. the Immortal's cleave wind-up then swing.
function effectAnims(nodes: CatalogNode[], effectAbils: Map<string, string[]>): Map<string, CastAnim> {
  const plays = new Map<string, Map<string, string[]>>();
  for (const on of nodes.flatMap((n) => n.children.filter((c) => c.tag === "On"))) {
    const effect = /^Effect\.([^.;\s]+)\.Start$/.exec(on.attrs.Terms ?? "")?.[1];
    const send = (on.attrs.Send ?? "").split(/\s+/);
    if (!effect || send[0] !== "AnimPlay" || send.length < 3) continue;
    for (const abil of effectAbils.get(effect) ?? []) {
      if (!plays.has(abil)) plays.set(abil, new Map());
      if (!plays.get(abil)!.has(effect)) plays.get(abil)!.set(effect, props(send[2]));
    }
  }
  return new Map([...plays].map(([abil, byEffect]) => {
    const order = [...effectAbils].filter(([, abils]) => abils.includes(abil)).map(([effect]) => effect);
    const clips = [...byEffect].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b)).map(([, clip]) => clip);
    return [abil, { clips, bracket: false }];
  }));
}

// Clips the casting unit's actor plays, by actor id then ability id. The cast
// start wins over the precast, and a bracket over a plain play. `effectAbils`
// maps effect ids to the abilities that reach them, for actors that animate on
// effect starts rather than on the ability; those rank last.
export function castAnims(index: CatalogIndex, effectAbils = new Map<string, string[]>()): Map<string, Map<string, CastAnim>> {
  const out = new Map<string, Map<string, CastAnim>>();
  for (const [key, nodes] of index.entries) {
    if (!key.startsWith("CActor:")) continue;
    const ranked = new Map<string, { rank: number; anim: CastAnim }>();
    for (const [abil, anim] of effectAnims(nodes, effectAbils)) ranked.set(abil, { rank: Infinity, anim });
    for (const on of nodes.flatMap((n) => n.children.filter((c) => c.tag === "On"))) {
      const term = /^Abil\.([^.;\s]+)\.(\w+)/.exec(on.attrs.Terms ?? "");
      const send = (on.attrs.Send ?? "").split(/\s+/);
      if (!term || !CAST_TERMS.includes(term[2])) continue;
      const anim: CastAnim | null =
        send[0] === "AnimBracketStart" && send.length >= 4 ? { clips: [props(send[2]), props(send[3])], bracket: true }
          : send[0] === "AnimPlay" && send.length >= 3 ? { clips: [props(send[2])], bracket: false }
            : null;
      if (!anim) continue;
      const rank = CAST_TERMS.indexOf(term[2]) * 2 + (anim.bracket ? 0 : 1);
      const held = ranked.get(term[1]);
      if (!held || rank < held.rank) ranked.set(term[1], { rank, anim });
    }
    if (ranked.size) out.set(key.slice("CActor:".length), new Map([...ranked].map(([abil, { anim }]) => [abil, anim])));
  }
  return out;
}

// The targeting guide the game draws for an ability: a quad of launch, centre
// and impact pieces, a splat circle or an arc, each piece a projected model.
export interface GuidePart {
  piece: "launch" | "center" | "impact" | "splat" | "arc";
  model: string;
  file: string;
  length: number | null; // launch and impact pieces, in game units along the quad
  scale: number;         // the CModel's own scale, e.g. an inner ring of a splat
}

export interface AbilityGuide {
  actor: string;
  kind: "quad" | "circle" | "arc";
  width: number | null;
  height: number | null;
  quad: number[] | null;    // left, bottom, right, top, in widths and heights
  offset: [number, number]; // model space, +x left and -y forward
  tint: [number, number, number];
  angle: number | null;     // arcs, degrees
  parts: GuidePart[];
}

const GUIDE_KINDS: Record<string, AbilityGuide["kind"]> = { CActorQuad: "quad", CActorSplat: "circle", CActorArc: "arc" };
const BASE_TINT: [number, number, number] = [225, 160, 25];

function guideNumber(index: CatalogIndex, actor: string, field: string): number | null {
  return resolveNumber(fieldNode(index, "CActor", actor, field)?.attrs.value ?? null, index.consts);
}

function guideTint(index: CatalogIndex, actor: string): [number, number, number] {
  for (const node of chain(index, "CActor", actor)) {
    for (const on of node.children) {
      const tint = on.tag === "On" && /^ActorCreation/.test(on.attrs.Terms ?? "") && /^SetTintColor (\d+),(\d+),(\d+)/.exec(on.attrs.Send ?? "");
      if (tint) return [Number(tint[1]), Number(tint[2]), Number(tint[3])];
    }
  }
  return BASE_TINT;
}

// The region a guide hangs off carries its side offset, e.g. Blaze's two streams.
function guideOffset(index: CatalogIndex, actor: string): [number, number] {
  const removed = new Set<string>();
  for (const node of chain(index, "CActor", actor)) {
    for (const on of node.children) {
      const created = /^Create (\S+)/.exec(on.attrs.Send ?? "")?.[1];
      if (!created || !/^ActorCreation/.test(on.attrs.Terms ?? "")) continue;
      if (on.tag === "Remove") removed.add(created);
      if (on.tag !== "On" || removed.has(created)) continue;
      if (!/^CActorRegion/.test(index.entries.get(`CActor:${created}`)?.[0]?.tag ?? "")) continue;
      const ops = (fieldNode(index, "CActor", created, "HostSiteOps")?.attrs.Ops ?? "").split(/\s+/).filter(Boolean);
      const offset: [number, number] = [0, 0];
      for (const op of ops) {
        const local = fieldNode(index, "CActor", op, "LocalOffset");
        if (!local) continue;
        offset[0] += resolveNumber(local.attrs.X ?? null, index.consts) ?? 0;
        offset[1] += resolveNumber(local.attrs.Y ?? null, index.consts) ?? 0;
      }
      return offset;
    }
  }
  return [0, 0];
}

export function guideActors(index: CatalogIndex): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [key, nodes] of index.entries) {
    if (!key.startsWith("CActor:")) continue;
    const node = nodes.find((n) => n.attrs.abil);
    if (!node || !GUIDE_KINDS[node.tag]) continue;
    out.set(node.attrs.abil, [...(out.get(node.attrs.abil) ?? []), key.slice("CActor:".length)]);
  }
  return out;
}

export function abilityGuides(index: CatalogIndex, actors: string[]): AbilityGuide[] {
  return actors.flatMap((actor) => {
    const kind = GUIDE_KINDS[index.entries.get(`CActor:${actor}`)?.[0]?.tag ?? ""];
    if (!kind) return [];
    const part = (piece: GuidePart["piece"], id: string, length: number | null = null): GuidePart[] => {
      const found = modelFile(index, id);
      if (!found) return [];
      const scale = resolveNumber(fieldNode(index, "CModel", found.model, "ScaleMax")?.attrs.X ?? null, index.consts) ?? 1;
      return [{ piece, ...found, length, scale }];
    };
    const pieceActor = (field: string) => fieldNode(index, "CActor", actor, field)?.attrs.value?.replaceAll("##id##", actor);
    const parts = kind === "quad"
      ? (["Launch", "Center", "Impact"] as const).flatMap((name) => {
        const id = pieceActor(`${name}Actor`);
        return id ? part(name.toLowerCase() as GuidePart["piece"], id, name === "Center" ? null : guideNumber(index, actor, `${name}Height`)) : [];
      })
      : part(kind === "arc" ? "arc" : "splat", actor);
    if (!parts.length) return [];
    const quad = fieldNode(index, "CActor", actor, "Quad")?.attrs.value?.split(",").map(Number) ?? null;
    return [{
      actor, kind, parts,
      width: guideNumber(index, actor, "Width"),
      height: guideNumber(index, actor, "Height"),
      quad: kind === "quad" ? (quad?.length === 4 ? quad : [-0.5, -0.5, 0.5, 0.5]) : null,
      offset: guideOffset(index, actor),
      tint: guideTint(index, actor),
      angle: kind === "arc" ? guideNumber(index, actor, "Angle") : null,
    }];
  });
}
