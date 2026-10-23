// Hero ability shapes for the tactics board, from board-abilities.json.

const SLOT_KEYS = { Q: 'Q', W: 'W', E: 'E', Heroic: 'R', Trait: 'D', Active: '1' };
const SLOT_ORDER = ['Q', 'W', 'E', 'R', 'D', '1'];
const SLOT_COLORS = { Q: '#4cd97a', W: '#3fb8ff', E: '#f7a531', R: '#e0383e', D: '#c77dff', 1: '#d8d8d8' };
export const ATTACK_COLOR = '#ffffff';

export const slotKey = (ability) => SLOT_KEYS[ability.slot] ?? ability.slot;
export const slotColor = (ability) => SLOT_COLORS[slotKey(ability)] ?? '#d8d8d8';
const slotRank = (ability) => {
  const at = SLOT_ORDER.indexOf(slotKey(ability));
  return at < 0 ? SLOT_ORDER.length : at;
};

export async function loadBoardAbilities() {
  const data = await fetch('/lost-in-the-nexus/board-abilities.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return data || { heroes: {}, units: {} };
}

// A form unit with no bar of its own uses its hero's.
export function unitKit(data, unit, hero) {
  const own = data.heroes[hero];
  const abilities = data.units[unit] ?? own?.abilities ?? [];
  return {
    attackRange: own?.attackRange ?? null,
    abilities: [...abilities].sort((a, b) => slotRank(a) - slotRank(b)),
  };
}

// Rings for the threat overlay; abilities with the same range share one ring.
export function threatRings(kit, unitRadius = 0) {
  const rings = [];
  if (kit.attackRange) rings.push({ radius: kit.attackRange + unitRadius, color: ATTACK_COLOR, label: `AA ${kit.attackRange}` });
  const byRange = new Map();
  for (const a of kit.abilities) {
    if (!a.range || a.range > 40) continue;
    if (!byRange.has(a.range)) byRange.set(a.range, []);
    byRange.get(a.range).push(a);
  }
  for (const [range, list] of byRange) {
    const keys = [...new Set(list.map(slotKey))];
    rings.push({ radius: range, color: slotColor(list[0]), label: `${keys.join('/')} ${range}` });
  }
  return rings;
}

const CONE_ANGLE = Math.PI / 3;
const LINE_WIDTH = 1;

// Where a cast lands, given the caster and the aimed point. Positions are game units.
export function castShape(ability, caster, aim, target = null) {
  const from = [caster.x, caster.y];
  const dx = aim[0] - caster.x;
  const dy = aim[1] - caster.y;
  const distance = Math.hypot(dx, dy);
  const dir = distance > 1e-6 ? [dx / distance, dy / distance] : [Math.cos(caster.r ?? 0), Math.sin(caster.r ?? 0)];
  const color = slotColor(ability);
  const reach = ability.range ?? 0;
  switch (ability.kind) {
    case 'line':
      return { kind: 'line', color, from, to: [from[0] + dir[0] * reach, from[1] + dir[1] * reach], width: ability.width ?? LINE_WIDTH };
    case 'cone':
      return { kind: 'cone', color, from, dir: Math.atan2(dir[1], dir[0]), length: reach, angle: CONE_ANGLE };
    case 'self':
      return { kind: 'circle', color, at: from, radius: ability.radius ?? reach };
    case 'unit':
      return { kind: 'unit', color, from, to: target ? [target.x, target.y] : aim, radius: ability.radius, linked: Boolean(target) };
    default: {
      const along = ability.range ? Math.min(distance, ability.range) : distance;
      return { kind: 'circle', color, at: [from[0] + dir[0] * along, from[1] + dir[1] * along], radius: ability.radius ?? 1 };
    }
  }
}

export const findAbility = (kit, id) => kit.abilities.find((a) => a.id === id) ?? null;
