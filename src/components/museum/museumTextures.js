// museumTextures.js — every surface texture, drawn in code. Nothing is downloaded.
import * as THREE from "three";

const PI = Math.PI;
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

export function canvasTex(w, h, draw, { repeat, aniso = 4 } = {}) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Oiled oak boards, seamless in both directions. One tile covers 3 x 3 metres. */
export function oakFloor(aniso) {
  return canvasTex(1024, 1024, (g, W, H) => {
    const r = rng(11), rows = 18, ph = H / rows;
    for (let row = 0; row < rows; row++) {
      const y = row * ph; let x = r() * W; const end = x + W;
      while (x < end - 1) {
        let len = 300 + r() * 380; if (end - x - len < 180) len = end - x;
        const hue = 27 + r() * 7, sat = 22 + r() * 9, light = 31 + r() * 9;
        for (const ox of [x, x - W]) {   // drawn twice, so a board that leaves on the right comes back on the left
          const g0 = rng(Math.floor(x * 7 + row * 131));
          g.save(); g.beginPath(); g.rect(ox, y, len, ph); g.clip();
          g.fillStyle = `hsl(${hue},${sat}%,${light}%)`; g.fillRect(ox, y, len, ph);
          for (let i = 0; i < 46; i++) {
            const gy = y + g0() * ph, amp = g0() * 3, dark = g0() < 0.7;
            g.strokeStyle = dark ? `rgba(45,24,10,${0.04 + g0() * 0.13})` : `rgba(255,226,180,${0.03 + g0() * 0.07})`;
            g.lineWidth = 0.5 + g0() * 1.4; const ph0 = g0() * 6;
            g.beginPath();
            for (let k = 0; k <= 8; k++) g.lineTo(ox + (len * k) / 8, gy + Math.sin(ph0 + k * 0.8) * amp);
            g.stroke();
          }
          g.restore();
          g.fillStyle = "rgba(20,10,4,.55)"; g.fillRect(ox, y, 1.4, ph);
        }
        x += len;
      }
      g.fillStyle = "rgba(20,10,4,.5)"; g.fillRect(0, y, W, 1.3);
    }
  }, { repeat: true, aniso });
}

/** A woven wall covering, almost white: the room's colour multiplies it. One tile covers 1.6 m. */
export function wallCloth(aniso) {
  return canvasTex(512, 512, (g, W, H) => {
    const r = rng(5), img = g.createImageData(W, H), d = img.data;
    const warp = Array.from({ length: W }, () => r() * 12), weft = Array.from({ length: H }, () => r() * 12);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = 226 + warp[x] + weft[y] + ((x >> 1) + (y >> 1)) % 2 * 5 + r() * 7 - 8, i = (y * W + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { repeat: true, aniso });
}

/** The dark halo a frame throws on the wall. Meant to be stretched to the frame's size. */
export function frameShadow() {
  return canvasTex(128, 128, (g, W, H) => {
    const img = g.createImageData(W, H), d = img.data, ss = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const e = Math.min(x, W - 1 - x) / 26, f = Math.min(y, H - 1 - y) / 26;
      d[(y * W + x) * 4 + 3] = 190 * ss(e) * ss(f);
    }
    g.putImageData(img, 0, 0);
  });
}

export function contactShadow() {
  return canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, "rgba(0,0,0,.6)"); gr.addColorStop(0.5, "rgba(0,0,0,.25)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

export function lampGlow() {
  return canvasTex(64, 64, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, "rgba(255,238,205,.9)"); gr.addColorStop(0.25, "rgba(255,225,175,.28)"); gr.addColorStop(1, "rgba(255,215,160,0)");
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  });
}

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
