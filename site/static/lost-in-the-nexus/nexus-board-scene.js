import * as THREE from 'three';

// What the board draws in the Nexus scene: minis on bases, ink draped over the
// ground and pings. Positions are game units (x east, y north); the scene's
// glTF space is x east, y up, z south.

const BASE_HEIGHT = 0.14;
const INK_LIFT = 0.1;
const INK_STEP = 0.4;
const PING_SECONDS = 4;
const TEAM_RIMS = ['#3f7bff', '#e0383e'];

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
  root.add(minisGroup, inkGroup, pingGroup);

  const minis = new Map(); // id -> { group, hit, rim, select, lock, label, hero, mixer, data, token }
  const strokes = new Map(); // id -> { mesh, data }
  const pings = [];
  let labelsOn = true;
  let selectedId = null;
  let unitNames = {};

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
    // The label reads the same way whatever the mini faces.
    if (entry.label) entry.label.position.set(0, entry.top + 0.6, 0);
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
    const entry = { group, hit, rim, select, lock, label: null, hero: null, mixer: null, data, top: 2.2, token: 0 };
    minis.set(id, entry);
    return entry;
  }

  async function dressMini(id, entry) {
    const token = ++entry.token;
    const loaded = await nexus.loadHero(entry.data.unit, { team: entry.data.team });
    if (!loaded || minis.get(id) !== entry || entry.token !== token) return;
    loaded.node.position.y = BASE_HEIGHT;
    entry.group.add(loaded.node);
    entry.hero = loaded.node;
    entry.mixer = loaded.mixer;
    const box = new THREE.Box3().setFromObject(loaded.node);
    entry.top = Math.max(1.2, box.max.y - entry.group.position.y);
    entry.hit.scale.y = entry.top / 2.6;
    entry.hit.position.y = entry.top / 2;
    setLabel(id, entry);
    placeGroup(entry);
  }

  function setLabel(id, entry) {
    if (entry.label) {
      entry.group.remove(entry.label);
      disposeTree(entry.label);
      entry.label = null;
    }
    if (!labelsOn) return;
    entry.label = labelSprite(unitNames[entry.data.unit] || entry.data.unit, TEAM_RIMS[entry.data.team]);
    entry.label.layers.set(nexus.movingLayer);
    entry.group.add(entry.label);
    placeGroup(entry);
  }

  function setMini(id, data) {
    let entry = minis.get(id);
    const rebuild = entry && (entry.data.unit !== data.unit || entry.data.team !== data.team);
    if (rebuild) removeMini(id);
    entry = minis.get(id);
    if (!entry) {
      entry = makeMini(id, data);
      setLabel(id, entry);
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
    if (entry.label) {
      entry.group.remove(entry.label);
      disposeTree(entry.label);
    }
    entry.group.traverse((child) => {
      if (child.geometry && !child.userData.shared) child.geometry.dispose();
    });
    entry.lock.material.dispose();
    minis.delete(id);
    if (selectedId === id) selectedId = null;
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
  }

  function setLabels(on) {
    labelsOn = on;
    for (const [id, entry] of minis) setLabel(id, entry);
  }

  function clear() {
    for (const id of [...minis.keys()]) removeMini(id);
    for (const id of [...strokes.keys()]) removeStroke(id);
  }

  function dispose() {
    clear();
    stopFrame();
    root.remove(minisGroup, inkGroup, pingGroup);
  }

  return {
    setMini,
    removeMini,
    miniIds: () => [...minis.keys()],
    miniData: (id) => minis.get(id)?.data,
    setSelected,
    setLock,
    setStroke,
    removeStroke,
    strokeIds: () => [...strokes.keys()],
    strokeAt,
    pickMini,
    ping,
    activePings: () => pings,
    relayout,
    setLabels,
    setUnitNames: (names) => {
      unitNames = names;
      for (const [id, entry] of minis) setLabel(id, entry);
    },
    clear,
    dispose,
  };
}
