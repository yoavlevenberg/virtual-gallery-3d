// museumRooms.js — builds one room: walls, floor, ceiling, mouldings, lamps and a bench.
//
// The light is computed once per surface and kept in a small "light map" (how much light reaches
// each spot of the wall), instead of dozens of live lamps. That is what lets every picture have
// its own spotlight and still run smoothly on a phone.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { ROOM, THICK, WALL_H, DOOR_W, DOOR_H, WALLS } from "@/components/museum/museumLayout";

const PI = Math.PI, HALF = ROOM / 2;
export const ART_Y = 1.72;
const LAMP_Y = 4.3, LAMP_OUT = 2.0;              // where a spotlight hangs, relative to its picture
const WARM = [1, 0.885, 0.72], SOFT = [1, 0.955, 0.89];
const WALL_COLORS = [0x4a6358, 0x7a3b36, 0x44596e, 0x857861];

const clamp01 = t => Math.min(1, Math.max(0, t));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

function lightMap(w, h, fn) {
  const data = new Uint16Array(w * h * 4), half = THREE.DataUtils.toHalfFloat, out = [0, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    fn(x / (w - 1), y / (h - 1), out);
    const i = (y * w + x) * 4;
    data[i] = half(out[0]); data[i + 1] = half(out[1]); data[i + 2] = half(out[2]); data[i + 3] = half(1);
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.channel = 1; t.needsUpdate = true;
  return t;
}

// A spotlight's light on the wall at (dx, y): a soft-edged cone that weakens with distance.
const AIM = Math.hypot(LAMP_Y - ART_Y, LAMP_OUT);
function spotOnWall(dx, y) {
  const vy = y - LAMP_Y, len = Math.hypot(dx, vy, LAMP_OUT);
  const cos = (vy * (ART_Y - LAMP_Y) + LAMP_OUT * LAMP_OUT) / (len * AIM);
  return smooth(0.82, 0.965, cos) * Math.pow(AIM / len, 3);
}

function wallLight(slots) {
  return lightMap(160, 74, (u, v, out) => {
    const x = (u - 0.5) * ROOM, y = v * WALL_H;
    const corner = (1 - 0.38 * Math.exp(-(HALF - Math.abs(x)) / 0.45)) * (1 - 0.3 * Math.exp(-y / 0.35)) * (1 - 0.25 * Math.exp(-(WALL_H - y) / 0.3));
    const base = (0.42 + 0.1 * v) * corner;
    let s = 0; for (const p of slots) s += spotOnWall(x - p.u, y) * 1.75;
    for (let i = 0; i < 3; i++) out[i] = base * SOFT[i] + s * WARM[i];
  });
}

function floorLight(room) {
  const b = room.bench, bx = b.x - room.x, bz = b.z - room.z;
  return lightMap(80, 80, (u, v, out) => {
    const x = (u - 0.5) * ROOM, z = (v - 0.5) * ROOM;
    const edge = Math.min(HALF - Math.abs(x), HALF - Math.abs(z));
    let base = (0.5 + 0.22 * (1 - smooth(1.5, 5, Math.hypot(x, z)))) * (1 - 0.35 * Math.exp(-edge / 0.4));
    const under = smooth(0.34, -0.12, Math.abs(x - bx) - b.w / 2) * smooth(0.34, -0.12, Math.abs(z - bz) - b.l / 2);
    base *= 1 - 0.72 * under;
    let s = 0;
    for (const p of room.slots) {   // the light a bright wall gives back to the floor in front of it
      const dx = x - (p.x - room.x), dz = z - (p.z - room.z);
      const out0 = dx * p.n[0] + dz * p.n[1], side = dx * p.n[1] - dz * p.n[0];
      s += Math.exp(-Math.pow((out0 - 0.7) / 0.9, 2) - Math.pow(side / 1.25, 2)) * 0.5;
    }
    for (let i = 0; i < 3; i++) out[i] = base * SOFT[i] + s * WARM[i];
  });
}

const ceilingLight = () => lightMap(48, 48, (u, v, out) => {
  const x = (u - 0.5) * ROOM, z = (v - 0.5) * ROOM, d = Math.max(Math.abs(x), Math.abs(z));
  const e = 0.5 + 0.3 * Math.exp(-Math.max(0, d - 2.6) / 0.7) - 0.16 * Math.exp(-(HALF - d) / 0.5);
  for (let i = 0; i < 3; i++) out[i] = e * SOFT[i];
});

// Flat rectangles in one geometry: uv in metres (for the texture), uv1 over the whole surface (for the light).
function quads(list, W, H) {
  const pos = [], nor = [], uv = [], uv1 = [], idx = [];
  list.forEach(([x0, y0, x1, y1]) => {
    const o = pos.length / 3;
    for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
      pos.push(x, y, 0); nor.push(0, 0, 1); uv.push(x, y);
      uv1.push(clamp01(x / W + 0.5), clamp01(y / H));
    }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("uv1", new THREE.Float32BufferAttribute(uv1, 2));
  g.setIndex(idx);
  return g;
}

/** Materials shared by all the rooms. */
export function roomMaterials({ wallTex, floorTex, glowTex, polish }) {
  const std = o => new THREE.MeshStandardMaterial(o);
  wallTex.repeat.set(1 / 1.6, 1 / 1.6); floorTex.repeat.set(1 / 3, 1 / 3);
  return {
    trim: std({ color: 0xddd4c3, roughness: 0.6, envMapIntensity: 0.68 }),
    wood: std({ color: 0x4a2e1c, roughness: 0.42, envMapIntensity: 0.6 }),
    brass: std({ color: 0xb98d4a, roughness: 0.3, metalness: 1, envMapIntensity: 1 }),
    black: std({ color: 0x1a1a1b, roughness: 0.5, metalness: 0.3, envMapIntensity: 0.5 }),
    leather: std({ color: 0x3a2318, roughness: 0.5, envMapIntensity: 0.7 }),
    steel: std({ color: 0x8b8d90, roughness: 0.3, metalness: 1, envMapIntensity: 0.9 }),
    lens: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.7, 2) }),
    sky: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 0.82, 0.83) }),
    glow: new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }),
    wall: light => std({ map: wallTex, lightMap: light, lightMapIntensity: PI, roughness: 0.95, envMapIntensity: 0.08 }),
    ceiling: light => std({ color: 0xd8d2c6, lightMap: light, lightMapIntensity: PI, roughness: 1, envMapIntensity: 0.05 }),
    floor: light => polish(std({ map: floorTex, lightMap: light, lightMapIntensity: PI, roughness: 0.55, envMapIntensity: 0.12 })),
    shared: [wallTex, floorTex, glowTex],
  };
}

