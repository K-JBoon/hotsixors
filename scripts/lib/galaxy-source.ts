// Extracts readable excerpts from GalaxyScript for timers and mechanics.

export function sanitizeGamedataUrl(relPath: string): string {
  return relPath.replace(/\.(xml|galaxy|aitree|txt)$/i, (m) => "-" + m.slice(1));
}

export function formatSeconds(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.round(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

/**
 * Value of `NAME`, whether declared as a header const or assigned in
 * `InitVariables`. Returns the first match, which is the declaration.
 */
export function galaxyValue(src: string, name: string): number | null {
  const m = new RegExp(`\\b${name}\\s*=\\s*(-?[\\d.]+)\\s*;`).exec(src);
  return m ? parseFloat(m[1]) : null;
}

/** Body of the named Galaxy function, from its signature to the closing brace. */
export function galaxyFunctionBody(src: string, fnName: string): string | null {
  const start = new RegExp(`^\\w+ ${fnName}\\s*\\(`, "m").exec(src);
  if (!start) return null;
  const end = src.indexOf("\n}", start.index);
  return src.slice(start.index, end === -1 ? undefined : end);
}

/** Literal per-player CatalogFieldValueSet values on one effect, by field; later calls win. Skips debug-only functions. */
export function scriptEffectFields(srcs: string[], effect: string): Map<string, string> {
  const re = new RegExp(`CatalogFieldValueSet\\(c_gameCatalogEffect, "${effect}", "(\\w+)(?:\\[" \\+ IntToString\\(\\d+\\) \\+ "\\])?", [^,]+, "([^"]*)"\\)`, "g");
  return new Map(srcs
    .flatMap(src => src.split(/^(?=\w+ \w+ ?\()/m))
    .filter(fn => !fn.includes("libCore_gv_dEBUGDebuggingEnabled"))
    .flatMap(fn => [...fn.matchAll(re)].map(m => [m[1], m[2]] as const)));
}

/**
 * `galaxyValue` scoped to one function body. An assignment whose right side is
 * another variable, as the camp initializers use, resolves against `src`.
 */
export function galaxyValueIn(src: string, fnName: string, name: string): number | null {
  const body = galaxyFunctionBody(src, fnName);
  if (body === null) return null;
  const m = new RegExp(`\\b${name}\\s*=\\s*(-?[\\d.]+|\\w+)\\s*;`).exec(body);
  if (!m) return null;
  return /^-?[\d.]+$/.test(m[1]) ? parseFloat(m[1]) : galaxyValue(src, m[1]);
}

export type ScriptAmountScaling = {
  op: "+" | "*";
  /** Constant added, or for `*` the constant in `lv_<x>Modifier = (1.0 + <const>)`. */
  name: string;
  fromMinute: number;
  toMinute: number | null;
  unknownGuards: string[];
  /** Player arguments of every set of this effect. */
  players: string[];
};

type IfBlock = { cond: string; start: number; end: number; text: string };

const AMOUNT_SET = /CatalogFieldValueSet\(c_gameCatalogEffect, "(\w+)", "Amount", ([^,]+), IntToString\((?:FixedToInt\()?\(CatalogFieldValueGetAsInt\(c_gameCatalogEffect, "\1", "Amount", [^)]+\) ([+*]) (\w+)\)/;

const bare = (cond: string): string => /^\(.*\)$/.test(cond) ? bare(cond.slice(1, -1)) : cond;

const threshold = (re: RegExp) => (cond: string): number | null => {
  const m = re.exec(cond);
  return m ? Number(m[1]) : null;
};
const below = threshold(/^\w+ < (\d+)$/);
const atLeast = threshold(/^\w+ >= (\d+)$/);

const firstRunSkip = (b: IfBlock): boolean => {
  const flag = /^(\w+) == false$/.exec(b.cond)?.[1];
  return !!flag && new RegExp(`\\b${flag} = true;`).test(b.text);
};

const opensWithGates = (src: string, fn: string): boolean => {
  const trigger = /^bool (\w+)_Func \(/m.exec(fn)?.[1];
  return !!trigger && new RegExp(`TriggerAddEventTimer\\(${trigger}, libGame_gv_openTheGatesTimer\\)`).test(src);
};

function ifBlocks(lines: string[]): IfBlock[] {
  const stack: Array<{ cond: string | null; start: number }> = [];
  const blocks: IfBlock[] = [];
  lines.forEach((line, i) => {
    for (const _ of line.match(/}/g) ?? []) {
      const open = stack.pop();
      if (open?.cond) blocks.push({ cond: open.cond, start: open.start, end: i, text: lines.slice(open.start, i + 1).join("\n") });
    }
    const cond = /^\s*if \((.*)\) \{\s*$/.exec(line)?.[1];
    for (const _ of line.match(/{/g) ?? []) stack.push({ cond: cond ? bare(cond) : null, start: i });
  });
  return blocks.filter(b => !/runActions|testConds/.test(b.cond));
}

/** Tick window of the set at `line`: early `if (t < N) return` or wrapping `if (c >= N)` starts at N, a later `if (t >= N) StopTimer` ends at N. A first-run flag skip starts at 1 when the trigger also fires at gates open. */
function guardWindow(blocks: IfBlock[], line: number, gatesOpen: boolean): Pick<ScriptAmountScaling, "fromMinute" | "toMinute" | "unknownGuards"> {
  const early = (b: IfBlock): number | null => below(b.cond) ?? (gatesOpen && firstRunSkip(b) ? 1 : null);
  const starts = [
    ...blocks.filter(b => b.end < line && /\breturn\b/.test(b.text)).map(b => [b.cond, early(b)] as const),
    ...blocks.filter(b => b.start < line && line < b.end).map(b => [b.cond, atLeast(b.cond)] as const),
  ];
  const stops = blocks.filter(b => b.start > line && /StopTimer/.test(b.text)).map(b => [b.cond, atLeast(b.cond)] as const);
  const unknownGuards = [...starts, ...stops].filter(([, n]) => n === null).map(([cond]) => cond);
  if (unknownGuards.length) return { fromMinute: 1, toMinute: null, unknownGuards };
  const known = (gs: ReadonlyArray<readonly [string, number | null]>) => gs.map(([, n]) => n as number);
  const ends = known(stops);
  return { fromMinute: Math.max(1, ...known(starts)), toMinute: ends.length ? Math.min(...ends) : null, unknownGuards };
}

/** Effect id to the first `Amount` self-update (`+ <const>` or `* lv_<x>Modifier`), its tick window, and the players of all its self-updates. */
export function scriptAmountScaling(src: string): Map<string, ScriptAmountScaling> {
  const found = new Map<string, ScriptAmountScaling>();
  for (const fn of src.split(/^}$/m)) {
    const lines = fn.split("\n");
    const blocks = ifBlocks(lines);
    lines.forEach((line, i) => {
      const m = AMOUNT_SET.exec(line);
      if (!m) return;
      const [, effect, player, sign, operand] = m;
      const op = sign as "+" | "*";
      const prior = found.get(effect);
      if (prior) return void found.set(effect, { ...prior, players: [...new Set([...prior.players, player])] });
      const name = op === "*" ? new RegExp(`\\b${operand} = \\(1\\.0 \\+ (\\w+)\\);`).exec(fn)?.[1] ?? operand : operand;
      found.set(effect, { op, name, ...guardWindow(blocks, i, opensWithGates(src, fn)), players: [player] });
    });
  }
  return found;
}

// Track the source header file for each const.
export type ConstEntry = { value: number; headerFile: string; headerName: string };

export function extractGalaxyConstsTracked(
  src: string,
  headerFile: string,   // absolute path
  headerName: string,   // display name (basename)
  target: Map<string, ConstEntry>,
): void {
  for (const m of src.matchAll(/const\s+(?:fixed|int)\s+(\w+)\s*=\s*([\d.]+)\s*;/g)) {
    target.set(m[1], { value: parseFloat(m[2]), headerFile, headerName });
  }
}

// Extract the const-definition lines for the given names.
export function buildConstBlock(src: string, constNames: string[]): string {
  return src.split('\n')
    .filter(line => line.match(/^\s*const\s+(?:fixed|int)/) && constNames.some(c => line.includes(c)))
    .join('\n');
}

// Find matching timer lines and return surrounding context.
export function extractTimerContext(src: string, constNames: string[], contextLines = 6): string {
  const lines = src.split('\n');
  const included = new Set<number>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!constNames.some(c => line.includes(c))) continue;
    // Only extract when the const appears in a timer operation.
    if (!line.includes('TimerStart(') && !/Wait\s*\(/.test(line)) continue;
    for (let j = Math.max(0, i - contextLines); j <= Math.min(lines.length - 1, i + contextLines); j++) {
      included.add(j);
    }
  }

  if (included.size === 0) return '';

  const sorted = [...included].sort((a, b) => a - b);
  const result: string[] = [];
  let prev = -2;

  for (const ln of sorted) {
    if (ln > prev + 1 && result.length > 0) result.push('\n// ...\n');
    result.push(lines[ln]);
    prev = ln;
  }

  return result.join('\n');
}

// Extract context around any matching line.
export function extractPatternContext(src: string, pattern: string, contextLines = 8): string {
  const lines = src.split('\n');
  const included = new Set<number>();

  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes(pattern)) continue;
    for (let j = Math.max(0, i - contextLines); j <= Math.min(lines.length - 1, i + contextLines); j++) {
      included.add(j);
    }
  }

  if (included.size === 0) return '';

  const sorted = [...included].sort((a, b) => a - b);
  const result: string[] = [];
  let prev = -2;

  for (const ln of sorted) {
    if (ln > prev + 1 && result.length > 0) result.push('\n// ...\n');
    result.push(lines[ln]);
    prev = ln;
  }

  return result.join('\n');
}

// Map a header path like libmlbd_h.galaxy to its implementation file.
export function headerToImpl(headerAbsPath: string): string {
  return headerAbsPath.replace(/_h\.galaxy$/, '.galaxy');
}

const CHAIN_DELAYS: Array<[RegExp, number]> = [
  [/\bWait\((-?[\d.]+),/, 1],
  [/\bTimerStart\(\w+, ([\d.]+),/, 1],
  [/\bTimerStart\(\w+, \(\w+ - ([\d.]+)\),/, -1],
  [/WaitForTimer\([^,]+, ([\d.]+),/, -1],
];

/** Net literal delay of `fnName` up to and including the first line containing `until`: Waits and literal timer starts add, timer start reductions and WaitForTimer remainders subtract. */
export function galaxyChainDelay(src: string, fnName: string, until?: string): number | null {
  const body = galaxyFunctionBody(src, fnName);
  if (body === null) return null;
  const lines = body.split("\n");
  const end = until ? lines.findIndex(l => l.includes(until)) : lines.length - 1;
  if (end === -1) return null;
  return lines.slice(0, end + 1).reduce((total, line) =>
    total + CHAIN_DELAYS.reduce((a, [re, sign]) => {
      const m = re.exec(line);
      return m ? a + sign * parseFloat(m[1]) : a;
    }, 0), 0);
}
