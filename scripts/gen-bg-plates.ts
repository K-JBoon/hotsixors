// Bakes the replay plate building sprites into one image per battleground page.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import puppeteer from "puppeteer";

import { SITE_STATIC, SITE_STATIC_IMAGES, SITE_STATIC_REPLAY } from "./lib/paths.ts";
import { readJson, writeBinary } from "./lib/fs.ts";
import { runScript } from "./lib/script.ts";
import { type PlateCrop, plateCrop } from "./lib/plate-crop.ts";

const PLATE_DIR = join(SITE_STATIC_REPLAY, "plates");
const BG_PLATE_DIR = join(SITE_STATIC_IMAGES, "battlegrounds/plates");
const BG_PLATE_SCALE = Number(process.env.BG_PLATE_SCALE) || 8;
const QUALITY = Number(process.env.BG_PLATE_QUALITY) || 0.82;

interface Sprite {
  worldW: number;
  worldH: number;
  anchorX: number;
  anchorY: number;
  file: string;
}

interface PlateData {
  scale: number;
  sprites: Record<string, Sprite>;
  buildings: Array<{ x: number; y: number; sprite?: string }>;
}

interface Placed {
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const dataUrl = async (file: string) => `data:image/webp;base64,${(await readFile(file)).toString("base64")}`;

async function placements(slug: string, crop: PlateCrop): Promise<Placed[]> {
  const data = await readJson<PlateData>(join(PLATE_DIR, `${slug}.json`));
  const urls = new Map<string, string>();
  for (const [key, s] of Object.entries(data.sprites)) urls.set(key, await dataUrl(join(SITE_STATIC, s.file)));
  return data.buildings
    .filter(b => b.sprite && data.sprites[b.sprite])
    .sort((a, b) => b.y - a.y)
    .map(b => {
      const s = data.sprites[b.sprite!]!;
      const w = s.worldW * BG_PLATE_SCALE;
      const h = s.worldH * BG_PLATE_SCALE;
      return {
        src: urls.get(b.sprite!)!,
        x: (b.x - crop.left) * BG_PLATE_SCALE - s.anchorX * w,
        y: (crop.top - b.y) * BG_PLATE_SCALE - s.anchorY * h,
        w,
        h,
      };
    });
}

async function main() {
  const index = await readJson<string[]>(join(PLATE_DIR, "index.json"));
  const sizes = new Map(
    Object.values(await readJson<Record<string, { slug: string; mapWidth: number; mapHeight: number }>>(join(SITE_STATIC_REPLAY, "maps.json")))
      .map(m => [m.slug, m]),
  );
  const slugs = process.argv.length > 2 ? process.argv.slice(2) : index;

  const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    // tsx keepNames wraps named functions in __name, which the page lacks.
    await page.evaluate("globalThis.__name = (f) => f");
    for (const slug of slugs) {
      const size = sizes.get(slug);
      if (!size || !index.includes(slug)) {
        console.error(`gen-bg-plates: ${slug} has no plate`);
        process.exitCode = 1;
        continue;
      }
      const plate = await dataUrl(join(PLATE_DIR, `${slug}.webp`));
      const crop = plateCrop(slug, size.mapWidth, size.mapHeight);
      const sprites = await placements(slug, crop);
      const out = await page.evaluate(
        async (plate, sprites, base, width, height, quality) => {
          const load = (src: string) =>
            new Promise<HTMLImageElement>((resolve, reject) => {
              const img = new Image();
              img.onload = () => resolve(img);
              img.onerror = reject;
              img.src = src;
            });
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d")!;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(await load(plate), base.x, base.y, base.w, base.h);
          const cache = new Map<string, Promise<HTMLImageElement>>();
          const images = await Promise.all(sprites.map(s => {
            if (!cache.has(s.src)) cache.set(s.src, load(s.src));
            return cache.get(s.src)!;
          }));
          sprites.forEach((s, i) => ctx.drawImage(images[i]!, s.x, s.y, s.w, s.h));
          return canvas.toDataURL("image/webp", quality);
        },
        plate,
        sprites,
        {
          x: -crop.left * BG_PLATE_SCALE,
          y: -(size.mapHeight - crop.top) * BG_PLATE_SCALE,
          w: size.mapWidth * BG_PLATE_SCALE,
          h: size.mapHeight * BG_PLATE_SCALE,
        },
        (crop.right - crop.left) * BG_PLATE_SCALE,
        (crop.top - crop.bottom) * BG_PLATE_SCALE,
        QUALITY,
      );
      const bytes = Buffer.from(out.slice(out.indexOf(",") + 1), "base64");
      await writeBinary(join(BG_PLATE_DIR, `${slug}.webp`), bytes);
      console.log(`gen-bg-plates: ${slug}, ${sprites.length} buildings, ${Math.round(bytes.length / 1024)} KB`);
    }
  } finally {
    await browser.close();
  }
}

runScript(import.meta.url, main);
