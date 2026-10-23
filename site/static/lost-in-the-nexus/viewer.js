const view = document.getElementById('nexus-view');
const status = document.getElementById('nexus-status');
const picker = document.getElementById('nexus-map');
const shadowBox = document.getElementById('nexus-shadows');
const SHADOWS = 'hotsixors.nexus.shadows';
const particleBox = document.getElementById('nexus-particles');
const PARTICLES = 'hotsixors.nexus.particles';
const streamerBox = document.getElementById('nexus-streamer');
const STREAMER = 'ng-streamer-mode';

// Geometry lives in an R2 bucket rather than alongside the page: it is hundreds
// of megabytes over tens of thousands of files. The indexes store site-absolute
// paths, so everything is resolved through here; an empty base is same-origin,
// which is what a local build serves.
const ASSETS = document.querySelector('.nexus-page')?.dataset.nexusAssets || '';

const params = new URLSearchParams(location.search);

function setStatus(text) {
  status.hidden = !text;
  status.textContent = text || '';
}

function fetchJson(url) {
  return fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
}

// Both indexes are a few kilobytes. Reading them here rather than through the
// scene keeps three.js out of the page until a battleground is picked.
const [maps, terrainIndex] = await Promise.all([
  fetchJson(`${ASSETS}/lost-in-the-nexus/maps3d/index.json`).then((v) => v || {}),
  fetchJson(`${ASSETS}/lost-in-the-nexus/terrain/index.json`).then((v) => v || {}),
]);

maps['sandbox-grid'] ||= { name: 'Blank grid', bytes: 1 };

let nexus = null;
let scenePromise = null;
let board = null;
let loadedSlug = null;

// ~900 KB of three.js and its examples, so it waits for a real request.
function sceneReady() {
  scenePromise ||= (async () => {
    setStatus('Loading viewer…');
    const { createNexusScene } = await import('/lost-in-the-nexus/nexus-scene.js');
    nexus = await createNexusScene({
      view,
      assets: ASSETS,
      pitch: Number(params.get('pitch')) || 55,
      hotkeys: {
        c: () => nexus.swapCamera(),
        g: () => nexus.hotsCamera(),
        h: () => setShadows(!nexus.shadowsEnabled()),
        b: () => nexus.setBloom(!nexus.bloomEnabled()),
        r: () => nexus.resetCamera(),
      },
    });
    nexus.setShadows(shadowsWanted);
    nexus.setParticles(particlesWanted);
    if (stagesBox.checked) setStages(true);
    nexus.setStats(statsBox.checked);
    return nexus;
  })();
  return scenePromise;
}

async function loadMap(slug) {
  const scene = await sceneReady();
  stageView?.close();
  const ok = await scene.loadMap(slug, setStatus);
  if (!ok) return;
  scene.frame({
    span: params.has('span') ? Number(params.get('span')) || undefined : undefined,
    cx: params.has('cx') ? Number(params.get('cx')) : undefined,
    cy: params.has('cy') ? Number(params.get('cy')) : undefined,
    flat: params.get('cam') === 'flat',
  });
  status.hidden = true;
  loadedSlug = slug;
  board?.mapLoaded(slug);
}

function remember(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Private mode: the choice lasts this visit.
  }
}

function setShadows(on) {
  shadowsWanted = on;
  nexus?.setShadows(on);
  shadowBox.checked = on;
  remember(SHADOWS, on);
}

function setParticles(on) {
  particlesWanted = on;
  nexus?.setParticles(on);
  particleBox.checked = on;
  remember(PARTICLES, on);
}

window.__nexusProbe = () => nexus?.probe();

function megabytes(slug) {
  const bytes = (maps[slug]?.bytes || 0) + (terrainIndex[slug]?.bytes || 0);
  return bytes ? `${Math.round(bytes / 1e6)} MB` : 'tens of megabytes';
}

