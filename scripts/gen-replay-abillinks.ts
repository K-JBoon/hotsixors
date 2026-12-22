// Rebuilds the ability catalog that a replay's SCmdEvent.m_abil.m_abilLink
// indexes into, from gamedata XML. Output: { "<abilLink>": "<AbilityId>" }.
//
// Reverse-engineered construction rules:
//
//  1. Mod order: core.stormmod, heroes.stormmod, heroesdata.stormmod, then each
//     <Path> in heroesdata's includes.xml, in listed order.
//  2. File order within a mod: implicit per-catalog files (gamedata/<Catalog>Data.xml
//     not listed in GameData.xml) alphabetically, then GameData.xml's <Catalog>
//     list in order.
//  3. A slot is claimed at an id's first *mention*, not its declaration:
//     <AbilArray Link>, <AbilLinkEnable/DisableArray value>, <ParentAbil value>,
//     <LayoutButtons AbilCmd>, <SubmenuAbilState>, <EffectArray Reference="Abil,X">,
//     <CActorRange abil>, and <Abil Link="##abil##"> in default actor templates.
//     SubmenuAbilState is typed as a CAbilLink rather than CAbilCmd, so values
//     like "SamuroMirrorImage,Execute" are claimed verbatim without splitting on
//     commas. Kits scatter as a result: MuradinStormBolt=182, named by
//     heroesdata/unitdata.xml, while the rest of muradindata sits at ~493.
//  4. Zero-indexed: each id-less class default (<CAbilEffectTarget default="1"/>)
//     reserves one slot per class on first use (slots 0-16 in core's abildata.xml).
//  5. Re-declaring an existing id claims nothing.
//  6. Non-links: <Charge>/<Cooldown>/<Marker> Link="Abil/X" (pool name),
//     <CActorQuad abil> and <CActorSplat abil> (visual guides), dotted
//     Terms="Abil.X.Event".

import { readFile, readdir, copyFile } from "node:fs/promises";
import * as path from "node:path";
import { ABILLINK_STORE, GAMEDATA_DIR, SITE_STATIC, gameBuild, readHdpInfo } from "./lib/paths.ts";
import { displayPath, exists, writeJson } from "./lib/fs.ts";
import { runScript } from "./lib/script.ts";

const CORE_MODS = ["core.stormmod", "heroes.stormmod", "heroesdata.stormmod"];
const INCLUDES = path.join(GAMEDATA_DIR, "heroesdata.stormmod/base.stormdata/includes.xml");

const dirCache = new Map<string, string[]>();
async function resolveCI(root: string, parts: string[]): Promise<string | null> {
  let cur = root;
  for (const part of parts) {
    if (!dirCache.has(cur)) {
      try {
        dirCache.set(cur, await readdir(cur));
      } catch {
        dirCache.set(cur, []);
      }
    }
    const hit = dirCache.get(cur)!.find((e) => e.toLowerCase() === part.toLowerCase());
    if (!hit) return null;
    cur = path.join(cur, hit);
  }
  return cur;
}

// Implicit per-catalog files (abildata.xml, behaviordata.xml, …) load ahead of
// everything GameData.xml lists, in catalog-enum order: alphabetical for every
// name HotS uses. A heromod's own <hero>data.xml shares that directory but is
// not a catalog file; being listed in GameData.xml is the discriminator.
async function implicitFiles(gamedataDir: string, listed: Set<string>): Promise<string[]> {
  let names: string[];
  try {
    names = await readdir(gamedataDir);
  } catch {
    return [];
  }
  return names
    .filter((n) => /^[a-z0-9]+data\.xml$/.test(n))
    .map((n) => path.join(gamedataDir, n))
    .filter((f) => !listed.has(f.toLowerCase()))
    .sort();
}

async function modFiles(modDir: string): Promise<string[]> {
  const base = path.join(modDir, "base.stormdata");
  const gameDataXml = path.join(base, "gamedata.xml");
  const catalogs: string[] = [];
  if (await exists(gameDataXml)) {
    const xml = await readFile(gameDataXml, "utf-8");
    for (const m of xml.matchAll(/<Catalog\s+path="([^"]+)"/gi)) {
      const abs = await resolveCI(base, m[1].replace(/\\/g, "/").split("/"));
      if (abs) catalogs.push(abs);
    }
  }
  const listed = new Set(catalogs.map((f) => f.toLowerCase()));
  const files = await implicitFiles(path.join(base, "gamedata"), listed);
  const seen = new Set(files.map((f) => f.toLowerCase()));
  for (const f of catalogs) {
    if (seen.has(f.toLowerCase())) continue;
    files.push(f);
    seen.add(f.toLowerCase());
  }
  return files;
}

