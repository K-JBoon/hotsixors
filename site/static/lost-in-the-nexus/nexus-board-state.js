// Tactics board state and the ops that change it. Pure: the host applies ops
// here and broadcasts them; every peer replays the same ops.

export const HOST_OPS = new Set(['map', 'clear', 'grant']);
const MAX_POINTS = 4000;
const MAX_ID = 40;
const HISTORY = 200;

export function emptyBoard() {
  return { map: null, minis: {}, strokes: {}, editors: [] };
}

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const id = (v) => typeof v === 'string' && v.length > 0 && v.length <= MAX_ID;
const colour = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

// Network input: shape checks only, so a malformed op cannot poison state.
export function validOp(op) {
  if (!op || typeof op.t !== 'string') return false;
  switch (op.t) {
    case 'place':
      return id(op.id) && id(op.unit) && (op.team === 0 || op.team === 1) && finite(op.x) && finite(op.y) && finite(op.r);
    case 'move':
      return id(op.id) && finite(op.x) && finite(op.y);
    case 'turn':
      return id(op.id) && finite(op.r);
    case 'remove':
    case 'erase':
      return id(op.id);
    case 'stroke':
      return id(op.id) && (op.kind === 'pen' || op.kind === 'arrow') && colour(op.color) && finite(op.width) &&
        Array.isArray(op.points) && op.points.length >= 2 && op.points.length <= MAX_POINTS &&
        op.points.every((p) => Array.isArray(p) && finite(p[0]) && finite(p[1]));
    case 'clear':
      return true;
    case 'restore':
      return op.minis && typeof op.minis === 'object' && op.strokes && typeof op.strokes === 'object';
    case 'map':
      return typeof op.slug === 'string' && op.slug.length <= 80;
    case 'grant':
      return id(op.peerId) && typeof op.edit === 'boolean';
    default:
      return false;
  }
}

const without = (items, key) => {
  const { [key]: _, ...rest } = items;
  return rest;
};

// Returns the next state and the op that undoes this one (null when none).
export function applyOp(state, op) {
  switch (op.t) {
    case 'place': {
      const { id: key, unit, team, x, y, r } = op;
      return {
        state: { ...state, minis: { ...state.minis, [key]: { unit, team, x, y, r } } },
        inverse: state.minis[key] ? { t: 'place', id: key, ...state.minis[key] } : { t: 'remove', id: key },
      };
    }
    case 'move': {
      const mini = state.minis[op.id];
      if (!mini) return { state, inverse: null };
      return {
        state: { ...state, minis: { ...state.minis, [op.id]: { ...mini, x: op.x, y: op.y } } },
        inverse: { t: 'move', id: op.id, x: mini.x, y: mini.y },
      };
    }
    case 'turn': {
      const mini = state.minis[op.id];
      if (!mini) return { state, inverse: null };
      return {
        state: { ...state, minis: { ...state.minis, [op.id]: { ...mini, r: op.r } } },
        inverse: { t: 'turn', id: op.id, r: mini.r },
      };
    }
    case 'remove': {
      const mini = state.minis[op.id];
      if (!mini) return { state, inverse: null };
      return {
        state: { ...state, minis: without(state.minis, op.id) },
        inverse: { t: 'place', id: op.id, ...mini },
      };
    }
    case 'stroke': {
      const { id: key, kind, color, width, points } = op;
      return {
        state: { ...state, strokes: { ...state.strokes, [key]: { kind, color, width, points } } },
        inverse: { t: 'erase', id: key },
      };
    }
    case 'erase': {
      const stroke = state.strokes[op.id];
      if (!stroke) return { state, inverse: null };
      return {
        state: { ...state, strokes: without(state.strokes, op.id) },
        inverse: { t: 'stroke', id: op.id, ...stroke },
      };
    }
    case 'clear':
      return {
        state: { ...state, minis: {}, strokes: {} },
        inverse: { t: 'restore', minis: state.minis, strokes: state.strokes },
      };
    case 'restore':
      return {
        state: { ...state, minis: { ...state.minis, ...op.minis }, strokes: { ...state.strokes, ...op.strokes } },
        inverse: null,
      };
    case 'map':
      if (op.slug === state.map) return { state, inverse: null };
      return { state: { ...state, map: op.slug, minis: {}, strokes: {} }, inverse: null };
    case 'grant': {
      const editors = state.editors.filter((p) => p !== op.peerId);
      return { state: { ...state, editors: op.edit ? [...editors, op.peerId] : editors }, inverse: null };
    }
    default:
      return { state, inverse: null };
  }
}

// Undo per author: each op remembers who made it, and undo pops the author's
// own latest entry only.
export function createHistory() {
  let entries = [];
  return {
    push(author, inverse) {
      if (!inverse) return;
      entries.push({ author, inverse });
      if (entries.length > HISTORY) entries = entries.slice(-HISTORY);
    },
    pop(author) {
      for (let i = entries.length - 1; i >= 0; i--) {
        if (entries[i].author !== author) continue;
        const [entry] = entries.splice(i, 1);
        return entry.inverse;
      }
      return null;
    },
    reset() {
      entries = [];
    },
  };
}

export function canEdit(state, peerId, hostPeerId) {
  return peerId === hostPeerId || state.editors.includes(peerId);
}

// Whether `author` may apply `op`, as the host decides it.
export function allowed(state, op, author, hostPeerId) {
  if (HOST_OPS.has(op.t)) return author === hostPeerId;
  return canEdit(state, author, hostPeerId);
}

// The next host after a leave: the earliest joiner still present.
export function nextHost(players, leaving) {
  return players.find((p) => p.peerId !== leaving)?.peerId ?? null;
}