export function buildRoom(room, mats) {
  const group = new THREE.Group(); group.position.set(room.x, 0, room.z);
  const walls = [], bins = new Map();
  const put = (key, geo, ...ms) => {
    geo = geo.index ? geo.toNonIndexed() : geo;
    ms.forEach(m => geo.applyMatrix4(m));
    for (const k of Object.keys(geo.attributes)) if (k !== "position" && k !== "normal") geo.deleteAttribute(k);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(geo);
  };
  const M = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  const box = (key, w, h, d, x, y, z, m) => put(key, new THREE.BoxGeometry(w, h, d), M(x, y, z), m || new THREE.Matrix4());

  /* walls */
  for (const [name, w] of Object.entries(WALLS)) {
    const kind = room.walls[name], slots = room.slots.filter(s => s.wall === name);
    const m = new THREE.Matrix4().makeRotationY(w.ry).setPosition(-w.n[0] * HALF, 0, -w.n[1] * HALF);
    const d = DOOR_W / 2;
    const geo = quads(kind === "solid" ? [[-HALF, 0, HALF, WALL_H]]
      : [[-HALF, 0, -d, WALL_H], [d, 0, HALF, WALL_H], [-d, DOOR_H, d, WALL_H]], ROOM, WALL_H).applyMatrix4(m);
    const mat = mats.wall(wallLight(slots)); mat.color.set(WALL_COLORS[room.index % WALL_COLORS.length]);
    const mesh = new THREE.Mesh(geo, mat); group.add(mesh); walls.push(mesh);

    // cornice and skirting
    box("trim", ROOM, 0.1, 0.2, 0, WALL_H - 0.05, 0.1, m);
    box("trim", ROOM, 0.07, 0.13, 0, WALL_H - 0.135, 0.065, m);
    box("trim", ROOM, 0.05, 0.06, 0, WALL_H - 0.195, 0.03, m);
    const skirt = (a, b) => { box("trim", b - a, 0.17, 0.028, (a + b) / 2, 0.085, 0.014, m); box("trim", b - a, 0.025, 0.045, (a + b) / 2, 0.18, 0.018, m); };
    if (kind === "solid") skirt(-HALF, HALF);
    else {
      skirt(-HALF, -d - 0.2); skirt(d + 0.2, HALF);
      for (const s of [-1, 1]) {   // casing and the inside of the opening
        box("trim", 0.2, DOOR_H + 0.1, 0.045, s * (d + 0.1), (DOOR_H + 0.1) / 2, 0.022, m);
        box("trim", 0.05, DOOR_H + 0.1, 0.075, s * (d + 0.185), (DOOR_H + 0.1) / 2, 0.037, m);
        box("trim", 0.06, DOOR_H, THICK / 2, s * (d + 0.03), DOOR_H / 2, -THICK / 4, m);
      }
      box("trim", DOOR_W + 0.5, 0.2, 0.05, 0, DOOR_H + 0.1, 0.025, m);
      box("trim", DOOR_W + 0.62, 0.06, 0.13, 0, DOOR_H + 0.22, 0.065, m);
      box("trim", DOOR_W, 0.06, THICK / 2, 0, DOOR_H + 0.03, -THICK / 4, m);
      if (kind === "entrance") for (const s of [-1, 1]) {
        const cx = s * d / 2;
        box("wood", d - 0.01, DOOR_H, 0.06, cx, DOOR_H / 2, -0.1, m);
        for (const [y, h] of [[0.62, 0.85], [2.02, 1.55]]) {
          box("wood", d - 0.32, h, 0.03, cx, y, -0.062, m); box("wood", d - 0.5, h - 0.18, 0.03, cx, y, -0.045, m);
        }
        put("brass", new THREE.CylinderGeometry(0.014, 0.014, 0.4, 12), M(s * 0.1, 1.12, -0.02), m);
      }
    }

    // a lamp rail with one spotlight aimed at every picture
    if (slots.length) {
      const lampOut = name === "N" || name === "S" ? LAMP_OUT - 0.45 : LAMP_OUT;   // so rails of two walls do not meet in a corner
      const us = slots.map(s => s.u), a = Math.min(...us) - 0.6, b = Math.max(...us) + 0.6;
      box("black", b - a, 0.035, 0.035, (a + b) / 2, WALL_H - 0.02, lampOut, m);
      for (const u of us) {
        const from = new THREE.Vector3(u, LAMP_Y, lampOut), dir = new THREE.Vector3(0, ART_Y - LAMP_Y, -lampOut).normalize();
        const turn = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir)).setPosition(from);
        box("black", 0.02, 0.24, 0.02, u, WALL_H - 0.14, lampOut, m);
        put("black", new THREE.CylinderGeometry(0.052, 0.062, 0.2, 18, 1, true), turn, m);
        put("black", new THREE.CircleGeometry(0.052, 18), new THREE.Matrix4().makeRotationX(-PI / 2).setPosition(0, 0.1, 0), turn, m);
        put("lens", new THREE.CircleGeometry(0.05, 18), new THREE.Matrix4().makeRotationX(PI / 2).setPosition(0, -0.085, 0), turn, m);
        const halo = new THREE.Sprite(mats.glow); halo.scale.setScalar(0.42);
        halo.position.copy(from).addScaledVector(dir, 0.13).applyMatrix4(m); group.add(halo);
      }
    }
  }

  /* floor, reaching half way into every doorway */
  const list = [[-HALF, -HALF, HALF, HALF]], d = DOOR_W / 2, t = THICK / 2;
  if (room.walls.N === "door") list.push([-d, HALF, d, HALF + t]);
  if (room.walls.S !== "solid") list.push([-d, -HALF - t, d, -HALF]);
  if (room.walls.E === "door") list.push([HALF, -d, HALF + t, d]);
  if (room.walls.W === "door") list.push([-HALF - t, -d, -HALF, d]);
  const fg = quads(list, ROOM, ROOM), p = fg.attributes.position, u1 = fg.attributes.uv1;
  for (let i = 0; i < p.count; i++) u1.setXY(i, clamp01(p.getX(i) / ROOM + 0.5), clamp01(0.5 - p.getY(i) / ROOM));
  fg.rotateX(-PI / 2);
  const floor = new THREE.Mesh(fg, mats.floor(floorLight(room))); group.add(floor);

  /* ceiling with a frosted skylight */
  const cg = quads([[-HALF, -HALF, HALF, HALF]], ROOM, ROOM), c1 = cg.attributes.uv1, cp = cg.attributes.position;
  for (let i = 0; i < cp.count; i++) c1.setXY(i, cp.getX(i) / ROOM + 0.5, cp.getY(i) / ROOM + 0.5);
  cg.rotateX(PI / 2);
  const ceil = new THREE.Mesh(cg, mats.ceiling(ceilingLight())); ceil.position.y = WALL_H; group.add(ceil);
  const L = 4.4;
  put("sky", new THREE.PlaneGeometry(L, L), new THREE.Matrix4().makeRotationX(PI / 2).setPosition(0, WALL_H - 0.012, 0));
  for (const s of [-1, 1]) {
    box("trim", L + 0.3, 0.12, 0.15, 0, WALL_H - 0.06, s * L / 2); box("trim", 0.15, 0.12, L, s * L / 2, WALL_H - 0.06, 0);
  }
  for (let i = 1; i < 4; i++) {
    const o = -L / 2 + (L * i) / 4;
    box("trim", L, 0.05, 0.045, 0, WALL_H - 0.03, o); box("trim", 0.045, 0.05, L, o, WALL_H - 0.03, 0);
  }

  /* bench */
  const b = room.bench, bx = b.x - room.x, bz = b.z - room.z;
  put("leather", new RoundedBoxGeometry(b.w, 0.13, b.l, 3, 0.045), M(bx, 0.42, bz));
  box("steel", b.w - 0.1, 0.03, b.l - 0.1, bx, 0.345, bz);
  for (const s of [-1, 1]) {
    for (const q of [-1, 1]) box("steel", 0.035, 0.34, 0.035, bx + q * (b.w / 2 - 0.07), 0.17, bz + s * (b.l / 2 - 0.22));
    box("steel", b.w - 0.12, 0.03, 0.035, bx, 0.015, bz + s * (b.l / 2 - 0.22));
  }

  for (const [key, geos] of bins) { group.add(new THREE.Mesh(mergeGeometries(geos), mats[key])); geos.forEach(g => g.dispose()); }
  return { group, walls, floor };
}

