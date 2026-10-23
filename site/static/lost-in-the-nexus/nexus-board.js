import { createNet } from '/draft/draft-net.js';
import { createStorage } from '/draft/draft-storage.js';
import { createGameUi, el, noticePanel } from '/lost-in-the-nexus/nexus-game-ui.js';
import { createBoardScene } from '/lost-in-the-nexus/nexus-board-scene.js';
import { findAbility, loadBoardAbilities, slotColor, slotKey, threatRings, unitKit } from '/lost-in-the-nexus/nexus-board-abilities.js';
import {
  allowed,
  applyOp,
  canEdit,
  createHistory,
  emptyBoard,
  nextHost,
  validOp,
} from '/lost-in-the-nexus/nexus-board-state.js';

const APP_ID = 'hotsixors-nexus-board';
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PLAYER_COLORS = ['#e6474c', '#4c9be6', '#4cd97a', '#e6b93c', '#b073e6', '#e67ba3', '#3ddbd0', '#e68a3c'];
const INK_COLORS = ['#ffffff', '#f7de0e', '#3f7bff', '#e0383e', '#4cd97a'];
const INK_WIDTH = 0.6;
const JOIN_TIMEOUT_MS = 5000;
const DRAG_SEND_MS = 50;
const INK_SEND_MS = 80;
const CAM_SEND_MS = 250;
const CAM_HEARTBEAT_MS = 2000;
const PING_GAP_MS = 1000;
const LOCK_MS = 5000;
const TURN_STEP = Math.PI / 12;
const CAST_PREVIEW = '~cast';
const FOLLOW_RATE = 6;
const EDGE_PAD = 36;

function genCode() {
  let out = '';
  for (let i = 0; i < 4; i++) out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return out;
}

const typing = (node) => node?.isContentEditable || node?.matches?.('input, textarea, select');

// Two short tones, made on the spot so the page ships no audio.
let audio = null;
function chime() {
  try {
    audio ||= new AudioContext();
    const now = audio.currentTime;
    for (const [at, freq] of [[0, 880], [0.09, 1320]]) {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + at);
      gain.gain.exponentialRampToValueAtTime(0.12, now + at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.16);
      osc.connect(gain).connect(audio.destination);
      osc.start(now + at);
      osc.stop(now + at + 0.18);
    }
  } catch {
    // No audio device or autoplay blocked.
  }
}

