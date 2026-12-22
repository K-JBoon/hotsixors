import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

// Pages hand most of their markup to components, so an assertion about what a page renders has to
// see the components it calls too. Returns the template followed by every component file it uses.
const TEMPLATE_ROOT = new URL("../site/templates/", import.meta.url);
const CSS_ROOT = new URL("../site/css/", import.meta.url);

function siteStyles(): string {
  return readdirSync(CSS_ROOT)
    .filter((file) => file.endsWith(".css"))
    .map((file) => readFileSync(new URL(file, CSS_ROOT), "utf-8"))
    .join("\n");
}

function componentFiles(): Map<string, string> {
  const found = new Map<string, string>();
  const walk = (dir: string) => {
    for (const entry of readdirSync(new URL(dir, TEMPLATE_ROOT), { withFileTypes: true })) {
      const path = `${dir}${entry.name}`;
      if (entry.isDirectory()) walk(`${path}/`);
      else if (entry.name.endsWith(".html")) {
        const source = readFileSync(new URL(path, TEMPLATE_ROOT), "utf-8");
        for (const m of source.matchAll(/\{%-?\s*component\s+([\w.]+)\(/g)) found.set(m[1], path);
      }
    }
  };
  walk("");
  return found;
}

const COMPONENTS = componentFiles();

function renderedBy(templatePath: string, seen = new Set<string>()): string {
  if (seen.has(templatePath)) return "";
  seen.add(templatePath);
  const source = readFileSync(new URL(templatePath, TEMPLATE_ROOT), "utf-8");
  const used = [...source.matchAll(/\{[{%]\s*<([\w.]+)[\s/>]/g)].map((m) => COMPONENTS.get(m[1]));
  return [source, ...used.filter((path): path is string => Boolean(path)).map((path) => renderedBy(path, seen))].join("\n");
}

test("base navigation exposes the approved player-first IA", () => {
  const template = readFileSync(new URL("../site/templates/base.html", import.meta.url), "utf-8");
  const primaryNav = template.match(/<nav class="site-nav"[\s\S]*?<\/nav>/)?.[0] ?? "";
  assert.ok(primaryNav, "expected primary <nav class=\"site-nav\"> in base.html");

  assert.match(primaryNav, /get_url\(path='\/'\)[^>]*>Heroes<\/a>/);
  assert.match(primaryNav, /get_url\(path='guides'\)[^>]*>Guides<\/a>/);
  assert.match(primaryNav, /get_url\(path='@\/battlegrounds\/_index\.md'\)[^>]*>Battlegrounds<\/a>/);
  assert.match(primaryNav, /get_url\(path='library'\)[^>]*>Library<\/a>/);
  assert.match(primaryNav, /get_url\(path='about'\)[^>]*>About<\/a>/);

  assert.doesNotMatch(primaryNav, /get_url\(path='status-effects'\)[^>]*>Status Effects<\/a>/);
  assert.doesNotMatch(primaryNav, /get_url\(path='effect-index'\)[^>]*>Effect Index<\/a>/);
  assert.doesNotMatch(primaryNav, /get_url\(path='minions-and-mercs'\)[^>]*>Minions &amp; Mercs<\/a>/);
  assert.doesNotMatch(primaryNav, /get_url\(path='structures'\)[^>]*>Structures<\/a>/);
  assert.doesNotMatch(primaryNav, /get_url\(path='gamedata'\)[^>]*>Game Data<\/a>/);
});

test("base navigation exposes mobile menu toggle hooks", () => {
  const template = readFileSync(new URL("../site/templates/base.html", import.meta.url), "utf-8");
  const styles = siteStyles();
  const script = readFileSync(new URL("../site/static/hotsixors.js", import.meta.url), "utf-8");

  assert.match(template, /class="nav-toggle"/);
  assert.match(template, /aria-controls="site-nav-menu"/);
  assert.match(template, /data-nav-toggle/);
  assert.match(template, /class="site-nav__menu" id="site-nav-menu" data-nav-menu/);
  assert.match(styles, /\.site-nav__menu\[hidden\]\s*\{\s*display:\s*none;/);
  assert.match(styles, /\.js \.nav-toggle\s*\{\s*display:\s*inline-flex;/);
  assert.match(styles, /\.nav-toggle\s*\{[^}]*touch-action:\s*manipulation;/s);
  assert.doesNotMatch(styles, /\.nav-toggle__bar\s*\{[^}]*transition:/s);
  assert.match(script, /function initPrimaryNav\(\)/);
  assert.match(script, /initPrimaryNav\(\);/);
});

test("base navigation exposes persisted datamining toggle", () => {
  const template = readFileSync(new URL("../site/templates/base.html", import.meta.url), "utf-8");
  const styles = siteStyles();
  const script = readFileSync(new URL("../site/static/hotsixors.js", import.meta.url), "utf-8");
  const storage = readFileSync(new URL("../site/static/js/storage.js", import.meta.url), "utf-8");

  assert.match(template, /hotsixors\.datamining/);
  assert.match(template, /data-datamining-toggle/);
  assert.match(styles, /html:not\(\.datamining-enabled\) \[data-datamining\]/);
  assert.match(storage, /const DATAMINING_STORAGE_KEY = "hotsixors\.datamining"/);
  assert.match(script, /function initDataminingToggle\(\)/);
  assert.match(script, /initDataminingToggle\(\);/);
});


test("fonts are vendored and loaded without blocking first render", () => {
  const baseTemplate = readFileSync(new URL("../site/templates/base.html", import.meta.url), "utf-8");
  const styles = siteStyles();

  assert.match(baseTemplate, /rel="preload" href="\{\{ get_url\(path='fonts\/inter-latin-400\.woff2'\) \}\}" as="font" type="font\/woff2" crossorigin/);
  assert.match(baseTemplate, /rel="preload" href="\{\{ get_url\(path='fonts\/rajdhani-latin-600\.woff2'\) \}\}" as="font" type="font\/woff2" crossorigin/);
  assert.doesNotMatch(baseTemplate, /fonts\.css/);

  assert.doesNotMatch(styles, /fonts\.googleapis|fonts\.gstatic|@import url/);
  assert.doesNotMatch(baseTemplate, /fonts\.googleapis|fonts\.gstatic/);
  assert.match(styles, /url\("\/fonts\/inter-latin-400\.woff2"\)/);
  assert.match(styles, /url\("\/fonts\/rajdhani-latin-700\.woff2"\)/);
  for (const face of styles.match(/@font-face \{[^}]*\}/g) ?? []) {
    assert.match(face, /font-display: swap;/);
  }
});

test("site images are routed through Zola resize_image", () => {
  const imageComponent = readFileSync(new URL("../site/templates/components/images.html", import.meta.url), "utf-8");
  const homeTemplate = renderedBy("index.html");
  const heroListTemplate = renderedBy("heroes/list.html");
  const heroTemplate = renderedBy("heroes/single.html");
  const effectIndexTemplate = readFileSync(new URL("../site/templates/effect-index.html", import.meta.url), "utf-8");
  const abilityShortcode = readFileSync(new URL("../site/templates/components/ability.html", import.meta.url), "utf-8");

  assert.match(imageComponent, /resize_image\(path=path/);
  assert.match(imageComponent, /format="webp"/);
  assert.match(imageComponent, /srcset="\{\{ image_1x\.url \}\} 1x, \{\{ image_2x\.url \}\} 2x"/);

  assert.match(homeTemplate, /<images\.optimized/);
  assert.match(heroListTemplate, /<images\.optimized/);
  assert.match(heroTemplate, /<images\.optimized/);
  assert.match(effectIndexTemplate, /<images\.optimized/);
  assert.match(abilityShortcode, /resize_image\(path='images\/abilitytalents\/' ~ entry\.icon/);
});

test("library template groups deep-dive reference pages", () => {
  const template = readFileSync(new URL("../site/templates/library.html", import.meta.url), "utf-8");

  assert.match(template, /<h1>Library<\/h1>/);
  assert.match(template, />Status Effects<\/h2>/);
  assert.match(template, />Minions, Mercs &amp; Structures<\/h2>/);
  assert.match(template, />Game Data<\/h2>/);
  assert.match(template, /get_url\(path='status-effects'\)/);
  assert.match(template, /get_url\(path='effect-index'\)/);
  assert.match(template, /get_url\(path='minions-and-mercs'\)/);
  assert.match(template, /get_url\(path='structures'\)/);
  assert.match(template, /get_url\(path='gamedata'\)/);
});

test("search generation includes Library as a reference entry", () => {
  const script = readFileSync(new URL("../scripts/gen-search.ts", import.meta.url), "utf-8");

  assert.match(script, /title:\s*"Library"/);
  assert.match(script, /url:\s*"\/library\/"/);
  assert.match(script, /type:\s*"Reference"/);
  assert.match(script, /Status Effects Effect Index Minions Mercs Structures Game Data/);
});

test("effect index template consumes cross-reference data and exposes filter hooks", () => {
  const template = readFileSync(new URL("../site/templates/effect-index.html", import.meta.url), "utf-8");

  assert.match(template, /load_data\(path="data\/cross-references\.json"\)/);
  assert.match(template, /class="effect-index-layout"/);
  assert.match(template, /class="[^"]*\beffect-index-sidebar\b[^"]*"/);
  assert.match(template, /href="#\{\{ mechanic\.category \| slugify \}\}"/);
  assert.match(template, /data-effect-search/);
  assert.match(template, />Show all<\/button>/);
  assert.match(template, />Hide all<\/button>/);
  assert.match(template, /data-effect-enable-all/);
  assert.match(template, /data-effect-disable-all/);
  assert.match(template, /data-effect-mechanic/);
  assert.match(template, /data-effect-category/);
  assert.match(template, /data-effect-chip/);
  assert.match(template, /data-effect-table/);
  assert.match(template, /\{% for inst in entry\.instances %\}/);
  assert.match(template, /data-sort="amount"/);
  assert.match(template, /data-sort="duration"/);
});

test("mechanic generation uses intent-based effect categories", () => {
  const script = readFileSync(new URL("../scripts/gen-mechanics.ts", import.meta.url), "utf-8");

  assert.match(script, /"Defensive Buffs"/);
  assert.match(script, /"Offensive Debuffs"/);
  assert.doesNotMatch(script, /category:\s*"Protection"/);
  assert.doesNotMatch(script, /category:\s*"Armor"/);
  assert.doesNotMatch(script, /category:\s*"Other"/);
});

test("generated mechanic categories are contiguous", () => {
  const data = JSON.parse(readFileSync(new URL("../site/data/mechanics.json", import.meta.url), "utf-8"));
  const closed = new Set();
  let current = "";

  for (const mechanic of data.mechanics) {
    if (mechanic.category === current) continue;
    assert.equal(closed.has(mechanic.category), false, `${mechanic.category} appears in multiple groups`);
    if (current) closed.add(current);
    current = mechanic.category;
  }
});

test("status effect names link to filtered effect index entries", () => {
  const template = readFileSync(new URL("../site/templates/status-effects.html", import.meta.url), "utf-8");

  assert.match(template, /href="\{\{ get_url\(path='effect-index'\) \}\}\?effects=\{\{ mechanic\.slug \}\}"/);
  assert.doesNotMatch(template, /class="mechanics-table__status" href="#\{\{ mechanic\.slug \}\}"/);
});

test("structures table does not render context column", () => {
  const template = readFileSync(new URL("../site/templates/structures.html", import.meta.url), "utf-8");

  assert.doesNotMatch(template, />Context<\/th>/);
  assert.doesNotMatch(template, /unit\.context/);
});

test("structures table drops armor and renders per-map kill XP", () => {
  const template = readFileSync(new URL("../site/templates/structures.html", import.meta.url), "utf-8");

  assert.doesNotMatch(template, />Armor<\/th>/);
  assert.doesNotMatch(template, /unit\.armor/);
  assert.match(template, /unit\.killXpRows/);
  assert.match(template, /unit\.killXpNote/);
});

test("about page renders generated build and source version metadata", () => {
  const template = readFileSync(new URL("../site/templates/about.html", import.meta.url), "utf-8");

  assert.match(template, /load_data\(path="data\/build-info\.json"\)/);
  assert.match(template, /Website build date/);
  assert.match(template, /build_info\.sources/);
  assert.match(template, /Game version:/);
  assert.match(template, /Source version:/);
});

test("minion and structure tables render compact scaling summaries", () => {
  const minionsTemplate = readFileSync(new URL("../site/templates/minions-and-mercs.html", import.meta.url), "utf-8");
  const structuresTemplate = readFileSync(new URL("../site/templates/structures.html", import.meta.url), "utf-8");
  const styles = siteStyles();

  assert.match(minionsTemplate, /unit\.scalingRows/);
  assert.match(minionsTemplate, /class="scaling-summary"/);
  assert.match(minionsTemplate, /unit\.xpScalingSummary/);
  assert.match(structuresTemplate, /unit\.scalingRows/);
  assert.match(structuresTemplate, /class="scaling-summary"/);
  assert.match(styles, /\.scaling-summary/);
  assert.match(styles, /\.minions-xp-summary/);
});

test("battleground summon XML paths use generated gamedata URLs", () => {
  const volskaya = JSON.parse(readFileSync(new URL("../site/data/battlegrounds/volskaya-foundry.json", import.meta.url), "utf-8"));
  const paths = volskaya.summons.flatMap((summon) => summon.variants.map((variant) => variant.xmlPath).filter(Boolean));

  assert.ok(paths.includes("mods/heroesdata.stormmod/base.stormdata/gamedata/maps/protectors-xml"));
  assert.ok(paths.every((xmlPath) => !/\.(?:xml|galaxy)$/i.test(xmlPath)));
});

test("hero banner loading images cap width and crop from the left", () => {
  const styles = siteStyles();

  assert.match(styles, /\.hero-banner__loading\s*\{[^}]*flex:\s*0\s+1\s+33%/s);
  assert.match(styles, /\.hero-banner__loading\s*\{[^}]*max-width:\s*33%/s);
  assert.match(styles, /\.hero-banner__loading\s*\{[^}]*width:\s*33%/s);
  assert.match(styles, /\.hero-banner__loading\s*\{[^}]*object-position:\s*right\s+center/s);
});

test("hero and battleground lists expose a filter field plus typeahead hooks", () => {
  const heroTemplate = renderedBy("heroes/list.html");
  const homeTemplate = renderedBy("index.html");
  const battlegroundTemplate = renderedBy("battlegrounds/list.html");
  const styles = siteStyles();
  const script = readFileSync(new URL("../site/static/hotsixors.js", import.meta.url), "utf-8");

  for (const template of [heroTemplate, homeTemplate, battlegroundTemplate]) {
    assert.match(template, /data-select-search/);
    assert.match(template, /data-select-search-card/);
    assert.match(template, /data-select-search-input/);
    assert.match(template, /data-select-search-count/);
    assert.match(template, /type="search"/);
    assert.match(template, /class="visually-hidden" for="[a-z-]+-filter"/);
  }
  assert.match(heroTemplate, /data-select-search-text="\{\{\s*page\.extra\.hero_name/);
  assert.match(battlegroundTemplate, /data-select-search-text="\{\{\s*page\.title/);

  // A hero appears as a card and a table row; the count must not double it.
  assert.match(heroTemplate, /data-select-search-key="\{\{ page\.slug \}\}"/);

  // Typing anywhere still filters, but it now lands in the visible field.
  assert.match(script, /input\.focus\(\);/);

  assert.match(styles, /\.select-search__input/);
  assert.match(styles, /\.select-search__count/);
  assert.match(styles, /\.select-search-status/);
  assert.match(styles, /\.select-search-card--match/);
  assert.match(styles, /\.select-search-card--dim/);
});

test("robots.txt and sitemap protect crawl budget on live and PTR", () => {
  const robots = readFileSync(new URL("../site/templates/robots.txt", import.meta.url), "utf-8");
  const sitemap = readFileSync(new URL("../site/templates/sitemap.xml", import.meta.url), "utf-8");
  const base = readFileSync(new URL("../site/templates/base.html", import.meta.url), "utf-8");

  assert.match(robots, /build_info\.is_ptr/);
  assert.match(robots, /Disallow: \/gamedata\/mods\//);
  assert.match(robots, /Sitemap:/);
  assert.match(sitemap, /not \(build_info and build_info\.is_ptr\)/);
  assert.match(base, /href="https:\/\/hots-ptr\.epixors\.com" rel="nofollow"/);
});

test("hidden datamining gamedata links carry rel=nofollow", () => {
  for (const path of [
    "../site/templates/heroes/single.html",
    "../site/templates/components/heroes.html",
    "../site/templates/components/battlegrounds.html",
    "../site/templates/battlegrounds/single.html",
    "../site/templates/experience.html",
    "../site/templates/minions-and-mercs.html",
  ]) {
    const source = readFileSync(new URL(path, import.meta.url), "utf-8");
    const gdAnchors = source.match(/<a\b[^>]*href="[^"]*gamedata\/[^"]*"[^>]*>/g) ?? [];
    assert.ok(gdAnchors.length > 0, `expected gamedata anchors in ${path}`);
    for (const anchor of gdAnchors) {
      assert.match(anchor, /\brel="nofollow"/, `expected rel="nofollow" on ${anchor} in ${path}`);
    }
  }
});

test("homepage and /heroes/ are differentiated with distinct headings and structured data", () => {
  const base = readFileSync(new URL("../site/templates/base.html", import.meta.url), "utf-8");
  const home = readFileSync(new URL("../site/templates/index.html", import.meta.url), "utf-8");
  const heroesList = readFileSync(new URL("../site/templates/heroes/list.html", import.meta.url), "utf-8");
  const heroSingle = readFileSync(new URL("../site/templates/heroes/single.html", import.meta.url), "utf-8");

  assert.match(base, /<meta property="og:title" content="\{% block og_title %\}/);
  assert.match(base, /"sameAs":\[/);
  assert.match(base, /<nav class="footer-nav" aria-label="Footer">/);

  assert.match(home, /class="panel home-hub"/);
  assert.match(home, /heading_tag="h2"/);
  assert.match(heroesList, /heading="Heroes of the Storm Heroes"/);
  assert.match(heroSingle, /\{% block og_title %\}/);
});

test("interactive tool pages include WebApplication JSON-LD and descriptive static copy", () => {
  for (const [templatePath, contentPath] of [
    ["../site/templates/draft.html", "../site/content/draft.md"],
    ["../site/templates/stats.html", "../site/content/stats.md"],
    ["../site/templates/stats.html", "../site/content/stats-personal.md"],
    ["../site/templates/replay.html", "../site/content/replay.md"],
  ]) {
    const tpl = readFileSync(new URL(templatePath, import.meta.url), "utf-8");
    const md = readFileSync(new URL(contentPath, import.meta.url), "utf-8");
    assert.match(tpl, /"@type":"WebApplication"/);
    assert.match(tpl, /page\.content \| safe/);
    const body = md.split("+++").slice(2).join("+++").trim();
    assert.ok(body.length > 150, `expected static SEO body copy in ${contentPath}`);
  }

  const nexus = readFileSync(new URL("../site/templates/lost-in-the-nexus.html", import.meta.url), "utf-8");
  assert.match(nexus, /"@type":"WebApplication"/);

  const experience = readFileSync(new URL("../site/templates/experience.html", import.meta.url), "utf-8");
  assert.match(experience, /"@type":"WebApplication"/);
  assert.doesNotMatch(experience, /I won't repeat it here/);

  const guide = readFileSync(new URL("../site/templates/guides/single.html", import.meta.url), "utf-8");
  assert.match(guide, /"@type":"TechArticle"/);
});

