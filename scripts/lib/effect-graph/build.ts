// Parses raw gamedata XML into a directed graph of element ids and refs.

import { SaxesParser } from "saxes";
import type { EffectGraph, Element, GraphNode } from "./types.ts";

// Forward-ref fields.
export const REF_FIELDS = [
  "Effect",
  "EffectArray",
  "PrepEffect",
  "FinalEffect",
  "InitialEffect",
  "ExpireEffect",
  "PeriodicEffect",
  "PeriodicEffectArray",
  "ImpactEffect",
  "LaunchEffect",
  "CursorEffect",
  "ApplyEffect",
  "RemoveEffect",
  "DefaultEffect",
  "CaseEffect",
  "CaseDefault",
  "ContinuousEffect",
  "CancelEffect",
  "TargetingEnterEffect",
  "AreaEffect",
  "DamageEffect",
  "LeechValidator",
  "SearchEffect",
  "TimeoutEffect",
  "ResponseEffect",
  "Handled",
  "FilteredEffect",
  "AffectedTarget",
  "FinalEffectArray",
  "SpawnEffect",
  "FinishEffect",
  "Behavior",
  "BehaviorArray",
  "AddBehavior",
  "AbilCmd",
  "ValidatorArray",
  "DisableValidatorArray",
  "CombineArray",
  "Abil",
  "AbilArray",
  "Tech",
  "Entry",
];
const REF_FIELDS_SET = new Set(REF_FIELDS);

// Backref tags point at earlier effects and do not add forward edges.
export const BACKREF_TAG_RE = /^(?:Which[A-Z]\w*|Target|ImpactLocation|LaunchLocation)$/;

function isGameplayCatalogTag(tag: string): boolean {
  return /^(?:CEffect|CAbil|CBehavior|CTalent|CValidator|CWeapon|CUnit|CTargetSort)/.test(tag);
}

function gameplayTagRank(tag: string): number {
  if (tag.startsWith("CBehavior")) return 3;
  if (tag.startsWith("CAbil")) return 2;
  if (isGameplayCatalogTag(tag)) return 1;
  return 0;
}

export function normalizeRefValue(field: string, value: string): string {
  return field === "Abil" || field === "AbilCmd"
    ? value.replace(/^Abil\//, "").split(",")[0]
    : value;
}

// Collect refs from a C-element's attrs plus descendants.
function collectRefsFromTree(
  rootAttrs: Record<string, string>,
  rootElements: Element[],
): Record<string, string[]> {
  const refs: Record<string, Set<string>> = {};
  const add = (field: string, value: string): void => {
    (refs[field] ??= new Set<string>()).add(normalizeRefValue(field, value));
  };

  const visitAttrs = (attrs: Record<string, string>): void => {
    for (const [k, v] of Object.entries(attrs)) {
      if (REF_FIELDS_SET.has(k)) add(k, v);
    }
  };

  const visitElement = (el: Element): void => {
    if (!BACKREF_TAG_RE.test(el.tag)) {
      visitAttrs(el.attrs);
      // <RefField value="X" /> or <RefField Link="X" />
      if (REF_FIELDS_SET.has(el.tag)) {
        const v = el.attrs["value"] ?? el.attrs["Link"];
        if (v !== undefined) add(el.tag, v);
      }
    }
    for (const child of el.children) visitElement(child);
  };

  visitAttrs(rootAttrs);
  for (const el of rootElements) visitElement(el);

  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(refs)) out[k] = [...v];
  return out;
}

interface Frame {
  tag: string;
  attrs: Record<string, string>;
  children: Element[];
  isCElement: boolean;
}

function isCElementTag(tag: string, attrs: Record<string, string>): boolean {
  // ^C[A-Z]… excludes the <Catalog> wrapper and non-C tags.
  return /^C[A-Z]/.test(tag) && attrs["id"] !== undefined;
}

function mergeRefs(a: Record<string, string[]>, b: Record<string, string[]>): Record<string, string[]> {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = [...new Set([...(out[k] ?? []), ...v])];
  return out;
}

function mergeNode(nodes: Map<string, GraphNode>, fresh: GraphNode): void {
  const existing = nodes.get(fresh.id);
  if (!existing) {
    nodes.set(fresh.id, fresh);
    return;
  }
  // Gameplay nodes win when the same id appears in multiple catalogs.
  if (isGameplayCatalogTag(fresh.tag) && !isGameplayCatalogTag(existing.tag)) {
    nodes.set(fresh.id, fresh);
    return;
  }
  if (!isGameplayCatalogTag(fresh.tag) && isGameplayCatalogTag(existing.tag)) return;
  // Same id declared across files; merge refs and elements.
  const tags = new Set([...(existing.mergedTags ?? []), existing.tag, fresh.tag]);
  if (!existing.abilRefs && existing.tag.startsWith("CAbil")) existing.abilRefs = structuredClone(existing.refs);
  if (fresh.tag.startsWith("CAbil")) existing.abilRefs = mergeRefs(existing.abilRefs ?? {}, fresh.refs);
  for (const [k, v] of Object.entries(fresh.refs)) {
    existing.refs[k] = [...new Set([...(existing.refs[k] ?? []), ...v])];
  }
  // Higher-ranked gameplay tags keep their parent chain.
  if (gameplayTagRank(fresh.tag) > gameplayTagRank(existing.tag)) {
    existing.tag = fresh.tag;
    if (fresh.parentAttr) existing.parentAttr = fresh.parentAttr;
  } else if (!existing.parentAttr && fresh.parentAttr) {
    existing.parentAttr = fresh.parentAttr;
  }
  tags.delete(existing.tag);
  if (tags.size > 0) existing.mergedTags = [...tags];
  if (fresh.elements.length) existing.elements.push(...fresh.elements);
}

