import { createNexusScene } from '/lost-in-the-nexus/nexus-scene.js';

// Offscreen plates for the replay viewer: one top-down map without its
// buildings, plus one sprite per building model. Driven by
// scripts/gen-replay-map3d.ts through a headless browser; the page itself shows
// only whatever was rendered last.
const view = document.getElementById('nexus-view');
const nexus = await createNexusScene({ view, pitch: 55 });

const isBuilding = (name) => name.startsWith('storm_building_');

window.nexusRender = {
  maps: nexus.maps,

  async map(slug, rect, options = {}) {
    const ok = await nexus.loadMap(slug, () => {}, { skip: isBuilding });
    if (!ok) return null;
    nexus.setShadows(true);
    return nexus.renderRect({ ...rect, ...options });
  },

  sprite(name, options = {}) {
    nexus.setShadows(false);
    return nexus.renderModel(name, { ...options, ground: true });
  },

  async unit(name, { height, pad = 4, format = 'image/webp', quality = 0.9, ...options }) {
    nexus.setShadows(false);
    const shot = await nexus.renderModel(name, { ...options, height: height * 3, drop: isEffect });
    if (!shot) return null;
    const image = await loadImage(shot.png);
    const box = opaqueBounds(image);
    if (!box) return null;
    const scale = (height - pad * 2) / box.h;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(box.w * scale) + pad * 2;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, box.x, box.y, box.w, box.h, pad, pad, canvas.width - pad * 2, height - pad * 2);
    return canvas.toDataURL(format, quality);
  },
};

// Weapon swipes, trails and spawn shells: unlit see-through layers the stand pose would hide.
function isEffect(mesh) {
  return [mesh.material].flat().every((m) => m.isMeshBasicMaterial && m.transparent);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function opaqueBounds(image) {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, image.width, image.height);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (data[(y * image.width + x) * 4 + 3] < 8) continue;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

window.nexusReady = true;