// Standard battlegrounds plus Snow Brawl and Garden of Terror Classic.
const FEATURED_MAP_SLUGS = new Set([
  'alterac-pass',
  'battlefield-of-eternity',
  'blackhearts-bay',
  'braxis-holdout',
  'cursed-hollow',
  'dragon-shire',
  'garden-of-terror',
  'hanamura-temple',
  'haunted-mines',
  'infernal-shrines',
  'sky-temple',
  'tomb-of-the-spider-queen',
  'towers-of-doom',
  'volskaya-foundry',
  'warhead-junction',
  'snow-brawl',
  'garden-of-terror-classic',
]);

const wanted = params.get('map');
const byName = (a, b) => (maps[a].name || a).localeCompare(maps[b].name || b);
const isSandbox = (slug) => slug.startsWith('sandbox-');
const featured = Object.keys(maps).filter((slug) => FEATURED_MAP_SLUGS.has(slug)).sort(byName);
const rest = Object.keys(maps).filter((slug) => !FEATURED_MAP_SLUGS.has(slug) && !isSandbox(slug)).sort(byName);
const slugs = [...featured, ...rest];
// Placeholder: nothing downloads until a battleground is picked. Disabled so it
// cannot be re-selected once the viewer holds a map.
const placeholder = new Option('Select a map…', '');
placeholder.disabled = true;
picker.add(placeholder);
for (const slug of featured) {
  picker.add(new Option(`${maps[slug].name || slug} (${megabytes(slug)})`, slug));
}
if (featured.length && rest.length) {
  const sep = new Option('--------', '', false, false);
  sep.disabled = true;
  picker.add(sep);
}
for (const slug of rest) {
  picker.add(new Option(`${maps[slug].name || slug} (${megabytes(slug)})`, slug));
}
picker.value = maps[wanted] ? wanted : '';

const AUTOLOAD = 'hotsixors.nexus.autoload';
const gate = document.getElementById('nexus-gate');
const gateButton = document.getElementById('nexus-gate-load');
const gateRemember = document.getElementById('nexus-gate-remember');

function describeGate() {
  gateButton.textContent = `Load ${maps[picker.value]?.name || picker.value} (${megabytes(picker.value)})`;
}

function start(slug) {
  const next = new URLSearchParams(location.search);
  next.set('map', slug);
  history.replaceState(null, '', `?${next}`);
  loadMap(slug);
}

// The gate is a per-pick warning now, so an unloaded viewer costs nothing.
function requestMap(slug) {
  if (readAutoload()) {
    gate.hidden = true;
    start(slug);
    return;
  }
  describeGate();
  setStatus('');
  gate.hidden = false;
}

picker.onchange = () => {
  // Keeping focus would send WASD into the dropdown.
  picker.blur();
  requestMap(picker.value);
};

gateButton.onclick = () => {
  if (gateRemember.checked) remember(AUTOLOAD, true);
  gate.hidden = true;
  start(picker.value);
};

shadowBox.onchange = () => {
  // Keeping focus would send WASD into the checkbox.
  shadowBox.blur();
  setShadows(shadowBox.checked);
};

particleBox.onchange = () => {
  // Keeping focus would send WASD into the checkbox.
  particleBox.blur();
  setParticles(particleBox.checked);
};

streamerBox.onchange = () => {
  // Keeping focus would send WASD into the checkbox.
  streamerBox.blur();
  remember(STREAMER, streamerBox.checked ? '1' : '0');
};
try {
  streamerBox.checked = localStorage.getItem(STREAMER) === '1';
} catch {
  // Private mode: default off.
}

{
  const button = document.getElementById('nexus-settings');
  const panel = document.getElementById('nexus-settings-panel');
  const setOpen = (open) => {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.classList.toggle('is-on', open);
  };
  button.onclick = (e) => {
    e.stopPropagation();
    button.blur();
    setOpen(panel.hidden);
  };
  panel.onclick = (e) => e.stopPropagation();
  addEventListener('click', () => setOpen(false));
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setOpen(false);
  });
}

