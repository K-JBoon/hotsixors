import * as THREE from 'three';
import { castShape } from '/lost-in-the-nexus/nexus-board-abilities.js';

// What the board draws in the Nexus scene: minis on bases, ink draped over the
// ground and pings. Positions are game units (x east, y north); the scene's
// glTF space is x east, y up, z south.

const BASE_HEIGHT = 0.14;
const INK_LIFT = 0.1;
const INK_STEP = 0.4;
const PING_SECONDS = 4;
const TEAM_RIMS = ['#3f7bff', '#e0383e'];
const THREAT_WIDTH = 0.12;
const DEFAULT_MISSILE_SPEED = 15;
const MISSILE_HEIGHT = 1; // game missiles fly about waist high
const STILL_PARTICLES = 1; // seconds a clipless effect's particles run before they freeze
const MODEL_TURN = Math.PI / 2; // m3 models face -y, game facing 0 is +x
const RIBBON_STEPS = 16;
const GUIDE_GLOW = 3; // guide art is dim and the game adds it
const RIBBON_WIDTH = 0.5; // half width per unit of the m3 ribbon radius

function labelSprite(text, color = '#eaf6ff') {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = '600 40px system-ui, sans-serif';
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(text).width) + 24;
  canvas.height = 56;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
  ctx.fillStyle = color;
  ctx.strokeText(text, 12, 28);
  ctx.fillText(text, 12, 28);
  const map = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, toneMapped: false }));
  const height = 0.7;
  sprite.scale.set((canvas.width / canvas.height) * height, height, 1);
  sprite.renderOrder = 30;
  return sprite;
}

function disposeTree(node) {
  node.traverse((child) => {
    if (child.userData.shared) return;
    // Sprites share one quad across the whole scene.
    if (!child.isSprite) child.geometry?.dispose();
    for (const m of [child.material].flat()) {
      if (!m) continue;
      m.map?.dispose();
      m.dispose();
    }
  });
}

const flatRing = (inner, outer, material) => {
  const mesh = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 48), material);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
};