/** Frees one room. Materials and textures shared by all the rooms stay. */
export function disposeRoom(built, mats) {
  const shared = new Set(Object.values(mats));
  built.group.traverse(o => {
    if (o.isMesh) o.geometry.dispose();
    if (o.material && !shared.has(o.material)) { o.material.lightMap?.dispose(); o.material.dispose(); }
  });
}

/** A mitred picture-frame moulding around a w x h opening. */
const PROFILE = [[0, 0.03], [0.018, 0.048], [0.034, 0.042], [0.05, 0.05], [0.085, 0.092], [0.12, 0.098], [0.142, 0.08], [0.15, 0.06], [0.172, 0.056], [0.18, 0]];
export function frameGeometry(w, h, scale = 1) {
  const pos = [], at = ([o, z], k) => {
    const sx = k === 1 || k === 2 ? 1 : -1, sy = k >= 2 ? 1 : -1;
    return [sx * (w / 2 + o * scale), sy * (h / 2 + o * scale), z];
  };
  for (let k = 0; k < 4; k++) for (let i = 0; i < PROFILE.length - 1; i++) {
    const a = at(PROFILE[i + 1], k), b = at(PROFILE[i + 1], (k + 1) % 4), c = at(PROFILE[i], (k + 1) % 4), e = at(PROFILE[i], k);
    pos.push(...a, ...b, ...c, ...a, ...c, ...e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
