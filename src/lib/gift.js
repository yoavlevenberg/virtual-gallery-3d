// gift.js — the gift file: one HTML file that holds the whole museum, its photos and its app.
// It opens by itself in a browser, with no server. The same file can also be opened from inside the
// site (parseGift), for phones that only show a preview of HTML files.
const TAG = '<script type="application/json" id="mz-gift">', END = "</script>";
const VERSION = 1, PHOTO_MAX = 1800;

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const asDataUrl = blob => new Promise((resolve, reject) => {
  const fr = new FileReader();
  fr.onload = () => resolve(String(fr.result)); fr.onerror = () => reject(fr.error || new Error("read"));
  fr.readAsDataURL(blob);
});

// Photos travel a little smaller than they are kept, so the file stays easy to send.
async function pack(row) {
  const blob = await (await fetch(row.file_url)).blob();
  if (row.kind === "video" || /svg|gif/.test(blob.type) || blob.size < 250e3) return asDataUrl(blob);
  try {
    const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
    const sc = Math.min(1, PHOTO_MAX / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    const small = await new Promise(r => c.toBlob(r, "image/jpeg", 0.84));
    return asDataUrl(small && small.size < blob.size ? small : blob);
  } catch { return asDataUrl(blob); }
}

async function text(url) {
  const r = await fetch(url); if (!r.ok) throw new Error("app"); return r.text();
}

/** Builds the file. `settings`: title, dedication and, when the door is locked, question, hint, answer_hash. */
export async function buildGift(settings, rows, onProgress = () => {}) {
  if (import.meta.env.DEV) throw new Error("בשרת הפיתוח אין קובץ אחד לארוז. מריצים build ואז preview.");
  const js = await text(document.querySelector('script[type="module"][src]').src);
  const css = (await Promise.all([...document.querySelectorAll('link[rel="stylesheet"]')].map(l => text(l.href)))).join("\n");
  const exhibits = [];
  for (const [i, r] of rows.entries()) {
    onProgress(i + 1, rows.length);
    exhibits.push({ kind: r.kind === "video" ? "video" : "image", caption: r.caption || "", created_date: r.created_date || "", file_url: await pack(r) });
  }
  const parts = [
    `<!doctype html>\n<html lang="he" dir="rtl">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1.0">\n<title>${esc(settings.title)}</title>\n<style>${css.replace(/<\/style/gi, "<\\/style")}</style>\n</head>\n<body>\n<div id="root"></div>\n`,
    // In JSON, "<" can only be inside a text, so this keeps a caption from ending the script early.
    TAG, JSON.stringify({ version: VERSION, settings }).slice(0, -1).replace(/</g, "\\u003c"), ',"exhibits":[',
    ...exhibits.map((e, i) => (i ? "," : "") + JSON.stringify(e).replace(/</g, "\\u003c")), "]}", END,
    `\n<script type="module">`, js.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--"), END, "\n</body>\n</html>\n",
  ];
  return new File(parts, fileName(settings.title), { type: "text/html" });
}
const fileName = title => (String(title).replace(/[\\/:*?"<>|\n\r\t]+/g, " ").trim().slice(0, 60) || "מוזיאון") + ".html";

// A gift may come from anyone, so only plain texts and embedded pictures and videos are taken from it.
const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
function toBlobUrl(dataUrl) {
  const comma = dataUrl.indexOf(","), head = dataUrl.slice(5, comma), body = dataUrl.slice(comma + 1), type = head.split(";")[0];
  const raw = /;base64$/i.test(head) ? atob(body) : unescape(body);
  const bytes = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type }));
}
function read(json) {
  const g = JSON.parse(json), s = g.settings || {};
  if (g.version !== VERSION || !Array.isArray(g.exhibits)) throw new Error("gift");
  return {
    settings: { title: str(s.title, 80), dedication: str(s.dedication, 60), question: str(s.question, 120), hint: str(s.hint, 80), answer_hash: /^[0-9a-f]{64}$/.test(s.answer_hash) ? s.answer_hash : "" },
    rows: g.exhibits.filter(e => /^data:(image|video)\//i.test(e?.file_url || "")).map((e, i) => ({
      id: "gift-" + (i + 1), kind: e.kind === "video" ? "video" : "image", caption: str(e.caption, 60), created_date: str(e.created_date, 40), file_url: toBlobUrl(e.file_url),
    })),
  };
}

/** The museum packed into this very page, or null on the ordinary site. */
export function embeddedGift() {
  const el = document.getElementById("mz-gift");
  if (!el) return null;
  try { return read(el.textContent); } catch { return null; }
}
/** Reads a gift file someone picked. Throws when it is not one. */
export async function parseGift(file) {
  const all = await file.text(), a = all.indexOf(TAG);
  if (a < 0) throw new Error("gift");
  return read(all.slice(a + TAG.length, all.indexOf(END, a)));
}
