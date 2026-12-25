// museumEngine.js — the visitor, the pictures and the controls. The building itself comes from
// museumLayout.js (the plan), museumRooms.js (walls, light, furniture) and museumFloor.js (polish).
// Framework-free; the React page (Museum.jsx) drives it.
// Built for three@0.160.0.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildAvatar } from "@/components/museum/museumAvatar";
import { planMuseum, canStand, roomAt, WALL_H, DOOR_H, ROOM } from "@/components/museum/museumLayout";
import { roomMaterials, buildRoom, disposeRoom, frameGeometry, ART_Y } from "@/components/museum/museumRooms";
import { createPolish } from "@/components/museum/museumFloor";
import { canvasTex as makeTex, oakFloor, wallCloth, frameShadow, contactShadow, lampGlow } from "@/components/museum/museumTextures";

const SPEED = 2.7, EYE = 1.62, PI = Math.PI, BODY = 0.5;
const LOAD_R = 24, KEEP_R = 32, MAX_LOADS = 3;   // what stands around the visitor is fetched, kept, and budgeted
const TEX_MAX = 1024;   // a photo is never held bigger than this: a wall cannot show more, and the graphics memory stays small
const SIGHT = 34;       // rooms further than this are not drawn; the dark between them hides it

/**
 * createMuseum(canvas, opts) — canvas must sit inside a positioned element that it fills.
 * opts: { onOpen(item), onNear(item|null), onError(text), title, dedication }
 * items passed to setExhibits: { id, url?, canvas?, kind: "image"|"video"|"sample", title, sub }
 */
