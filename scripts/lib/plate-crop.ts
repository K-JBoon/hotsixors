import { readFileSync } from "node:fs";
import { join } from "node:path";

import { decodePng } from "./png.ts";
import { SITE_STATIC_REPLAY } from "./paths.ts";

export interface PlateCrop {
  left: number;
  bottom: number;
  right: number;
  top: number;
}

const PADDING = 6;
const KEEP_REGIONS: Record<string, number> = { "haunted-mines": 2 };

interface Region {
  size: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Walkable regions from the vision mask (B = 0), bounds in image rows. */
function walkableRegions(slug: string): { regions: Region[]; width: number; height: number } {
  const { width, height, rgba } = decodePng(readFileSync(join(SITE_STATIC_REPLAY, "maps", `${slug}.vision.png`)));
  const seen = new Uint8Array(width * height);
  const walkable = (i: number) => rgba[i * 4 + 2] === 0;
  const regions: Region[] = [];
  for (let start = 0; start < width * height; start++) {
    if (seen[start] || !walkable(start)) continue;
    const r: Region = { size: 0, x0: width, y0: height, x1: 0, y1: 0 };
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % width;
      const y = (i - x) / width;
      r.size++;
      r.x0 = Math.min(r.x0, x);
      r.y0 = Math.min(r.y0, y);
      r.x1 = Math.max(r.x1, x + 1);
      r.y1 = Math.max(r.y1, y + 1);
      const next = [x > 0 && i - 1, x < width - 1 && i + 1, y > 0 && i - width, y < height - 1 && i + width];
      for (const n of next) {
        if (n === false || seen[n] || !walkable(n)) continue;
        seen[n] = 1;
        stack.push(n);
      }
    }
    regions.push(r);
  }
  return { regions, width, height };
}

/** Plate crop in world cells, y up. */
export function plateCrop(slug: string, mapWidth: number, mapHeight: number): PlateCrop {
  const { regions, width, height } = walkableRegions(slug);
  if (width !== mapWidth || height !== mapHeight) throw new Error(`plateCrop: ${slug} vision mask is ${width}x${height}, map is ${mapWidth}x${mapHeight}`);
  const kept = [...regions].sort((a, b) => b.size - a.size).slice(0, KEEP_REGIONS[slug] ?? 1);
  if (!kept.length) return { left: 0, bottom: 0, right: mapWidth, top: mapHeight };
  const x0 = Math.min(...kept.map(r => r.x0));
  const x1 = Math.max(...kept.map(r => r.x1));
  const y0 = Math.min(...kept.map(r => r.y0));
  const y1 = Math.max(...kept.map(r => r.y1));
  return {
    left: Math.max(0, x0 - PADDING),
    right: Math.min(mapWidth, x1 + PADDING),
    bottom: Math.max(0, mapHeight - y1 - PADDING),
    top: Math.min(mapHeight, mapHeight - y0 + PADDING),
  };
}
