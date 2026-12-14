"use client";

/**
 * THE LANYARD: a poster card hanging on a strap (one WebGL canvas). Where it hangs is set by
 * lib/motion.js detail.lanyard.place: the mission file's art (ProgramDetail) or the index's stage.
 * Adapted from React Bits' <Lanyard /> (three.js, no other dependency): the card is a fixed 3:4
 * poster card, our palette (lib/theme.js), an "ASTRA 2027" strap, settings from lib/motion.js
 * (detail.lanyard). The foil finishes, orientations and intro drop of the original are left out.
 *
 * How it fits the index (components/Programs/MissionIndex.jsx):
 *  - A poster program shows ONLY this card (the dots do not form the poster first): the index
 *    sends `astra:lanyard` events to this element, { url, shown }; the card is painted, then
 *    drops in from the side on its strap and swings to rest on the poster box (88% of the
 *    stage's shorter side, 3:4, centred).
 *  - The renderer is built in idle time after the page shows and its GPU context is given back
 *    when the page goes (phones allow only a few contexts at once).
 *  - Mouse and touch: drag, stretch and throw the card, click / tap to flip it (an up / down swipe
 *    on a phone still scrolls the page). The loop only runs while the card is shown and on screen.
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { colors } from "@/lib/theme";
import { detail as DET } from "@/lib/motion";

export const LANYARD_EVENT = "astra:lanyard";
const L = DET.lanyard;

// 3:4 like the posters (the original's portrait card was 1.6 x 2.25).
const CARD_W = 1.68;
const CARD_H = 2.24;
const THICKNESS = 0.018;
const BEVEL = 0.007;
const CORNER = 0.07;
const JOINTS = 4;
const NODE_WEIGHT = 1 / 0.05;
const MAX_STEP = 1 / 960;
const ITERATIONS = 2;
const SAMPLES = 72;
const FOV = 24;
const STRAP_WIDTH = 0.3;
const RING_RADIUS = 0.095;
const RING_TUBE = 0.0135;
const EYELET_RADIUS = 0.036;
const CLAMP_BODY = 0.15;
const FACE_WIDTH = 1024;
const BOX_SHARE = 0.88; // the dots' poster box: this share of the stage's shorter side
const BAND_COLUMNS = [0, 0.07, 0.93, 1];
const BAND_BEND = [-0.95, -0.28, 0.28, 0.95];
const FLIP_SPIN = 9;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;

const seeded = (start) => {
  let state = start >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const traceRoundedRect = (path, x, y, width, height, radius) => {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const k = r * 0.4477;
  path.moveTo(x + r, y);
  path.lineTo(x + width - r, y);
  path.bezierCurveTo(x + width - k, y, x + width, y + k, x + width, y + r);
  path.lineTo(x + width, y + height - r);
  path.bezierCurveTo(x + width, y + height - k, x + width - k, y + height, x + width - r, y + height);
  path.lineTo(x + r, y + height);
  path.bezierCurveTo(x + k, y + height, x, y + height - k, x, y + height - r);
  path.lineTo(x, y + r);
  path.bezierCurveTo(x, y + k, x + k, y, x + r, y);
};

const imageCache = new Map();
const loadImage = (url) => {
  if (!url) return Promise.resolve(null);
  if (imageCache.has(url)) return imageCache.get(url);
  const promise = new Promise((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    // Decoded before use (off the main thread): drawing an undecoded image decodes it inside the frame.
    image.decode().then(() => resolve(image), () => resolve(null));
  });
  imageCache.set(url, promise);
  return promise;
};

const LAYOUT = (() => {
  const slot = { width: 0.34, height: 0.07, y: CARD_H / 2 - 0.13 };
  const ringY = CARD_H / 2 - 0.055;
  return { width: CARD_W, height: CARD_H, radius: CORNER, slot, ringY, hangY: ringY + RING_RADIUS };
})();

function buildCardGeometry({ width, height, radius, slot }) {
  const outline = new THREE.Shape();
  traceRoundedRect(outline, -width / 2 + BEVEL, -height / 2 + BEVEL, width - BEVEL * 2, height - BEVEL * 2, Math.max(radius - BEVEL, 0.005));
  const hole = new THREE.Path();
  traceRoundedRect(hole, -slot.width / 2 - BEVEL, slot.y - slot.height / 2 - BEVEL, slot.width + BEVEL * 2, slot.height + BEVEL * 2, slot.height / 2 + BEVEL);
  outline.holes.push(hole);
  const body = new THREE.ExtrudeGeometry(outline, { depth: THICKNESS, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL, bevelSegments: 5, curveSegments: 24 });
  body.translate(0, 0, -THICKNESS / 2);
  const face = new THREE.ShapeGeometry(outline, 24);
  const position = face.getAttribute("position");
  const uv = face.getAttribute("uv");
  for (let i = 0; i < position.count; i++) uv.setXY(i, (position.getX(i) + width / 2) / width, (position.getY(i) + height / 2) / height);
  uv.needsUpdate = true;
  return { body, face };
}

function buildClampGeometry(width) {
  const shape = new THREE.Shape();
  const w = width * 1.16;
  traceRoundedRect(shape, -w / 2 + 0.014, -CLAMP_BODY / 2 + 0.014, w - 0.028, CLAMP_BODY - 0.028, 0.024);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 6, curveSegments: 10 });
  geometry.translate(0, 0, -0.01);
  return geometry;
}

function buildBandGeometry(count) {
  const columns = BAND_COLUMNS.length;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * columns * 3), 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(count * columns * 3), 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * columns * 2), 2));
  const index = [];
  for (let i = 0; i < count - 1; i++) {
    for (let c = 0; c < columns - 1; c++) {
      const a = i * columns + c;
      index.push(a, a + columns, a + 1, a + 1, a + columns, a + columns + 1);
    }
  }
  geometry.setIndex(index);
  return geometry;
}

/** A soft studio of light panels, baked once into an environment map (reflections on the card). */
function buildEnvironment(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0.03, 0.04, 0.035);
  const geometry = new THREE.PlaneGeometry(1, 1);
  const materials = [];
  const panel = (intensity, position, scale, rotation = 0) => {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(intensity, intensity, intensity), side: THREE.DoubleSide });
    materials.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.scale.set(scale[0], scale[1], 1);
    mesh.lookAt(0, 0, 0);
    mesh.rotateZ(rotation);
    scene.add(mesh);
  };
  panel(2.6, [0, 4.5, 8], [9, 4]);
  panel(6, [-5.5, 0.5, 7], [0.9, 14]);
  panel(4, [5, -0.5, 8], [0.6, 14]);
  panel(3.5, [0, -1, 9], [24, 0.35], Math.PI / 3);
  panel(1.4, [0, 6, -6], [12, 4]);
  panel(0.5, [0, -7, 1], [16, 6]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.035);
  pmrem.dispose();
  geometry.dispose();
  materials.forEach((m) => m.dispose());
  return target;
}

