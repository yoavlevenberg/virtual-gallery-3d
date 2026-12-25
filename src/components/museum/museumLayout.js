// museumLayout.js — the floor plan. Pure functions: which rooms exist, where the doorways are,
// where every picture hangs, and where a visitor may stand.
//
// Rooms are squares on a grid. Every four rooms close a loop, so a visitor can walk around and
// come back without turning, and the loops are chained along one straight axis.
export const ROOM = 10, THICK = 0.5, PITCH = ROOM + THICK, WALL_H = 4.6;
export const DOOR_W = 2.4, DOOR_H = 3.0;
export const PER_ROOM = 6;

const PI = Math.PI;
// Facing each wall from inside the room: `r` is the visitor's right, `n` points into the room.
export const WALLS = {
  N: { ry: 0, n: [0, 1], r: [1, 0] },
  S: { ry: PI, n: [0, -1], r: [-1, 0] },
  E: { ry: -PI / 2, n: [-1, 0], r: [0, 1] },
  W: { ry: PI / 2, n: [1, 0], r: [0, -1] },
};
const STEP = { N: [0, 1], S: [0, -1], E: [1, 0], W: [-1, 0] };
const LOOP = [[0, 0], [0, 1], [1, 1], [1, 0]];

/** Is there a doorway between the rooms with these two indexes? */
function joined(a, b) {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  const ka = Math.floor(lo / 4), kb = Math.floor(hi / 4), ia = lo % 4, ib = hi % 4;
  if (ka === kb) return ib - ia === 1 || (ia === 0 && ib === 3);
  return kb === ka + 1 && ia === 1 && ib === 0;
}

// How `count` pictures spread over a room: one on every solid wall, then a pair around each
// doorway, and only then a second one on the solid walls.
function hang(walls, count, first) {
  const solid = ["N", "W", "E", "S"].filter(w => walls[w] === "solid");
  const open = ["N", "S", "W", "E"].filter(w => walls[w] !== "solid");
  const n = { N: 0, S: 0, W: 0, E: 0 };
  let left = count;
  const add = (w, k) => { const m = Math.min(k, left); n[w] += m; left -= m; };
  if (first) add("N", 2);   // the wall a visitor sees on entering is never left empty
  solid.forEach(w => add(w, 1)); open.forEach(w => add(w, 2 - n[w])); solid.forEach(w => add(w, 1));
  const slots = [];
  for (const w of ["W", "N", "E", "S"]) {
    if (!n[w]) continue;
    if (walls[w] === "solid") {
      if (n[w] === 1) slots.push({ wall: w, u: 0, maxW: 2.9, maxH: 2.05 });
      else slots.push({ wall: w, u: -2.35, maxW: 2.3, maxH: 1.75 }, { wall: w, u: 2.35, maxW: 2.3, maxH: 1.75 });
    } else {
      slots.push({ wall: w, u: -3.05, maxW: 1.9, maxH: 1.75 });
      if (n[w] > 1) slots.push({ wall: w, u: 3.05, maxW: 1.9, maxH: 1.75 });
    }
  }
  return slots;
}

/** The whole plan for `n` pictures: { rooms, slots, rects }. slots[i] is where picture i hangs. */
export function planMuseum(n) {
  const count = Math.max(2, Math.ceil(n / PER_ROOM));
  const rooms = Array.from({ length: count }, (_, i) => {
    const [c, r] = LOOP[i % 4], row = r + 2 * Math.floor(i / 4);
    return { index: i, c, row, x: c * PITCH, z: -row * PITCH, walls: {} };
  });
  const at = new Map(rooms.map(r => [r.c + "," + r.row, r.index]));
  const slots = [], rects = [];
  rooms.forEach((room, i) => {
    for (const w of Object.keys(WALLS)) {
      const [dc, dr] = STEP[w], other = at.get((room.c + dc) + "," + (room.row + dr));
      room.walls[w] = other !== undefined && joined(i, other) ? "door" : "solid";
    }
    if (i === 0) room.walls.S = "entrance";
    const share = Math.floor(n / count) + (i < n % count ? 1 : 0);
    room.slots = hang(room.walls, share, i === 0).map(s => {
      const w = WALLS[s.wall], d = ROOM / 2;
      return { ...s, room: i, ry: w.ry, n: w.n,
        x: room.x - w.n[0] * d + w.r[0] * s.u, z: room.z - w.n[1] * d + w.r[1] * s.u };
    });
    slots.push(...room.slots);
    room.bench = { x: room.x + (room.c ? 2 : -2), z: room.z, w: 0.62, l: 2 };
    rects.push({ x: room.x, z: room.z, hx: ROOM / 2, hz: ROOM / 2, room: i });
    // each doorway is listed once, from its north or east side
    if (room.walls.N === "door") rects.push({ x: room.x, z: room.z - PITCH / 2, hx: DOOR_W / 2, hz: THICK / 2, axis: "z", room: i });
    if (room.walls.E === "door") rects.push({ x: room.x + PITCH / 2, z: room.z, hx: THICK / 2, hz: DOOR_W / 2, axis: "x", room: i });
  });
  return { rooms, slots, rects };
}

/** Can something with radius `pad` stand at (x, z)? */
export function canStand(plan, x, z, pad, benches = true) {
  let ok = false;
  for (const r of plan.rects) {
    // a doorway rectangle reaches into both rooms, so that padded rooms still connect through it
    const hx = r.axis === "x" ? r.hx + pad + 0.02 : r.hx - pad, hz = r.axis === "z" ? r.hz + pad + 0.02 : r.hz - pad;
    if (Math.abs(x - r.x) <= hx && Math.abs(z - r.z) <= hz) { ok = true; break; }
  }
  if (!ok || !benches) return ok;
  return !plan.rooms.some(({ bench: b }) => Math.abs(x - b.x) < b.w / 2 + 0.28 && Math.abs(z - b.z) < b.l / 2 + 0.28);
}

export function roomAt(plan, x, z) {
  let best = 0, bd = Infinity;
  for (const r of plan.rooms) { const d = Math.max(Math.abs(x - r.x), Math.abs(z - r.z)); if (d < bd) { bd = d; best = r.index; } }
  return best;
}
