// seed.js — neutral demo content, generated locally. No third-party or personal images.
// Each exhibit is an abstract SVG painting built from a few shapes and a fixed palette.

const PALETTES = [
  ["#1f3b4d", "#e0a458", "#f2e8cf", "#6b9080"],
  ["#2d1e2f", "#e07a5f", "#f4f1de", "#81b29a"],
  ["#0b3954", "#bfd7ea", "#ff6663", "#fff1d0"],
  ["#283d3b", "#c44536", "#edddd4", "#772e25"],
  ["#22223b", "#9a8c98", "#f2e9e4", "#c9ada7"],
  ["#264653", "#2a9d8f", "#e9c46a", "#f4a261"],
  ["#3d405b", "#e07a5f", "#f4f1de", "#81b29a"],
  ["#14213d", "#fca311", "#e5e5e5", "#ffffff"],
];

// Small deterministic generator, so the same exhibit always looks the same.
function rng(seed) {
  let s = seed * 2654435761 >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const SIZES = [[1200, 900], [900, 1200], [1200, 1200], [1200, 800]];

export function placeholderSvg(n) {
  const r = rng(n + 7);
  const [bg, a, b, c] = PALETTES[(n - 1) % PALETTES.length];
  const [w, h] = SIZES[(n - 1) % SIZES.length];
  let shapes = "";
  for (let i = 0; i < 9; i++) {
    const col = [a, b, c][Math.floor(r() * 3)];
    const x = Math.round(r() * w), y = Math.round(r() * h);
    const op = (0.35 + r() * 0.55).toFixed(2);
    const kind = Math.floor(r() * 3);
    if (kind === 0) shapes += `<circle cx="${x}" cy="${y}" r="${Math.round(60 + r() * 220)}" fill="${col}" opacity="${op}"/>`;
    else if (kind === 1) shapes += `<rect x="${x - 120}" y="${y - 90}" width="${Math.round(120 + r() * 360)}" height="${Math.round(90 + r() * 260)}" fill="${col}" opacity="${op}" transform="rotate(${Math.round(r() * 60 - 30)} ${x} ${y})"/>`;
    else shapes += `<path d="M${x} ${y} Q${Math.round(r() * w)} ${Math.round(r() * h)} ${Math.round(r() * w)} ${Math.round(r() * h)}" stroke="${col}" stroke-width="${Math.round(10 + r() * 26)}" fill="none" opacity="${op}" stroke-linecap="round"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${bg}"/>${shapes}</svg>`;
}

export const placeholderUrl = n => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(placeholderSvg(n));

export const SEED_COUNT = 8;

export const seedExhibits = () => Array.from({ length: SEED_COUNT }, (_, i) => ({
  id: "demo-" + (i + 1),
  file_url: placeholderUrl(i + 1),
  kind: "image",
  caption: "יצירה " + (i + 1),
  created_date: new Date(Date.UTC(2024, 0, i + 1, 12)).toISOString(),
  seeded: true,
}));

// Until December 2026 the demo opened with this question, and its answer was "demo".
// Kept only so that visitors who saved settings back then are handled correctly.
export const OLD_QUESTION = "הסיסמה לדמו היא demo. מה הסיסמה?";
export const OLD_HINT = "כתבו: demo";
export const OLD_ANSWER_HASH = "2818d39a1475a9e6e722851d957c298cc4be0c2ecb7e92a2407ad165226a572a";

// The door is open by default. An owner can lock it with a question in the settings.
export const seedSettings = () => ({
  id: "demo-settings",
  title: "מוזיאון הדמו",
  dedication: "תערוכת דמו",
  question: "",
  hint: "",
  answer_hash: "",
  created_date: new Date(Date.UTC(2024, 0, 1)).toISOString(),
});