export function createNexusBoard({ nexus, page, view, lobbyCode, openMap, currentMap, lockPicker }) {
  const storage = createStorage();
  const ui = createGameUi({ page });
  if (!document.querySelector('link[data-nexus-board]')) {
    document.head.append(el('link', { rel: 'stylesheet', href: '/lost-in-the-nexus/nexus-board.css', 'data-nexus-board': true }));
  }
  const drawn = createBoardScene(nexus);
  const canvas = view.querySelector('canvas');
  const streamerMode = localStorage.getItem('ng-streamer-mode') === '1';

  let net = null;
  let selfPeerId = null;
  let hostPeerId = null;
  let isHost = false;
  let joined = false;
  let myName = '';
  let code = lobbyCode || '';
  let board = emptyBoard();
  let players = []; // { peerId, name, color }, join order
  let seq = 0;
  const undoLog = createHistory();
  let loadedMap = currentMap();
  let requestedMap = null;
  let idCounter = 0;

  let tool = 'select';
  let inkColor = null;
  let placing = null; // { unit, team }
  let placeTeam = 0;
  let selected = null;
  let threatOn = false;
  let armed = null; // { id, ability }
  let gesture = null;
  let following = true;
  let camShot = null;
  let lastPingAt = 0;
  const pingTimes = new Map();
  const locks = new Map(); // mini id -> { by, at }
  const previews = new Map(); // stroke id -> last update time
  const castPreviews = new Set(); // cast ids drawn from a live drag, not from state

  const me = () => players.find((p) => p.peerId === selfPeerId);
  const colorOf = (peerId) => players.find((p) => p.peerId === peerId)?.color || '#ffffff';
  const nameOf = (peerId) => players.find((p) => p.peerId === peerId)?.name || '?';
  const iCanEdit = () => joined && canEdit(board, selfPeerId, hostPeerId);
  const newId = () => `${selfPeerId.slice(0, 8)}${(++idCounter).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  // --- layout ---------------------------------------------------------------

  const layer = el('div', { class: 'nb' });
  const roster = el('aside', { class: 'nb-roster' });
  const toolbar = el('div', { class: 'nb-toolbar' });
  const hint = el('div', { class: 'nb-hint' });
  const picker = el('aside', { class: 'nb-picker', hidden: true });
  const arrows = el('div', { class: 'nb-arrows' });
  const abilityBar = el('div', { class: 'nb-abilities', hidden: true });
  const bottom = el('div', { class: 'nb-bottom' }, [abilityBar, hint, toolbar]);
  layer.append(roster, picker, arrows, bottom);
  page.append(layer);
  page.classList.add('is-board');

  // --- network --------------------------------------------------------------

  function broadcast(msg, target) {
    net?.sendEvent({ seq: ++seq, ...msg }, target);
  }

  function shout(msg) {
    net?.sendEvent(msg);
  }

  function toHost(msg) {
    if (!net) return;
    if (hostPeerId) net.sendCommand(msg, hostPeerId);
    else net.sendCommand(msg);
  }

  async function connect() {
    net = await createNet({
      lobbyCode: code,
      appId: APP_ID,
      onCommand: handleCommand,
      onEvent: handleEvent,
      onPeers: handlePeers,
    });
    selfPeerId = net.peerId;
  }

  function fullState() {
    return { kind: 'state', host: selfPeerId, board, players };
  }

  function hostApply(op, author, { remember = true } = {}) {
    if (!validOp(op) || !allowed(board, op, author, hostPeerId)) return;
    const { state, inverse } = applyOp(board, op);
    if (remember) undoLog.push(author, inverse);
    commit(state);
    broadcast({ kind: 'op', op, by: author });
  }

  function submit(op) {
    if (isHost) hostApply(op, selfPeerId);
    else toHost({ kind: 'op', op });
  }

  function undo() {
    if (!iCanEdit()) return;
    if (!isHost) {
      toHost({ kind: 'undo' });
      return;
    }
    const inverse = undoLog.pop(selfPeerId);
    if (inverse) hostApply(inverse, selfPeerId, { remember: false });
  }

  function handleCommand(msg, from) {
    if (!isHost || !msg?.kind) return;
    switch (msg.kind) {
      case 'hello': {
        const name = String(msg.name || 'Player').slice(0, 18);
        const known = players.find((p) => p.peerId === from);
        if (known) known.name = name;
        else {
          const used = new Set(players.map((p) => p.color));
          const color = PLAYER_COLORS.find((c) => !used.has(c)) || PLAYER_COLORS[players.length % PLAYER_COLORS.length];
          players = [...players, { peerId: from, name, color }];
        }
        broadcast({ kind: 'players', players });
        broadcast(fullState(), from);
        renderRoster();
        break;
      }
      case 'op':
        hostApply(msg.op, from);
        break;
      case 'undo': {
        if (!canEdit(board, from, hostPeerId)) return;
        const inverse = undoLog.pop(from);
        if (inverse) hostApply(inverse, from, { remember: false });
        break;
      }
      default:
    }
  }

  function handleEvent(msg, from) {
    if (!msg?.kind) return;
    if (typeof msg.seq === 'number') {
      if (msg.kind === 'state') {
        if (msg.host !== from || (hostPeerId && hostPeerId !== from)) return;
        hostPeerId = from;
        players = Array.isArray(msg.players) ? msg.players : players;
        commit(msg.board || emptyBoard(), { replay: true });
        if (!joined) {
          joined = true;
          clearTimeout(joinTimer);
          ui.setPanel(null);
          nexus.setFlyEnabled(true);
        }
        renderAll();
        return;
      }
      if (from !== hostPeerId) return;
      if (msg.kind === 'op' && validOp(msg.op)) commit(applyOp(board, msg.op).state);
      else if (msg.kind === 'players' && Array.isArray(msg.players)) {
        players = msg.players;
        renderRoster();
      }
      return;
    }
    if (!players.some((p) => p.peerId === from)) return;
    switch (msg.kind) {
      case 'ping':
        receivePing(from, msg);
        break;
      case 'drag':
        if (!canEdit(board, from, hostPeerId) || !board.minis[msg.id]) return;
        if (![msg.x, msg.y, msg.r].every(Number.isFinite)) return;
        locks.set(msg.id, { by: from, at: performance.now() });
        drawn.setLock(msg.id, colorOf(from));
        drawn.setMini(msg.id, { ...board.minis[msg.id], x: msg.x, y: msg.y, r: msg.r });
        break;
      case 'drop':
        releaseLock(msg.id);
        break;
      case 'castdrag': {
        const cast = board.casts[msg.id];
        const ability = cast && castAbility(cast);
        if (!canEdit(board, from, hostPeerId) || !ability || cast.target || ![msg.x, msg.y].every(Number.isFinite)) return;
        castPreviews.add(msg.id);
        drawn.setCast(msg.id, { ...cast, x: msg.x, y: msg.y, ability }, { preview: true });
        break;
      }
      case 'castdrop':
        if (castPreviews.has(msg.id)) drawCasts();
        break;
      case 'ink': {
        if (!canEdit(board, from, hostPeerId) || board.strokes[msg.id]) return;
        const op = { t: 'stroke', id: msg.id, kind: msg.shape, color: msg.color, width: INK_WIDTH, points: msg.points };
        if (!validOp(op)) return;
        previews.set(msg.id, performance.now());
        drawn.setStroke(msg.id, op, { preview: true });
        break;
      }
      case 'cam':
        if (from !== hostPeerId || !msg.shot) return;
        camShot = msg.shot;
        break;
      default:
    }
  }

  function releaseLock(id) {
    locks.delete(id);
    drawn.setLock(id, null);
    if (board.minis[id]) drawn.setMini(id, board.minis[id]);
  }

  let joinTimer = null;
  function handlePeers(event) {
    if (event?.kind === 'join') {
      if (!isHost && !joined) toHost({ kind: 'hello', name: myName });
      return;
    }
    if (event?.kind !== 'leave') return;
    const leaving = event.peerId;
    for (const [id, lock] of locks) if (lock.by === leaving) releaseLock(id);
    if (leaving === hostPeerId) {
      const heir = nextHost(players, leaving);
      players = players.filter((p) => p.peerId !== leaving);
      hostPeerId = heir;
      if (heir === selfPeerId) becomeHost();
      renderAll();
      return;
    }
    if (!isHost) return;
    players = players.filter((p) => p.peerId !== leaving);
    if (board.editors.includes(leaving)) hostApply({ t: 'grant', peerId: leaving, edit: false }, selfPeerId);
    broadcast({ kind: 'players', players });
    renderRoster();
  }

  function becomeHost() {
    isHost = true;
    hostPeerId = selfPeerId;
    seq = Math.max(seq, net.getLastSeenSeq());
    undoLog.reset();
    lockPicker(false);
    broadcast(fullState());
    toast('The host left. You are the host now.');
  }

  // --- state -> scene -------------------------------------------------------

  // `replay` marks a whole-board sync, whose casts show their end state rather than play.
  function commit(next, { replay = false } = {}) {
    const prev = board;
    board = next;
    if (board.map && board.map !== loadedMap && board.map !== requestedMap) {
      requestedMap = board.map;
      openMap(board.map);
    }
    for (const id of drawn.miniIds()) if (!board.minis[id]) drawn.removeMini(id);
    for (const [id, mini] of Object.entries(board.minis)) {
      if (prev.minis[id] === mini && drawn.miniData(id)) continue;
      if (locks.has(id) && locks.get(id).by !== selfPeerId) continue;
      drawn.setMini(id, { ...mini, radius: radii[mini.unit] });
    }
    for (const id of drawn.strokeIds()) {
      if (!board.strokes[id] && !previews.has(id)) drawn.removeStroke(id);
    }
    for (const [id, stroke] of Object.entries(board.strokes)) {
      if (prev.strokes[id] === stroke && !previews.has(id) && drawn.strokeIds().includes(id)) continue;
      previews.delete(id);
      drawn.setStroke(id, stroke);
    }
    drawCasts(prev, replay);
    if (selected && !board.minis[selected]) select(null);
    if (prev.editors !== board.editors || prev.map !== board.map) renderAll();
  }

  function castAbility(cast) {
    const caster = board.minis[cast.mini];
    return caster ? findAbility(kitOf(caster.unit), cast.abil) : null;
  }

  function drawCasts(prev = null, replay = true) {
    for (const id of drawn.castIds()) if (id !== CAST_PREVIEW && !board.casts[id]) drawn.removeCast(id);
    for (const [id, cast] of Object.entries(board.casts)) {
      if (prev && prev.casts[id] === cast && drawn.castIds().includes(id) && !castPreviews.has(id)) continue;
      // A drag ends with castPreviews set, so only fresh casts and recasts play.
      const play = !replay && Boolean(prev) && !castPreviews.has(id);
      castPreviews.delete(id);
      const ability = castAbility(cast);
      if (ability) drawn.setCast(id, { ...cast, ability }, { play });
    }
  }

  // --- heroes ---------------------------------------------------------------

  let radii = {};
  let unitHeroes = {};
  let abilityData = { heroes: {}, units: {} };
  let heroList = [];
  const heroesReady = (async () => {
    const [units, draft, abilities] = await Promise.all([
      nexus.heroIndex(),
      fetch('/draft/draft-data.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      loadBoardAbilities(),
    ]);
    abilityData = abilities;
    radii = Object.fromEntries(Object.entries(units).map(([unit, u]) => [unit, u.radius]));
    unitHeroes = Object.fromEntries(Object.entries(units).map(([unit, u]) => [unit, u.hero]));
    const byHero = new Map();
    for (const [unit, u] of Object.entries(units)) {
      if (!byHero.has(u.hero)) byHero.set(u.hero, []);
      byHero.get(u.hero).push(unit);
    }
    heroList = (draft?.heroes || [])
      .filter((h) => byHero.has(h.id))
      .map((h) => {
        const list = byHero.get(h.id).sort((a, b) => Number(!a.startsWith('Hero')) - Number(!b.startsWith('Hero')) || a.length - b.length);
        const variants = list.map((unit) => ({ unit, label: variantLabel(unit, h) }));
        return { ...h, variants };
      });
    for (const [id, mini] of Object.entries(board.minis)) drawn.setMini(id, { ...mini, radius: radii[mini.unit] });
    refreshThreat();
    renderAbilityBar();
    drawCasts();
  })();

  const kitOf = (unit) => unitKit(abilityData, unit, unitHeroes[unit]);

  function refreshThreat() {
    const mini = threatOn && selected && board.minis[selected];
    drawn.setThreat(mini ? { id: selected, rings: threatRings(kitOf(mini.unit), radii[mini.unit]) } : null);
  }

  function toggleThreat() {
    threatOn = !threatOn;
    refreshThreat();
    renderToolbar();
  }

  // HeroDVaMech -> "Mech"; the hero's own unit reads as the hero's name.
  function variantLabel(unit, hero) {
    const bare = unit.replace(/^Hero/, '');
    const trimmed = bare.replace(new RegExp(`^${hero.id}`, 'i'), '');
    return trimmed ? trimmed.replace(/([a-z])([A-Z])/g, '$1 $2') : hero.name;
  }

  function renderPicker() {
    const search = el('input', { class: 'input ng-input nb-search', type: 'search', placeholder: 'Search heroes' });
    const grid = el('div', { class: 'nb-grid' });
    const variantsRow = el('div', { class: 'nb-variants' });
    const teamRow = el('div', { class: 'nb-team' }, [0, 1].map((team) => el('button', {
      class: `nb-team__btn nb-team__btn--${team ? 'red' : 'blue'}${placeTeam === team ? ' is-on' : ''}`,
      text: team ? 'Red' : 'Blue',
      onClick: () => {
        placeTeam = team;
        if (placing) placing.team = team;
        renderPicker();
      },
    })));
    const choose = (hero, unit) => {
      placing = { unit, team: placeTeam, name: hero.name };
      setTool('select');
      renderHint();
    };
    const fill = () => {
      const query = search.value.trim().toLowerCase();
      grid.replaceChildren(...heroList
        .filter((h) => !query || h.name.toLowerCase().includes(query))
        .map((h) => el('button', {
          class: 'nb-hero' + (placing && h.variants.some((v) => v.unit === placing.unit) ? ' is-on' : ''),
          title: h.name,
          onClick: () => {
            if (h.variants.length === 1) {
              variantsRow.replaceChildren();
              choose(h, h.variants[0].unit);
              fill();
              return;
            }
            variantsRow.replaceChildren(
              el('span', { class: 'ng-muted', text: h.name }),
              ...h.variants.map((v) => el('button', {
                class: 'btn btn--sm',
                text: v.label,
                onClick: () => {
                  choose(h, v.unit);
                  fill();
                },
              }))
            );
          },
        }, [
          el('img', { src: `/images/heroportraits/${h.portrait}`, alt: '', loading: 'lazy' }),
          el('span', { text: h.name }),
        ])));
    };
    search.oninput = fill;
    search.onkeydown = (e) => e.stopPropagation();
    fill();
    picker.replaceChildren(
      el('div', { class: 'nb-picker__head' }, [
        el('strong', { text: 'Add a hero' }),
        el('button', { class: 'btn btn--sm ng-btn--quiet', text: 'Close', onClick: () => togglePicker(false) }),
      ]),
      teamRow,
      search,
      variantsRow,
      grid,
    );
    if (!heroList.length) heroesReady.then(() => !picker.hidden && renderPicker());
  }

  function togglePicker(open = picker.hidden) {
    picker.hidden = !open;
    if (open) renderPicker();
    else placing = null;
    renderToolbar();
    renderHint();
  }

  // --- roster, toolbar, hint ------------------------------------------------

  function toast(text) {
    const node = el('div', { class: 'nb-toast', text });
    layer.append(node);
    setTimeout(() => node.remove(), 3500);
  }

  let rosterCollapsed = matchMedia('(max-width: 700px)').matches;
  function renderRoster() {
    const link = `${location.origin}${location.pathname}?board=${code}`;
    const copy = el('button', { class: 'btn btn--sm', text: 'Copy invite link' });
    copy.onclick = () => navigator.clipboard?.writeText(link).then(() => { copy.textContent = 'Copied'; });
    roster.classList.toggle('is-collapsed', rosterCollapsed);
    roster.replaceChildren(
      el('button', {
        class: 'nb-roster__head',
        'aria-expanded': String(!rosterCollapsed),
        title: rosterCollapsed ? 'Show players' : 'Hide players',
        onClick: () => {
          rosterCollapsed = !rosterCollapsed;
          renderRoster();
        },
      }, [
        el('strong', { text: `Tactics board · ${players.length}` }),
        el('span', { class: 'nb-code', text: streamerMode ? '••••' : code }),
      ]),
      el('ul', { class: 'nb-people' }, players.map((p) => {
        const host = p.peerId === hostPeerId;
        const editor = board.editors.includes(p.peerId);
        return el('li', { class: 'nb-person' + (p.peerId === selfPeerId ? ' is-self' : '') }, [
          el('span', { class: 'nb-dot', style: { background: p.color } }),
          el('span', { class: 'nb-person__name', text: p.name }),
          host ? el('span', { class: 'ng-tag', text: 'host' }) : null,
          !host && isHost ? el('button', {
            class: 'nb-edit' + (editor ? ' is-on' : ''),
            text: editor ? 'Can edit' : 'View only',
            title: editor ? 'Take edit access away' : 'Let them move heroes and draw',
            onClick: () => hostApply({ t: 'grant', peerId: p.peerId, edit: !editor }, selfPeerId),
          }) : null,
          !host && !isHost && editor ? el('span', { class: 'ng-tag', text: 'editor' }) : null,
        ]);
      })),
      el('div', { class: 'nb-roster__actions' }, [
        copy,
        el('button', { class: 'btn btn--sm ng-btn--quiet', text: 'Leave', onClick: leave }),
      ]),
    );
  }

  function toolButton(name, label, key) {
    return el('button', {
      class: 'nb-tool' + (tool === name && !placing ? ' is-on' : ''),
      title: `${label} (${key})`,
      text: label,
      onClick: () => setTool(name),
    });
  }

  function threatButton() {
    return el('button', {
      class: 'nb-tool' + (threatOn ? ' is-on' : ''),
      text: 'Ranges',
      title: 'Show attack and ability ranges (T)',
      onClick: toggleThreat,
    });
  }

  function renderToolbar() {
    const editing = iCanEdit();
    const hasMap = Boolean(loadedMap);
    const items = [];
    if (editing && hasMap) {
      items.push(
        toolButton('select', 'Move', '1'),
        toolButton('pen', 'Pen', '2'),
        toolButton('arrow', 'Arrow', '3'),
        toolButton('erase', 'Eraser', '4'),
        el('span', { class: 'nb-sep' }),
        el('span', { class: 'nb-swatches' }, [null, ...INK_COLORS].map((c) => el('button', {
          class: 'nb-swatch' + (inkColor === c ? ' is-on' : ''),
          title: c ? 'Ink colour' : 'Your own colour',
          style: { background: c || colorOf(selfPeerId) },
          onClick: () => {
            inkColor = c;
            renderToolbar();
          },
        }))),
        el('span', { class: 'nb-sep' }),
        el('button', { class: 'nb-tool' + (!picker.hidden ? ' is-on' : ''), text: 'Heroes', onClick: () => togglePicker() }),
        el('button', { class: 'nb-tool', text: 'Undo', title: 'Undo your last change (Ctrl+Z)', onClick: undo }),
      );
      if (selected) {
        items.push(
          el('span', { class: 'nb-sep' }),
          threatButton(),
          el('button', { class: 'nb-tool', text: '⟲', title: 'Turn left ([)', onClick: () => turnSelected(TURN_STEP) }),
          el('button', { class: 'nb-tool', text: '⟳', title: 'Turn right (])', onClick: () => turnSelected(-TURN_STEP) }),
          el('button', { class: 'nb-tool', text: 'Remove', title: 'Remove (Delete)', onClick: removeSelected }),
        );
      }
      if (isHost) {
        items.push(el('span', { class: 'nb-sep' }), el('button', {
          class: 'nb-tool',
          text: 'Clear',
          title: 'Remove every hero and drawing',
          onClick: () => submit({ t: 'clear' }),
        }));
      }
      items.push(el('span', { class: 'nb-sep' }));
    }
    if (hasMap) items.push(toolButton('ping', 'Ping', '5'));
    if (selected && !editing) items.push(threatButton());
    if (!isHost && joined) {
      items.push(el('button', {
        class: 'nb-tool' + (following ? ' is-on' : ''),
        text: following ? 'Following host' : 'Follow host',
        onClick: () => setFollowing(!following),
      }));
    }
    toolbar.replaceChildren(...items);
    toolbar.hidden = !items.length;
  }

  function renderHint() {
    let text = '';
    if (!loadedMap) text = isHost ? 'Pick a map to start the board.' : 'Waiting for the host to pick a map.';
    else if (placing) text = `Click the map to place ${placing.name}. Esc to stop.`;
    else if (armed) text = armed.ability.kind === 'unit'
      ? `Click a hero to cast ${armed.ability.name}. Esc to stop.`
      : `Click the map to cast ${armed.ability.name}. Esc to stop.`;
    else if (tool === 'pen') text = 'Drag to draw.';
    else if (tool === 'arrow') text = 'Drag to draw an arrow.';
    else if (tool === 'erase') text = 'Click or drag over a drawing to erase it.';
    else if (tool === 'ping') text = 'Click the map to ping everyone.';
    else if (iCanEdit()) text = 'Drag a hero to move it. Alt+click to ping.';
    else text = 'Alt+click to ping. The host can give you edit access.';
    hint.textContent = text;
  }

  function renderAll() {
    renderRoster();
    renderToolbar();
    renderAbilityBar();
    renderHint();
    if (!iCanEdit() && !picker.hidden) togglePicker(false);
    if (!iCanEdit() && ['pen', 'arrow', 'erase'].includes(tool)) setTool('select');
  }

  function setTool(name) {
    tool = name;
    if (name !== 'select') placing = null;
    renderToolbar();
    renderHint();
  }

  function select(id) {
    if (id !== selected && armed) {
      armed = null;
      drawn.removeCast(CAST_PREVIEW);
    }
    selected = id;
    drawn.setSelected(id);
    refreshThreat();
    renderToolbar();
    renderAbilityBar();
    renderHint();
  }

  function arm(ability) {
    armed = ability && armed?.ability !== ability ? { id: selected, ability } : null;
    if (armed) placing = null;
    drawn.removeCast(CAST_PREVIEW);
    renderAbilityBar();
    renderHint();
  }

  const round = (v) => Math.round(v * 100) / 100;

  // The cast the armed ability would make at this pointer position, or null.
  function aimCast(e, point) {
    const caster = armed && board.minis[armed.id];
    if (!caster) return null;
    const { ability } = armed;
    const cast = { mini: armed.id, abil: ability.id };
    if (ability.kind === 'unit') {
      const target = drawn.pickMini(e.clientX, e.clientY, canvas);
      if (target && target !== armed.id) return { ...cast, target };
      return point ? { ...cast, x: round(point.x), y: round(point.y), loose: true } : null;
    }
    if (ability.kind === 'self') return { ...cast, x: round(caster.x), y: round(caster.y) };
    return point ? { ...cast, x: round(point.x), y: round(point.y) } : null;
  }

  function previewCast(e, point) {
    const cast = aimCast(e, point);
    if (cast) drawn.setCast(CAST_PREVIEW, { ...cast, ability: armed.ability }, { preview: true });
    else drawn.removeCast(CAST_PREVIEW);
  }

  function placeCast(e, point) {
    const { loose, ...cast } = aimCast(e, point) ?? { loose: true };
    if (loose) return;
    const same = Object.keys(board.casts).find((id) => board.casts[id].mini === cast.mini && board.casts[id].abil === cast.abil);
    submit({ t: 'cast', id: same ?? newId(), ...cast });
    arm(null);
  }

  function renderAbilityBar() {
    const mini = selected && board.minis[selected];
    const abilities = mini && iCanEdit() ? kitOf(mini.unit).abilities : [];
    if (armed && !abilities.includes(armed.ability)) {
      armed = null;
      drawn.removeCast(CAST_PREVIEW);
    }
    abilityBar.hidden = !abilities.length;
    abilityBar.replaceChildren(...abilities.map((a) => el('button', {
      class: 'nb-ability' + (armed?.ability === a ? ' is-on' : ''),
      title: `${a.name}${a.range ? ` · range ${a.range}` : ''}${a.radius ? ` · radius ${a.radius}` : ''}`,
      style: { '--nb-slot': slotColor(a) },
      onClick: () => arm(a),
    }, [
      el('span', { class: 'nb-ability__hex' }, [el('img', { src: `/images/abilitytalents/${a.icon}`, alt: a.name })]),
      el('span', { class: 'nb-ability__key', text: slotKey(a) }),
    ])));
  }

  function turnSelected(delta) {
    const mini = selected && board.minis[selected];
    if (!mini || !iCanEdit()) return;
    submit({ t: 'turn', id: selected, r: Math.atan2(Math.sin(mini.r + delta), Math.cos(mini.r + delta)) });
  }

  function removeSelected() {
    if (!selected || !iCanEdit()) return;
    submit({ t: 'remove', id: selected });
    select(null);
  }

  // --- pings ----------------------------------------------------------------

  function sendPing(point) {
    const now = performance.now();
    if (now - lastPingAt < PING_GAP_MS) return;
    lastPingAt = now;
    const msg = { kind: 'ping', x: point.x, y: point.y };
    shout(msg);
    receivePing(selfPeerId, msg);
  }

  function receivePing(from, { x, y }) {
    if (![x, y].every(Number.isFinite)) return;
    const now = performance.now();
    if (from !== selfPeerId && now - (pingTimes.get(from) || 0) < PING_GAP_MS * 0.8) return;
    pingTimes.set(from, now);
    drawn.ping(x, y, colorOf(from), nameOf(from));
    chime();
  }

  function lookAt(x, y, z) {
    setFollowing(false);
    const camera = nexus.getCamera();
    const { controls } = nexus;
    const offset = camera.position.clone().sub(controls.target);
    controls.target.set(x, z, -y);
    camera.position.copy(controls.target).add(offset);
  }

  // Off-screen pings get an arrow on the edge of the view.
  function drawArrows() {
    const live = drawn.activePings();
    const width = view.clientWidth;
    const height = view.clientHeight;
    const nodes = [];
    for (const p of live) {
      const at = nexus.toScreen(p.x, p.y, p.z + 1);
      const inside = at.ahead && at.x >= 0 && at.x <= width && at.y >= 0 && at.y <= height;
      if (inside) continue;
      let dx = at.x - width / 2;
      let dy = at.y - height / 2;
      if (!at.ahead) {
        dx = -dx;
        dy = -dy;
      }
      const scale = Math.min((width / 2 - EDGE_PAD) / Math.abs(dx || 1e-6), (height / 2 - EDGE_PAD) / Math.abs(dy || 1e-6));
      const x = width / 2 + dx * scale;
      const y = height / 2 + dy * scale;
      const angle = Math.atan2(dy, dx);
      const node = el('button', {
        class: 'nb-arrow',
        style: { left: `${x}px`, top: `${y}px`, '--nb-color': p.color },
        title: `Go to ${p.name}'s ping`,
        onClick: () => lookAt(p.x, p.y, p.z),
      }, [
        el('span', { class: 'nb-arrow__head', style: { transform: `rotate(${angle}rad)` } }),
        el('span', { class: 'nb-arrow__name', text: p.name }),
      ]);
      nodes.push(node);
    }
    if (nodes.length || arrows.childElementCount) arrows.replaceChildren(...nodes);
  }

  // --- camera follow --------------------------------------------------------

  function setFollowing(on) {
    if (following === on) return;
    following = on;
    renderToolbar();
  }

  let camClock = 0;
  let camSentAt = 0;
  let lastShot = '';
  const stopFrame = nexus.onFrame((dt) => {
    drawArrows();
    const now = performance.now();
    for (const [id, lock] of locks) if (lock.by !== selfPeerId && now - lock.at > LOCK_MS) releaseLock(id);
    for (const [id, at] of previews) {
      if (now - at > LOCK_MS && !board.strokes[id]) {
        previews.delete(id);
        drawn.removeStroke(id);
      }
    }
    if (isHost && joined) {
      camClock += dt * 1000;
      if (camClock >= CAM_SEND_MS) {
        camClock = 0;
        const shot = nexus.getShot();
        const key = JSON.stringify([shot.p, shot.t, shot.fov].flat().map((v) => Math.round(v * 20)));
        // Late joiners get the view within a heartbeat even when it holds still.
        if (key !== lastShot || now - camSentAt > CAM_HEARTBEAT_MS) {
          lastShot = key;
          camSentAt = now;
          shout({ kind: 'cam', shot });
        }
      }
    }
    if (!isHost && following && camShot && !gesture) {
      const camera = nexus.getCamera();
      if (!camera.isPerspectiveCamera) return;
      const k = 1 - Math.exp(-dt * FOLLOW_RATE);
      camera.position.lerp({ x: camShot.p[0], y: camShot.p[1], z: camShot.p[2] }, k);
      nexus.controls.target.lerp({ x: camShot.t[0], y: camShot.t[1], z: camShot.t[2] }, k);
      if (camShot.fov && Math.abs(camera.fov - camShot.fov) > 0.01) {
        camera.fov += (camShot.fov - camera.fov) * k;
        camera.updateProjectionMatrix();
      }
    }
  });

  // --- pointer input --------------------------------------------------------

  const consume = (e) => {
    e.stopPropagation();
    e.preventDefault();
  };

  function onDown(e) {
    if (e.target !== canvas || e.button !== 0 || !joined || !loadedMap) return;
    const point = nexus.pickGround(e.clientX, e.clientY);
    if (e.altKey || tool === 'ping') {
      consume(e);
      if (point) sendPing(point);
      return;
    }
    if (!iCanEdit()) {
      const id = drawn.pickMini(e.clientX, e.clientY, canvas);
      if (id) consume(e);
      else setFollowing(false);
      select(id);
      return;
    }
    if (armed) {
      consume(e);
      placeCast(e, point);
      return;
    }
    if (placing) {
      consume(e);
      if (!point) return;
      submit({ t: 'place', id: newId(), unit: placing.unit, team: placing.team, x: point.x, y: point.y, r: placing.team ? Math.PI : 0 });
      if (!e.shiftKey) {
        placing = null;
        if (!picker.hidden) renderPicker();
        renderHint();
      }
      return;
    }
    if (tool === 'select') {
      const id = drawn.pickMini(e.clientX, e.clientY, canvas);
      const lock = id && locks.get(id);
      if (id && (!lock || lock.by === selfPeerId)) {
        consume(e);
        select(id);
        const mini = board.minis[id];
        gesture = { kind: 'drag', id, start: point, x: mini.x, y: mini.y, r: mini.r, moved: false, sentAt: 0 };
        locks.set(id, { by: selfPeerId, at: performance.now() });
        return;
      }
      const castId = point && drawn.castAt(point.x, point.y);
      if (castId) {
        consume(e);
        gesture = { kind: 'cast', id: castId, cast: board.casts[castId], x: point.x, y: point.y, moved: false, sentAt: 0 };
        castPreviews.add(castId);
        return;
      }
      select(null);
      setFollowing(false);
      return;
    }
    consume(e);
    if (!point) return;
    if (tool === 'pen' || tool === 'arrow') {
      gesture = { kind: 'ink', id: newId(), shape: tool, color: inkColor || colorOf(selfPeerId), points: [[point.x, point.y], [point.x, point.y]], sentAt: 0 };
      previews.set(gesture.id, performance.now());
      return;
    }
    if (tool === 'erase') {
      gesture = { kind: 'erase', erased: new Set() };
      eraseAt(point);
    }
  }

  function eraseAt(point) {
    const id = drawn.strokeAt(point.x, point.y);
    if (!id || gesture.erased.has(id)) return;
    gesture.erased.add(id);
    submit({ t: 'erase', id });
  }

  function onMove(e) {
    if (!gesture) {
      if (e.target === canvas && armed) {
        previewCast(e, nexus.pickGround(e.clientX, e.clientY));
        return;
      }
      if (e.target === canvas && tool === 'select' && iCanEdit() && !placing) {
        const point = nexus.pickGround(e.clientX, e.clientY);
        const grabbable = drawn.pickMini(e.clientX, e.clientY, canvas) || (point && drawn.castAt(point.x, point.y));
        canvas.style.cursor = grabbable ? 'grab' : '';
      }
      return;
    }
    const point = nexus.pickGround(e.clientX, e.clientY);
    if (!point) return;
    const now = performance.now();
    if (gesture.kind === 'drag') {
      gesture.x = point.x;
      gesture.y = point.y;
      gesture.moved = true;
      canvas.style.cursor = 'grabbing';
      drawn.setMini(gesture.id, { ...board.minis[gesture.id], x: point.x, y: point.y });
      if (now - gesture.sentAt > DRAG_SEND_MS) {
        gesture.sentAt = now;
        shout({ kind: 'drag', id: gesture.id, x: point.x, y: point.y, r: gesture.r });
      }
      return;
    }
    if (gesture.kind === 'cast') {
      const ability = castAbility(gesture.cast);
      if (!ability) return;
      Object.assign(gesture, { x: point.x, y: point.y, moved: true });
      canvas.style.cursor = 'grabbing';
      drawn.setCast(gesture.id, { ...gesture.cast, x: point.x, y: point.y, ability }, { preview: true });
      if (now - gesture.sentAt > DRAG_SEND_MS) {
        gesture.sentAt = now;
        shout({ kind: 'castdrag', id: gesture.id, x: point.x, y: point.y });
      }
      return;
    }
    if (gesture.kind === 'ink') {
      const last = gesture.points[gesture.points.length - 1];
      if (gesture.shape === 'arrow') gesture.points = [gesture.points[0], [point.x, point.y]];
      else if (Math.hypot(point.x - last[0], point.y - last[1]) > 0.35) gesture.points.push([point.x, point.y]);
      else return;
      const stroke = { kind: gesture.shape, color: gesture.color, width: INK_WIDTH, points: gesture.points };
      drawn.setStroke(gesture.id, stroke, { preview: true });
      previews.set(gesture.id, now);
      if (now - gesture.sentAt > INK_SEND_MS) {
        gesture.sentAt = now;
        shout({ kind: 'ink', id: gesture.id, shape: gesture.shape, color: gesture.color, points: gesture.points });
      }
      return;
    }
    if (gesture.kind === 'erase') eraseAt(point);
  }

  function onUp() {
    const done = gesture;
    gesture = null;
    if (!done) return;
    canvas.style.cursor = '';
    if (done.kind === 'drag') {
      locks.delete(done.id);
      shout({ kind: 'drop', id: done.id });
      if (done.moved) submit({ t: 'move', id: done.id, x: done.x, y: done.y });
      return;
    }
    if (done.kind === 'cast') {
      shout({ kind: 'castdrop', id: done.id });
      if (done.moved && board.casts[done.id]) {
        submit({ t: 'cast', id: done.id, ...board.casts[done.id], x: Math.round(done.x * 100) / 100, y: Math.round(done.y * 100) / 100 });
      }
      drawCasts();
      return;
    }
    if (done.kind === 'ink') {
      const [a, b] = [done.points[0], done.points[done.points.length - 1]];
      const long = done.points.length > 2 || Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.5;
      if (!long) {
        previews.delete(done.id);
        drawn.removeStroke(done.id);
        return;
      }
      submit({ t: 'stroke', id: done.id, kind: done.shape, color: done.color, width: INK_WIDTH, points: done.points.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]) });
    }
  }

  function onWheel(e) {
    if (e.target === canvas) setFollowing(false);
  }

  function onKey(e) {
    if (typing(e.target) || !joined) return;
    const key = e.key.toLowerCase();
    if ('wasdqe'.includes(key) && key.length === 1) setFollowing(false);
    if ((e.ctrlKey || e.metaKey) && key === 'z') {
      e.preventDefault();
      undo();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (key === 'escape') {
      placing = null;
      arm(null);
      select(null);
      setTool('select');
      if (!picker.hidden) renderPicker();
      return;
    }
    if (key === '5') setTool('ping');
    if (key === 't' && selected) toggleThreat();
    if (!iCanEdit()) return;
    if (key === '1') setTool('select');
    if (key === '2') setTool('pen');
    if (key === '3') setTool('arrow');
    if (key === '4') setTool('erase');
    if (key === '[') turnSelected(TURN_STEP);
    if (key === ']') turnSelected(-TURN_STEP);
    if (key === 'delete' || key === 'backspace') removeSelected();
  }

  view.addEventListener('pointerdown', onDown, true);
  view.addEventListener('wheel', onWheel, { capture: true, passive: true });
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
  addEventListener('keydown', onKey);

  // --- lifecycle ------------------------------------------------------------

  function leave() {
    try { net?.leave(); } catch { /* already gone */ }
    stopFrame();
    drawn.dispose();
    const next = new URLSearchParams();
    if (loadedMap) next.set('map', loadedMap);
    location.assign(`${location.pathname}${next.size ? `?${next}` : ''}`);
  }

  function namePanel() {
    const input = el('input', { class: 'input ng-input', type: 'text', maxlength: '18', value: storage.getName() || '', placeholder: 'Your name' });
    const submitName = async () => {
      const value = input.value.trim();
      if (!value) return;
      storage.setName(value);
      myName = value;
      ui.setPanel(noticePanel({ title: 'Connecting…' }));
      if (code) await join();
      else await host();
    };
    input.onkeydown = (e) => {
      if (e.key === 'Enter') submitName();
      e.stopPropagation();
    };
    queueMicrotask(() => input.focus());
    nexus.setFlyEnabled(false);
    ui.setPanel(el('div', { class: 'panel ng-panel' }, [
      el('h2', { text: code ? `Join board ${code}` : 'Tactics board' }),
      el('p', { class: 'ng-muted', text: 'Place heroes on the map, draw rotations and ping spots together. The host decides who can edit; everyone can ping.' }),
      input,
      el('div', { class: 'ng-row' }, [
        el('button', { class: 'btn btn--primary', text: code ? 'Join' : 'Create board', onClick: submitName }),
        el('button', { class: 'btn ng-btn--quiet', text: 'Cancel', onClick: leave }),
      ]),
    ]));
  }

  async function host() {
    isHost = true;
    code = genCode();
    await connect();
    hostPeerId = selfPeerId;
    joined = true;
    players = [{ peerId: selfPeerId, name: myName, color: PLAYER_COLORS[0] }];
    history.replaceState(null, '', `?board=${code}`);
    ui.setPanel(null);
    nexus.setFlyEnabled(true);
    if (loadedMap) hostApply({ t: 'map', slug: loadedMap }, selfPeerId);
    renderAll();
  }

  async function join() {
    await connect();
    lockPicker(true);
    history.replaceState(null, '', `?board=${code}`);
    toHost({ kind: 'hello', name: myName });
    ui.setPanel(noticePanel({ title: 'Looking for the board…', body: `Board ${code}`, onLeave: leave }));
    clearTimeout(joinTimer);
    joinTimer = setTimeout(() => {
      if (joined) return;
      ui.setPanel(el('div', { class: 'panel ng-panel' }, [
        el('h2', { text: 'No board found' }),
        el('p', { class: 'ng-muted', text: `Board ${code} doesn't exist, or the host has left.` }),
        el('div', { class: 'ng-row' }, [
          el('button', {
            class: 'btn btn--primary',
            text: 'Create a new board',
            onClick: async () => {
              try { net?.leave(); } catch { /* already gone */ }
              net = null;
              code = '';
              lockPicker(false);
              ui.setPanel(noticePanel({ title: 'Connecting…' }));
              await host();
            },
          }),
          el('button', { class: 'btn ng-btn--quiet', text: 'Leave', onClick: leave }),
        ]),
      ]));
    }, JOIN_TIMEOUT_MS);
  }

  renderAll();
  namePanel();

  return {
    // The viewer loaded a map, from its picker or because the board asked.
    mapLoaded(slug) {
      loadedMap = slug;
      if (isHost && joined && board.map !== slug) hostApply({ t: 'map', slug }, selfPeerId);
      drawn.relayout();
      renderAll();
    },
  };
}
