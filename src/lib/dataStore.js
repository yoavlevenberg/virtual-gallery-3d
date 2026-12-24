// dataStore.js — the whole data layer of the demo. No server.
// Same shape as the entity calls the page used originally (list / filter / get / create /
// update / delete on "Exhibit" and "MuseumSettings"), so a real backend (for example Supabase)
// can replace this one file later without touching the page.
//
// Storage: seed data from src/data/seed.js, plus the visitor's changes in localStorage.
// Visitor uploads of images are kept as data URLs, up to a size cap. Videos and anything that
// does not fit are kept in memory for this tab only (object URLs).
import { seedExhibits, seedSettings, DEFAULT_QUESTION, DEFAULT_HINT, DEFAULT_ANSWER_HASH } from "@/data/seed";

const KEY = "vg3d-demo-v1";
export const MAX_STORED_BYTES = 3 * 1024 * 1024;   // total for visitor images kept across reloads
export const MAX_VIDEO_BYTES = 30 * 1024 * 1024;   // demo videos live in memory only

const memory = { created: [], patches: {}, deleted: [], settings: null };

function load() {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return;
    const s = JSON.parse(raw);
    memory.created = Array.isArray(s.created) ? s.created : [];
    memory.patches = s.patches && typeof s.patches === "object" ? s.patches : {};
    memory.deleted = Array.isArray(s.deleted) ? s.deleted : [];
    memory.settings = s.settings || null;
  } catch { /* corrupt or unavailable storage: start from the seed */ }
}
load();

export const QUOTA_MESSAGE = "לא נשמר: נגמר המקום בדפדפן";
function snapshot() { return JSON.stringify({ created: memory.created, patches: memory.patches, deleted: memory.deleted, settings: memory.settings }); }
function restore(snap) { const s = JSON.parse(snap); memory.created = s.created; memory.patches = s.patches; memory.deleted = s.deleted; memory.settings = s.settings; }
/** Run a change; if it cannot be written to localStorage, undo it and throw a clear error. */
function commit(change) {
  const snap = snapshot();
  change();
  if (!persist()) {
    restore(snap);
    const err = new Error(QUOTA_MESSAGE); err.quota = true; throw err;
  }
}

function persist() {
  // object URLs die with the tab, so they are not written down
  const created = memory.created.filter(x => !String(x.file_url).startsWith("blob:"));
  const body = JSON.stringify({ created, patches: memory.patches, deleted: memory.deleted, settings: memory.settings });
  try { window.localStorage.setItem(KEY, body); return true; } catch { return false; }
}

const newId = () => "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function sortRows(rows, sort) {
  if (!sort) return rows;
  const desc = sort.startsWith("-"), f = desc ? sort.slice(1) : sort;
  return [...rows].sort((a, b) => {
    const x = a[f] ?? "", y = b[f] ?? "";
    return (x < y ? -1 : x > y ? 1 : 0) * (desc ? -1 : 1);
  });
}
const matches = (row, q) => Object.entries(q || {}).every(([k, v]) => row[k] === v);

function exhibits() {
  const base = seedExhibits().filter(x => !memory.deleted.includes(x.id)).map(x => ({ ...x, ...(memory.patches[x.id] || {}) }));
  const mine = memory.created.map(x => ({ ...x, ...(memory.patches[x.id] || {}) }));
  return [...base, ...mine];
}

const delay = v => Promise.resolve(v);

export const Exhibit = {
  async list(sort, limit) {
    const rows = sortRows(exhibits(), sort);
    return delay(limit ? rows.slice(0, limit) : rows);
  },
  async filter(query, sort, limit) {
    const rows = sortRows(exhibits().filter(r => matches(r, query)), sort);
    return delay(limit ? rows.slice(0, limit) : rows);
  },
  async get(id) { return delay(exhibits().find(r => r.id === id) || null); },
  async create(data) {
    const row = { id: newId(), created_date: new Date().toISOString(), caption: "", ...data };
    commit(() => { memory.created.push(row); });
    return delay(row);
  },
  async update(id, data) {
    const row = exhibits().find(r => r.id === id);
    if (!row) throw new Error("לא נמצא מוצג");
    commit(() => {
      if (memory.created.some(x => x.id === id)) memory.created = memory.created.map(x => (x.id === id ? { ...x, ...data } : x));
      else memory.patches[id] = { ...(memory.patches[id] || {}), ...data };
    });
    return delay({ ...row, ...data });
  },
  async delete(id) {
    const gone = memory.created.find(x => x.id === id);
    commit(() => {
      if (gone) memory.created = memory.created.filter(x => x.id !== id);
      else if (!memory.deleted.includes(id)) memory.deleted.push(id);
      delete memory.patches[id];
    });
    if (gone && String(gone.file_url).startsWith("blob:")) URL.revokeObjectURL(gone.file_url);
    return delay({ id });
  },
};

function settingsRow() {
  const row = { ...seedSettings(), ...(memory.settings || {}) };
  // If the visitor changed the answer but kept the default texts, do not claim the answer is still "demo".
  if (row.answer_hash && row.answer_hash !== DEFAULT_ANSWER_HASH) {
    if (row.question === DEFAULT_QUESTION) row.question = "מה התשובה שהוגדרה בדמו הזה?";
    if (row.hint === DEFAULT_HINT) row.hint = "";
  }
  return row;
}

export const MuseumSettings = {
  async list() { return delay([settingsRow()]); },
  async filter(query) { return delay([settingsRow()].filter(r => matches(r, query))); },
  async get(id) { const r = settingsRow(); return delay(r.id === id ? r : null); },
  async create(data) { commit(() => { memory.settings = { ...(memory.settings || {}), ...data }; }); return delay(settingsRow()); },
  async update(_id, data) { commit(() => { memory.settings = { ...(memory.settings || {}), ...data }; }); return delay(settingsRow()); },
  async delete() { commit(() => { memory.settings = null; }); return delay({}); },
};

/** Forget every visitor change and go back to the seed. */
export function resetDemo() {
  memory.created = []; memory.patches = {}; memory.deleted = []; memory.settings = null;
  try { window.localStorage.removeItem(KEY); } catch { /* ignore */ }
}

const readAsDataUrl = file => new Promise((resolve, reject) => {
  const fr = new FileReader();
  fr.onload = () => resolve(String(fr.result));
  fr.onerror = () => reject(fr.error || new Error("read"));
  fr.readAsDataURL(file);
});

function storedBytes() {
  return memory.created.reduce((n, x) => n + (String(x.file_url).startsWith("data:") ? x.file_url.length : 0), 0);
}

/** Local replacement for an upload. Returns { file_url, persistent }. */
export async function saveFileLocally(file) {
  const isVideo = file.type.startsWith("video/");
  if (!isVideo) {
    const url = await readAsDataUrl(file);
    if (storedBytes() + url.length <= MAX_STORED_BYTES) return { file_url: url, persistent: true };
  }
  return { file_url: URL.createObjectURL(file), persistent: false };
}
