// museumEngine.js — the 3D hall, the avatar and the controls.
// Framework-free; the React page (Museum.jsx) drives it.
// Built for three@0.160.0.
import * as THREE from "three";
import { buildAvatar } from "@/components/museum/museumAvatar";

const HALF_W = 4.2, WALL_H = 4.4, SPACING = 4.6, ART_Y = 1.75, MAXW = 2.3, MAXH = 1.6;
const SPEED = 3.0, EYE = 1.62, PI = Math.PI;
const LOAD_R = 16, KEEP_R = 26, MAX_LOADS = 3, MAX_RESIDENT = 20;   // what stands around the visitor is fetched, kept, and budgeted
const TEX_MAX = 1024;   // a photo is never held bigger than this: a wall cannot show more, and the graphics memory stays small

// The look was tuned with hex values read as linear light; keep that look on modern three.
const lin = hex => new THREE.Color().setRGB(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, THREE.LinearSRGBColorSpace);

/** A generated abstract painting, used while the museum is still empty. */
export function samplePainting(seed) {
  const pal = [["#e9dcc4", "#b8452f", "#203a4b", "#d9a441", "#1c1b19"], ["#1f2f3a", "#e7d3ae", "#c0623f", "#6f8f7c", "#f2efe6"], ["#efe4cf", "#2c4b6b", "#c9a465", "#8e3b2e", "#151515"]][seed % 3];
  const ar = [1.33, 0.8, 1.0, 1.5, 0.75, 1.2][seed % 6];
  const W = 640, H = Math.round(640 / ar);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  let s = seed * 9301 + 49297; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  g.fillStyle = pal[0]; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 7; i++) {
    g.fillStyle = pal[1 + Math.floor(rnd() * 4)]; g.globalAlpha = 0.85;
    const t = rnd();
    if (t < 0.4) { g.beginPath(); g.arc(rnd() * W, rnd() * H, 40 + rnd() * W * 0.28, 0, PI * 2); g.fill(); }
    else if (t < 0.75) g.fillRect(rnd() * W * 0.8, rnd() * H * 0.8, 40 + rnd() * W * 0.5, 14 + rnd() * H * 0.35);
    else { g.beginPath(); g.moveTo(rnd() * W, rnd() * H); g.lineTo(rnd() * W, rnd() * H); g.lineTo(rnd() * W, rnd() * H); g.closePath(); g.fill(); }
  }
  g.globalAlpha = 1;
  return c;
}

/**
 * createMuseum(canvas, opts) — canvas must sit inside a positioned element that it fills.
 * opts: { onOpen(item), onNear(item|null), title, dedication }
 * items passed to setExhibits: { id, url?, canvas?, kind: "image"|"video"|"sample", title, sub }
 */