type Emit = (node: GraphNode, attrs: Record<string, string>) => void;

function parseFile(
  content: string,
  consts: Map<string, string>,
  emit: Emit,
): void {
  const parser = new SaxesParser({ fragment: true });
  const stack: Frame[] = [];

  parser.on("opentag", (tag) => {
    const attrs = { ...(tag.attributes as Record<string, string>) };
    const isCElement = isCElementTag(tag.name, attrs);

    // <const id="X" value="Y"/> declarations.
    if (tag.name === "const" && attrs["id"] && attrs["value"]) {
      consts.set(attrs["id"], attrs["value"]);
    }

    stack.push({
      tag: tag.name,
      attrs,
      children: [],
      isCElement,
    });
  });

  parser.on("closetag", () => {
    const frame = stack.pop();
    if (!frame) return;

    const el: Element = { tag: frame.tag, attrs: frame.attrs, children: frame.children };
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(el);

    if (frame.isCElement) {
      const id = frame.attrs["id"];
      const refs = collectRefsFromTree(frame.attrs, frame.children);
      emit({
        id,
        tag: frame.tag,
        parentAttr: frame.attrs["parent"] ?? null,
        refs,
        elements: frame.children,
      }, frame.attrs);
    }
  });

  parser.on("error", () => {
  });

  try {
    parser.write(content).close();
  } catch {
  }
}

const fieldKey = (el: Element): string => el.attrs["index"] === undefined ? el.tag : `${el.tag}[${el.attrs["index"]}]`;

const unindexed = (els: Element[], tag: string): Element[] =>
  els.filter(el => el.tag === tag && el.attrs["index"] === undefined);

const canonical = (el: Element): string =>
  JSON.stringify([el.tag, Object.entries(el.attrs).sort(([a], [b]) => a.localeCompare(b)), el.children.map(canonical)]);

// Later mod's fields replace earlier ones: scalars by tag, array entries by index,
// structs recursively. Unindexed array entries append, unless the k-th entry copies the earlier k-th.
function overrideElements(base: Element[], over: Element[]): Element[] {
  const appends = (el: Element): boolean =>
    el.attrs["index"] === undefined &&
    (el.tag.endsWith("Array") || unindexed(base, el.tag).length > 1 || unindexed(over, el.tag).length > 1);
  const copies = (el: Element, i: number): boolean => {
    const k = unindexed(over.slice(0, i), el.tag).length;
    const prior = unindexed(base, el.tag)[k];
    return prior !== undefined && canonical(prior) === canonical(el);
  };
  return over.reduce<Element[]>((out, el, i) => {
    if (appends(el)) return copies(el, i) ? out : [...out, el];
    const key = fieldKey(el);
    const at = out.map(fieldKey).lastIndexOf(key);
    if (at < 0) return [...out, el];
    const prev = out[at]!;
    const merged = { tag: el.tag, attrs: { ...prev.attrs, ...el.attrs }, children: overrideElements(prev.children, el.children) };
    return out.map((o, j) => (j === at ? merged : o));
  }, base);
}

interface LayeredRecord {
  node: GraphNode;
  attrs: Record<string, string>;
  layer: number;
}

function layeredRecords(
  files: { path: string; content: string }[],
  layer: (path: string) => number,
  consts: Map<string, string>,
): GraphNode[] {
  const records = new Map<string, LayeredRecord>();
  const ordered = files.map((file, i) => ({ file, i, layer: layer(file.path) })).sort((a, b) => a.layer - b.layer || a.i - b.i);
  for (const { file, layer: l } of ordered) {
    parseFile(file.content, consts, (node, attrs) => {
      const key = `${node.id}\u0000${node.tag}`;
      const prior = records.get(key);
      if (!prior) {
        records.set(key, { node, attrs, layer: l });
        return;
      }
      if (prior.layer === l) {
        prior.node.refs = mergeRefs(prior.node.refs, node.refs);
        prior.node.parentAttr ??= node.parentAttr;
        prior.node.elements.push(...node.elements);
        return;
      }
      const merged = { ...prior.attrs, ...attrs };
      const elements = overrideElements(prior.node.elements, node.elements);
      records.set(key, {
        node: { ...prior.node, parentAttr: node.parentAttr ?? prior.node.parentAttr, refs: collectRefsFromTree(merged, elements), elements },
        attrs: merged,
        layer: l,
      });
    });
  }
  return [...records.values()].map(r => r.node);
}

export interface BuildOptions {
  // Mod load order per file; a higher layer overrides same-id records.
  layer?: (path: string) => number;
}

export function buildEffectGraph(
  files: { path: string; content: string }[],
  { layer }: BuildOptions = {},
): EffectGraph {
  const nodes = new Map<string, GraphNode>();
  const consts = new Map<string, string>();
  if (layer) for (const node of layeredRecords(files, layer, consts)) mergeNode(nodes, node);
  else for (const { content } of files) parseFile(content, consts, node => mergeNode(nodes, node));
  return { nodes, consts };
}