function canvasTexture(canvas, anisotropy) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

/** A faint paper grain (normal map) for the card faces. */
function buildGrainTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new THREE.CanvasTexture(canvas);
  const random = seeded(7);
  const field = Float32Array.from({ length: size * size }, () => random());
  const height = (x, y) => {
    let sum = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += field[((y + j + size) % size) * size + ((x + i + size) % size)];
    return (sum / 9) * 1.6;
  };
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = height((x - 1 + size) % size, y) - height((x + 1) % size, y);
      const ny = height(x, (y - 1 + size) % size) - height(x, (y + 1) % size);
      const len = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      image.data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      image.data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      image.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(5, 7);
  return texture;
}

/** The woven strap (normal map). */
function buildWeaveTexture() {
  const size = 128;
  const threads = 8;
  const random = seeded(19);
  const fiber = Float32Array.from({ length: size * size }, () => random());
  const profile = (f) => Math.sqrt(Math.max(0, 1 - 4 * f * f));
  const height = (x, y) => {
    const px = ((x % size) + size) % size;
    const py = ((y % size) + size) % size;
    const u = (px / size) * threads;
    const v = (py / size) * threads;
    const cu = Math.floor(u);
    const cv = Math.floor(v);
    const fu = u - cu - 0.5;
    const fv = v - cv - 0.5;
    const lift = (cu + cv) % 2 === 0;
    const warp = profile(fu) * (0.55 + 0.45 * Math.cos(fv * Math.PI * (lift ? 1 : 0.6)));
    const weft = profile(fv) * (0.55 + 0.45 * Math.cos(fu * Math.PI * (lift ? 0.6 : 1)));
    return (lift ? Math.max(warp, weft * 0.7) : Math.max(weft, warp * 0.7)) + fiber[py * size + px] * 0.08;
  };
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (height(x - 1, y) - height(x + 1, y)) * 1.6;
      const ny = (height(x, y - 1) - height(x, y + 1)) * 1.6;
      const len = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** The strap print: black band, "ASTRA 2027" in white with an accent mark, two stitch lines. */
function paintStrap(canvas, font) {
  const across = 192;
  const along = 1100;
  canvas.width = across;
  canvas.height = along;
  const ctx = canvas.getContext("2d");
  if (!ctx) return along / across;
  ctx.fillStyle = colors.black;
  ctx.fillRect(0, 0, across, along);
  ctx.fillStyle = "rgba(250,250,250,0.05)";
  for (let y = 0; y < along; y += 4) ctx.fillRect(0, y, across, 1);
  ctx.fillStyle = "rgba(250,250,250,0.22)";
  for (let y = 0; y < along; y += 14) {
    ctx.fillRect(across * 0.075, y, 2, 8);
    ctx.fillRect(across * 0.925 - 2, y, 2, 8);
  }
  // Text runs along the band (rotated a quarter turn).
  ctx.save();
  ctx.translate(across / 2, 0);
  ctx.rotate(Math.PI / 2);
  ctx.font = `800 ${across * 0.5}px ${font}`;
  ctx.textBaseline = "middle";
  ctx.fillStyle = colors.white;
  ctx.fillText("ASTRA 2027", along * 0.08, 0);
  ctx.fillStyle = colors.accent;
  ctx.fillRect(along * 0.62, -across * 0.06, across * 0.12, across * 0.12);
  ctx.restore();
  return along / across;
}

function createSimulation() {
  const vectors = () => Array.from({ length: JOINTS + 1 }, () => new THREE.Vector3());
  return {
    nodes: vectors(),
    previous: vectors(),
    velocities: vectors(),
    lengths: new Float64Array(JOINTS),
    impulses: new Float64Array(JOINTS),
    rest: 1,
    anchor: new THREE.Vector3(),
    body: {
      position: new THREE.Vector3(),
      previous: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
      previousQuaternion: new THREE.Quaternion(),
      angular: new THREE.Vector3(),
      mass: 1,
      inverseInertia: new THREE.Vector3(1, 1, 1),
      hang: new THREE.Vector3(),
    },
    grab: null,
    turn: 0,
    twist: 0,
    twistRaw: 0,
  };
}

const scratch = {
  a: new THREE.Vector3(),
  b: new THREE.Vector3(),
  c: new THREE.Vector3(),
  d: new THREE.Vector3(),
  e: new THREE.Vector3(),
  f: new THREE.Vector3(),
  g: new THREE.Vector3(),
  pin: new THREE.Vector3(),
  q: new THREE.Quaternion(),
  r: new THREE.Quaternion(),
};

const applyInverseInertia = (body, vector, out) => {
  scratch.r.copy(body.quaternion).invert();
  out.copy(vector).applyQuaternion(scratch.r);
  out.set(out.x * body.inverseInertia.x, out.y * body.inverseInertia.y, out.z * body.inverseInertia.z);
  return out.applyQuaternion(body.quaternion);
};

const rotateBody = (q, w) => {
  const { x: qx, y: qy, z: qz, w: qw } = q;
  q.x += 0.5 * (w.x * qw + w.y * qz - w.z * qy);
  q.y += 0.5 * (w.y * qw + w.z * qx - w.x * qz);
  q.z += 0.5 * (w.z * qw + w.x * qy - w.y * qx);
  q.w += 0.5 * (-w.x * qx - w.y * qy - w.z * qz);
  q.normalize();
};

const bodyWeight = (body, r, normal) => {
  const rn = scratch.c.crossVectors(r, normal);
  return 1 / body.mass + rn.dot(applyInverseInertia(body, rn, scratch.d));
};

const pushBody = (body, r, impulse) => {
  body.position.addScaledVector(impulse, 1 / body.mass);
  rotateBody(body.quaternion, applyInverseInertia(body, scratch.e.crossVectors(r, impulse), scratch.f));
};

function solveSegment(sim, i, h, physics) {
  const { nodes, body } = sim;
  const a = nodes[i];
  const wa = i === 0 ? 0 : NODE_WEIGHT;
  const last = i === JOINTS - 1;
  const r = scratch.g;
  let b = nodes[i + 1];
  if (last) {
    r.copy(body.hang).applyQuaternion(body.quaternion);
    b = scratch.b.copy(body.position).add(r);
  }
  const delta = scratch.a.subVectors(b, a);
  const length = delta.length();
  const stretch = length - sim.rest;
  if (stretch <= 0 || length < 1e-9) return;
  const normal = delta.divideScalar(length);
  const wb = last ? bodyWeight(body, r, normal) : NODE_WEIGHT;
  const rate = (length - sim.lengths[i]) / h;
  const tension = physics.hold * Math.tanh((physics.stiffness * stretch) / physics.hold) + physics.spring * stretch + physics.bandDamping * Math.max(0, rate);
  const room = tension * h * h - sim.impulses[i];
  if (room <= 0) return;
  const lambda = Math.min(stretch / (wa + wb), room);
  sim.impulses[i] += lambda;
  if (wa) a.addScaledVector(normal, lambda * wa);
  if (last) pushBody(body, r, normal.multiplyScalar(-lambda));
  else b.addScaledVector(normal, -lambda * wb);
}

function solvePin(body, grab, target) {
  const r = scratch.g.copy(grab.local).applyQuaternion(body.quaternion);
  const delta = scratch.a.copy(target).sub(body.position).sub(r);
  const distance = delta.length();
  if (distance < 1e-9) return;
  const normal = delta.divideScalar(distance);
  const lambda = distance / bodyWeight(body, r, normal);
  pushBody(body, r, normal.multiplyScalar(lambda));
}

const Z_AXIS = new THREE.Vector3(0, 0, 1);

/** Straight down from the anchor, the card at rest; `intro`: the strap held out to the side and the
 *  card turned on its edge, so it drops in and swings into place (the entrance). */
function placeHanging(sim, intro = false) {
  const { nodes, previous, velocities, body, anchor } = sim;
  nodes[0].copy(anchor);
  for (let i = 1; i <= JOINTS; i++) {
    nodes[i].copy(nodes[i - 1]);
    if (intro) nodes[i].x += sim.rest;
    else nodes[i].y -= sim.rest;
  }
  body.quaternion.identity();
  if (intro) body.quaternion.setFromAxisAngle(Z_AXIS, Math.PI / 2);
  body.hang.set(0, LAYOUT.hangY, 0);
  body.position.copy(nodes[JOINTS]).sub(scratch.a.copy(body.hang).applyQuaternion(body.quaternion));
  body.previous.copy(body.position);
  body.previousQuaternion.copy(body.quaternion);
  body.velocity.set(0, 0, 0);
  body.angular.set(0, 0, 0);
  for (let i = 0; i <= JOINTS; i++) {
    previous[i].copy(nodes[i]);
    velocities[i].set(0, 0, 0);
  }
  sim.lengths.fill(sim.rest);
  sim.turn = 0;
  sim.twist = 0;
  sim.twistRaw = 0;
  sim.grab = null;
}

function stepSimulation(sim, dt, physics, time) {
  const steps = Math.max(1, Math.ceil(dt / MAX_STEP - 1e-6));
  const h = dt / steps;
  const { nodes, previous, velocities, body } = sim;
  const windX = physics.breeze * (Math.sin(time * 0.53) * 0.7 + Math.sin(time * 1.31 + 1.7) * 0.3) * 3;
  const windZ = physics.breeze * Math.sin(time * 0.37 + 0.6) * 2;
  const grab = sim.grab;
  const pin = scratch.pin;
  const nodeDrag = Math.exp(-physics.nodeDrag * h);
  const linearDrag = Math.exp(-physics.linearDrag * h);
  const angularDrag = Math.exp(-physics.angularDrag * h);

  for (let s = 0; s < steps; s++) {
    for (let i = 1; i < JOINTS; i++) {
      const v = velocities[i];
      v.y -= physics.gravity * h;
      v.x += windX * h;
      v.z += windZ * h;
      previous[i].copy(nodes[i]);
      nodes[i].addScaledVector(v, h);
    }

    body.previous.copy(body.position);
    body.previousQuaternion.copy(body.quaternion);
    const q = body.quaternion;
    if (grab) {
      const turn = scratch.q.copy(grab.rotation).multiply(scratch.r.copy(q).invert());
      if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
      const torque = scratch.a.set(turn.x, turn.y, turn.z).multiplyScalar(2 * physics.grip);
      torque.addScaledVector(body.angular, -physics.gripDamping);
      body.angular.addScaledVector(applyInverseInertia(body, torque, scratch.b), h);
    }
    const up = scratch.a.set(0, 1, 0).applyQuaternion(q);
    const front = scratch.b.set(-up.x * up.z, -up.y * up.z, 1 - up.z * up.z);
    if (front.lengthSq() > 1e-3) {
      const facing = scratch.d.set(0, 0, 1).applyQuaternion(q);
      const raw = Math.atan2(scratch.e.crossVectors(front, facing).dot(up), front.dot(facing));
      let turned = raw - sim.twistRaw;
      if (turned > Math.PI) turned -= Math.PI * 2;
      else if (turned < -Math.PI) turned += Math.PI * 2;
      sim.twist += turned;
      sim.twistRaw = raw;
    }
    if (!grab) {
      const spin = body.angular.dot(up);
      body.angular.addScaledVector(up, (physics.twist * (sim.turn - sim.twist) - physics.twistDamping * spin) * h);
    }
    body.velocity.y -= physics.gravity * h;
    body.velocity.x += windX * 0.35 * h;
    body.velocity.z += windZ * 0.35 * h;
    body.position.addScaledVector(body.velocity, h);
    rotateBody(body.quaternion, scratch.f.copy(body.angular).multiplyScalar(h));

    sim.impulses.fill(0);
    if (grab) pin.lerpVectors(grab.from, grab.target, (s + 1) / steps);
    for (let it = 0; it < ITERATIONS; it++) {
      for (let i = 0; i < JOINTS; i++) solveSegment(sim, i, h, physics);
      if (grab) solvePin(body, grab, pin);
    }

    for (let i = 1; i < JOINTS; i++) {
      const v = velocities[i].subVectors(nodes[i], previous[i]).divideScalar(h).multiplyScalar(nodeDrag);
      v.multiplyScalar(1 / (1 + physics.nodeAir * v.length() * h));
    }
    body.velocity.subVectors(body.position, body.previous).divideScalar(h);
    const dq = scratch.q.copy(body.previousQuaternion).invert().premultiply(body.quaternion);
    body.angular.set(dq.x, dq.y, dq.z).multiplyScalar((2 / h) * (dq.w < 0 ? -1 : 1));

    const normal = scratch.a.set(0, 0, 1).applyQuaternion(body.quaternion);
    const across = body.velocity.dot(normal);
    const along = scratch.b.copy(body.velocity).addScaledVector(normal, -across);
    along.multiplyScalar(1 / (1 + physics.air * along.length() * h));
    body.velocity
      .copy(along)
      .addScaledVector(normal, across / (1 + physics.broadside * Math.abs(across) * h))
      .multiplyScalar(linearDrag);
    body.angular.multiplyScalar(angularDrag / (1 + physics.spinAir * body.angular.length() * h));
    if (body.velocity.lengthSq() > 3600) body.velocity.setLength(60);
    if (body.angular.lengthSq() > 1600) body.angular.setLength(40);

    nodes[JOINTS].copy(body.hang).applyQuaternion(body.quaternion).add(body.position);
    for (let i = 0; i < JOINTS; i++) sim.lengths[i] = nodes[i].distanceTo(nodes[i + 1]);
  }
  if (grab) grab.from.copy(grab.target);
}

function physicsFor() {
  const gravity = 40 * clamp(L.gravity, 0, 3);
  const weight = Math.max(gravity, 20);
  const springy = clamp(L.elasticity, 0, 1);
  const settle = clamp(L.damping, 0, 1);
  return {
    gravity,
    hold: weight * mix(2.2, 5.5, springy),
    stiffness: weight * 10 * JOINTS,
    spring: weight * mix(0.1, 0.4, springy) * JOINTS,
    bandDamping: weight * mix(0.3, 0.08, springy) * JOINTS,
    linearDrag: 0.25 * Math.pow(16, settle),
    angularDrag: 0.5 * Math.pow(12, settle),
    air: 0.15,
    broadside: 0.5,
    spinAir: 0.03,
    nodeDrag: 2,
    nodeAir: 0.2,
    twist: 30,
    twistDamping: 3,
    grip: 40,
    gripDamping: 6,
    breeze: clamp(L.breeze, 0, 1),
  };
}

/**
 * Build the card's renderer, scene and simulation inside `container`. Returns { show, dispose },
 * or null without WebGL. Called once the page has settled (see the component below), so the
 * shader compiles and texture uploads never land in the middle of a page change.
 */
function mountLanyard(container, urls) {
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      return null; // no WebGL: the flat poster images stay (CSS)
    }
    container.dataset.ready = "true";
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    const canvas = renderer.domElement;
    canvas.className = "lanyard-canvas";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.touchAction = "pan-y";
    container.appendChild(canvas);

    const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const scene = new THREE.Scene();
    const environment = buildEnvironment(renderer);
    scene.environment = environment.texture;
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
    keyLight.position.set(-2.5, 4, 6);
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.35);
    fillLight.position.set(3, -1, 4);
    scene.add(keyLight, fillLight);

    // Faces: the poster, cover-fitted (both 3:4, so it shows whole). Back = the same poster.
    const faceCanvas = document.createElement("canvas");
    faceCanvas.width = FACE_WIDTH;
    faceCanvas.height = Math.round((FACE_WIDTH * CARD_H) / CARD_W);
    const faceTexture = canvasTexture(faceCanvas, anisotropy);
    const strapCanvas = document.createElement("canvas");
    const font = getComputedStyle(document.documentElement).getPropertyValue("--astra-font-display").trim() || "sans-serif";
    const tileRatio = paintStrap(strapCanvas, font);
    document.fonts?.ready.then(() => {
      if (!alive) return;
      paintStrap(strapCanvas, font); // the display font may load after the first paint
      strapTexture.needsUpdate = true;
    });
    const strapTexture = canvasTexture(strapCanvas, anisotropy);
    strapTexture.wrapS = THREE.ClampToEdgeWrapping;
    strapTexture.wrapT = THREE.RepeatWrapping;
    const grain = buildGrainTexture();
    const weave = buildWeaveTexture();
    weave.repeat.set(2, 2 * tileRatio);

    const faceMaterial = new THREE.MeshPhysicalMaterial({ map: faceTexture, normalMap: grain, normalScale: new THREE.Vector2(0.05, 0.05), roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.06 });
    const edgeMaterial = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(colors.panel), roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
    const metalMaterial = new THREE.MeshStandardMaterial({ metalness: 1, color: new THREE.Color("#d9dce2"), roughness: 0.16 });
    const bandMaterial = new THREE.MeshPhysicalMaterial({
      map: strapTexture,
      normalMap: weave,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.68,
      sheen: 1,
      sheenRoughness: 0.42,
      sheenColor: new THREE.Color(0.3, 0.32, 0.31),
      side: THREE.DoubleSide,
    });

    const geo = buildCardGeometry(LAYOUT);
    const cardGroup = new THREE.Group();
    const bodyMesh = new THREE.Mesh(geo.body, edgeMaterial);
    const frontMesh = new THREE.Mesh(geo.face, faceMaterial);
    const backMesh = new THREE.Mesh(geo.face.clone(), faceMaterial);
    frontMesh.position.z = THICKNESS / 2 + BEVEL + 0.0006;
    backMesh.rotation.y = Math.PI;
    backMesh.position.z = -(THICKNESS / 2 + BEVEL + 0.0006);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(RING_RADIUS, RING_TUBE, 18, 72), metalMaterial);
    ring.rotation.y = Math.PI / 2 - 0.7;
    ring.position.set(0, LAYOUT.ringY, 0);
    cardGroup.add(bodyMesh, frontMesh, backMesh, ring);
    scene.add(cardGroup);

    const bandGeometry = buildBandGeometry(SAMPLES);
    const band = new THREE.Mesh(bandGeometry, bandMaterial);
    band.frustumCulled = false;
    scene.add(band);

    const clampGroup = new THREE.Group();
    const clampMesh = new THREE.Mesh(buildClampGeometry(STRAP_WIDTH), metalMaterial);
    clampMesh.position.y = EYELET_RADIUS + CLAMP_BODY / 2 - 0.004;
    const eyelet = new THREE.Mesh(new THREE.TorusGeometry(EYELET_RADIUS, 0.0105, 14, 40), metalMaterial);
    clampGroup.add(clampMesh, eyelet);
    scene.add(clampGroup);

    const sim = createSimulation();
    const t = THICKNESS + BEVEL * 2;
    sim.body.inverseInertia.set(12 / (CARD_H * CARD_H + t * t), 12 / (CARD_W * CARD_W + t * t), 12 / (CARD_W * CARD_W + CARD_H * CARD_H));
    const physics = physicsFor();
    const controls = [];
    const mouth = new THREE.Vector3();
    const tuck = new THREE.Vector3();
    const curve = new THREE.CatmullRomCurve3(controls, false, "centripetal");
    const view = { width: 1, height: 1 };
    let raf = 0;
    let last = performance.now();
    let time = 0;
    let onScreen = true;
    let shown = false;
    let alive = true;
    let hovering = false;
    let press = null;
    let url = null;
    let token = 0;
    let showToken = 0;

    /** Frame the camera so the card at rest covers exactly the dots' poster box (88% of the
     *  STAGE's shorter side, centred in the stage); the canvas may reach above the stage (up px). */
    const frameView = () => {
      const aspect = view.width / view.height;
      // Phones on /programs (no room above the stage): a smaller card hung lower, so its strap shows.
      const cardPx = BOX_SHARE * Math.min(stage.w, stage.h) * (stage.short ? L.short.scale : 1);
      const viewHeight = (CARD_H * view.height) / cardPx;
      camera.aspect = aspect;
      camera.position.set(0, 0, viewHeight / 2 / Math.tan((FOV * Math.PI) / 360));
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const drop = stage.short ? stage.h * L.short.drop : 0;
      const centreY = viewHeight / 2 - ((stage.up + stage.h / 2 + drop) / view.height) * viewHeight;
      const cardTop = centreY + CARD_H / 2; // the card's top edge at rest (world y)
      const hangTop = cardTop + (LAYOUT.hangY - CARD_H / 2);
      const anchorY = viewHeight / 2 + 0.2;
      // The strap stretches a little under the card's weight: shorten it by that much, so the card
      // rests on the box (not a few % below it).
      const sag = (JOINTS * physics.gravity) / (physics.stiffness + physics.spring);
      sim.anchor.set(0, anchorY, 0);
      sim.rest = Math.max(0.05, (anchorY - hangTop - sag) / JOINTS);
      sim.body.hang.set(0, LAYOUT.hangY, 0);
      placeHanging(sim);
    };

    const points = Array.from({ length: SAMPLES }, () => new THREE.Vector3());
    const sides = Array.from({ length: SAMPLES }, () => new THREE.Vector3());
    const bends = BAND_BEND.map((a) => [Math.cos(a), Math.sin(a)]);
    const work = { tangent: new THREE.Vector3(), toCamera: new THREE.Vector3(), basis: new THREE.Matrix4(), up: new THREE.Vector3(), across: new THREE.Vector3(), facing: new THREE.Vector3(), end: new THREE.Vector3() };

    const updateBand = () => {
      const hang = sim.nodes[JOINTS];
      const reach = EYELET_RADIUS + CLAMP_BODY + 0.05;
      let guide = JOINTS - 1;
      while (guide > 0 && sim.nodes[guide].distanceTo(hang) < reach * 1.1) guide--;
      const axis = work.up.subVectors(sim.nodes[guide], hang);
      if (axis.lengthSq() < 1e-8) axis.set(0, 1, 0).applyQuaternion(sim.body.quaternion);
      axis.normalize();
      mouth.copy(hang).addScaledVector(axis, reach);
      tuck.copy(hang).addScaledVector(axis, EYELET_RADIUS + CLAMP_BODY * 0.35);
      controls.length = 0;
      for (let i = 0; i <= guide; i++) controls.push(sim.nodes[i]);
      controls.push(mouth, tuck);
      curve.updateArcLengths();
      for (let i = 0; i < SAMPLES; i++) curve.getPointAt(i / (SAMPLES - 1), points[i]);
      const length = curve.getLength();
      const held = 1 - mouth.distanceTo(tuck) / Math.max(length, 0.001);
      const position = bandGeometry.getAttribute("position");
      const normal = bandGeometry.getAttribute("normal");
      const uv = bandGeometry.getAttribute("uv");
      const columns = BAND_COLUMNS.length;
      const restLength = sim.rest * JOINTS;
      const repeats = restLength / (STRAP_WIDTH * tileRatio);
      const width = STRAP_WIDTH / Math.pow(Math.max(1, length / Math.max(restLength, 0.001)), 0.35);
      const { tangent, toCamera, across, facing } = work;
      for (let i = 0; i < SAMPLES; i++) {
        tangent.subVectors(points[Math.min(SAMPLES - 1, i + 1)], points[Math.max(0, i - 1)]);
        if (tangent.lengthSq() < 1e-12) tangent.set(0, -1, 0);
        tangent.normalize();
        toCamera.subVectors(camera.position, points[i]).normalize();
        const side = sides[i].crossVectors(toCamera, tangent);
        if (side.lengthSq() < 1e-10) side.copy(i > 0 ? sides[i - 1] : scratch.a.set(1, 0, 0));
        side.normalize();
        if (i > 0 && side.dot(sides[i - 1]) < 0) side.negate();
        const angle = -sim.twist * Math.pow(Math.min(1, i / (SAMPLES - 1) / held), 1.3);
        facing.crossVectors(tangent, side);
        across.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(facing, Math.sin(angle));
        facing.crossVectors(tangent, across);
        const p = points[i];
        const v = (1 - i / (SAMPLES - 1)) * repeats;
        for (let c = 0; c < columns; c++) {
          const k = i * columns + c;
          const offset = (BAND_COLUMNS[c] - 0.5) * width;
          const [bc, bs] = bends[c];
          position.setXYZ(k, p.x + across.x * offset, p.y + across.y * offset, p.z + across.z * offset);
          normal.setXYZ(k, facing.x * bc + across.x * bs, facing.y * bc + across.y * bs, facing.z * bc + across.z * bs);
          uv.setXY(k, BAND_COLUMNS[c], v);
        }
      }
      work.end.copy(across);
      position.needsUpdate = true;
      normal.needsUpdate = true;
      uv.needsUpdate = true;
      across.copy(work.end).addScaledVector(axis, -work.end.dot(axis)).normalize();
      facing.crossVectors(across, axis).normalize();
      work.basis.makeBasis(across, axis, facing);
      clampGroup.quaternion.setFromRotationMatrix(work.basis);
      clampGroup.position.copy(hang);
    };

    const render = () => {
      cardGroup.position.copy(sim.body.position);
      cardGroup.quaternion.copy(sim.body.quaternion);
      updateBand();
      renderer.render(scene, camera);
    };

    const tick = (now) => {
      raf = 0;
      if (!alive || !shown || !onScreen || document.hidden) return;
      const dt = Math.min(1 / 30, Math.max(1 / 240, (now - last) / 1000));
      last = now;
      time += dt;
      stepSimulation(sim, dt, physics, time);
      const b = sim.body;
      if (!Number.isFinite(b.position.x + b.position.y + b.position.z + b.quaternion.w)) placeHanging(sim);
      render();
      raf = requestAnimationFrame(tick);
    };
    const start = () => {
      if (raf || !alive || !shown || !onScreen) return;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };

    /** Paint this poster on the card (both faces). Resolves once painted. */
    const setPoster = (next) => {
      if (next === url) return Promise.resolve(true);
      url = next;
      const mine = ++token;
      return loadImage(next).then((image) => {
        if (!alive || mine !== token) return false;
        const ctx = faceCanvas.getContext("2d");
        if (!ctx) return false;
        ctx.fillStyle = colors.panel;
        ctx.fillRect(0, 0, faceCanvas.width, faceCanvas.height);
        if (image) {
          const scale = Math.max(faceCanvas.width / image.width, faceCanvas.height / image.height);
          const w = image.width * scale;
          const h = image.height * scale;
          ctx.drawImage(image, (faceCanvas.width - w) / 2, (faceCanvas.height - h) / 2, w, h);
        }
        faceTexture.needsUpdate = true;
        return true;
      });
    };

    // { url, shown }: show a poster (painted first, then the card drops in and swings into place)
    // or hide (the loop sleeps; CSS fades the canvas out via data-on).
    const onLanyard = (detail) => {
      const d = detail || {};
      const mine = ++showToken;
      if (!d.shown) {
        shown = false;
        container.dataset.on = "";
        return;
      }
      setPoster(d.url).then((ok) => {
        if (!ok || !alive || mine !== showToken) return;
        placeHanging(sim, true);
        shown = true;
        container.dataset.on = "true"; // only now (the new poster is painted): CSS fades it in
        render();
        start();
      });
    };

    // Mouse and touch: grab, drag, throw; a short click / tap flips the card. On touch the canvas
    // keeps touch-action: pan-y, so an up / down swipe still scrolls the page (the browser then
    // cancels the pointer and the card is let go, no flip); a sideways drag swings the card.
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const toPointer = (event) => {
      const rect = canvas.getBoundingClientRect();
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
    };
    const pickCard = () => {
      cardGroup.updateMatrixWorld();
      return raycaster.intersectObjects([bodyMesh, frontMesh, backMesh], false)[0] || null;
    };
    const setCursor = (v) => {
      if (canvas.style.cursor !== v) canvas.style.cursor = v;
    };
    const flip = (point) => {
      const b = sim.body;
      const up = scratch.a.set(0, 1, 0).applyQuaternion(b.quaternion);
      let dir = sim.turn > 0 ? -1 : 1;
      if (sim.turn === 0) {
        const away = scratch.c.subVectors(point, camera.position).normalize();
        dir = scratch.b.subVectors(point, b.position).cross(away).dot(up) < 0 ? -1 : 1;
      }
      sim.turn = sim.turn === 0 ? Math.PI * dir : 0;
      b.angular.addScaledVector(up, FLIP_SPIN * dir);
    };
    const onPointerDown = (event) => {
      if (event.button > 0 || !shown) return;
      toPointer(event);
      const hit = pickCard();
      if (!hit) return;
      // Marked for the mission file: a drag that grabs the card moves the card, not to the next mission.
      event.astraLanyardGrab = true;
      sim.grab = {
        local: hit.point.clone().sub(sim.body.position).applyQuaternion(sim.body.quaternion.clone().invert()),
        rotation: sim.body.quaternion.clone(),
        reach: hit.distance,
        from: hit.point.clone(),
        target: hit.point.clone(),
      };
      press = { x: event.clientX, y: event.clientY, time: performance.now(), point: hit.point.clone() };
      canvas.setPointerCapture?.(event.pointerId);
      setCursor("grabbing");
      if (event.pointerType === "mouse") event.preventDefault();
    };
    const onPointerMove = (event) => {
      if (!shown) return;
      if (event.pointerType !== "mouse" && !sim.grab) return; // touch: no hover
      toPointer(event);
      if (sim.grab) {
        if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) press = null;
        raycaster.ray.at(sim.grab.reach, sim.grab.target);
        return;
      }
      hovering = !!pickCard();
      setCursor(hovering ? "grab" : "");
    };
    const onPointerUp = (event) => {
      if (!sim.grab) return;
      sim.grab = null;
      if (press && event.type === "pointerup" && performance.now() - press.time < 450) flip(press.point);
      press = null;
      canvas.releasePointerCapture?.(event.pointerId);
      setCursor(hovering ? "grab" : "");
    };
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("lostpointercapture", onPointerUp);

    // The stage (the dots' box is measured on it) and how far the canvas reaches above it: up to
    // the top of the stuck deck, so the strap hangs from the top of the screen. /programs on
    // phones has the title and chips there: the canvas stays inside the stage.
    const stage = { w: 1, h: 1, up: 0, short: false };
    const measureStage = () => {
      const el = container.parentElement;
      const deck = el?.closest(".mindex-deck");
      stage.w = Math.max(1, el?.clientWidth ?? 1);
      stage.h = Math.max(1, el?.clientHeight ?? 1);
      const narrowAll = !!el?.closest(".mindex--all") && window.innerWidth < 900;
      stage.short = narrowAll;
      const up = deck && !narrowAll ? Math.max(0, Math.round(el.getBoundingClientRect().top - deck.getBoundingClientRect().top)) : 0;
      if (up !== stage.up) {
        stage.up = up;
        container.style.top = `${-up}px`;
      }
      container.dataset.up = String(up); // read by ProgramField's print sweep
    };
    const resize = () => {
      measureStage();
      view.width = Math.max(1, container.clientWidth);
      view.height = Math.max(1, container.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, fine ? L.maxDpr : L.maxDprTouch));
      renderer.setSize(view.width, view.height, false);
      frameView();
      render();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(container);
    if (container.parentElement) ro.observe(container.parentElement);
    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      start();
    });
    io.observe(container);
    const onVisibility = () => start();
    document.addEventListener("visibilitychange", onVisibility);
    resize();
    // Warm the posters so a swap paints at once.
    const idle = window.requestIdleCallback ?? ((f) => setTimeout(f, 200));
    idle(() => urls.forEach((u) => loadImage(u)));

    const dispose = () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("lostpointercapture", onPointerUp);
      [bodyMesh, frontMesh, backMesh, ring, clampMesh, eyelet, band].forEach((m) => m.geometry?.dispose());
      [faceMaterial, edgeMaterial, metalMaterial, bandMaterial].forEach((m) => m.dispose());
      [faceTexture, strapTexture, grain, weave].forEach((tx) => tx.dispose());
      environment.dispose();
      renderer.dispose();
      // Give the GPU context back now: phones allow only a few at once, and when the limit is hit
      // the browser drops the OLDEST one, which is the page's main dot canvas (blank background).
      renderer.forceContextLoss();
      delete container.dataset.ready;
      delete container.dataset.on;
      canvas.remove();
    };
    return { show: onLanyard, dispose };
}