let shadowsWanted = true;
try {
  shadowsWanted = localStorage.getItem(SHADOWS) !== 'false';
} catch {
  // Private mode: default on.
}
setShadows(shadowsWanted);

let particlesWanted = false;
try {
  particlesWanted = localStorage.getItem(PARTICLES) === 'true';
} catch {
  // Private mode: default off.
}
setParticles(particlesWanted);

// Everything the guessing game needs loads on demand.
const gameButton = document.getElementById('nexus-game');

const stagesBox = document.getElementById('nexus-stages-toggle');
let stageView = null;

// Waits for a loaded scene; sceneReady applies the switch once there is one.
async function setStages(on) {
  stagesBox.checked = on;
  if (!nexus || (!on && !stageView)) return;
  if (!stageView) {
    const { createStageView } = await import('/lost-in-the-nexus/nexus-debug.js');
    stageView ||= createStageView({
      nexus,
      overlay: document.getElementById('nexus-inspect'),
      hint: document.getElementById('nexus-inspect-hint'),
    });
  }
  stageView.setEnabled(stagesBox.checked);
}

stagesBox.onchange = () => {
  // Keeping focus would send WASD into the checkbox.
  stagesBox.blur();
  setStages(stagesBox.checked);
};

const STATS = 'hotsixors.nexus.stats';
const statsBox = document.getElementById('nexus-stats-toggle');
const statsPanel = document.getElementById('nexus-stats');
let statsTicker = 0;

function setStats(on) {
  statsBox.checked = on;
  statsPanel.hidden = !on;
  remember(STATS, on);
  nexus?.setStats(on);
  clearInterval(statsTicker);
  if (!on) return;
  statsTicker = setInterval(() => {
    statsPanel.textContent = nexus?.statsText() || 'Waiting for a map…';
  }, 500);
}

statsBox.onchange = () => {
  // Keeping focus would send WASD into the checkbox.
  statsBox.blur();
  setStats(statsBox.checked);
};
try {
  setStats(localStorage.getItem(STATS) === 'true');
} catch {
  // Private mode: default off.
}

let gameStarted = false;
async function startGame(lobbyCode) {
  if (gameStarted) return;
  gameStarted = true;
  gameButton.hidden = true;
  boardButton.hidden = true;
  gate.hidden = true;
  const scene = await sceneReady();
  status.hidden = true;
  setStages(false);
  const { createNexusGame } = await import('/lost-in-the-nexus/nexus-game.js');
  createNexusGame({ nexus: scene, page: document.querySelector('.nexus-page'), lobbyCode, setStatus });
}
gameButton.onclick = () => {
  gameButton.blur();
  startGame(null);
};

const boardButton = document.getElementById('nexus-board');
async function startBoard(lobbyCode) {
  if (gameStarted) return;
  gameStarted = true;
  gameButton.hidden = true;
  boardButton.hidden = true;
  const scene = await sceneReady();
  if (!loadedSlug) setStatus('');
  const { createNexusBoard } = await import('/lost-in-the-nexus/nexus-board.js');
  board = createNexusBoard({
    nexus: scene,
    page: document.querySelector('.nexus-page'),
    view,
    lobbyCode,
    currentMap: () => loadedSlug,
    // A joiner asked for this map by joining, so the size warning is skipped.
    openMap: (slug) => {
      if (!maps[slug]) return;
      picker.value = slug;
      gate.hidden = true;
      start(slug);
    },
    lockPicker: (on) => {
      picker.disabled = on;
    },
  });
}
boardButton.onclick = () => {
  boardButton.blur();
  startBoard(null);
};

if (!slugs.length) {
  setStatus('No battlegrounds available.');
} else if (params.get('game')) {
  await startGame(params.get('game'));
} else if (params.get('board')) {
  await startBoard(params.get('board'));
} else if (picker.value) {
  requestMap(picker.value);
} else {
  setStatus('Select a map.');
}

function readAutoload() {
  try {
    return localStorage.getItem(AUTOLOAD) === 'true';
  } catch {
    // Private mode: ask every time.
    return false;
  }
}