// A strip of quads along the stroke, each vertex lifted off the ground under it.
function ribbon(points, width, heightAt, arrow) {
  const path = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / INK_STEP));
    for (let s = 0; s < steps; s++) path.push([x0 + ((x1 - x0) * s) / steps, y0 + ((y1 - y0) * s) / steps]);
  }
  path.push(points[points.length - 1]);

  const head = arrow ? Math.min(width * 3.5, 3) : 0;
  let body = path;
  if (arrow && path.length > 1) {
    const total = path.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) : 0), 0);
    let walked = 0;
    body = [path[0]];
    for (let i = 1; i < path.length && walked < total - head; i++) {
      walked += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
      body.push(path[i]);
    }
  }

  const positions = [];
  const index = [];
  const vertex = (x, y) => {
    positions.push(x, (heightAt(x, y) ?? 0) + INK_LIFT, -y);
    return positions.length / 3 - 1;
  };
  const half = width / 2;
  let previous = null;
  for (let i = 0; i < body.length; i++) {
    const a = body[Math.max(0, i - 1)];
    const b = body[Math.min(body.length - 1, i + 1)];
    let dx = b[0] - a[0];
    let dy = b[1] - a[1];
    const length = Math.hypot(dx, dy) || 1;
    dx /= length;
    dy /= length;
    const [x, y] = body[i];
    const left = vertex(x - dy * half, y + dx * half);
    const right = vertex(x + dy * half, y - dx * half);
    if (previous) index.push(previous[0], previous[1], left, previous[1], right, left);
    previous = [left, right];
  }
  if (arrow && path.length > 1) {
    const tip = path[path.length - 1];
    const from = body[body.length - 1];
    let dx = tip[0] - from[0];
    let dy = tip[1] - from[1];
    const length = Math.hypot(dx, dy) || 1;
    dx /= length;
    dy /= length;
    const wing = head * 0.6;
    const a = vertex(from[0] - dy * wing, from[1] + dx * wing);
    const b = vertex(from[0] + dy * wing, from[1] - dx * wing);
    const c = vertex(tip[0], tip[1]);
    index.push(a, b, c);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

// A disc sector draped over the ground, as a polar grid.
function drapedSector(cx, cy, radius, a0, a1, heightAt) {
  const rings = Math.max(2, Math.ceil(radius / INK_STEP));
  const spokes = Math.max(8, Math.ceil(((a1 - a0) * radius) / INK_STEP));
  const positions = [];
  const index = [];
  const z = heightAt(cx, cy) ?? 0;
  positions.push(cx, z + INK_LIFT, -cy);
  for (let r = 1; r <= rings; r++) {
    const d = (radius * r) / rings;
    for (let k = 0; k <= spokes; k++) {
      const a = a0 + ((a1 - a0) * k) / spokes;
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      positions.push(x, (heightAt(x, y) ?? 0) + INK_LIFT, -y);
    }
  }
  const at = (r, k) => (r === 0 ? 0 : 1 + (r - 1) * (spokes + 1) + k);
  for (let k = 0; k < spokes; k++) index.push(0, at(1, k), at(1, k + 1));
  for (let r = 1; r < rings; r++) {
    for (let k = 0; k < spokes; k++) index.push(at(r, k), at(r + 1, k), at(r + 1, k + 1), at(r, k), at(r + 1, k + 1), at(r, k + 1));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

// A projected texture draped over the ground. `points` are the model space
// ground points of uv (0, 0), (1, 0) and (0, 1), placed at `at` turned by `r`.
function drapedDecal(points, [px, py], r, heightAt) {
  const turn = ([x, y]) => [px + x * Math.cos(r) - y * Math.sin(r), py + x * Math.sin(r) + y * Math.cos(r)];
  const [o, u, v] = points.map(turn);
  const steps = Math.max(2, Math.ceil(Math.max(Math.hypot(u[0] - o[0], u[1] - o[1]), Math.hypot(v[0] - o[0], v[1] - o[1])) / INK_STEP));
  const positions = [];
  const uvs = [];
  const index = [];
  for (let j = 0; j <= steps; j++) {
    for (let i = 0; i <= steps; i++) {
      const [a, b] = [i / steps, j / steps];
      const x = o[0] + (u[0] - o[0]) * a + (v[0] - o[0]) * b;
      const y = o[1] + (u[1] - o[1]) * a + (v[1] - o[1]) * b;
      positions.push(x, (heightAt(x, y) ?? 0) + INK_LIFT, -y);
      uvs.push(a, b);
      if (i < steps && j < steps) {
        const k = j * (steps + 1) + i;
        index.push(k, k + 1, k + steps + 1, k + 1, k + steps + 2, k + steps + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

const arcPoints = (cx, cy, radius, a0, a1) => {
  const steps = Math.max(12, Math.ceil(((a1 - a0) * radius) / INK_STEP));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / steps;
    return [cx + Math.cos(a) * radius, cy + Math.sin(a) * radius];
  });
};

function distanceToPolyline(x, y, points) {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - (x0 + t * dx), y - (y0 + t * dy)));
  }
  return best;
}

export function createBoardScene(nexus) {
  const root = nexus.board;
  const minisGroup = new THREE.Group();
  const inkGroup = new THREE.Group();
  const pingGroup = new THREE.Group();
  const threatGroup = new THREE.Group();
  const castGroup = new THREE.Group();
  root.add(minisGroup, inkGroup, pingGroup, threatGroup, castGroup);

  const minis = new Map(); // id -> { group, hit, rim, select, lock, hero, mixer, data, token }
  const strokes = new Map(); // id -> { mesh, data }
  const pings = [];
  let selectedId = null;
  let threat = null; // { id, rings: [{ radius, color, label }] }
  const casts = new Map(); // id -> { group, data: { mini, target, x, y, ability }, preview }
  let loopClock = 0;

  const baseMaterial = new THREE.MeshLambertMaterial({ color: 0x1a1f2b });
  baseMaterial.userData.shared = true;
  const hitMaterial = new THREE.MeshBasicMaterial({ visible: false });
  const selectMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false, side: THREE.DoubleSide });
  const rimMaterials = TEAM_RIMS.map((c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false, side: THREE.DoubleSide }));
  const heightAt = (x, y) => nexus.groundAt(x, y);

  const onMoving = (node) => node.traverse((child) => child.layers.set(nexus.movingLayer));

  function placeGroup(entry) {
    const { x, y, r } = entry.data;
    entry.group.position.set(x, heightAt(x, y) ?? 0, -y);
    entry.group.rotation.y = r;
    if (threat?.id === entry.id) drawThreat();
    for (const [castId, cast] of casts) {
      if (cast.data.mini === entry.id || cast.data.target === entry.id) drawCast(castId);
    }
  }

  function makeMini(id, data) {
    const radius = data.radius ?? 0.75;
    const group = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.04, BASE_HEIGHT, 48), baseMaterial);
    base.position.y = BASE_HEIGHT / 2;
    base.castShadow = true;
    base.receiveShadow = true;
    const rim = flatRing(radius * 0.8, radius * 1.02, rimMaterials[data.team]);
    rim.position.y = BASE_HEIGHT + 0.005;
    const select = flatRing(radius * 1.12, radius * 1.26, selectMaterial);
    select.position.y = 0.04;
    select.visible = false;
    const lock = flatRing(radius * 1.12, radius * 1.26, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, side: THREE.DoubleSide }));
    lock.position.y = 0.05;
    lock.visible = false;
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.1, radius * 1.1, 2.6, 16), hitMaterial);
    hit.position.y = 1.3;
    hit.userData.miniId = id;
    group.add(base, rim, select, lock, hit);
    onMoving(group);
    minisGroup.add(group);
    const entry = { id, group, hit, rim, select, lock, hero: null, mixer: null, data, top: 2.2, token: 0 };
    minis.set(id, entry);
    return entry;
  }

  async function dressMini(id, entry) {
    const token = ++entry.token;
    const loaded = await nexus.loadHero(entry.data.unit, { team: entry.data.team });
    if (!loaded || minis.get(id) !== entry || entry.token !== token) return;
    loaded.node.position.y = BASE_HEIGHT;
    loaded.node.rotation.y = MODEL_TURN;
    entry.group.add(loaded.node);
    Object.assign(entry, {
      hero: loaded.node, mixer: loaded.mixer, stand: loaded.stand, clips: loaded.clips,
      casts: loaded.casts, attach: loaded.attach, pose: null,
    });
    entry.mixer?.addEventListener('finished', (event) => nextPose(entry, event));
    const box = new THREE.Box3().setFromObject(loaded.node);
    entry.top = Math.max(1.2, box.max.y - entry.group.position.y);
    entry.hit.scale.y = entry.top / 2.6;
    entry.hit.position.y = entry.top / 2;
    placeGroup(entry);
    heldPose(entry);
  }

  function setMini(id, data) {
    let entry = minis.get(id);
    const rebuild = entry && (entry.data.unit !== data.unit || entry.data.team !== data.team);
    if (rebuild) removeMini(id);
    entry = minis.get(id);
    if (!entry) {
      entry = makeMini(id, data);
      dressMini(id, entry);
    }
    entry.data = { ...entry.data, ...data };
    entry.select.visible = id === selectedId;
    placeGroup(entry);
  }

  function removeMini(id) {
    const entry = minis.get(id);
    if (!entry) return;
    entry.token++;
    minisGroup.remove(entry.group);
    // The hero's buffers belong to the cached source every copy shares.
    if (entry.hero) entry.group.remove(entry.hero);
    entry.group.traverse((child) => {
      if (child.geometry && !child.userData.shared) child.geometry.dispose();
    });
    entry.lock.material.dispose();
    minis.delete(id);
    if (selectedId === id) selectedId = null;
    if (threat?.id === id) setThreat(null);
  }

  const threatMaterials = new Map();
  function threatMaterial(color) {
    if (!threatMaterials.has(color)) {
      threatMaterials.set(color, new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      }));
    }
    return threatMaterials.get(color);
  }

  // Rings are draped over the ground, so they are rebuilt whenever the mini moves.
  function drawThreat() {
    for (const child of [...threatGroup.children]) {
      threatGroup.remove(child);
      if (child.isSprite) disposeTree(child);
      else child.geometry.dispose();
    }
    const entry = threat && minis.get(threat.id);
    if (!entry) return;
    const { x, y } = entry.data;
    for (const ring of threat.rings) {
      const steps = Math.max(24, Math.ceil((Math.PI * 2 * ring.radius) / INK_STEP));
      const points = Array.from({ length: steps + 1 }, (_, i) => {
        const a = (i / steps) * Math.PI * 2;
        return [x + Math.cos(a) * ring.radius, y + Math.sin(a) * ring.radius];
      });
      const mesh = new THREE.Mesh(ribbon(points, THREAT_WIDTH, heightAt, false), threatMaterial(ring.color));
      mesh.renderOrder = 19;
      mesh.frustumCulled = false;
      const label = labelSprite(ring.label, ring.color);
      label.scale.multiplyScalar(0.7);
      const [lx, ly] = [x, y + ring.radius];
      label.position.set(lx, (heightAt(lx, ly) ?? 0) + 0.5, -ly);
      threatGroup.add(mesh, label);
    }
    onMoving(threatGroup);
  }

  function setThreat(next) {
    threat = next;
    drawThreat();
  }

  const castMaterials = new Map();
  function castMaterial(color, part, preview) {
    const key = `${color}|${part}|${preview}`;
    if (!castMaterials.has(key)) {
      const opacity = part === 'fill' ? (preview ? 0.16 : 0.3) : preview ? 0.6 : 0.95;
      castMaterials.set(key, new THREE.MeshBasicMaterial({
        color, transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      }));
    }
    return castMaterials.get(key);
  }

  function castMeshes(shape, preview) {
    const fill = (geometry) => new THREE.Mesh(geometry, castMaterial(shape.color, 'fill', preview));
    const edge = (points, width = 0.1, arrow = false) => new THREE.Mesh(ribbon(points, width, heightAt, arrow), castMaterial(shape.color, 'edge', preview));
    switch (shape.kind) {
      case 'line': {
        const [[x0, y0], [x1, y1]] = [shape.from, shape.to];
        const length = Math.hypot(x1 - x0, y1 - y0) || 1;
        const [nx, ny] = [(-(y1 - y0) / length) * (shape.width / 2), ((x1 - x0) / length) * (shape.width / 2)];
        const outline = [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny], [x0 + nx, y0 + ny]];
        return [fill(ribbon([shape.from, shape.to], shape.width, heightAt, false)), edge(outline)];
      }
      case 'cone': {
        const [cx, cy] = shape.from;
        const [a0, a1] = [shape.dir - shape.angle / 2, shape.dir + shape.angle / 2];
        const rim = arcPoints(cx, cy, shape.length, a0, a1);
        return [fill(drapedSector(cx, cy, shape.length, a0, a1, heightAt)), edge([shape.from, ...rim, shape.from])];
      }
      case 'unit': {
        const meshes = [edge([shape.from, shape.to], 0.14, true)];
        if (shape.linked) meshes.push(edge(arcPoints(shape.to[0], shape.to[1], shape.radius ?? 1.2, 0, Math.PI * 2), 0.12));
        if (shape.linked && shape.radius) meshes.push(fill(drapedSector(shape.to[0], shape.to[1], shape.radius, 0, Math.PI * 2, heightAt)));
        return meshes;
      }
      default: {
        const [cx, cy] = shape.at;
        return [
          fill(drapedSector(cx, cy, shape.radius, 0, Math.PI * 2, heightAt)),
          edge(arcPoints(cx, cy, shape.radius, 0, Math.PI * 2)),
        ];
      }
    }
  }

  // The game's own guide for an ability: decal parts with their textures, or null.
  const guideCache = new Map();
  function abilityGuide(id) {
    if (!guideCache.has(id)) {
      guideCache.set(id, nexus.abilityGuideIndex().then((all) => Promise.all((all[id] ?? []).map(async (guide) => ({
        ...guide,
        parts: (await Promise.all(guide.parts.map(async (part) => ({ ...part, decals: (await nexus.loadVfx(part.m))?.decals ?? [] }))))
          .filter((part) => part.decals.length),
      })))).then((list) => {
        const drawn = list.filter((g) => g.parts.length);
        guideCache.set(id, drawn.length ? drawn : null);
        return guideCache.get(id);
      }));
    }
    return guideCache.get(id);
  }

  const guideMaterials = new Map();
  function guideMaterial(spec, tint, preview) {
    const key = `${spec.uri}|${tint}|${preview}`;
    if (!guideMaterials.has(key)) {
      guideMaterials.set(key, new THREE.MeshBasicMaterial({
        map: spec.map, color: new THREE.Color(...tint.map((c) => (c / 255) * GUIDE_GLOW)), transparent: true,
        opacity: preview ? 0.7 : 1, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      }));
    }
    return guideMaterials.get(key);
  }

  // A part's decals fitted into a model space box: x across, forward distance d0..d1 along -y.
  const fitBox = (points, [x0, x1], [d0, d1], [ox, oy]) =>
    points.map(([bx, by]) => [x0 + ((bx + 1) / 2) * (x1 - x0) + ox, -(d0 + ((1 - by) / 2) * (d1 - d0)) + oy]);

  function guideMeshes(guides, shape, ability, preview) {
    const meshes = [];
    const lay = (part, guide, points, at, r) => {
      for (const spec of part.decals) {
        meshes.push(new THREE.Mesh(drapedDecal(points(spec.at), at, r + MODEL_TURN, heightAt), guideMaterial(spec, guide.tint, preview)));
      }
    };
    for (const guide of guides) {
      if (guide.kind === 'quad' && shape.kind === 'line') {
        const [[x0, y0], [x1, y1]] = [shape.from, shape.to];
        const r = Math.atan2(y1 - y0, x1 - x0);
        const width = guide.width ?? shape.width;
        const height = guide.height ?? Math.hypot(x1 - x0, y1 - y0);
        const [left, bottom, right, top] = guide.quad;
        const [d0, d1] = [-top * height, -bottom * height];
        const cap = (part) => Math.min(part.length ?? 0, (d1 - d0) / 2);
        const launch = guide.parts.find((p) => p.piece === 'launch');
        const impact = guide.parts.find((p) => p.piece === 'impact');
        const [c0, c1] = [d0 + (launch ? cap(launch) : 0), d1 - (impact ? cap(impact) : 0)];
        for (const part of guide.parts) {
          const span = part.piece === 'launch' ? [d0, c0] : part.piece === 'impact' ? [c1, d1] : [c0, c1];
          lay(part, guide, (pts) => fitBox(pts, [left * width, right * width], span, guide.offset), shape.from, r);
        }
      } else if (guide.kind === 'arc' && shape.kind === 'cone') {
        // The cone art is laid out at a radius of sqrt 2.
        for (const part of guide.parts) {
          const k = shape.length / Math.SQRT2;
          lay(part, guide, (pts) => pts.map(([x, y]) => [x * k, y * k]), shape.from, shape.dir);
        }
      } else if (guide.kind === 'circle' && shape.kind === 'circle') {
        for (const part of guide.parts) {
          const k = (ability.radius ?? shape.radius) * part.scale;
          lay(part, guide, (pts) => pts.map(([x, y]) => [x * k, y * k]), shape.at, 0);
        }
      }
    }
    return meshes;
  }

  function clearCastGroup(group) {
    for (const child of [...group.children]) {
      if (child.userData.vfx) continue;
      group.remove(child);
      child.geometry.dispose();
    }
  }

  // Where an effect sits once it has played out, and where it starts from.
  function vfxPath(row, shape) {
    const ground = ([x, y]) => [x, y, heightAt(x, y) ?? 0];
    const facing = (from, to) => Math.atan2(to[1] - from[1], to[0] - from[0]);
    const travels = row.event === 'missile' || Boolean(row.hosted);
    switch (shape.kind) {
      case 'line':
      case 'unit':
        return travels
          ? { from: ground(shape.from), to: ground(shape.to), r: facing(shape.from, shape.to) }
          : { from: ground(shape.to), to: ground(shape.to), r: facing(shape.from, shape.to) };
      case 'cone':
        return { from: ground(shape.from), to: ground(shape.from), r: shape.dir };
      default: {
        const start = travels ? shape.from ?? shape.at : shape.at;
        return { from: ground(start), to: ground(shape.at), r: 0 };
      }
    }
  }

  const sanitize = (name) => THREE.PropertyBinding.sanitizeNodeName(name);

  // The bone of a mini's attach point that every keyword names, e.g. Weapon Left;
  // the point with the fewest other words wins, so Weapon picks Ref_Weapon.
  function siteBone(entry, site) {
    if (!entry?.hero || !site?.length) return null;
    // Index 0 is the point itself: `Launch 0` is Ref_Launch.
    const want = site.map((k) => k.toLowerCase()).filter((k) => k !== '0');
    let best = null;
    for (const [point, bone] of Object.entries(entry.attach ?? {})) {
      const words = point.toLowerCase().replace(/^ref_/, '').split(/\s+/);
      if (want.every((k) => words.includes(k)) && (!best || words.length < best.words)) best = { bone, words: words.length };
    }
    return best ? entry.hero.getObjectByName(sanitize(best.bone)) ?? null : null;
  }

  // The mini an effect rides: casts and caster behaviors on the caster, the rest
  // on the unit target. `false` is a behavior with no mini to land on.
  function vfxHost(row, cast) {
    const caster = minis.get(cast.data.mini) ?? null;
    const target = cast.data.target ? minis.get(cast.data.target) ?? null : null;
    if (row.event === 'cast' || row.at === 'caster') return caster;
    if (row.event === 'behavior') return target ?? false;
    if (row.at !== 'target') return null;
    // A skillshot's target is whoever it hits; with no unit there is nothing to show.
    return target ?? (cast.shape?.kind === 'line' ? false : null);
  }

  const scratch = new THREE.Vector3();
  function boneAt(bone) {
    bone.updateWorldMatrix(true, false);
    castGroup.worldToLocal(bone.getWorldPosition(scratch));
    return [scratch.x, -scratch.z, scratch.y];
  }

  function hostAt(host, item) {
    if (item.site?.hero !== host.hero) {
      item.site = { hero: host.hero, bone: siteBone(host, item.row.site) ?? siteBone(host, item.row.siteFallback) };
    }
    const { bone } = item.site;
    if (bone) return boneAt(bone);
    const { x, y } = host.data;
    return [x, y, (heightAt(x, y) ?? 0) + BASE_HEIGHT];
  }

  // Moves a bone so its world position lands on a game point.
  function placeBone(bone, [x, y, z]) {
    const parent = bone.parent;
    parent.updateWorldMatrix(true, false);
    const world = castGroup.localToWorld(scratch.set(x, z, -y));
    bone.position.copy(parent.worldToLocal(world));
    bone.updateWorldMatrix(false, true);
  }

  function disposeVfxItem(item, group) {
    if (item.node) {
      item.vfx.mixer?.stopAllAction();
      item.vfx.mixer?.uncacheRoot(item.node);
      group.remove(item.node);
    }
    for (const mesh of [...item.particles, ...item.ribbons.map((r) => r.mesh), ...item.decals]) {
      group.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }

  function placeParticles(item, cast, at, travel = null, local = false) {
    for (const mesh of item.particles) {
      cast.group.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    const placement = local ? { x: 0, y: 0, z: 0, r: 0 } : { x: at[0], y: at[1], z: at[2], r: item.pose.r };
    item.particles = item.vfx.particles(placement, travel);
    item.localParticles = local;
    for (const mesh of item.particles) {
      mesh.userData.vfx = true;
      mesh.userData.particles.value = item.clock;
      mesh.frustumCulled = false;
      if (local) {
        mesh.position.set(at[0], at[2], -at[1]);
        mesh.rotation.y = item.pose.r;
      }
      cast.group.add(mesh);
    }
    onMoving(cast.group);
  }

  function placeDecals(item, cast, at) {
    for (const mesh of item.decals) {
      cast.group.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    item.decals = item.vfx.decals.map((spec) => {
      const mesh = new THREE.Mesh(drapedDecal(spec.at, at, item.pose.r, heightAt), new THREE.MeshBasicMaterial({
        map: spec.map, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
        blending: spec.blend >= 2 ? THREE.AdditiveBlending : THREE.NormalBlending,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      }));
      mesh.renderOrder = 20;
      mesh.frustumCulled = false;
      mesh.userData.vfx = true;
      cast.group.add(mesh);
      return mesh;
    });
    onMoving(cast.group);
  }

  const RIBBON_VERTEX = /* glsl */ `
    attribute float aAlong;
    varying vec2 vUv;
    varying float vAlong;
    void main() {
      vUv = uv;
      vAlong = aAlong;
      gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
    }
  `;

  const RIBBON_FRAGMENT = /* glsl */ `
    uniform sampler2D uMap;
    uniform sampler2D uAlphaMap;
    uniform float uHasAlphaMap;
    uniform vec3 uColour[3];
    uniform vec3 uAlpha;
    uniform float uMid;
    uniform float uGain;
    uniform vec2 uScroll;
    uniform float uTime;
    uniform float uPremultiply;
    varying vec2 vUv;
    varying float vAlong;

    void main() {
      vec2 scrolled = vUv + uScroll * uTime;
      vec4 art = texture2D( uMap, scrolled );
      float k = vAlong < uMid
        ? 0.5 * vAlong / max( uMid, 1e-4 )
        : 0.5 + 0.5 * ( vAlong - uMid ) / max( 1.0 - uMid, 1e-4 );
      vec3 tint = k < 0.5
        ? mix( uColour[0], uColour[1], k * 2.0 )
        : mix( uColour[1], uColour[2], k * 2.0 - 1.0 );
      float a = k < 0.5
        ? mix( uAlpha.x, uAlpha.y, k * 2.0 )
        : mix( uAlpha.y, uAlpha.z, k * 2.0 - 1.0 );
      float mask = uHasAlphaMap > 0.5 ? texture2D( uAlphaMap, scrolled ).r : art.a;
      float alpha = mask * a;
      if ( alpha < 0.004 ) discard;
      vec3 rgb = art.rgb * tint * uGain;
      gl_FragColor = vec4( uPremultiply > 0.5 ? rgb * alpha : rgb, alpha );
    }
  `;

  function ribbonKeys(colour) {
    if (!Array.isArray(colour) || !colour.length) {
      return {
        colours: [new THREE.Vector3(1, 1, 1), new THREE.Vector3(1, 1, 1), new THREE.Vector3(1, 1, 1)],
        alpha: new THREE.Vector3(1, 1, 1),
      };
    }
    const keys = Array.isArray(colour[0]?.[0]) ? colour[0] : colour;
    const at = (i) => keys[Math.min(i, keys.length - 1)] || [255, 255, 255, 255];
    const [a, b, c] = [at(0), at(1), at(2)];
    return {
      colours: [a, b, c].map((k) => new THREE.Vector3(k[0] / 255, k[1] / 255, k[2] / 255)),
      alpha: new THREE.Vector3((a[3] ?? 255) / 255, (b[3] ?? 255) / 255, (c[3] ?? 255) / 255),
    };
  }

  function ribbonRadiusAt(radius, k) {
    if (!Array.isArray(radius) || !radius.length) return RIBBON_WIDTH;
    if (radius.length === 1) return radius[0] * RIBBON_WIDTH;
    if (radius.length === 2) return (radius[0] + (radius[1] - radius[0]) * k) * RIBBON_WIDTH;
    const v = k < 0.5
      ? radius[0] + (radius[1] - radius[0]) * (k * 2)
      : radius[1] + (radius[2] - radius[1]) * (k * 2 - 1);
    return v * RIBBON_WIDTH;
  }

  function ribbonMesh(spec) {
    const geometry = new THREE.BufferGeometry();
    const count = (RIBBON_STEPS + 1) * 2;
    const along = new Float32Array(count);
    for (let i = 0; i <= RIBBON_STEPS; i++) {
      along[i * 2] = i / RIBBON_STEPS;
      along[i * 2 + 1] = i / RIBBON_STEPS;
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    geometry.setAttribute('aAlong', new THREE.BufferAttribute(along, 1));
    const index = [];
    for (let i = 0; i < RIBBON_STEPS; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geometry.setIndex(index);
    for (const map of [spec.map, spec.alphaMap]) if (map) map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const { colours, alpha } = ribbonKeys(spec.colour);
    const blendAdd = spec.blend === 7;
    const additive = spec.blend >= 2 && !blendAdd;
    const scroll = Array.isArray(spec.scroll) ? spec.scroll : [0, 0];
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: spec.map },
        uAlphaMap: { value: spec.alphaMap },
        uHasAlphaMap: { value: spec.alphaMap ? 1 : 0 },
        uColour: { value: colours },
        uAlpha: { value: alpha },
        uMid: { value: Array.isArray(spec.mid) ? (spec.mid[0] ?? 0.5) : (spec.mid ?? 0.5) },
        uGain: { value: spec.gain ?? 1 },
        uScroll: { value: new THREE.Vector2(scroll[0] || 0, scroll[1] || 0) },
        uTime: { value: 0 },
        uPremultiply: { value: blendAdd ? 1 : 0 },
      },
      vertexShader: RIBBON_VERTEX,
      fragmentShader: RIBBON_FRAGMENT,
      transparent: true,
      premultipliedAlpha: blendAdd,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.userData.vfx = true;
    return mesh;
  }

  const ribEye = new THREE.Vector3();
  const ribTangent = new THREE.Vector3();
  const ribToEye = new THREE.Vector3();
  const ribSide = new THREE.Vector3();
  const ribPos = new THREE.Vector3();

  // A camera-facing strip along the ribbon's bones with width taper, colour ramp, and UV scroll.
  function drawRibbon(ribbon, node, time = 0) {
    const names = [ribbon.spec.bone, ...(ribbon.spec.ends || [])];
    const pts = [];
    for (const name of names) {
      const bone = node.getObjectByName(sanitize(name));
      if (!bone) continue;
      pts.push(castGroup.worldToLocal(bone.getWorldPosition(new THREE.Vector3())));
    }
    if (pts.length < 2) {
      ribbon.mesh.visible = false;
      return;
    }
    const segLengths = [0];
    for (let i = 1; i < pts.length; i++) {
      segLengths.push(segLengths[i - 1] + pts[i].distanceTo(pts[i - 1]));
    }
    const totalLength = segLengths[segLengths.length - 1];
    ribbon.mesh.visible = node.visible && totalLength > 1e-3;
    if (!ribbon.mesh.visible) return;

    castGroup.worldToLocal(ribEye.copy(nexus.getCamera().position));
    const position = ribbon.mesh.geometry.attributes.position;
    const uv = ribbon.mesh.geometry.attributes.uv;
    const baseHalf = Math.max(ribbonRadiusAt(ribbon.spec.radius, 0), 1e-3);
    // Ribbon art runs along v and keeps its own aspect as it tiles.
    const image = ribbon.spec.map?.image;
    const aspect = image?.width && image?.height ? image.height / image.width : 1;
    const repeat = totalLength / (baseHalf * 2 * aspect || 1);

    let seg = 0;
    for (let i = 0; i <= RIBBON_STEPS; i++) {
      const k = i / RIBBON_STEPS;
      const dist = k * totalLength;
      while (seg < segLengths.length - 2 && segLengths[seg + 1] < dist) seg++;
      const segSpan = segLengths[seg + 1] - segLengths[seg];
      const f = segSpan > 1e-5 ? (dist - segLengths[seg]) / segSpan : 0;
      ribPos.lerpVectors(pts[seg], pts[seg + 1], f);
      ribTangent.subVectors(pts[seg + 1], pts[seg]);
      ribToEye.subVectors(ribEye, ribPos);
      ribSide.crossVectors(ribTangent, ribToEye);
      if (ribSide.lengthSq() < 1e-8) {
        ribSide.set(-ribTangent.z, 0, ribTangent.x);
        if (ribSide.lengthSq() < 1e-8) ribSide.set(1, 0, 0);
      }
      ribSide.normalize();
      const half = ribbonRadiusAt(ribbon.spec.radius, k);
      position.setXYZ(i * 2, ribPos.x + ribSide.x * half, ribPos.y + ribSide.y * half, ribPos.z + ribSide.z * half);
      position.setXYZ(i * 2 + 1, ribPos.x - ribSide.x * half, ribPos.y - ribSide.y * half, ribPos.z - ribSide.z * half);
      uv.setXY(i * 2, 0, k * repeat);
      uv.setXY(i * 2 + 1, 1, k * repeat);
    }
    position.needsUpdate = true;
    uv.needsUpdate = true;
    ribbon.mesh.material.uniforms.uTime.value = time;
  }

  // Positions every effect of a cast at time t since the cast; past its end it
  // holds, except loops, which run on the shared clock.
  function poseVfx(cast) {
    const fx = cast.vfx;
    if (!fx || !cast.shape) return;
    const intro = cast.data.ability.castIntroTime ?? 0;
    const speed = cast.data.ability.speed ?? DEFAULT_MISSILE_SPEED;
    for (const item of fx.items) {
      const { row, vfx } = item;
      const host = vfxHost(row, cast);
      const path = vfxPath(row, cast.shape);
      const distance = Math.hypot(path.to[0] - path.from[0], path.to[1] - path.from[1]);
      const travel = distance / speed;
      const moving = row.event === 'missile' || Boolean(row.hosted);
      const start = row.event === 'cast' ? 0 : moving || host?.id === cast.data.mini ? intro : intro + travel;
      const local = row.loop ? loopClock : Math.max(0, fx.t - start);
      const k = moving ? Math.min(1, travel ? Math.max(0, fx.t - start) / travel : 1) : 1;
      const head = path.from.map((v, i) => v + (path.to[i] - v) * k);
      const at = host ? hostAt(host, item) : moving && !row.hosted ? [head[0], head[1], head[2] + MISSILE_HEIGHT] : path.to;
      item.pose = { r: path.r + MODEL_TURN };
      // A missile freezes when it lands; anything else that reaches out, like
      // Blaze's stream, when it is out at full length, before it animates away.
      const hold = !moving && row.hold ? row.hold : null;
      const visible = host !== false && fx.t >= start;
      if (item.node) {
        item.node.visible = visible;
        item.node.position.set(at[0], at[2], -at[1]);
        item.node.rotation.y = item.pose.r;
        if (item.action) {
          const duration = item.clip.duration;
          item.action.time = duration > 0
            ? (row.loop ? local % duration : Math.min(local, Math.max(0, (hold ?? duration) - 1e-3)))
            : 0;
          vfx.mixer.update(0);
        }
        if (item.hosted) {
          const reach = host ? [path.to[0], path.to[1], path.to[2] + MISSILE_HEIGHT] : head;
          placeBone(item.hosted, at.map((v, i) => v + (reach[i] - v) * k));
        }
        item.node.updateMatrixWorld(true);
        for (const ribbon of item.ribbons) drawRibbon(ribbon, item.node, local);
      }
      const flies = moving && !row.hosted && !host;
      const runFor = row.loop ? Infinity : hold ?? (vfx.peak || (item.clip ? item.clip.duration : STILL_PARTICLES)) + (flies ? travel : 0);
      item.clock = visible ? Math.min(local, runFor) : 0;
      const origin = flies ? [path.from[0], path.from[1], path.from[2] + MISSILE_HEIGHT] : at;
      if (host && !flies && vfx.particles) {
        // Hosted emitters follow an animated bone via mesh transform rather than
        // rebuilding GPU particle buffers every frame.
        if (!item.localParticles || !item.particles.length) placeParticles(item, cast, origin, null, true);
        for (const mesh of item.particles) {
          mesh.position.set(origin[0], origin[2], -origin[1]);
          mesh.rotation.y = item.pose.r;
        }
      }
      const key = [...origin, item.pose.r, ...(flies ? path.to : [])].map((v) => v.toFixed(2)).join(',');
      if (key !== item.placedAt && (flies || k === 1 || !item.particles.length)) {
        item.placedAt = key;
        const reach = [path.to[0] - path.from[0], path.to[2] - path.from[2], -(path.to[1] - path.from[1])];
        const length = Math.hypot(...reach);
        const flight = flies && length > 1e-3 ? { dir: reach.map((v) => v / length), speed, distance: length } : null;
        if (vfx.particles && !(host && !flies)) placeParticles(item, cast, origin, flight, false);
        if (vfx.decals.length) placeDecals(item, cast, at);
      }
      for (const mesh of item.particles) {
        mesh.visible = visible;
        mesh.userData.particles.value = item.clock;
      }
      for (const mesh of item.decals) mesh.visible = visible;
    }
  }

  function dropVfx(cast) {
    if (!cast.vfx) return;
    cast.vfx.token++;
    for (const item of cast.vfx.items) disposeVfxItem(item, cast.group);
    cast.vfx = null;
  }

  async function startVfx(cast, play) {
    const token = (cast.vfxToken = (cast.vfxToken ?? 0) + 1);
    const rows = (await nexus.abilityVfxIndex())[cast.data.ability.id] ?? [];
    const loaded = await Promise.all(rows.map((row) => nexus.loadVfx(row.m, { loop: row.loop }).then((vfx) => vfx && { row, vfx })));
    if (cast.vfxToken !== token || !casts.has(cast.id)) return;
    dropVfx(cast);
    // Mirrored actors can share one model at one spot, e.g. Blaze's left and right streams.
    const seen = new Set();
    const unique = loaded.filter(Boolean).filter(({ row }) => {
      const key = [row.m, row.event, row.at, row.site, row.hosted].join('|');
      return !seen.has(key) && seen.add(key);
    });
    const items = unique.map(({ row, vfx }) => {
      const clip = vfx.clips.get(row.clip) ?? vfx.clips.values().next().value ?? null;
      const item = {
        row, vfx, clip, node: vfx.node, action: null, particles: [], ribbons: [], decals: [], clock: 0, placedAt: null, pose: { r: 0 },
        hosted: row.hosted && vfx.node ? vfx.node.getObjectByName(sanitize(row.hosted)) ?? null : null,
      };
      if (vfx.node) {
        vfx.node.userData.vfx = true;
        cast.group.add(vfx.node);
        item.ribbons = vfx.ribbons.map((spec) => ({ spec, mesh: ribbonMesh(spec) }));
        for (const ribbon of item.ribbons) {
          ribbon.mesh.renderOrder = 3;
          cast.group.add(ribbon.mesh);
        }
      }
      if (vfx.mixer && clip) {
        item.action = vfx.mixer.clipAction(clip);
        item.action.setLoop(row.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
        item.action.clampWhenFinished = true;
        item.action.play();
        item.action.paused = true;
      }
      return item;
    });
    cast.vfx = { token, t: play ? 0 : Infinity, items };
    onMoving(cast.group);
    poseVfx(cast);
  }

  // The caster's cast clip. Played from the start on a new cast, or shown at its
  // end at once; a bracket holds its looping last clip.
  function stopPose(entry) {
    if (!entry.pose) return;
    for (const action of entry.pose.actions) action.stop();
    entry.pose = null;
    if (entry.hero) entry.hero.rotation.y = MODEL_TURN;
    entry.stand?.reset().fadeIn(0.2).play();
  }

  function startPose(entry, castId, play) {
    const cast = casts.get(castId);
    const spec = cast && entry.casts?.[cast.data.ability.id];
    if (!entry.mixer || !spec) return false;
    const actions = spec.clips.map((name) => entry.clips.get(name)).filter(Boolean).map((clip) => entry.mixer.clipAction(clip));
    if (!actions.length) return false;
    stopPose(entry);
    for (const action of actions) {
      action.reset();
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    const last = actions.at(-1);
    if (spec.bracket) last.setLoop(THREE.LoopRepeat, Infinity);
    const first = play ? actions[0] : last;
    first.play();
    if (!play && !spec.bracket) first.time = first.getClip().duration;
    if (play) {
      entry.stand?.fadeOut(0.15);
      first.fadeIn(0.15);
    } else {
      entry.stand?.stop();
    }
    entry.pose = { castId, actions, at: actions.indexOf(first) };
    facePose(entry);
    return true;
  }

  function facePose(entry) {
    const cast = entry.pose && casts.get(entry.pose.castId);
    if (!cast?.shape || !entry.hero) return;
    const { from } = cast.shape;
    const aim = cast.shape.to ?? cast.shape.at;
    const r = cast.shape.kind === 'cone' ? cast.shape.dir : from && aim && Math.hypot(aim[0] - from[0], aim[1] - from[1]) > 1e-3
      ? Math.atan2(aim[1] - from[1], aim[0] - from[0])
      : entry.data.r;
    entry.hero.rotation.y = r - entry.data.r + MODEL_TURN;
  }

  function nextPose(entry, { action }) {
    const pose = entry.pose;
    if (!pose || pose.actions[pose.at] !== action || pose.at >= pose.actions.length - 1) return;
    pose.at++;
    pose.actions[pose.at].reset().play();
    action.crossFadeTo(pose.actions[pose.at], 0.1, false);
  }

  // The newest standing cast of a mini, which its pose shows once nothing plays.
  function heldPose(entry) {
    if (entry.pose && casts.has(entry.pose.castId)) return;
    stopPose(entry);
    const held = [...casts.values()].filter((c) => c.data.mini === entry.id && !c.preview).at(-1);
    if (held) startPose(entry, held.id, false);
  }

  function drawCast(id) {
    const cast = casts.get(id);
    clearCastGroup(cast.group);
    const caster = minis.get(cast.data.mini)?.data;
    if (!caster) return;
    const target = cast.data.target ? minis.get(cast.data.target)?.data : null;
    const aim = target ? [target.x, target.y] : [cast.data.x, cast.data.y];
    cast.shape = castShape(cast.data.ability, caster, aim, target);
    const guide = abilityGuide(cast.data.ability.id);
    if (guide instanceof Promise) guide.then(() => casts.get(id) === cast && drawCast(id));
    const guided = Array.isArray(guide) ? guideMeshes(guide, cast.shape, cast.data.ability, cast.preview) : [];
    for (const mesh of guided.length ? guided : castMeshes(cast.shape, cast.preview)) {
      mesh.renderOrder = cast.preview ? 22 : 21;
      mesh.frustumCulled = false;
      cast.group.add(mesh);
    }
    onMoving(cast.group);
    poseVfx(cast);
    const owner = minis.get(cast.data.mini);
    if (owner?.pose?.castId === id) facePose(owner);
  }

  // `play` runs the effects from the cast; otherwise they show their end state at once.
  function setCast(id, data, { preview = false, play = false } = {}) {
    if (!casts.has(id)) {
      const group = new THREE.Group();
      castGroup.add(group);
      casts.set(id, { id, group, data, preview });
    }
    const cast = casts.get(id);
    const wasAbility = cast.data.ability?.id;
    Object.assign(cast, { data, preview });
    if (cast.vfx && cast.vfx.t !== Infinity && !play) cast.vfx.t = Infinity;
    drawCast(id);
    if (preview) {
      if (!cast.vfx || cast.vfx.t !== Infinity) dropVfx(cast);
      return;
    }
    if (!cast.vfx || play || wasAbility !== data.ability.id) startVfx(cast, play);
    const caster = minis.get(data.mini);
    if (caster && (play || !caster.pose)) startPose(caster, id, play);
  }

  // Casts aimed at the ground; unit and self casts have nothing to drag.
  function castAt(x, y) {
    for (const [id, { data, shape, preview }] of casts) {
      if (preview || !shape || data.target || data.ability.kind === 'self') continue;
      if (shape.kind === 'circle' && Math.hypot(x - shape.at[0], y - shape.at[1]) <= shape.radius) return id;
      if (shape.kind === 'line' && distanceToPolyline(x, y, [shape.from, shape.to]) <= shape.width / 2 + 0.3) return id;
      if (shape.kind === 'cone') {
        const [dx, dy] = [x - shape.from[0], y - shape.from[1]];
        const off = Math.atan2(Math.sin(Math.atan2(dy, dx) - shape.dir), Math.cos(Math.atan2(dy, dx) - shape.dir));
        if (Math.hypot(dx, dy) <= shape.length && Math.abs(off) <= shape.angle / 2) return id;
      }
    }
    return null;
  }

  function removeCast(id) {
    const cast = casts.get(id);
    if (!cast) return;
    cast.vfxToken = (cast.vfxToken ?? 0) + 1;
    dropVfx(cast);
    clearCastGroup(cast.group);
    castGroup.remove(cast.group);
    casts.delete(id);
    const caster = minis.get(cast.data.mini);
    if (caster?.pose?.castId === id) heldPose(caster);
  }

  function setSelected(id) {
    selectedId = id;
    for (const [key, entry] of minis) entry.select.visible = key === id;
  }

  function setLock(id, color) {
    const entry = minis.get(id);
    if (!entry) return;
    entry.lock.visible = Boolean(color);
    if (color) entry.lock.material.color.set(color);
  }

  const inkMaterials = new Map();
  function inkMaterial(color, preview) {
    const key = `${color}|${preview}`;
    if (!inkMaterials.has(key)) {
      inkMaterials.set(key, new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: preview ? 0.6 : 0.92,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }));
    }
    return inkMaterials.get(key);
  }

  function setStroke(id, data, { preview = false } = {}) {
    removeStroke(id);
    if (data.points.length < 2) return;
    const mesh = new THREE.Mesh(ribbon(data.points, data.width, heightAt, data.kind === 'arrow'), inkMaterial(data.color, preview));
    mesh.renderOrder = 20;
    mesh.frustumCulled = false;
    inkGroup.add(mesh);
    strokes.set(id, { mesh, data });
  }

  function removeStroke(id) {
    const entry = strokes.get(id);
    if (!entry) return;
    inkGroup.remove(entry.mesh);
    entry.mesh.geometry.dispose();
    strokes.delete(id);
  }

  function strokeAt(x, y, slack = 0.6) {
    let best = null;
    let bestDistance = Infinity;
    for (const [id, { data }] of strokes) {
      const d = distanceToPolyline(x, y, data.points);
      if (d <= data.width / 2 + slack && d < bestDistance) {
        best = id;
        bestDistance = d;
      }
    }
    return best;
  }

  const ray = new THREE.Raycaster();
  ray.layers.enable(nexus.movingLayer);
  function pickMini(clientX, clientY, canvas) {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1),
      nexus.getCamera()
    );
    const hit = ray.intersectObjects([...minis.values()].map((m) => m.hit), false)[0];
    return hit?.object.userData.miniId ?? null;
  }

  const pingRing = new THREE.RingGeometry(0.8, 1, 48);
  const pingBeam = new THREE.CylinderGeometry(0.08, 0.08, 6, 8, 1, true);
  function ping(x, y, color, name) {
    const z = heightAt(x, y) ?? 0;
    const group = new THREE.Group();
    group.position.set(x, z, -y);
    const materials = [0, 1].map(() => new THREE.MeshBasicMaterial({
      color, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    const rings = [0, 1].map((i) => {
      const ring = new THREE.Mesh(pingRing, materials[0]);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.15;
      ring.userData.phase = i * 0.5;
      ring.userData.shared = true;
      return ring;
    });
    const beam = new THREE.Mesh(pingBeam, materials[1]);
    beam.position.y = 3;
    beam.userData.shared = true;
    const label = labelSprite(name, color);
    label.position.y = 6.6;
    group.add(...rings, beam, label);
    onMoving(group);
    pingGroup.add(group);
    const entry = { group, rings, materials, label, age: 0, x, y, z, color, name };
    pings.push(entry);
    return entry;
  }

  const stopFrame = nexus.onFrame((dt) => {
    for (const entry of minis.values()) entry.mixer?.update(dt);
    loopClock += dt;
    for (const cast of casts.values()) {
      if (!cast.vfx) continue;
      if (cast.vfx.t !== Infinity) cast.vfx.t += dt;
      if (cast.vfx.t > 30) cast.vfx.t = Infinity;
      poseVfx(cast);
    }
    for (let i = pings.length - 1; i >= 0; i--) {
      const p = pings[i];
      p.age += dt;
      const fade = Math.max(0, 1 - Math.max(0, p.age - PING_SECONDS + 1));
      for (const ring of p.rings) {
        const t = (p.age * 1.2 + ring.userData.phase) % 1;
        ring.scale.setScalar(0.4 + t * 2.4);
      }
      p.materials[0].opacity = fade * 0.9;
      p.materials[1].opacity = fade * 0.45;
      p.label.material.opacity = fade;
      if (p.age >= PING_SECONDS) {
        pingGroup.remove(p.group);
        disposeTree(p.group);
        pings.splice(i, 1);
      }
    }
  });

  // Heights change with the map, so everything is set down again after a load.
  function relayout() {
    for (const entry of minis.values()) placeGroup(entry);
    for (const [id, { data, mesh }] of [...strokes]) setStroke(id, data, { preview: mesh.material.opacity < 0.9 });
    drawThreat();
    for (const id of casts.keys()) drawCast(id);
  }

  function clear() {
    for (const id of [...minis.keys()]) removeMini(id);
    for (const id of [...strokes.keys()]) removeStroke(id);
    for (const id of [...casts.keys()]) removeCast(id);
  }

  function dispose() {
    clear();
    stopFrame();
    setThreat(null);
    root.remove(minisGroup, inkGroup, pingGroup, threatGroup, castGroup);
  }

  return {
    setMini,
    removeMini,
    miniIds: () => [...minis.keys()],
    miniData: (id) => minis.get(id)?.data,
    setSelected,
    setThreat,
    setCast,
    removeCast,
    castIds: () => [...casts.keys()],
    castAt,
    setLock,
    setStroke,
    removeStroke,
    strokeIds: () => [...strokes.keys()],
    strokeAt,
    pickMini,
    ping,
    activePings: () => pings,
    relayout,
    clear,
    dispose,
  };
}