let listeners = 0; // each listener gets its own id (MissionIndex resends to a new one)

export default function PosterLanyard({ urls = [], className = "" }) {
  const root = useRef(null);

  useEffect(() => {
    const container = root.current;
    if (!container) return undefined;
    // The index asks for a poster at once (the event below); the card itself is built a moment
    // later, in idle time, so building it never stalls a page change or the first scroll. The last
    // request waits for it.
    let api = null;
    let pending = null;
    let gone = false;
    const onLanyard = (e) => {
      if (api) api.show(e.detail);
      else pending = e.detail;
    };
    container.addEventListener(LANYARD_EVENT, onLanyard);
    container.dataset.listening = String(++listeners); // the index sends its first request only from now on
    const build = () => {
      if (gone || api) return;
      api = mountLanyard(container, urls);
      if (!api) {
        container.dataset.failed = "true"; // the index falls back to the dots' poster
        return;
      }
      if (pending) api.show(pending);
      pending = null;
    };
    const idle = window.requestIdleCallback;
    const handle = idle ? idle(build, { timeout: L.buildWithin * 1000 }) : setTimeout(build, 200);
    return () => {
      gone = true;
      if (idle) window.cancelIdleCallback(handle);
      else clearTimeout(handle);
      container.removeEventListener(LANYARD_EVENT, onLanyard);
      delete container.dataset.listening;
      api?.dispose();
      api = null;
      delete container.dataset.failed;
    };
    // urls: read once at mount (warm-up only).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={root} className={`lanyard ${className}`.trim()} aria-hidden="true" />;
}