async function modOrder(): Promise<string[]> {
  const order = CORE_MODS.map((m) => path.join(GAMEDATA_DIR, m));
  const xml = await readFile(INCLUDES, "utf-8");
  for (const m of xml.matchAll(/<Path\s+value="([^"]+)"/gi)) {
    const rel = m[1].replace(/\\/g, "/").replace(/^Mods\//i, "").split("/");
    const abs = await resolveCI(GAMEDATA_DIR, rel);
    if (abs) order.push(abs);
  }
  return order;
}

const TAG = /<(\/?)([A-Za-z0-9_]+)((?:\s+[\w:.]+\s*=\s*"[^"]*")*)\s*(\/?)>/g;
const ATTR = /([\w:.]+)\s*=\s*"([^"]*)"/g;
const ID_CHARS = /^[A-Za-z0-9_]+$/;
const LOOKS_LIKE_ID = /^(?:##[A-Za-z][A-Za-z0-9_]*##|[A-Za-z][A-Za-z0-9_]{2,})$/;
const RAW_LINK_ID = /^[A-Za-z][A-Za-z0-9_]{2,}(?:,[A-Za-z0-9_]+)?$/;

// Ability-link fields. STRICT_LINK reserves for an id nothing declares; the
// looser ABIL_NAME path takes declared ids only, so <AbilityCategories
// index="Mount"> cannot pass itself off as a link.
const STRICT_LINK =
  /^(Abil|Ability|AbilLink|AbilArray|AbilCmd|ParentAbil|AbilLinkEnableArray|AbilLinkDisableArray|AbilityLink|AbilityCommand)$/i;
const ABIL_NAME = /Abil/i;

// <Charge>/<Cooldown>/<Marker> Link="Abil/X" names a shared pool, not an
// ability: as an attribute or as a nested <Link value="Abil/X"/>. Honouring it
// claims the slot at the pool's first user rather than the ability's own
// declaration, scrambling the block. SamuroCriticalStrike is 808, not 800; same
// defect hit Abathur, Anub'arak, Auriel and Gall.
const SHARING_KEY = /^(Charge|Cooldown|Marker)$/;

interface Mention {
  kind: "decl" | "ref";
  id: string | null;
  cls?: string;
}

function idsInValue(
  elName: string,
  attrName: string,
  value: string,
  known: Set<string>,
  sharing: boolean
): string[] {
  const out: string[] = [];
  const push = (s: string | undefined) => {
    if (s && ID_CHARS.test(s) && known.has(s)) out.push(s);
  };
  const pushAny = (s: string | undefined) => {
    if (s && LOOKS_LIKE_ID.test(s)) out.push(s);
  };

  // Prefixed catalog reference, valid in any field: Reference="Abil,X,Range".
  // The dotted actor-event form Terms="Abil.X.SourceCastStart" claims nothing:
  // honouring it shifts every link from 126 up by 3.
  for (const m of value.matchAll(/\bAbil(?:Cmd)?,([A-Za-z0-9_]+)/g)) push(m[1]);
  // "Abil/X" is also the sharing-pool namespace: see SHARING_KEY.
  if (!sharing) for (const m of value.matchAll(/\bAbil\/([A-Za-z0-9_]+)/g)) push(m[1]);

  const comma = value.indexOf(",");
  // <CActorQuad abil> and <CActorSplat abil> are visual guides and reserve
  // nothing; <CActorRange abil> reserves in place even when dangling
  // (ItemShamansBlessing, FaerieDragon*).
  const actorGuideAbil = attrName === "abil" && (elName === "CActorQuad" || elName === "CActorSplat");
  // SubmenuAbilState is typed as a CAbilLink (not CAbilCmd), so raw values
  // including ",Execute" (e.g. in Butcher and Samuro layouts) claim slots verbatim.
  if (elName === "SubmenuAbilState" || attrName === "SubmenuAbilState") {
    if (RAW_LINK_ID.test(value)) out.push(value);
  } else if ((STRICT_LINK.test(elName) || STRICT_LINK.test(attrName)) && !actorGuideAbil) {
    pushAny(value);
    if (comma > 0) pushAny(value.slice(0, comma));
  } else if (ABIL_NAME.test(elName) || ABIL_NAME.test(attrName)) {
    push(value);
    if (comma > 0) push(value.slice(0, comma));
  }
  return out;
}

function scanMentions(xml: string, known: Set<string>): Mention[] {
  const out: Mention[] = [];
  TAG.lastIndex = 0;
  let m: RegExpExecArray | null;
  const open: string[] = []; // enclosing elements, so <Charge><Link/></Charge> is recognised
  while ((m = TAG.exec(xml))) {
    const el = m[2];
    if (m[1]) {
      while (open.length && open.pop() !== el);
      continue;
    }
    const sharing = SHARING_KEY.test(el) || open.some((e) => SHARING_KEY.test(e));
    if (m[4] !== "/") open.push(el);
    const attrs: [string, string][] = [];
    for (const a of m[3].matchAll(ATTR)) attrs.push([a[1], a[2]]);
    if (/^CAbil[A-Za-z]*$/.test(el)) {
      out.push({ kind: "decl", id: attrs.find(([k]) => k === "id")?.[1] ?? null, cls: el });
    }
    for (const [k, v] of attrs) {
      if (k === "id" && /^CAbil/.test(el)) continue;
      if (k === "parent") continue; // template inheritance, not a game link
      if (k === "index") continue; // array/enum key, never a link
      for (const id of idsInValue(el, k, v, known, sharing)) out.push({ kind: "ref", id });
    }
  }
  return out;
}

export interface CatalogEntry {
  id: string | null;
  cls: string | null;
  file: string;
  kind: "classdefault" | "decl" | "ref";
}

// Every gamedata file the engine loads, in load order.
export async function catalogFiles(): Promise<string[]> {
  const files: string[] = [];
  for (const mod of await modOrder()) for (const f of await modFiles(mod)) files.push(f);
  return files;
}

export function buildAbilCatalogFromFiles(
  docs: { file: string; xml: string }[]
): { entries: CatalogEntry[]; pos: Map<string, number> } {
  // Pass 1: collect declared ids so pass 2 can tell a reference from a literal.
  const known = new Set<string>();
  for (const { xml } of docs) {
    for (const m of xml.matchAll(/<CAbil[A-Za-z]*\b[^>]*?\bid="([^"]+)"/g)) known.add(m[1]);
  }

  // Pass 2: walk in load order, claiming a slot at each id's first mention.
  const entries: CatalogEntry[] = [];
  const pos = new Map<string, number>();
  const classDefaulted = new Set<string>();
  for (const { file, xml } of docs) {
    if (!/Abil/i.test(xml)) continue;
    for (const men of scanMentions(xml, known)) {
      if (men.kind === "decl" && !men.id) {
        if (classDefaulted.has(men.cls!)) continue;
        classDefaulted.add(men.cls!);
        entries.push({ id: null, cls: men.cls!, file, kind: "classdefault" });
        continue;
      }
      if (pos.has(men.id!)) continue;
      pos.set(men.id!, entries.length);
      entries.push({ id: men.id, cls: men.cls ?? null, file, kind: men.kind });
    }
  }
  return { entries, pos };
}

export async function buildAbilCatalog(): Promise<{ entries: CatalogEntry[]; pos: Map<string, number> }> {
  const files = await catalogFiles();
  const docs: { file: string; xml: string }[] = [];
  for (const f of files) {
    let xml: string;
    try {
      xml = await readFile(f, "utf-8");
    } catch {
      continue;
    }
    docs.push({ file: path.relative(GAMEDATA_DIR, f), xml });
  }
  return buildAbilCatalogFromFiles(docs);
}

async function storedBuilds(): Promise<number[]> {
  let files: string[] = [];
  try {
    files = await readdir(ABILLINK_STORE);
  } catch {
    return [];
  }
  return files
    .filter((f) => /^\d+\.json$/.test(f))
    .map((f) => Number(f.slice(0, -5)))
    .sort((a, b) => a - b);
}

async function main() {
  const build = gameBuild(await readHdpInfo());
  const storePath = path.join(ABILLINK_STORE, `${build}.json`);

  if (!(await exists(storePath)) || process.env.ABILLINK_FORCE) {
    const { entries, pos } = await buildAbilCatalog();
    const out: Record<string, string> = {};
    for (const [id, index] of pos) out[String(index)] = id;
    await writeJson(storePath, out);
    console.log(`gen-replay-abillinks: build ${build}, ${entries.length} catalog slots, ${pos.size} named abilities`);
  } else {
    console.log(`gen-replay-abillinks: build ${build} already in ${displayPath(ABILLINK_STORE)}`);
  }

  // Every stored build ships: a replay decodes against the catalog of its own
  // build, or the closest older one.
  const destDir = path.join(SITE_STATIC, "replay", "abillinks");
  const builds = await storedBuilds();
  await writeJson(path.join(destDir, "index.json"), { builds });
  for (const b of builds) await copyFile(path.join(ABILLINK_STORE, `${b}.json`), path.join(destDir, `${b}.json`));
  console.log(`gen-replay-abillinks: ${builds.length} build(s) -> ${displayPath(destDir)}`);
}

runScript(import.meta.url, main);
