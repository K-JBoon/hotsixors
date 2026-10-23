import * as THREE from 'three';

const VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uLife;        // longest life; a particle's own is in aLife
  uniform float uGravity;
  uniform float uDrag;
  uniform vec3 uColour[6];    // two sets of start / middle / end
  uniform vec4 uAlpha;        // start, middle, end alphas of set 0 and 1 packed
  uniform vec4 uAlphaB;
  uniform vec3 uMid;          // where the middle key sits: colour, alpha, size
  uniform vec3 uHold;         // how long it holds there
  uniform vec2 uGrid;         // flipbook rows, columns
  uniform float uOnce;        // 1: aPhase is a birth time in seconds and nothing respawns
  uniform float uType;        // m3 particle type: 5 and 6 lie flat on the ground
  uniform vec4 uTravel;       // a missile's unit direction and speed; zero speed stays put
  uniform float uTravelDist;  // how far it flies

  attribute vec3 aOrigin;     // where this particle is born, in world units
  attribute vec3 aDir;        // its launch direction
  attribute float aSpeed;
  attribute float aLife;
  attribute float aPhase;     // 0..1 through its life at t = 0
  attribute vec3 aScale;      // start, middle and end size
  attribute vec2 aSpin;       // angle at birth, and turn per second
  attribute float aBlend;     // which of the two rolled colour sets, 0..1
  attribute float aCell;      // flipbook cell

  varying vec2 vUv;
  varying vec2 vQuad;
  varying vec4 vColour;

  // A three-key ramp: rise to the middle, hold, then fall to the end.
  float keyed( float t, float mid, float hold ) {
    float rest = max( 1.0 - mid - hold, 1e-4 );
    if ( t < mid ) return 0.5 * t / max( mid, 1e-4 );
    if ( t < mid + hold ) return 0.5;
    return 0.5 + 0.5 * ( t - mid - hold ) / rest;
  }

  vec3 ramp3( float k, vec3 a, vec3 b, vec3 c ) {
    return k < 0.5 ? mix( a, b, k * 2.0 ) : mix( b, c, k * 2.0 - 1.0 );
  }

  float ramp1( float k, float a, float b, float c ) {
    return k < 0.5 ? mix( a, b, k * 2.0 ) : mix( b, c, k * 2.0 - 1.0 );
  }

  void main() {
    float age = uOnce > 0.5 ? uTime - aPhase : mod( uTime + aPhase * aLife, aLife );
    if ( age < 0.0 || age > aLife ) {
      gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
      return;
    }
    float t = age / aLife;

    // Constant launch velocity with a linear drag, and gravity on world up.
    float travel = uDrag > 0.001
      ? ( 1.0 - exp( -uDrag * age ) ) / uDrag
      : age;
    vec3 centre = aOrigin + aDir * ( aSpeed * travel );
    centre.y += 0.5 * uGravity * age * age;
    // Each particle is born where the missile was at that moment.
    float born = uTime - age;
    centre += uTravel.xyz * min( max( born, 0.0 ) * uTravel.w, uTravelDist );

    float size = ramp1( keyed( t, uMid.z, uHold.z ), aScale.x, aScale.y, aScale.z );
    float turn = aSpin.x + aSpin.y * age;

    vec3 colour = mix(
      ramp3( keyed( t, uMid.x, uHold.x ), uColour[0], uColour[1], uColour[2] ),
      ramp3( keyed( t, uMid.x, uHold.x ), uColour[3], uColour[4], uColour[5] ),
      aBlend
    );
    float alphaKey = keyed( t, uMid.y, uHold.y );
    float alpha = mix(
      ramp1( alphaKey, uAlpha.x, uAlpha.y, uAlpha.z ),
      ramp1( alphaKey, uAlphaB.x, uAlphaB.y, uAlphaB.z ),
      aBlend
    );
    vColour = vec4( colour, alpha );

    // Billboard: the quad's corners are laid out in view space, so a particle
    // always faces the camera whatever the model under it is doing.
    float c = cos( turn );
    float s = sin( turn );
    vec2 corner = vec2(
      position.x * c - position.y * s,
      position.x * s + position.y * c
    ) * size;
    if ( uType > 4.5 && uType < 6.5 ) {
      gl_Position = projectionMatrix * modelViewMatrix * vec4( centre + vec3( corner.x, 0.0, -corner.y ), 1.0 );
    } else {
      vec4 view = modelViewMatrix * vec4( centre, 1.0 );
      view.xy += corner;
      gl_Position = projectionMatrix * view;
    }
    vQuad = uv;

    // The flipbook is a grid of cells over the one texture.
    float cell = floor( aCell );
    vec2 step = 1.0 / uGrid.yx;
    vUv = ( uv + vec2( mod( cell, uGrid.y ), floor( cell / uGrid.y ) ) ) * step;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uAdditive;
  uniform sampler2D uMask;    // shapes the quad; a second one multiplies it
  uniform sampler2D uMask2;
  uniform vec2 uHasMask;
  uniform vec2 uMaskCells;    // 1: the mask follows the flipbook cell, else it spans the quad
  uniform float uGain;
  varying vec2 vUv;
  varying vec2 vQuad;
  varying vec4 vColour;

  void main() {
    vec4 art = texture2D( uMap, vUv );
    vec3 rgb = art.rgb * vColour.rgb * uGain;
    float cover = uHasMask.x + uHasMask.y > 0.5 ? 1.0 : art.a;
    if ( uHasMask.x > 0.5 ) cover *= texture2D( uMask, uMaskCells.x > 0.5 ? vUv : vQuad ).r;
    if ( uHasMask.y > 0.5 ) cover *= texture2D( uMask2, uMaskCells.y > 0.5 ? vUv : vQuad ).r;
    float alpha = cover * vColour.a;
    if ( alpha < 0.004 ) discard;
    // Additive art carries its brightness in the colour, not in coverage.
    gl_FragColor = vec4( uAdditive > 0.5 ? rgb * alpha : rgb, alpha );
  }
`;

function random(state) {
  // One deterministic stream, so a reload puts every particle back where it was.
  state.seed = (state.seed * 1664525 + 1013904223) % 4294967296;
  return state.seed / 4294967296;
}

function shape(spec, roll) {
  const [sx, sy, sz] = spec.size;
  const r = spec.radius;
  const a = roll() * Math.PI * 2;
  switch (spec.area) {
    case 0: // a point
      return [0, 0, 0];
    case 1: // a plane
      return [(roll() - 0.5) * sx, (roll() - 0.5) * sy, 0];
    case 2: // a sphere
    case 4: {
      const u = roll() * 2 - 1;
      const p = Math.sqrt(1 - u * u) * r * Math.cbrt(roll());
      return [Math.cos(a) * p, Math.sin(a) * p, u * r * Math.cbrt(roll())];
    }
    case 3: { // a cylinder
      const p = r * Math.sqrt(roll());
      return [Math.cos(a) * p, Math.sin(a) * p, (roll() - 0.5) * sz];
    }
    default:
      return [(roll() - 0.5) * sx, (roll() - 0.5) * sy, (roll() - 0.5) * sz];
  }
}

// Game x east, y north, z up -> glTF x east, y up, z south, the same flip the
// placements get.
function toWorld([x, y, z]) {
  return [x, z, -y];
}

// A system runs for the length of its longest life, and holds `rate` a second
// alive at any moment. The model's own cap is the ceiling.
function population(spec) {
  if (spec.births) return spec.births.length;
  const life = Math.max(spec.life[0], spec.life[1]);
  return Math.max(1, Math.min(spec.max, Math.ceil(spec.rate * life)));
}

function trackAt(track, t) {
  const next = track.findIndex((p) => p[0] >= t);
  if (next < 0) return track[track.length - 1].slice(1);
  const i = Math.max(0, next - 1);
  const [a, b] = [track[i], track[Math.min(i + 1, track.length - 1)]];
  const k = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0;
  return [1, 2, 3].map((j) => a[j] + (b[j] - a[j]) * k);
}

// Seconds into a one-shot system at which the most of it shows.
export function burstPeak(spec) {
  return spec.births ? spec.births[spec.births.length - 1] + 0.4 * Math.min(spec.life[0], spec.life[1]) : 0;
}

/**
 * One instanced mesh drawing `spec` at every one of `placements`.
 * A placement is { x, y, z, r } in game coordinates, as the map files store it.
 */
export function emitterMesh(spec, texture, placements, { oriented = false, masks = [null, null], travel = null } = {}) {
  const per = population(spec);
  const count = per * placements.length;
  if (!count) return null;

  // Its own quad rather than a shared one: disposing a map's systems would
  // otherwise free buffers the next map's systems are still pointing at.
  const quad = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.attributes.position = quad.attributes.position;
  geometry.attributes.uv = quad.attributes.uv;
  geometry.instanceCount = count;

  const origin = new Float32Array(count * 3);
  const dir = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  const life = new Float32Array(count);
  const phase = new Float32Array(count);
  const scale = new Float32Array(count * 3);
  const spin = new Float32Array(count * 2);
  const blend = new Float32Array(count);
  const cell = new Float32Array(count);

  const state = { seed: 20130327 };
  const roll = () => random(state);
  const [rows, columns] = spec.grid;
  const cells = rows * columns;
  const at = toWorld(spec.at);

  for (let p = 0; p < placements.length; p++) {
    const place = placements[p];
    const turn = place.r || 0;
    for (let i = 0; i < per; i++) {
      const n = p * per + i;
      // A one-shot emitter riding a moving bone lets each particle go where the bone is at its birth.
      const from = spec.track && spec.births ? toWorld(trackAt(spec.track, spec.births[i])) : at;
      const bx = from[0] * Math.cos(turn) + from[2] * Math.sin(turn);
      const bz = -from[0] * Math.sin(turn) + from[2] * Math.cos(turn);
      // Oriented systems emit in their bone's frame: its +Z, turned with the placement.
      const orient = ([x, y, z]) => {
        const m = [0, 1, 2].map((k) => spec.axes[0][k] * x + spec.axes[1][k] * y + spec.axes[2][k] * z);
        const [wx, wy, wz] = toWorld(m);
        return [wx * Math.cos(turn) + wz * Math.sin(turn), wy, -wx * Math.sin(turn) + wz * Math.cos(turn)];
      };
      const [ox, oy, oz] = oriented ? orient(shape(spec, roll)) : toWorld(shape(spec, roll));
      origin[n * 3] = place.x + bx + ox;
      origin[n * 3 + 1] = place.z + from[1] + oy;
      origin[n * 3 + 2] = -place.y + bz + oz;

      // The spread is a cone about the emitter's own up; a negative speed is
      // how the game pulls particles inwards, which is most of the vortex.
      const cone = Math.max(spec.spread[0], spec.spread[1]);
      const tilt = cone * Math.sqrt(roll());
      const about = roll() * Math.PI * 2;
      if (oriented) {
        // The cone leans off +Z by the emission angles, in degrees about X then Y.
        const [ax, ay] = spec.angle.map((v) => (v * Math.PI) / 180);
        let [x, y, z] = [Math.sin(tilt) * Math.cos(about), Math.sin(tilt) * Math.sin(about), Math.cos(tilt)];
        [y, z] = [y * Math.cos(ax) - z * Math.sin(ax), y * Math.sin(ax) + z * Math.cos(ax)];
        [x, z] = [x * Math.cos(ay) + z * Math.sin(ay), -x * Math.sin(ay) + z * Math.cos(ay)];
        const d = orient([x, y, z]);
        const length = Math.hypot(...d) || 1;
        for (let k = 0; k < 3; k++) dir[n * 3 + k] = d[k] / length;
      } else {
        dir[n * 3] = Math.sin(tilt) * Math.cos(about);
        dir[n * 3 + 1] = Math.cos(tilt);
        dir[n * 3 + 2] = Math.sin(tilt) * Math.sin(about);
      }

      speed[n] = spec.speed[0] + (spec.speed[1] - spec.speed[0]) * roll();
      life[n] = Math.max(0.05, spec.life[0] + (spec.life[1] - spec.life[0]) * roll());
      phase[n] = spec.births ? spec.births[i] : roll();
      const s = roll();
      for (let k = 0; k < 3; k++) {
        scale[n * 3 + k] = spec.scale[0][k] + (spec.scale[1][k] - spec.scale[0][k]) * s;
      }
      spin[n * 2] = spec.spin[0][0] + (spec.spin[1][0] - spec.spin[0][0]) * roll();
      spin[n * 2 + 1] = spec.spin[0][1] + (spec.spin[1][1] - spec.spin[0][1]) * roll();
      blend[n] = roll();
      cell[n] = Math.floor(roll() * cells);
    }
  }

  const attribute = (data, size) => new THREE.InstancedBufferAttribute(data, size);
  geometry.setAttribute('aOrigin', attribute(origin, 3));
  geometry.setAttribute('aDir', attribute(dir, 3));
  geometry.setAttribute('aSpeed', attribute(speed, 1));
  geometry.setAttribute('aLife', attribute(life, 1));
  geometry.setAttribute('aPhase', attribute(phase, 1));
  geometry.setAttribute('aScale', attribute(scale, 3));
  geometry.setAttribute('aSpin', attribute(spin, 2));
  geometry.setAttribute('aBlend', attribute(blend, 1));
  geometry.setAttribute('aCell', attribute(cell, 1));

  const [setA, setB] = spec.colour;
  const colours = [];
  for (const set of [setA, setB]) {
    for (const key of set) colours.push(new THREE.Vector3(key[0] / 255, key[1] / 255, key[2] / 255));
  }
  const additive = spec.blend >= 2;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uLife: { value: Math.max(spec.life[0], spec.life[1]) },
      uGravity: { value: spec.gravity },
      uDrag: { value: spec.drag },
      uColour: { value: colours },
      uAlpha: { value: new THREE.Vector4(...setA.map((k) => k[3] / 255), 0) },
      uAlphaB: { value: new THREE.Vector4(...setB.map((k) => k[3] / 255), 0) },
      uMid: { value: new THREE.Vector3(...spec.mid) },
      uHold: { value: new THREE.Vector3(...spec.hold) },
      uGrid: { value: new THREE.Vector2(rows, columns) },
      uOnce: { value: spec.births ? 1 : 0 },
      uType: { value: oriented ? spec.type : 0 },
      uTravel: { value: new THREE.Vector4(...(travel ? travel.dir : [0, 0, 0]), travel ? travel.speed : 0) },
      uTravelDist: { value: travel ? travel.distance : 0 },
      uMask: { value: masks[0] },
      uMask2: { value: masks[1] },
      uHasMask: { value: new THREE.Vector2(masks[0] ? 1 : 0, masks[1] ? 1 : 0) },
      uMaskCells: { value: new THREE.Vector2(spec.maskCells ? 1 : 0, spec.mask2?.cells ? 1 : 0) },
      uGain: { value: oriented ? spec.gain ?? 1 : 1 },
      uMap: { value: texture },
      uAdditive: { value: additive ? 1 : 0 },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  // Every particle is placed in world units already, and a billboard has no
  // meaningful bounds, so the frustum test would cull the whole system.
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.userData.particles = material.uniforms.uTime;
  return mesh;
}
