// Renders one still per battleground card unit, in the skin of that map.

import { readdir } from "node:fs/promises";
import { join } from "node:path";
import puppeteer from "puppeteer";

import { SITE_DATA_BATTLEGROUNDS, SITE_STATIC, SITE_STATIC_IMAGES } from "./lib/paths.ts";
import { readJson, writeBinary } from "./lib/fs.ts";
import { runScript } from "./lib/script.ts";
import { serveStatic } from "./lib/static-server.ts";

interface UnitRenderer {
  nexusRender: { unit(name: string, options: Record<string, unknown>): Promise<string | null> };
}

const UNIT_DIR = join(SITE_STATIC_IMAGES, "battlegrounds/units");
const UNITS_FILE = join(SITE_STATIC, "lost-in-the-nexus/models/units.json");
const HEIGHT = Number(process.env.BG_UNIT_HEIGHT) || 256;
const PITCH = 30;
const YAW = -Math.PI / 4;
const TEAM = 0;

interface Variant {
  id: string;
}

interface Card {
  variants?: Variant[];
}

interface Battleground {
  slug: string;
  summons?: Card[];
  camps?: Card[];
  structures?: Card[];
}

interface Skin {
  m: string;
  clip: string;
}

type Units = Record<string, { skins: Record<string, Skin> }>;

const cardUnits = (bg: Battleground) =>
  [...new Set([bg.summons, bg.camps, bg.structures].flatMap((cards) => (cards ?? []).flatMap((c) => (c.variants ?? []).map((v) => v.id))))];

async function main() {
  const files = (await readdir(SITE_DATA_BATTLEGROUNDS)).filter((f) => f.endsWith(".json")).sort();
  const battlegrounds = await Promise.all(files.map((f) => readJson<Battleground>(join(SITE_DATA_BATTLEGROUNDS, f))));
  const only = process.argv.slice(2);
  const units = (await readJson<{ units: Units }>(UNITS_FILE)).units;

  const site = await serveStatic(SITE_STATIC);
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--no-sandbox"],
  });
  try {
    const page = await browser.newPage();
    for (const bg of battlegrounds.filter((b) => !only.length || only.includes(b.slug))) {
      // Fresh page per map: model caches pile up.
      await page.goto(`http://127.0.0.1:${site.port}/lost-in-the-nexus/render.html`, { waitUntil: "load" });
      await page.waitForFunction("window.nexusReady === true", { timeout: 120_000 });
      let count = 0;
      let bytes = 0;
      for (const id of cardUnits(bg)) {
        const skin = units[id]?.skins[bg.slug] ?? units[id]?.skins.base;
        if (!skin) {
          console.log(`gen-bg-units: ${bg.slug} ${id} has no model`);
          continue;
        }
        const out = await page.evaluate(
          (m, options) => (window as unknown as UnitRenderer).nexusRender.unit(m, options),
          skin.m,
          { height: HEIGHT, pitch: PITCH, r: YAW, team: TEAM, clip: skin.clip },
        );
        if (!out) {
          console.error(`gen-bg-units: ${bg.slug} ${id} failed to render ${skin.m}`);
          process.exitCode = 1;
          continue;
        }
        const image = Buffer.from(out.slice(out.indexOf(",") + 1), "base64");
        await writeBinary(join(UNIT_DIR, bg.slug, `${id}.webp`), image);
        count++;
        bytes += image.length;
      }
      console.log(`gen-bg-units: ${bg.slug}, ${count} units, ${Math.round(bytes / 1024)} KB`);
    }
  } finally {
    await browser.close();
    await site.close();
  }
}

runScript(import.meta.url, main);
