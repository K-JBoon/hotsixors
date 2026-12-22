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
  uniform float uFlipbook;    // 1: step smoothly through cells over particle life
  uniform float uOnce;        // 1: aPhase is a birth time in seconds and nothing respawns
  uniform float uType;        // m3 particle type: 1-2 tail, 5-6 ground-flat, else billboard
  uniform vec4 uTravel;       // a missile's unit direction and speed; zero speed stays put
  uniform float uTravelDist;  // how far it flies

  attribute vec3 aOrigin;     // where this particle is born, in world or local units
  attribute vec3 aDir;        // its launch direction
  attribute float aSpeed;
  attribute float aLife;
  attribute float aPhase;     // 0..1 through its life at t = 0
  attribute vec3 aScale;      // start, middle and end size
  attribute vec2 aSpin;       // angle at birth, and turn per second
  attribute float aBlend;     // which of the two rolled colour sets, 0..1
  attribute float aCell;      // starting / variant flipbook cell

  varying vec2 vUv;
  varying vec2 vUvB;
  varying float vFrameMix;
  varying vec2 vQuad;
  varying vec4 vColour;
  varying vec3 vFogRay;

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

  vec2 cellUv( vec2 quadUv, float cell, vec2 grid ) {
    vec2 cellStep = 1.0 / grid.yx;
    return ( quadUv + vec2( mod( cell, grid.y ), floor( cell / grid.y ) ) ) * cellStep;
  }

  void main() {
    float age = uOnce > 0.5 ? uTime - aPhase : mod( uTime + aPhase * aLife, aLife );
    if ( age < 0.0 || age > aLife ) {
      gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
      return;
    }
    float t = age / aLife;

    // Launch velocity with linear drag and gravity integrated under the same drag.
    float decay = uDrag > 0.001 ? exp( -uDrag * age ) : 1.0;
    float travel = uDrag > 0.001 ? ( 1.0 - decay ) / uDrag : age;
    float fall = uDrag > 0.001 ? ( age - travel ) / uDrag : 0.5 * age * age;
    vec3 centre = aOrigin + aDir * ( aSpeed * travel );
    centre.y += uGravity * fall;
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

    vec3 worldPos = ( modelMatrix * vec4( centre, 1.0 ) ).xyz;
    vFogRay = worldPos - cameraPosition;

    float c = cos( turn );
    float s = sin( turn );
    vec2 corner = vec2(
      position.x * c - position.y * s,
      position.x * s + position.y * c
    ) * size;
    if ( uType > 4.5 && uType < 6.5 ) {
      gl_Position = projectionMatrix * modelViewMatrix * vec4( centre + vec3( corner.x, 0.0, -corner.y ), 1.0 );
    } else if ( uType > 0.5 && uType < 2.5 ) {
      // Tail particle: align +Y along the particle's instantaneous velocity in view space.
      vec3 vel = aDir * ( aSpeed * decay ) + vec3( 0.0, uGravity * travel, 0.0 );
      vec2 vScreen = ( modelViewMatrix * vec4( vel, 0.0 ) ).xy;
      float vLen = length( vScreen );
      vec2 upAxis = vLen > 1e-4 ? vScreen / vLen : vec2( 0.0, 1.0 );
      vec2 rightAxis = vec2( upAxis.y, -upAxis.x );
      vec4 view = modelViewMatrix * vec4( centre, 1.0 );
      view.xy += ( rightAxis * position.x + upAxis * position.y ) * size;
      gl_Position = projectionMatrix * view;
    } else {
      // Billboard: the quad's corners are laid out in view space, so a particle
      // always faces the camera whatever the model under it is doing.
      vec4 view = modelViewMatrix * vec4( centre, 1.0 );
      view.xy += corner;
      gl_Position = projectionMatrix * view;
    }

    // ImageBitmap textures upload top-down (flipY = false), while PlaneGeometry
    // puts uv.y = 1 at the top edge, so flip V to match top-left image origin.
    vec2 quadUv = vec2( uv.x, 1.0 - uv.y );
    vQuad = quadUv;

    // Animated flipbooks step smoothly across particle lifetime; small variant
    // sheets hold a single rolled cell per particle.
    float total = max( uGrid.x * uGrid.y, 1.0 );
    if ( uFlipbook > 0.5 && total > 1.5 ) {
      float frame = clamp( t, 0.0, 0.9999 ) * ( total - 1.0 );
      float cellA = floor( frame );
      float cellB = min( cellA + 1.0, total - 1.0 );
      vUv = cellUv( quadUv, cellA, uGrid );
      vUvB = cellUv( quadUv, cellB, uGrid );
      vFrameMix = frame - cellA;
    } else {
      float cell = mod( floor( aCell ), total );
      vUv = cellUv( quadUv, cell, uGrid );
      vUvB = vUv;
      vFrameMix = 0.0;
    }
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uBlendMode;   // 0: normal, 1: additive (SrcAlpha, One), 2: premultiplied (One, OneMinusSrcAlpha)
  uniform float uFlipbook;
  uniform sampler2D uMask;    // shapes the quad; a second one multiplies it
  uniform sampler2D uMask2;
  uniform vec2 uHasMask;
  uniform vec2 uMaskCells;    // 1: the mask follows the flipbook cell, else it spans the quad
  uniform float uGain;
  uniform vec3 uFogColor;
  uniform vec3 uFogParams;    // x: density at height 0, y: falloff, z: 1 when fog is active
  varying vec2 vUv;
  varying vec2 vUvB;
  varying float vFrameMix;
  varying vec2 vQuad;
  varying vec4 vColour;
  varying vec3 vFogRay;

  vec4 sampleArt( sampler2D sheet ) {
    vec4 a = texture2D( sheet, vUv );
    return uFlipbook > 0.5 ? mix( a, texture2D( sheet, vUvB ), vFrameMix ) : a;
  }

  float sampleMask( sampler2D sheet, float byCell ) {
    if ( byCell > 0.5 ) {
      float a = texture2D( sheet, vUv ).r;
      return uFlipbook > 0.5 ? mix( a, texture2D( sheet, vUvB ).r, vFrameMix ) : a;
    }
    return texture2D( sheet, vQuad ).r;
  }

  void main() {
    vec4 art = sampleArt( uMap );
    vec3 rgb = art.rgb * vColour.rgb * uGain;
    float cover = uHasMask.x + uHasMask.y > 0.5 ? 1.0 : art.a;
    if ( uHasMask.x > 0.5 ) cover *= sampleMask( uMask, uMaskCells.x );
    if ( uHasMask.y > 0.5 ) cover *= sampleMask( uMask2, uMaskCells.y );
    float alpha = cover * vColour.a;
    if ( alpha < 0.004 ) discard;

    // Height fog applies to alpha-blended particles (smoke, mist, leaves);
    // additive light/fire particles glow through fog like additive glow meshes.
    if ( uBlendMode < 0.5 && uFogParams.z > 0.5 ) {
      float fogAmount = uFogParams.x * length( vFogRay ) * exp( -cameraPosition.y * uFogParams.y );
      float fogT = clamp( uFogParams.y * vFogRay.y, -88.0, 88.0 );
      if ( abs( vFogRay.y ) > 0.01 && fogT != 0.0 ) fogAmount *= ( 1.0 - exp( -fogT ) ) / fogT;
      rgb = mix( rgb, uFogColor, clamp( fogAmount, 0.0, 1.0 ) );
    }

    // AdditiveBlending uses (SrcAlpha, One), so output unpremultiplied rgb and
    // let hardware blending scale by alpha once. BlendAdd (mode 2) uses
    // premultipliedAlpha (One, OneMinusSrcAlpha).
    gl_FragColor = vec4( uBlendMode > 1.5 ? rgb * alpha : rgb, alpha );
  }
`;

const IDENTITY_AXES = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

function random(state) {
  // One deterministic stream, so a reload puts every particle back where it was.
  state.seed = (state.seed * 1664525 + 1013904223) % 4294967296;
  return state.seed / 4294967296;
}

// M3 PAR_ areaType: 0 point, 1 plane, 2 sphere, 3 box, 4 cylinder, 5 disc,
// 6 spline (approximated as cylinder), 7 mesh (approximated as sphere).
export function shape(spec, roll) {
  const [sx, sy, sz] = spec.size || [0, 0, 0];
  const r = spec.radius || 0;
  const a = roll() * Math.PI * 2;
  switch (spec.area) {
    case 0: // point
      return [0, 0, 0];
    case 1: // plane
      return [(roll() - 0.5) * sx, (roll() - 0.5) * sy, 0];
    case 2: // sphere
    case 7: { // mesh fallback
      const u = roll() * 2 - 1;
      const rad = r * Math.cbrt(roll());
      const p = Math.sqrt(Math.max(0, 1 - u * u)) * rad;
      return [Math.cos(a) * p, Math.sin(a) * p, u * rad];
    }
    case 3: // box (cuboid)
      return [(roll() - 0.5) * sx, (roll() - 0.5) * sy, (roll() - 0.5) * sz];
    case 4: // cylinder
    case 6: { // spline fallback
      const p = r * Math.sqrt(roll());
      return [Math.cos(a) * p, Math.sin(a) * p, (roll() - 0.5) * sz];
    }
    case 5: { // disc
      const p = r * Math.sqrt(roll());
      return [Math.cos(a) * p, Math.sin(a) * p, 0];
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
export function population(spec) {
  if (spec.births) return spec.births.length;
  if (!(spec.rate > 0) || !(spec.max > 0)) return 0;
  const life = Math.max(spec.life[0], spec.life[1]);
  return Math.max(1, Math.min(spec.max, Math.ceil(spec.rate * life)));
}

// Large grids (4x4, 4x6, 8x8) are animated flipbooks; small ones (2x2, 2x4)
// pick one variant cell per particle.
export function isFlipbook(spec) {
  if (spec.flipbook !== undefined) return Boolean(spec.flipbook);
  const [rows, columns] = spec.grid || [1, 1];
  return rows * columns >= 16;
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
  return spec.births?.length ? spec.births[spec.births.length - 1] + 0.4 * Math.min(spec.life[0], spec.life[1]) : 0;
}

// Sample a direction inside an elliptical cone around +Z (game up).
function coneDirection([spreadX = 0, spreadY = 0], roll) {
  if (spreadX === 0 && spreadY === 0) return [0, 0, 1];
  const r = Math.sqrt(roll());
  const about = roll() * Math.PI * 2;
  const tx = spreadX * r * Math.cos(about);
  const ty = spreadY * r * Math.sin(about);
  const tilt = Math.hypot(tx, ty);
  if (tilt < 1e-6) return [0, 0, 1];
  const s = Math.sin(tilt) / tilt;
  return [tx * s, ty * s, Math.cos(tilt)];
}

/**
 * One instanced mesh drawing `spec` at every one of `placements`.
 * A placement is { x, y, z, r, s } in game coordinates, as the map files store it.
 */
export function emitterMesh(spec, texture, placements, { oriented = false, masks = [null, null], travel = null, fog = null } = {}) {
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
  const [rows, columns] = spec.grid || [1, 1];
  const cells = Math.max(1, rows * columns);
  const at = toWorld(spec.at || [0, 0, 0]);
  const axes = spec.axes || IDENTITY_AXES;
  const angle = spec.angle || [0, 0];
  const spread = spec.spread || [0, 0];

  for (let p = 0; p < placements.length; p++) {
    const place = placements[p];
    const turn = place.r || 0;
    const placeScale = place.s || 1;
    const cosT = Math.cos(turn);
    const sinT = Math.sin(turn);
    const rotateY = ([wx, wy, wz]) => [wx * cosT + wz * sinT, wy, -wx * sinT + wz * cosT];
    // Oriented systems emit in their bone's frame: its +Z, turned with the placement.
    const orient = ([x, y, z]) => {
      const m = [0, 1, 2].map((k) => axes[0][k] * x + axes[1][k] * y + axes[2][k] * z);
      return rotateY(toWorld(m));
    };

    for (let i = 0; i < per; i++) {
      const n = p * per + i;
      // A one-shot emitter riding a moving bone lets each particle go where the bone is at its birth.
      const from = spec.track && spec.births ? toWorld(trackAt(spec.track, spec.births[i])) : at;
      const [bx, by, bz] = rotateY(from);
      const localOffset = shape(spec, roll);
      const [ox, oy, oz] = oriented ? orient(localOffset) : rotateY(toWorld(localOffset));
      origin[n * 3] = place.x + (bx + ox) * placeScale;
      origin[n * 3 + 1] = place.z + (by + oy) * placeScale;
      origin[n * 3 + 2] = -place.y + (bz + oz) * placeScale;

      // The spread is an elliptical cone about the emitter's own up; a negative
      // speed is how the game pulls particles inwards, which is most of the vortex.
      let [x, y, z] = coneDirection(spread, roll);
      if (oriented) {
        // The cone leans off +Z by the emission angles, in degrees about X then Y.
        const [ax, ay] = angle.map((v) => (v * Math.PI) / 180);
        [y, z] = [y * Math.cos(ax) - z * Math.sin(ax), y * Math.sin(ax) + z * Math.cos(ax)];
        [x, z] = [x * Math.cos(ay) + z * Math.sin(ay), -x * Math.sin(ay) + z * Math.cos(ay)];
        const d = orient([x, y, z]);
        const length = Math.hypot(...d) || 1;
        for (let k = 0; k < 3; k++) dir[n * 3 + k] = d[k] / length;
      } else {
        const d = rotateY(toWorld([x, y, z]));
        const length = Math.hypot(...d) || 1;
        for (let k = 0; k < 3; k++) dir[n * 3 + k] = d[k] / length;
      }

      speed[n] = (spec.speed[0] + (spec.speed[1] - spec.speed[0]) * roll()) * placeScale;
      life[n] = Math.max(0.05, spec.life[0] + (spec.life[1] - spec.life[0]) * roll());
      phase[n] = spec.births ? spec.births[i] : roll();
      const s = roll();
      for (let k = 0; k < 3; k++) {
        scale[n * 3 + k] = (spec.scale[0][k] + (spec.scale[1][k] - spec.scale[0][k]) * s) * placeScale;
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
  const blendAdd = spec.blend === 7;
  const additive = spec.blend >= 2 && !blendAdd;
  const blendMode = blendAdd ? 2 : additive ? 1 : 0;
  const flipbook = isFlipbook(spec);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uLife: { value: Math.max(spec.life[0], spec.life[1]) },
      uGravity: { value: spec.gravity || 0 },
      uDrag: { value: spec.drag || 0 },
      uColour: { value: colours },
      uAlpha: { value: new THREE.Vector4(...setA.map((k) => k[3] / 255), 0) },
      uAlphaB: { value: new THREE.Vector4(...setB.map((k) => k[3] / 255), 0) },
      uMid: { value: new THREE.Vector3(...spec.mid) },
      uHold: { value: new THREE.Vector3(...spec.hold) },
      uGrid: { value: new THREE.Vector2(rows, columns) },
      uFlipbook: { value: flipbook ? 1 : 0 },
      uOnce: { value: spec.births ? 1 : 0 },
      uType: { value: spec.type ?? 0 },
      uTravel: { value: new THREE.Vector4(...(travel ? travel.dir : [0, 0, 0]), travel ? travel.speed : 0) },
      uTravelDist: { value: travel ? travel.distance : 0 },
      uMask: { value: masks[0] },
      uMask2: { value: masks[1] },
      uHasMask: { value: new THREE.Vector2(masks[0] ? 1 : 0, masks[1] ? 1 : 0) },
      uMaskCells: { value: new THREE.Vector2(spec.maskCells ? 1 : 0, spec.mask2?.cells ? 1 : 0) },
      uGain: { value: spec.gain ?? 1 },
      uMap: { value: texture },
      uBlendMode: { value: blendMode },
      uFogColor: { value: fog ? fog.color : new THREE.Color() },
      uFogParams: { value: fog ? fog.params : new THREE.Vector3(0, 0, 0) },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    premultipliedAlpha: blendAdd,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  // Some M3 emitters carry leftover 8x8 flipbook dimensions on small 1x1 sprites
  // (e.g. 64x64 or 128x128 radial glows); collapse those back to 1x1 once loaded.
  if (cells >= 16 && texture?.userData?.ready) {
    texture.userData.ready.then((image) => {
      if (image && Math.min(image.width / columns, image.height / rows) < 32) {
        material.uniforms.uGrid.value.set(1, 1);
        material.uniforms.uFlipbook.value = 0;
      }
    }, () => {});
  }

  const mesh = new THREE.Mesh(geometry, material);
  // Every particle is placed in world units already, and a billboard has no
  // meaningful bounds, so the frustum test would cull the whole system.
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.userData.particles = material.uniforms.uTime;
  return mesh;
}