export function createMuseum(canvas, opts = {}) {
  const onOpen = opts.onOpen || (() => {});
  const onNear = opts.onNear || (() => {});
  const onError = opts.onError || (() => {});
  const host = canvas.parentElement;
  const coarse = matchMedia("(pointer:coarse)").matches;
  const MAX_RESIDENT = coarse ? 26 : 40;   // how many photos are held in the graphics memory at once
  const reduceMotion = matchMedia("(prefers-reduced-motion:reduce)").matches;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }); // throws without WebGL; caller handles it
  let pixelRatio = Math.min(window.devicePixelRatio || 1, coarse ? 1.6 : 2);   // a phone pays for every extra pixel
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const maxAniso = Math.min(coarse ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  const scene = new THREE.Scene();
  const DARK = 0x0d0c0b;
  scene.background = new THREE.Color(DARK);
  scene.fog = new THREE.Fog(DARK, 20, SIGHT);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 60);
  let envTarget = null;
  function buildEnvironment() {   // what metal and varnish reflect
    const pm = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(renderer);
    envTarget?.dispose(); envTarget = pm.fromScene(room, 0.04); scene.environment = envTarget.texture;
    room.dispose(); pm.dispose();
  }
  buildEnvironment();
  const polish = createPolish(renderer);
  const mirrorScale = coarse ? 0.3 : 0.5;

  let W = 1, H = 1;
  function resize() {
    W = host.clientWidth || window.innerWidth; H = host.clientHeight || window.innerHeight;
    renderer.setSize(W, H, false); polish.setSize(W * mirrorScale, H * mirrorScale);
    camera.aspect = W / H; camera.fov = W < H ? 78 : 60; camera.updateProjectionMatrix();
    if (joy.id === null) restJoy();
  }
  const ro = new ResizeObserver(resize);

  /* ---------- textures ---------- */
  const canvasTex = (w, h, draw) => makeTex(w, h, draw, { aniso: maxAniso });
  const shadowTex = contactShadow(), haloTex = frameShadow();
  const mats = roomMaterials({ wallTex: wallCloth(maxAniso), floorTex: oakFloor(maxAniso), glowTex: lampGlow(), polish: polish.polish });
  const std = o => new THREE.MeshStandardMaterial(o);
  // The frames, their mats and the shadows behind them are shared: only the photo itself is per picture.
  const art = {
    gilt: std({ color: 0xc79a52, roughness: 0.36, metalness: 0.9, envMapIntensity: 1.15, flatShading: true }),
    walnut: std({ color: 0x3b2417, roughness: 0.4, metalness: 0.05, envMapIntensity: 0.9, flatShading: true }),
    paper: new THREE.MeshBasicMaterial({ color: 0xece6da, vertexColors: true, toneMapped: false }),
    shade: new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false, opacity: 0.85 }),
  };
  const keepMats = new Set(Object.values(art)), shared = [shadowTex, haloTex, ...mats.shared];

  // Fit Hebrew text into a box: shrink, then wrap to at most `maxLines` lines.
  function fitText(g, text, maxW, size, minSize, weight, family, maxLines) {
    for (let s = size; s >= minSize; s -= 2) {
      g.font = `${weight} ${s}px ${family}`;
      const words = String(text).split(/\s+/); const lines = []; let cur = "";
      for (const w of words) {
        const t = cur ? cur + " " + w : w;
        if (g.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; }
      }
      if (cur) lines.push(cur);
      if (lines.length <= maxLines && lines.every(l => g.measureText(l).width <= maxW)) return { lines, size: s };
    }
    g.font = `${weight} ${minSize}px ${family}`;
    let t = String(text); while (t.length > 1 && g.measureText(t + "…").width > maxW) t = t.slice(0, -1);
    return { lines: [t + "…"], size: minSize };
  }
  const DISPLAY = '"Frank Ruhl Libre", "David", serif', UI = '"Assistant", "Arial", sans-serif';
  // A plaque is a small object on the wall: it does not need a big texture, and there is one per exhibit.
  function plaqueTex(item) {
    return canvasTex(384, 192, (g, w, h) => {
      g.fillStyle = "#eee5d4"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "rgba(0,0,0,.15)"; g.lineWidth = 3; g.strokeRect(2, 2, w - 4, h - 4);
      g.direction = "rtl"; g.textAlign = "right"; g.fillStyle = "#1d1a16";
      const t = fitText(g, item.title || "", w - 52, 54, 30, 700, DISPLAY, 2);
      let y = t.lines.length === 1 ? 72 : 58;
      t.lines.forEach(l => { g.fillText(l, w - 26, y); y += t.size * 1.12; });
      g.fillStyle = "#4a4238";
      const s = fitText(g, item.sub || "", w - 52, 32, 22, 400, UI, 1);
      g.fillText(s.lines[0], w - 26, Math.max(y + 14, 150));
    });
  }
  function placeholderTex(kind) {
    return canvasTex(640, 480, (g, w, h) => {
      g.fillStyle = "#1b1f1c"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "#c9a465"; g.lineWidth = 3; g.strokeRect(24, 24, w - 48, h - 48);
      g.fillStyle = "#c9a465"; g.textAlign = "center"; g.direction = "rtl";
      if (kind === "video") { g.beginPath(); g.moveTo(w / 2 - 34, h / 2 - 76); g.lineTo(w / 2 + 44, h / 2 - 36); g.lineTo(w / 2 - 34, h / 2 + 4); g.closePath(); g.fill(); }
      else { g.lineWidth = 6; g.strokeRect(w / 2 - 60, h / 2 - 90, 120, 86); g.beginPath(); g.arc(w / 2, h / 2 - 47, 24, 0, PI * 2); g.stroke(); }
      g.fillStyle = "#efe7da"; g.font = `700 44px ${DISPLAY}`;
      g.fillText(kind === "video" ? "סרטון" : "תמונה", w / 2, h / 2 + 70);
      g.font = `400 30px ${UI}`; g.fillStyle = "#a59c8c";
      g.fillText("הקישו כדי לראות", w / 2, h / 2 + 116);
    });
  }

  /* ---------- the building ---------- */
  let plan = planMuseum(0), planSize = 0;
  const built = new Map();   // room index -> { group, walls, floor }; rooms are built when first needed
  let signMesh = null, signText = { title: opts.title || "המוזיאון שלנו", dedication: opts.dedication || "" };
  function disposeTree(obj, keep) {
    obj.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
        if (keepMats.has(m)) return;
        if (m.map && !shared.includes(m.map) && !(keep && keep.has(m.map))) m.map.dispose();
        m.dispose();
      });
    });
  }
  // The museum's name, lettered on the wall above the first doorway.
  function buildSign() {
    if (signMesh) { disposeTree(signMesh); scene.remove(signMesh); }
    const tex = canvasTex(1536, 340, (g, w, h) => {
      g.direction = "rtl"; g.textAlign = "center"; g.fillStyle = "#f3e6cb"; g.textBaseline = "middle";
      const ded = signText.dedication, t = fitText(g, signText.title, w - 60, 150, 62, 700, DISPLAY, 2);
      const block = t.lines.length * t.size * 1.08 + (ded ? 74 : 0);
      let y = (h - block) / 2 + t.size * 0.54;
      t.lines.forEach(l => { g.fillText(l, w / 2, y); y += t.size * 1.08; });
      if (ded) { g.fillStyle = "#d9c49a"; const d = fitText(g, ded, w - 120, 56, 34, 600, UI, 1); g.fillText(d.lines[0], w / 2, y - t.size * 0.54 + 40); }
    });
    signMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6 * 340 / 1536), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
    signMesh.position.set(0, 3.82, -ROOM / 2 + 0.012); scene.add(signMesh);
  }
  function clearRooms() { built.forEach(b => { scene.remove(b.group); disposeRoom(b, mats); }); built.clear(); }
  function showRooms() {
    let made = 0;
    for (const r of plan.rooms) {
      const d = Math.hypot(r.x - camera.position.x, r.z - camera.position.z), on = d < SIGHT;
      let b = built.get(r.index);
      if (on && !b && (made < 1 || d < ROOM * 1.6)) { b = buildRoom(r, mats); built.set(r.index, b); scene.add(b.group); made++; }
      if (b) b.group.visible = on;
    }
    items.forEach(it => { if (it.group) it.group.visible = Math.hypot(it.world.x - camera.position.x, it.world.z - camera.position.z) < SIGHT; });
  }

  /* ---------- avatar ---------- */
  const plain = hex => new THREE.Color(hex);
  let { avatar, shadow, legL, legR, armL, armR } = buildAvatar({ lin: plain, shadowTex });   // rebuilt if the graphics context is lost
  scene.add(avatar, shadow);

  /* ---------- exhibits ---------- */
  const exGroup = new THREE.Group(); scene.add(exGroup);
  const media = new Map();   // id -> { url, tex, aspect, video, failed }
  let items = [], pickables = [], disposed = false;

  // A plane that is a little brighter at the top, where the spotlight reaches it first.
  function litPlane(w, h, low) {
    const g = new THREE.PlaneGeometry(w, h);
    g.setAttribute("color", new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, low, low, low, low, low, low], 3));
    return g;
  }
  function buildFrame(it, i) {
    if (it.group) { disposeTree(it.group, mediaTextures()); exGroup.remove(it.group); }
    const m = media.get(it.id) || {}, s = plan.slots[i];
    const g = new THREE.Group(), add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); g.add(o); return o; };
    const a = m.aspect || 4 / 3, PASS = 0.11;   // the white mount around the photo
    let w = s.maxW, h = w / a;
    if (h > s.maxH) { h = s.maxH; w = h * a; }
    const ow = w + PASS * 2, oh = h + PASS * 2;
    add(new THREE.PlaneGeometry(ow + 1.0, oh + 1.0), art.shade, 0, -0.13, 0.006);
    const frame = add(frameGeometry(ow, oh), s.room % 2 ? art.walnut : art.gilt, 0, 0, 0);
    const paper = add(litPlane(ow, oh, 0.84), art.paper, 0, 0, 0.034);
    const photo = add(litPlane(w, h, 0.9), new THREE.MeshBasicMaterial({ color: m.tex ? 0xffffff : 0x3a3a36, map: m.tex || null, vertexColors: true, toneMapped: false }), 0, 0, 0.037);
    const plaque = add(new THREE.PlaneGeometry(0.42, 0.21), new THREE.MeshBasicMaterial({ map: plaqueTex(it), color: 0xe6e6e6, toneMapped: false }), ow / 2 + 0.18 + 0.34, -0.34, 0.012);
    const edge = add(new THREE.BoxGeometry(0.43, 0.22, 0.01), mats.trim, plaque.position.x, -0.34, 0.006);
    [photo, paper, frame, plaque, edge].forEach(o => { o.userData.item = it; });
    g.position.set(s.x, ART_Y, s.z); g.rotation.y = s.ry;
    exGroup.add(g);
    it.group = g; it.index = i; it.slot = s;
    it.world = new THREE.Vector3(s.x + s.n[0] * 0.1, 0, s.z + s.n[1] * 0.1);
  }
  function mediaTextures() { const s = new Set(); media.forEach(m => m.tex && s.add(m.tex)); return s; }
  function refreshPickables() {
    pickables = [];
    items.forEach(it => it.group && it.group.traverse(o => { if (o.isMesh && o.userData.item) pickables.push(o); }));
  }
  function mediaReady(id) {
    if (disposed) return;
    const it = items.find(x => x.id === id);
    if (it) { buildFrame(it, it.index); refreshPickables(); }
    manageMedia();   // a slot just freed up: pull in the next nearest exhibit
  }

  // Only what stands around the visitor is fetched, and only so much of it is held at once. What is
  // left far behind, or past the memory budget, is released again, so a museum with dozens of photos
  // still walks smoothly. The budget has some slack, so two photos never keep pushing each other out.
  function manageMedia() {
    if (disposed) return;
    const near = items.filter(it => it.world && it.kind !== "sample")
      .map(it => ({ it, d: Math.hypot(it.world.x - pos.x, it.world.z - pos.z) })).sort((a, b) => a.d - b.d);
    items.forEach(it => { if (it.kind === "sample" && !media.has(it.id)) loadMedia(it); });
    let dropped = false;
    near.forEach((n, i) => {
      if (media.has(n.it.id) && (n.d > KEEP_R || i >= MAX_RESIDENT + 6)) { dropMedia(n.it.id); buildFrame(n.it, n.it.index); dropped = true; }
    });
    if (dropped) refreshPickables();
    for (const n of near.slice(0, MAX_RESIDENT)) {
      if (inflight >= MAX_LOADS || n.d > LOAD_R) break;
      if (!media.has(n.it.id)) loadMedia(n.it);
    }
  }
  function fail(id, kind) {
    const m = media.get(id); if (!m || disposed) return;
    m.failed = true; m.tex = placeholderTex(kind); m.aspect = 4 / 3;
    mediaReady(id);
  }
  let inflight = 0;   // how many fetches are running, so a walk never starts dozens of downloads at once

  // Any source larger than TEX_MAX is drawn down to it before it ever reaches the graphics card. That is what keeps a
  // hall of dozens of full-resolution photos inside the browser's graphics memory.
  const decode = url => new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image"));
    img.src = url;
  });
  async function loadTexture(url) {
    const img = await decode(url);
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const sc = Math.min(1, TEX_MAX / Math.max(w, h));
    let tex;
    if (sc >= 1) { tex = new THREE.Texture(img); }
    else {
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(h * sc));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      tex = new THREE.CanvasTexture(c);   // the full-size decode goes with it
    }
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = maxAniso; tex.needsUpdate = true;
    return { tex, aspect: w / h };
  }
  function loadMedia(it) {
    if (media.has(it.id) && media.get(it.id).url === (it.url || it.canvas)) return;
    dropMedia(it.id);
    const m = { url: it.url || it.canvas };
    media.set(it.id, m);
    if (it.kind === "sample") {
      m.tex = new THREE.CanvasTexture(it.canvas); m.tex.colorSpace = THREE.SRGBColorSpace; m.tex.anisotropy = maxAniso;
      m.aspect = it.canvas.width / it.canvas.height;
      mediaReady(it.id);
    } else if (it.kind === "video") {
      inflight++;
      const v = document.createElement("video");
      v.crossOrigin = "anonymous"; v.muted = true; v.loop = true; v.playsInline = true;
      v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", ""); v.preload = "metadata";
      v.addEventListener("loadedmetadata", () => {
        inflight = Math.max(0, inflight - 1);
        if (media.get(it.id) !== m) return;
        m.aspect = (v.videoWidth || 16) / (v.videoHeight || 9);
        m.tex = new THREE.VideoTexture(v); m.tex.colorSpace = THREE.SRGBColorSpace; m.video = v;
        mediaReady(it.id);
      }, { once: true });
      v.addEventListener("error", () => { inflight = Math.max(0, inflight - 1); if (media.get(it.id) === m) fail(it.id, "video"); }, { once: true });
      v.src = it.url;
    } else {
      inflight++;
      loadTexture(it.url)
        .then(({ tex, aspect }) => {
          inflight = Math.max(0, inflight - 1);
          if (media.get(it.id) !== m) { tex.dispose(); return; }
          m.tex = tex; m.aspect = aspect;
          mediaReady(it.id);
        })
        .catch(() => {
          inflight = Math.max(0, inflight - 1);
          if (media.get(it.id) === m) fail(it.id, "image");
        });
    }
  }
  function dropMedia(id) {
    const m = media.get(id); if (!m) return;
    if (m.tex) m.tex.dispose();
    if (m.video) { m.video.pause(); m.video.removeAttribute("src"); m.video.load(); }
    media.delete(id);
  }
  function setExhibits(list) {
    const before = items;
    const keepTex = mediaTextures();
    const next = list.map(x => ({ ...x }));
    const replanned = next.length !== planSize;
    if (replanned) { planSize = next.length; plan = planMuseum(planSize); clearRooms(); }
    // An exhibit that did not change, on a plan that did not change, keeps the frame it hangs in.
    next.forEach((n, i) => {
      const b = before[i];
      if (!replanned && b && b.id === n.id && b.url === n.url && b.kind === n.kind && b.title === n.title && b.sub === n.sub) {
        n.group = b.group; n.index = i; n.world = b.world; n.slot = b.slot;
        n.group.traverse(o => { if (o.userData.item) o.userData.item = n; });
      } else if (b?.group) { disposeTree(b.group, keepTex); exGroup.remove(b.group); }
    });
    before.slice(next.length).forEach(b => { if (b.group) { disposeTree(b.group, keepTex); exGroup.remove(b.group); } });
    const ids = new Set(next.map(x => x.id));
    [...media.keys()].forEach(id => { if (!ids.has(id)) dropMedia(id); });
    items = next;
    items.forEach((it, i) => { if (!it.group) buildFrame(it, i); });
    if (!canStand(plan, pos.x, pos.z, BODY)) pos.set(0, 0, START_Z);   // the room the visitor stood in is gone
    goal = null; refreshPickables(); lastNear = undefined;
    manageMedia();
  }

  // If the browser drops the graphics memory out from under the canvas, the page is told, and once
  // the context is back the rooms, the frames and the visitor are built again from scratch.
  function onContextLost(e) { e.preventDefault(); onError("נגמר הזיכרון הגרפי של הדפדפן. בונים את המוזיאון מחדש…"); }
  function onContextRestored() {
    if (disposed) return;
    [...media.keys()].forEach(dropMedia);
    shared.forEach(t => { t.needsUpdate = true; });
    disposeTree(avatar); disposeTree(shadow);
    scene.remove(avatar, shadow);
    ({ avatar, shadow, legL, legR, armL, armR } = buildAvatar({ lin: plain, shadowTex }));
    scene.add(avatar, shadow);
    buildEnvironment(); clearRooms(); buildSign();
    items.forEach((it, i) => buildFrame(it, i));
    refreshPickables();
    manageMedia();
  }
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);

  /* ---------- controls ---------- */
  const START_Z = 3.6;
  const pos = new THREE.Vector3(0, 0, START_Z), vel = new THREE.Vector3();
  let goal = null, goalStuck = 0;   // where a tap on the floor sent the visitor
  let yaw = 0, pitch = 0, facing = 0, firstPerson = true, walkPhase = 0, moveAmt = 0, paused = false;
  const keys = new Set();
  const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0, t: 0, moved: false };
  const look = { id: null, lx: 0, ly: 0, sx: 0, sy: 0, t: 0, moved: false };
  const joyBase = document.createElement("div"); joyBase.className = "mz-joy"; joyBase.hidden = !coarse;
  const knob = document.createElement("div"); knob.className = "mz-knob";
  const joyLbl = document.createElement("span"); joyLbl.textContent = "גררו כדי ללכת";
  joyBase.append(knob, joyLbl); host.appendChild(joyBase);
  function restJoy() {
    if (!coarse) return;
    joyBase.hidden = false; joyBase.style.left = "90px"; joyBase.style.top = Math.max(120, H - 210) + "px";
    knob.style.transform = ""; joyBase.style.opacity = ".55";
  }
  // Slides along a wall instead of stopping at it.
  function step(dx, dz) {
    if (canStand(plan, pos.x + dx, pos.z + dz, BODY)) { pos.x += dx; pos.z += dz; return true; }
    if (canStand(plan, pos.x + dx, pos.z, BODY)) { pos.x += dx; return Math.abs(dx) > Math.abs(dz) * 0.2; }
    if (canStand(plan, pos.x, pos.z + dz, BODY)) { pos.z += dz; return Math.abs(dz) > Math.abs(dx) * 0.2; }
    return false;
  }
  const local = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function onDown(e) {
    if (paused) return;
    canvas.focus({ preventScroll: true }); kickVideos();
    const p = local(e);
    if (e.pointerType !== "mouse" && p.x < W * 0.45 && joy.id === null) {
      Object.assign(joy, { id: e.pointerId, ox: p.x, oy: p.y, x: 0, y: 0, t: performance.now(), moved: false });
      joyBase.hidden = false; joyBase.style.left = p.x + "px"; joyBase.style.top = p.y + "px"; joyBase.style.opacity = "1";
      canvas.setPointerCapture(e.pointerId); return;
    }
    if (look.id === null) {
      Object.assign(look, { id: e.pointerId, lx: p.x, ly: p.y, sx: p.x, sy: p.y, t: performance.now(), moved: false });
      canvas.setPointerCapture(e.pointerId);
    }
  }
  function onMove(e) {
    const p = local(e);
    if (e.pointerId === joy.id) {
      let dx = p.x - joy.ox, dy = p.y - joy.oy; const d = Math.hypot(dx, dy), R = 50;
      if (d > 8) joy.moved = true;
      if (d > R) { dx *= R / d; dy *= R / d; }
      joy.x = dx / R; joy.y = dy / R; knob.style.transform = `translate(${dx}px,${dy}px)`;
    } else if (e.pointerId === look.id) {
      const dx = p.x - look.lx, dy = p.y - look.ly; look.lx = p.x; look.ly = p.y;
      if (Math.hypot(p.x - look.sx, p.y - look.sy) > 8) look.moved = true;
      const k = e.pointerType === "mouse" ? 0.0042 : 0.0065;
      yaw -= dx * k; pitch = Math.max(-0.6, Math.min(0.6, pitch - dy * k * 0.7));
    }
  }
  function onUp(e) {
    const p = local(e);
    if (e.pointerId === joy.id) {
      if (!joy.moved && performance.now() - joy.t < 350) pickAt(p.x, p.y);
      joy.id = null; joy.x = joy.y = 0; restJoy();
    } else if (e.pointerId === look.id) {
      if (!look.moved && performance.now() - look.t < 350) pickAt(p.x, p.y);
      look.id = null;
    }
  }
  function onCancel(e) {
    if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.y = 0; restJoy(); }
    if (e.pointerId === look.id) look.id = null;
  }
  const typing = e => e.target && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
  const MOVE_KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
  function onKeyDown(e) {
    if (paused || typing(e)) return;
    if (MOVE_KEYS.includes(e.code)) { keys.add(e.code); e.preventDefault(); }
    if ((e.code === "Enter" || e.code === "KeyE") && nearItem) onOpen(nearItem);
  }
  const onKeyUp = e => keys.delete(e.code);
  const onBlur = () => keys.clear();
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onCancel);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), spot = new THREE.Vector3();
  function pickAt(x, y) {
    ndc.set((x / W) * 2 - 1, -(y / H) * 2 + 1);
    camera.updateMatrixWorld(); ray.setFromCamera(ndc, camera);
    const wall = ray.intersectObjects([...built.values()].filter(b => b.group.visible).flatMap(b => b.walls), false)[0];
    const reach = wall ? wall.distance : 22;
    const hit = ray.intersectObjects(pickables, false)[0];
    if (hit && hit.distance < reach) { goal = null; onOpen(hit.object.userData.item); return; }
    if (ray.ray.intersectPlane(ground, spot) && spot.distanceTo(camera.position) < Math.min(reach + 0.1, 14)) { goal = spot.clone(); goalStuck = 0; }
  }
  function walkTo(id) {
    const it = items.find(x => x.id === id); if (!it || !it.slot) return;
    const s = it.slot;
    for (const d of [3.4, 3, 2.6, 2.2, 1.7]) {
      if (canStand(plan, s.x + s.n[0] * d, s.z + s.n[1] * d, BODY)) { pos.set(s.x + s.n[0] * d, 0, s.z + s.n[1] * d); break; }
    }
    yaw = s.ry; facing = yaw; pitch = 0; goal = null; vel.set(0, 0, 0);
    manageMedia();
  }
  function kickVideos() { media.forEach(m => { if (m.video && m.video.paused && m.near) m.video.play().catch(() => {}); }); }

  /* ---------- loop ---------- */
  const clock = new THREE.Clock();
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), mv = new THREE.Vector3(), tgt = new THREE.Vector3();
  let raf = 0, videoTick = 0, mediaTick = 0, nearItem = null, lastNear, slow = 0, frames = 0;
  const angLerp = (a, b, t) => a + ((((b - a + PI) % (PI * 2)) + PI * 2) % (PI * 2) - PI) * t;

  // A device that cannot keep up gives up the floor's reflection first, and then some sharpness.
  function watchSpeed(ms) {
    if (document.hidden || paused) { frames = slow = 0; return; }
    if (++frames < 40) return;   // the first frames load textures and say nothing about the device
    slow = ms > 30 ? slow + 1 : Math.max(0, slow - 1);
    if (slow < 45) return;
    slow = 0; frames = 0;
    if (polish.on) polish.setOn(false);
    else if (pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - 0.4); renderer.setPixelRatio(pixelRatio); resize(); }
  }
  function frame() {
    raf = requestAnimationFrame(frame);
    const raw = clock.getDelta(), dt = Math.min(raw, 0.05);
    watchSpeed(raw * 1000);
    let f = 0, s = 0;
    if (!paused) {
      if (keys.has("KeyW") || keys.has("ArrowUp")) f += 1;
      if (keys.has("KeyS") || keys.has("ArrowDown")) f -= 1;
      if (keys.has("KeyD")) s += 1;
      if (keys.has("KeyA")) s -= 1;
      if (keys.has("ArrowLeft")) yaw += 1.7 * dt;
      if (keys.has("ArrowRight")) yaw -= 1.7 * dt;
      f += -joy.y; s += joy.x;
    }
    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    mv.copy(fwd).multiplyScalar(f).addScaledVector(right, s);
    if (mv.length() > 0.05) goal = null;
    else if (goal && !paused) {
      mv.set(goal.x - pos.x, 0, goal.z - pos.z);
      const d = mv.length(); if (d < 0.15 || goalStuck > 0.4) { goal = null; mv.set(0, 0, 0); } else mv.multiplyScalar(Math.min(1, d / 0.7) / d);
    }
    if (mv.length() > 1) mv.normalize();
    vel.lerp(mv, Math.min(1, dt * 9));   // a person does not start or stop at once
    const mag = vel.length();
    if (mag > 0.02) {
      const ok = step(vel.x * SPEED * dt, vel.z * SPEED * dt);
      goalStuck = ok ? 0 : goalStuck + dt;
      facing = angLerp(facing, Math.atan2(-vel.x, -vel.z), Math.min(1, dt * 10));
    } else if (firstPerson) facing = yaw;
    moveAmt = mag > 0.02 ? mag : 0;
    walkPhase += dt * 8 * moveAmt;
    const sw = Math.sin(walkPhase) * 0.6 * moveAmt * (reduceMotion ? 0.4 : 1);
    legL.rotation.x = sw; legR.rotation.x = -sw; armL.rotation.x = -sw * 0.8; armR.rotation.x = sw * 0.8;
    avatar.position.set(pos.x, Math.abs(Math.sin(walkPhase)) * 0.04 * moveAmt, pos.z);
    avatar.rotation.y = facing; avatar.visible = !firstPerson;
    shadow.position.set(pos.x, 0.012, pos.z); shadow.visible = !firstPerson;

    if (firstPerson) {
      const bob = reduceMotion ? 0 : Math.sin(walkPhase * 2) * 0.014 * moveAmt;
      camera.position.set(pos.x, EYE + bob, pos.z);
      tgt.set(pos.x + fwd.x, EYE + bob + Math.tan(pitch), pos.z + fwd.z);
    } else {
      const elev = Math.max(0.06, Math.min(0.95, 0.2 - pitch * 0.8)), want = W < H ? 4 : 3.2;
      let dist = 0.5;   // the camera backs away only as far as the walls allow
      while (dist < want && canStand(plan, pos.x - fwd.x * (dist + 0.1) * Math.cos(elev), pos.z - fwd.z * (dist + 0.1) * Math.cos(elev), 0.25, false)) dist += 0.1;
      camera.position.set(pos.x - fwd.x * dist * Math.cos(elev), 1.5 + dist * Math.sin(elev), pos.z - fwd.z * dist * Math.cos(elev));
      const inRoom = plan.rooms.some(r => Math.abs(camera.position.x - r.x) < ROOM / 2 && Math.abs(camera.position.z - r.z) < ROOM / 2);
      camera.position.y = Math.min(inRoom ? WALL_H - 0.35 : DOOR_H - 0.25, camera.position.y);
      tgt.set(pos.x + fwd.x * 3, 1.65, pos.z + fwd.z * 3);
    }
    camera.lookAt(tgt);

    const here = roomAt(plan, pos.x, pos.z);
    let best = null, bd = 5.2;
    for (const it of items) {
      if (!it.world || it.slot.room !== here) continue;
      const dx = it.world.x - pos.x, dz = it.world.z - pos.z, d = Math.hypot(dx, dz);
      if (d < bd && (dx * fwd.x + dz * fwd.z) / d > 0.75) { bd = d; best = it; }
    }
    nearItem = best;
    if (best !== lastNear) { lastNear = best; onNear(best); }

    mediaTick += dt;
    if (mediaTick > 0.25) { mediaTick = 0; manageMedia(); }

    videoTick += dt;
    if (videoTick > 0.5) {
      videoTick = 0;
      items.forEach(it => {
        const m = media.get(it.id); if (!m || !m.video || !it.world) return;
        m.near = !paused && Math.hypot(it.world.x - pos.x, it.world.z - pos.z) < 15;
        if (m.near && m.video.paused) m.video.play().catch(() => {});
        else if (!m.near && !m.video.paused) m.video.pause();
      });
    }
    showRooms();
    if (polish.on) polish.render(scene, camera, [...built.values()].map(b => b.floor));
    renderer.render(scene, camera);
  }

  buildSign();
  ro.observe(host); resize();
  frame();

  return {
    setExhibits,
    walkTo,
    toEntrance() { pos.set(0, 0, START_Z); yaw = pitch = facing = 0; goal = null; vel.set(0, 0, 0); },
    setFirstPerson(v) { firstPerson = !!v; },
    setPaused(v) { paused = !!v; if (paused) { keys.clear(); goal = null; joy.id = null; joy.x = joy.y = 0; look.id = null; restJoy(); } },
    setSign(title, dedication) { signText = { title: title || "המוזיאון שלנו", dedication: dedication || "" }; buildSign(); },
    dispose() {
      disposed = true; cancelAnimationFrame(raf); ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp); canvas.removeEventListener("pointercancel", onCancel);
      canvas.removeEventListener("webglcontextlost", onContextLost); canvas.removeEventListener("webglcontextrestored", onContextRestored);
      window.removeEventListener("keydown", onKeyDown); window.removeEventListener("keyup", onKeyUp); window.removeEventListener("blur", onBlur);
      [...media.keys()].forEach(dropMedia);
      clearRooms(); disposeTree(scene); shared.forEach(t => t.dispose()); keepMats.forEach(m => m.dispose());
      Object.values(mats).forEach(m => m.isMaterial && m.dispose());
      polish.dispose(); envTarget?.dispose();
      renderer.dispose(); joyBase.remove();
    },
  };
}