export function createMuseum(canvas, opts = {}) {
  const onOpen = opts.onOpen || (() => {});
  const onNear = opts.onNear || (() => {});
  const onError = opts.onError || (() => {});
  const host = canvas.parentElement;
  const coarse = matchMedia("(pointer:coarse)").matches;
  const reduceMotion = matchMedia("(prefers-reduced-motion:reduce)").matches;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); // throws without WebGL; caller handles it
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.6 : 2));   // a phone pays for every extra pixel
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());   // more than this costs without showing
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x121412);
  scene.fog = new THREE.Fog(0x121412, 14, 38);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 80);
  scene.add(new THREE.HemisphereLight(lin(0xfff0d8), lin(0x2a2219), 1.05 * PI));
  scene.add(new THREE.AmbientLight(0xffffff, 0.18 * PI));

  let W = 1, H = 1;
  function resize() {
    W = host.clientWidth || window.innerWidth; H = host.clientHeight || window.innerHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.fov = W < H ? 80 : 62; camera.updateProjectionMatrix();
    if (joy.id === null) restJoy();
  }
  const ro = new ResizeObserver(resize);

  /* ---------- textures ---------- */
  function canvasTex(w, h, draw, repeat) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  const floorTex = canvasTex(512, 512, (g, w, h) => {
    const rows = 8, pw = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = (r % 2) * -128;
      while (x < w) {
        const len = 180 + Math.random() * 140;
        g.fillStyle = `hsl(28,${34 + Math.random() * 8}%,${30 + Math.random() * 10}%)`;
        g.fillRect(x, r * pw, len, pw);
        g.globalAlpha = 0.08; g.fillStyle = "#000";
        for (let i = 0; i < 6; i++) g.fillRect(x, r * pw + Math.random() * pw, len, 1);
        g.globalAlpha = 1;
        g.fillStyle = "rgba(0,0,0,.45)"; g.fillRect(x, r * pw, 2, pw);
        x += len;
      }
      g.fillStyle = "rgba(0,0,0,.5)"; g.fillRect(0, r * pw, w, 2);
    }
  }, true);
  const wallTex = canvasTex(4, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, "#9aa39d"); gr.addColorStop(1, "#ffffff");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  const rugTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = "#6a3027"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#c9a465"; g.fillRect(8, 0, 3, h); g.fillRect(w - 11, 0, 3, h);
    g.fillStyle = "#4a1f19"; g.fillRect(16, 0, 2, h); g.fillRect(w - 18, 0, 2, h);
  }, true);
  const poolTex = canvasTex(256, 256, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h * 0.42, 0, w / 2, h * 0.5, w * 0.5);
    gr.addColorStop(0, "rgba(255,226,170,.55)"); gr.addColorStop(0.55, "rgba(255,214,150,.16)"); gr.addColorStop(1, "rgba(255,214,150,0)");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  const shadowTex = canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, "rgba(0,0,0,.55)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  const shared = [floorTex, wallTex, rugTex, poolTex, shadowTex];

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
      const t = fitText(g, item.title || "", w - 52, 40, 26, 700, DISPLAY, 2);
      let y = t.lines.length === 1 ? 62 : 50;
      t.lines.forEach(l => { g.fillText(l, w - 26, y); y += t.size * 1.12; });
      g.fillStyle = "#4a4238";
      const s = fitText(g, item.sub || "", w - 52, 26, 18, 400, UI, 1);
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

  /* ---------- hall ---------- */
  const hall = new THREE.Group(); scene.add(hall);
  let bounds = { zMin: -20, zMax: 6 }, perSide = 0;
  function disposeTree(obj, keep) {
    obj.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
        if (m.map && !shared.includes(m.map) && !(keep && keep.has(m.map))) m.map.dispose();
        m.dispose();
      });
    });
  }
  const slotZ = k => -2.6 - k * SPACING;
  let signMesh = null, signText = { title: opts.title || "המוזיאון שלנו", dedication: opts.dedication || "" };
  function buildSign() {
    if (signMesh) { disposeTree(signMesh); hall.remove(signMesh); }
    const tex = canvasTex(1024, 420, (g, w, _h) => {
      g.direction = "rtl"; g.textAlign = "center"; g.fillStyle = "#d4b277";
      // A long museum name is set on two lines instead of being cut off with an ellipsis.
      const t = fitText(g, signText.title, w - 80, 132, 58, 700, DISPLAY, 2);
      const two = t.lines.length > 1;
      let y = two ? 100 : 170;
      t.lines.forEach(l => { g.fillText(l, w / 2, y); y += t.size * 1.14; });
      const ruleY = two ? 258 : 222;
      g.fillRect(w / 2 - 150, ruleY, 300, 3);
      if (signText.dedication) {
        g.fillStyle = "#e9dfcf";
        const d = fitText(g, signText.dedication, w - 120, 48, 30, 600, UI, 1);
        g.fillText(d.lines[0], w / 2, ruleY + 74);
      }
    });
    signMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.8), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    signMesh.position.set(0, 2.35, bounds.zMin + 0.02); hall.add(signMesh);
  }
  function buildHall(n) {
    const per = Math.max(4, Math.ceil(n / 2));
    if (per === perSide) return;
    perSide = per;
    disposeTree(hall); hall.clear(); signMesh = null;
    const zMax = 6, zMin = slotZ(per - 1) - 3.6, len = zMax - zMin, mid = (zMax + zMin) / 2;
    bounds = { zMin, zMax };
    const lam = (color, map) => new THREE.MeshLambertMaterial({ color: lin(color), map: map || null });
    const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); hall.add(m); return m; };

    const ft = floorTex.clone(); ft.needsUpdate = true; ft.repeat.set(HALF_W * 2 / 3, len / 3);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, len), lam(0xffffff, ft));
    floor.rotation.x = -PI / 2; floor.position.set(0, 0, mid); hall.add(floor);
    const rt = rugTex.clone(); rt.needsUpdate = true; rt.repeat.set(1, (len - 3) / 1.2);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.1, len - 3), lam(0xffffff, rt));
    rug.rotation.x = -PI / 2; rug.position.set(0, 0.006, mid - 0.5); hall.add(rug);

    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, len), lam(0x0e0f0e));
    ceil.rotation.x = PI / 2; ceil.position.set(0, WALL_H, mid); hall.add(ceil);
    const strip = new THREE.MeshBasicMaterial({ color: 0xfff1d6 });
    box(0.14, 0.04, len - 1, strip, -1.7, WALL_H - 0.03, mid);
    box(0.14, 0.04, len - 1, strip, 1.7, WALL_H - 0.03, mid);

    const wallMat = lam(0x2d3c34, wallTex), wainMat = lam(0x223029), brassMat = lam(0xb38d52), baseMat = lam(0x161a17);
    [-1, 1].forEach(s => {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(len, WALL_H), wallMat);
      w.rotation.y = -s * PI / 2; w.position.set(s * HALF_W, WALL_H / 2, mid); hall.add(w);
      box(0.03, 0.95, len, wainMat, s * (HALF_W - 0.015), 0.475, mid);
      box(0.05, 0.05, len, brassMat, s * (HALF_W - 0.03), 0.97, mid);
      box(0.04, 0.04, len, brassMat, s * (HALF_W - 0.02), 3.3, mid);
      box(0.05, 0.12, len, baseMat, s * (HALF_W - 0.025), 0.06, mid);
    });
    const end = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, WALL_H), wallMat);
    end.position.set(0, WALL_H / 2, zMin); hall.add(end);
    const ent = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, WALL_H), wallMat);
    ent.rotation.y = PI; ent.position.set(0, WALL_H / 2, zMax); hall.add(ent);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.7), new THREE.MeshBasicMaterial({ color: 0x0b0c0b }));
    door.rotation.y = PI; door.position.set(0, 1.35, zMax - 0.01); hall.add(door);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(6, 4), new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.set(0, 2.4, zMin + 0.01); hall.add(glow);
    buildSign();
  }

  /* ---------- avatar ---------- */
  let { avatar, shadow, legL, legR, armL, armR } = buildAvatar({ lin, shadowTex });   // rebuilt if the graphics context is lost
  scene.add(avatar, shadow);

  /* ---------- exhibits ---------- */
  const exGroup = new THREE.Group(); scene.add(exGroup);
  const media = new Map();   // id -> { url, tex, aspect, video, failed }
  let items = [], pickables = [], disposed = false;

  function slot(i) {
    const left = i % 2 === 0, k = Math.floor(i / 2);
    return { x: left ? -HALF_W + 0.005 : HALF_W - 0.005, z: slotZ(k), ry: left ? PI / 2 : -PI / 2 };
  }
  function buildFrame(it, i) {
    if (it.group) { disposeTree(it.group, mediaTextures()); exGroup.remove(it.group); }
    const m = media.get(it.id) || {};
    const g = new THREE.Group();
    const a = m.aspect || 4 / 3;
    let w = MAXW, h = MAXW / a;
    if (h > MAXH) { h = MAXH; w = MAXH * a; }
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(w + 2.2, h + 2.2), new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    pool.position.set(0, 0.35, 0.004); g.add(pool);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.42, h + 0.42, 0.07), new THREE.MeshLambertMaterial({ color: lin(0x1b1916) }));
    frame.position.z = 0.035; g.add(frame);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.34, h + 0.34, 0.075), new THREE.MeshLambertMaterial({ color: lin(0xb38d52) }));
    lip.position.z = 0.04; g.add(lip);
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.28, h + 0.28), new THREE.MeshBasicMaterial({ color: lin(0xf3ede2) }));
    mat.position.z = 0.079; g.add(mat);
    const art = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: m.tex ? 0xffffff : 0x3a3a36, map: m.tex || null }));
    art.position.z = 0.081; g.add(art);
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.22), new THREE.MeshBasicMaterial({ map: plaqueTex(it) }));
    plaque.position.set(w / 2 + 0.55, -0.3, 0.01); g.add(plaque);
    [art, mat, frame, lip, plaque].forEach(o => { o.userData.item = it; });
    const s = slot(i);
    g.position.set(s.x, ART_Y, s.z); g.rotation.y = s.ry;
    exGroup.add(g);
    it.group = g; it.index = i;
    it.world = new THREE.Vector3(s.x + (s.x < 0 ? 1 : -1) * 0.1, 0, s.z);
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
  // left far behind — or past the memory budget — is released again, so a hall with dozens of
  // full-resolution photos still walks smoothly.
  function manageMedia() {
    if (disposed) return;
    const live = [], queued = [];
    for (const it of items) {
      if (!it.world) continue;
      const d = Math.hypot(it.world.x - pos.x, it.world.z - pos.z);
      if (media.has(it.id)) { if (it.kind !== "sample") live.push({ it, d }); }
      else if (it.kind === "sample" || d < LOAD_R) queued.push({ it, d });
    }
    live.sort((a, b) => a.d - b.d);   // nearest first: the exhibits right by the visitor are the ones that stay
    let dropped = false;
    live.forEach((l, i) => {
      if (l.d > KEEP_R || live.length - i > MAX_RESIDENT) { dropMedia(l.it.id); buildFrame(l.it, l.it.index); dropped = true; }
    });
    if (dropped) refreshPickables();
    if (inflight >= MAX_LOADS) return;
    queued.sort((a, b) => a.d - b.d);
    for (const q of queued) {
      if (inflight >= MAX_LOADS) break;
      loadMedia(q.it);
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
    // An exhibit that did not change keeps the frame it already hangs in: a new photo, or a new
    // caption, only rebuilds what actually changed instead of every wall in the hall.
    next.forEach((n, i) => {
      const b = before[i];
      if (b && b.id === n.id && b.url === n.url && b.kind === n.kind && b.title === n.title && b.sub === n.sub) {
        n.group = b.group; n.index = i; n.world = b.world;
      } else if (b?.group) { disposeTree(b.group, keepTex); exGroup.remove(b.group); }
    });
    before.slice(next.length).forEach(b => { if (b.group) { disposeTree(b.group, keepTex); exGroup.remove(b.group); } });
    const ids = new Set(next.map(x => x.id));
    [...media.keys()].forEach(id => { if (!ids.has(id)) dropMedia(id); });
    items = next;
    buildHall(items.length);
    items.forEach((it, i) => { if (!it.group) buildFrame(it, i); });
    refreshPickables(); clampPos(); lastNear = undefined;
    manageMedia();
  }

  // If the browser drops the graphics memory out from under the canvas, the page is told, and once
  // the context is back the hall, the frames and the visitor are built again from scratch.
  function onContextLost(e) { e.preventDefault(); onError("נגמר הזיכרון הגרפי של הדפדפן. בונים את האולם מחדש…"); }
  function onContextRestored() { resetScene(); }
  function resetScene() {
    if (disposed) return;
    [...media.keys()].forEach(dropMedia);
    shared.forEach(t => { t.needsUpdate = true; });
    disposeTree(avatar); disposeTree(shadow);
    scene.remove(avatar, shadow);
    ({ avatar, shadow, legL, legR, armL, armR } = buildAvatar({ lin, shadowTex }));
    scene.add(avatar, shadow);
    perSide = -1;   // forces the hall — and with it every frame — to be built again
    buildHall(items.length);
    items.forEach((it, i) => buildFrame(it, i));
    refreshPickables();
    manageMedia();
  }
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);

  /* ---------- controls ---------- */
  const pos = new THREE.Vector3(0, 0, 1.0);
  let yaw = 0, pitch = 0, facing = 0, firstPerson = false, walkPhase = 0, moveAmt = 0, paused = false;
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
  function clampPos() {
    pos.x = Math.max(-HALF_W + 0.5, Math.min(HALF_W - 0.5, pos.x));
    pos.z = Math.max(bounds.zMin + 0.5, Math.min(bounds.zMax - 0.5, pos.z));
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

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pickAt(x, y) {
    ndc.set((x / W) * 2 - 1, -(y / H) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(pickables, false)[0];
    if (hit && hit.distance < 22) onOpen(hit.object.userData.item);
  }
  function walkTo(id) {
    const it = items.find(x => x.id === id); if (!it || !it.world) return;
    const left = it.world.x < 0;
    pos.set(left ? -HALF_W + 2.6 : HALF_W - 2.6, 0, it.world.z);
    yaw = left ? PI / 2 : -PI / 2; facing = yaw; pitch = 0; clampPos();
  }
  function kickVideos() { media.forEach(m => { if (m.video && m.video.paused && m.near) m.video.play().catch(() => {}); }); }

  /* ---------- loop ---------- */
  const clock = new THREE.Clock();
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), mv = new THREE.Vector3(), tgt = new THREE.Vector3();
  let raf = 0, videoTick = 0, mediaTick = 0, nearItem = null, lastNear;
  const angLerp = (a, b, t) => a + ((((b - a + PI) % (PI * 2)) + PI * 2) % (PI * 2) - PI) * t;
  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    let f = 0, s = 0;
    if (!paused) {
      if (keys.has("KeyW") || keys.has("ArrowUp")) f += 1;
      if (keys.has("KeyS") || keys.has("ArrowDown")) f -= 1;
      if (keys.has("KeyD")) s += 1;
      if (keys.has("KeyA")) s -= 1;
      if (keys.has("ArrowLeft")) yaw += 1.9 * dt;
      if (keys.has("ArrowRight")) yaw -= 1.9 * dt;
      f += -joy.y; s += joy.x;
    }
    mv.copy(fwd).multiplyScalar(f).addScaledVector(right, s);
    const mag = Math.min(1, mv.length());
    if (mag > 0.05) {
      mv.normalize(); pos.addScaledVector(mv, SPEED * mag * dt); clampPos();
      facing = angLerp(facing, Math.atan2(-mv.x, -mv.z), Math.min(1, dt * 10));
    } else if (firstPerson) facing = yaw;
    moveAmt += ((mag > 0.05 ? mag : 0) - moveAmt) * Math.min(1, dt * 8);
    walkPhase += dt * 9 * moveAmt;
    const sw = Math.sin(walkPhase) * 0.6 * moveAmt * (reduceMotion ? 0.4 : 1);
    legL.rotation.x = sw; legR.rotation.x = -sw; armL.rotation.x = -sw * 0.8; armR.rotation.x = sw * 0.8;
    avatar.position.set(pos.x, Math.abs(Math.sin(walkPhase)) * 0.04 * moveAmt, pos.z);
    avatar.rotation.y = facing; avatar.visible = !firstPerson;
    shadow.position.set(pos.x, 0.012, pos.z);

    if (firstPerson) {
      camera.position.set(pos.x, EYE, pos.z);
      tgt.set(pos.x + fwd.x, EYE + Math.tan(pitch), pos.z + fwd.z);
    } else {
      const elev = Math.max(0.06, Math.min(0.95, 0.22 - pitch * 0.8)), dist = W < H ? 4.6 : 3.4;
      camera.position.set(pos.x - fwd.x * dist * Math.cos(elev), 1.45 + dist * Math.sin(elev), pos.z - fwd.z * dist * Math.cos(elev));
      camera.position.x = Math.max(-HALF_W + 0.25, Math.min(HALF_W - 0.25, camera.position.x));
      camera.position.z = Math.max(bounds.zMin + 0.25, Math.min(bounds.zMax - 0.25, camera.position.z));
      camera.position.y = Math.min(WALL_H - 0.2, camera.position.y);
      tgt.set(pos.x + fwd.x * 3, 1.75, pos.z + fwd.z * 3);
    }
    camera.lookAt(tgt);

    let best = null, bd = 5.2;
    for (const it of items) {
      if (!it.world) continue;
      const dx = it.world.x - pos.x, dz = it.world.z - pos.z, d = Math.hypot(dx, dz);
      if (d < bd && (dx * fwd.x + dz * fwd.z) / d > 0.25) { bd = d; best = it; }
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
    renderer.render(scene, camera);
  }

  buildHall(0);
  ro.observe(host); resize();
  frame();

  return {
    setExhibits,
    walkTo,
    setFirstPerson(v) { firstPerson = !!v; },
    setPaused(v) { paused = !!v; if (paused) { keys.clear(); joy.id = null; joy.x = joy.y = 0; look.id = null; restJoy(); } },
    setSign(title, dedication) { signText = { title: title || "המוזיאון שלנו", dedication: dedication || "" }; buildSign(); },
    dispose() {
      disposed = true; cancelAnimationFrame(raf); ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp); canvas.removeEventListener("pointercancel", onCancel);
      canvas.removeEventListener("webglcontextlost", onContextLost); canvas.removeEventListener("webglcontextrestored", onContextRestored);
      window.removeEventListener("keydown", onKeyDown); window.removeEventListener("keyup", onKeyUp); window.removeEventListener("blur", onBlur);
      [...media.keys()].forEach(dropMedia);
      disposeTree(scene); shared.forEach(t => t.dispose());
      renderer.dispose(); joyBase.remove();
    },
  };
}