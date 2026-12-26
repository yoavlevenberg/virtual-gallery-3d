// Museum.jsx — the page: lock screen, HUD, lightbox, uploads and settings.
// Demo build: data comes from src/lib/dataStore.js (seed + localStorage), no server.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Exhibit, MuseumSettings, saveFileLocally, resetDemo, MAX_VIDEO_BYTES } from "@/lib/dataStore";
import { createMuseum } from "@/components/museum/museumEngine";
import { samplePainting } from "@/components/museum/museumTextures";
import MuseumIntro from "@/components/museum/MuseumIntro";
import GiftPanel from "@/components/museum/GiftPanel";
import { embeddedGift, parseGift } from "@/lib/gift";
import { sha256Hex } from "@/lib/sha256";

const SALT = "museum-lock-v1:";
const UNLOCK_KEY = "mz-unlocked";

/* ---------- helpers ---------- */
const pad = n => String(n).padStart(2, "0");
const fmtDate = d => { try { return new Date(d).toLocaleDateString("he-IL", { day: "2-digit", month: "2-digit", year: "numeric" }).replace(/\//g, "."); } catch { return ""; } };
const store = {
  get(k) { try { return window.localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { window.localStorage.setItem(k, v); } catch { /* private mode */ } },
};
// "01.03.2024", "1/3/2024" and "1 3 2024" all count as the same answer; so do case and spaces.
export function normalizeAnswer(s) {
  return String(s || "").normalize("NFKC").toLowerCase().trim()
    .split(/[\s.\-/\\,'"׳״:]+/).filter(Boolean)
    .map(p => (/^\d+$/.test(p) ? String(parseInt(p, 10)) : p)).join("");
}
export async function hashAnswer(s) {
  const bytes = new TextEncoder().encode(SALT + normalizeAnswer(s));
  if (!globalThis.crypto?.subtle) return sha256Hex(bytes);
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}
let assetsPromise = null;
function ensureAssets() {
  if (assetsPromise) return assetsPromise;
  assetsPromise = (async () => {
    if (!document.getElementById("mz-style")) {
      const st = document.createElement("style"); st.id = "mz-style"; st.textContent = CSS; document.head.appendChild(st);
    }
  })();
  return assetsPromise;
}
async function prepImage(file) {
  if (/gif|svg/.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const sc = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    if (sc === 1 && file.size < 3.5e6) return file;
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.88));
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}

/* ---------- icons ---------- */
const Icon = {
  plus: <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 4v12M4 10h12" /></svg>,
  eye: <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z" /><circle cx="10" cy="10" r="2.6" /></svg>,
  full: <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 7V3h4M17 7V3h-4M3 13v4h4M17 13v4h-4" /></svg>,
  gear: <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 6h7M14.5 6H17M3 14h2.5M10 14h7" /><circle cx="12.2" cy="6" r="2.2" /><circle cx="7.7" cy="14" r="2.2" /></svg>,
  gift: <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 9.5h14V17H3zM2 6h16v3.5H2zM10 6v11M10 6S9 2.5 6.8 2.8 6 6 10 6zM10 6s1-3.500 3.200-3.200S14 6 10 6z" /></svg>,
  key: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="8" cy="12" r="4.2" /><path d="M12.2 12H21M18 12v3.2M15.5 12v2.4" /></svg>,
  pen: <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 16.2h3.2L16 7.4 12.6 4 3.8 12.8v3.4z" /><path d="M11.4 5.2 14.8 8.6" /></svg>,
};

async function confirmReset() {
  if (!window.confirm("לאפס את הדמו ולמחוק את כל השינויים שנעשו כאן?")) return;
  await resetDemo(); window.location.reload();
}

/* ---------- opening a gift file ---------- */
function OpenGift({ onOpen, onFail, className }) {
  const ref = useRef(null);
  async function pick(e) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    try { onOpen(await parseGift(f)); } catch { onFail("זה לא קובץ מתנה של המוזיאון, או שהוא לא הגיע שלם."); }
  }
  return (
    <>
      <button type="button" className={className || "mz-btn mz-ghost"} onClick={() => ref.current?.click()}>פתיחת קובץ מתנה</button>
      <input ref={ref} type="file" accept=".html,.htm,text/html" hidden onChange={pick} />
    </>
  );
}

/* ---------- lock screen ---------- */
function LockScreen({ settings, onUnlock, isGift, onGift }) {
  const [val, setVal] = useState("");
  const [tries, setTries] = useState(0);
  const [err, setErr] = useState("");
  const [checking, setChecking] = useState(false);
  const [shake, setShake] = useState(0);
  async function submit(e) {
    e.preventDefault();
    if (!val.trim() || checking) return;
    setChecking(true); setErr("");
    try {
      const h = await hashAnswer(val);
      if (h === settings.answer_hash) { store.set(UNLOCK_KEY, h); onUnlock(); return; }
      setTries(t => t + 1); setErr("לא בדיוק. נסו שוב."); setShake(s => s + 1);
    } catch {
      setErr("הדפדפן הזה לא מצליח לבדוק את התשובה. נסו לפתוח את הקישור בספארי או בכרום.");
    } finally { setChecking(false); }
  }
  return (
    <div className="mz-lock" dir="rtl">
      <form className={"mz-lock-card" + (shake ? " mz-shake" : "")} key={shake} onSubmit={submit}>
        <span className="mz-lock-icon" aria-hidden="true">{Icon.key}</span>
        <p className="mz-eyebrow">הכניסה לתערוכה</p>
        <h1>{settings.title || "המוזיאון שלנו"}</h1>
        {settings.dedication ? <p className="mz-dedication">{settings.dedication}</p> : null}
        <label htmlFor="mz-answer" className="mz-question">{settings.question}</label>
        <input id="mz-answer" value={val} onChange={e => setVal(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck="false" placeholder="התשובה שלך" autoFocus />
        <button type="submit" className="mz-btn mz-primary mz-wide" disabled={checking}>{checking ? "בודקים…" : "פתחו את הדלת"}</button>
        <p className="mz-lock-err" role="alert">{err}</p>
        {isGift ? null : (
          <div className="mz-lock-more">
            <OpenGift onOpen={onGift} onFail={setErr} />
            <button type="button" className="mz-btn mz-ghost" onClick={confirmReset}>איפוס הדמו</button>
          </div>
        )}
        {tries >= 2 && settings.hint ? <p className="mz-lock-hint">רמז: {settings.hint}</p> : null}
      </form>
    </div>
  );
}

/* ---------- settings (owner) ---------- */
function SettingsPanel({ settings, onClose, onSaved, onPreview, onGift }) {
  const [title, setTitle] = useState(settings?.title || "המוזיאון שלנו");
  const [dedication, setDedication] = useState(settings?.dedication || "");
  const [question, setQuestion] = useState(settings?.question || "");
  const [hint, setHint] = useState(settings?.hint || "");
  const [answer, setAnswer] = useState("");
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const hasLock = !!settings?.answer_hash;
  async function save(e) {
    e.preventDefault(); setMsg("");
    const q = question.trim();
    if (q && !answer.trim() && !hasLock) { setMsg("כתוב גם תשובה, אחרת אי אפשר להיכנס."); return; }
    if (!q && answer.trim()) { setMsg("כתוב שאלה לתשובה הזו."); return; }
    setSaving(true);
    try {
      const data = { title: title.trim() || "המוזיאון שלנו", dedication: dedication.trim(), question: q, hint: hint.trim() };
      if (!q) data.answer_hash = "";
      else if (answer.trim()) data.answer_hash = await hashAnswer(answer);
      const saved = settings?.id
        ? { ...settings, ...data, ...(await MuseumSettings.update(settings.id, data)) }
        : await MuseumSettings.create({ answer_hash: "", ...data });
      onSaved(saved);
    } catch (err) {
      setMsg("השמירה נכשלה" + (err?.message ? ": " + err.message : "") + ". נסה שוב.");
    } finally { setSaving(false); }
  }
  return (
    <div className="mz-modal" dir="rtl" role="dialog" aria-modal="true" aria-labelledby="mz-set-title">
      <form className="mz-sheet" onSubmit={save}>
        <h2 id="mz-set-title">הגדרות המוזיאון</h2>
        <div className="mz-field"><label htmlFor="mz-f-title">שם המוזיאון</label>
          <input id="mz-f-title" value={title} onChange={e => setTitle(e.target.value)} maxLength={80} /></div>
        <div className="mz-field"><label htmlFor="mz-f-ded">הקדשה (מופיעה על הקיר, מתחת לשם)</label>
          <input id="mz-f-ded" value={dedication} onChange={e => setDedication(e.target.value)} maxLength={60} placeholder="למשל: תערוכת דמו" /></div>
        <fieldset className="mz-fieldset">
          <legend>שאלה בכניסה (לא חובה)</legend>
          <div className="mz-field"><label htmlFor="mz-f-q">שאלה</label>
            <input id="mz-f-q" value={question} onChange={e => setQuestion(e.target.value)} maxLength={120} placeholder="למשל: מה שם המקום שבו נפגשנו?" /></div>
          <div className="mz-field"><label htmlFor="mz-f-a">תשובה{hasLock ? " (השאר ריק כדי לא לשנות)" : ""}</label>
            <input id="mz-f-a" value={answer} onChange={e => setAnswer(e.target.value)} autoComplete="off" placeholder={hasLock ? "••••••" : "מילה אחת עדיפה"} /></div>
          <div className="mz-field"><label htmlFor="mz-f-h">רמז (מופיע אחרי שתי טעויות)</label>
            <input id="mz-f-h" value={hint} onChange={e => setHint(e.target.value)} maxLength={80} /></div>
          <p className="mz-note">רווחים, אותיות גדולות וסימנים כמו נקודה או לוכסן לא משנים, אז 01.03.2024 ו־1/3/2024 נחשבות אותה תשובה. כדי להסיר את המנעול, מחק את השאלה ושמור.</p>
        </fieldset>
        <p className="mz-lock-err" role="alert">{msg}</p>
        <div className="mz-sheet-actions">
          <button type="submit" className="mz-btn mz-primary" disabled={saving}>{saving ? "שומר…" : "שמור"}</button>
          <button type="button" className="mz-btn" onClick={onClose}>סגור</button>
          <button type="button" className="mz-btn mz-ghost" onClick={onPreview}>צפה כמו שאורח יראה</button>
        </div>
        <div className="mz-sheet-actions mz-sheet-more">
          <OpenGift onOpen={onGift} onFail={setMsg} />
          <button type="button" className="mz-btn mz-ghost" onClick={confirmReset}>איפוס הדמו</button>
        </div>
      </form>
    </div>
  );
}

/* ---------- page ---------- */
export default function Museum() {
  const [phase, setPhase] = useState("loading"); // loading | locked | open
  const [settings, setSettings] = useState(null);
  const [rows, setRows] = useState([]);
  const [rowsLoaded, setRowsLoaded] = useState(false);
  const [gift, setGift] = useState(embeddedGift);   // someone's gift: shown as it is, never edited or saved
  const [isPage] = useState(() => !!gift);           // this page is itself the gift file
  const [showGift, setShowGift] = useState(false);
  const [guestPreview, setGuestPreview] = useState(false);
  const [engineError, setEngineError] = useState("");
  const [toast, setToastState] = useState(null);
  const [near, setNear] = useState(null);
  const [lb, setLb] = useState(null);
  const [firstPerson, setFirstPerson] = useState(true);
  const [busy, setBusy] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [armed, setArmed] = useState(false);
  const [intro, setIntro] = useState(true);
  const [caption, setCaption] = useState("");
    const canvasRef = useRef(null), engineRef = useRef(null), fileRef = useRef(null), toastTimer = useRef(0), pendingWalk = useRef(null);
  const admin = !guestPreview && !gift;   // demo: every visitor can edit, locally
  const canFs = typeof document !== "undefined" && !!document.documentElement.requestFullscreen;
  const coarse = typeof window !== "undefined" && window.matchMedia("(pointer:coarse)").matches;

  function showToast(text, err) {
    setToastState({ text, err: !!err });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastState(null), err ? 5600 : 3400);
  }

  const samples = useMemo(() => Array.from({ length: 6 }, (_, i) => ({
    id: "sample" + i, kind: "sample", canvas: samplePainting(i + 1), title: "דוגמה " + pad(i + 1), sub: "תתחלף כשיעלו תמונות",
  })), []);
  const items = useMemo(() => (rows.length ? rows.map((r, i) => ({
    id: r.id, url: r.file_url, kind: r.kind === "video" ? "video" : "image",
    title: (r.caption || "").trim() || "מוצג " + pad(i + 1),
    sub: r.kind === "video" ? "וידאו" : "תצלום",
    date: r.created_date ? fmtDate(r.created_date) : "",
  })) : samples), [rows, samples]);

  /* boot: load the settings and see whether the lock is closed */
  useEffect(() => {
    let alive = true;
    (async () => {
      const assets = ensureAssets();
      let s = null;
      if (gift) { s = gift.settings; setRows(gift.rows); setRowsLoaded(true); document.title = s.title || document.title; }
      else try { const list = await MuseumSettings.list("-created_date", 1); s = (list && list[0]) || null; } catch { s = null; }
      await assets;
      if (!alive) return;
      setSettings(s);
      const locked = !!s?.answer_hash && store.get(UNLOCK_KEY) !== s.answer_hash;
      setPhase(locked ? "locked" : "open");
    })();
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function openGift(g) {
    setGift(g); setSettings(g.settings); setRows(g.rows); setRowsLoaded(true);
    setShowSettings(false); setLb(null); setGuestPreview(false); setIntro(true);
    engineRef.current?.toEntrance();
    setPhase(g.settings.answer_hash ? "locked" : "open");
  }

  /* exhibits load only after the door is open */
  useEffect(() => {
    if (phase !== "open" || rowsLoaded) return;
    let alive = true;
    Exhibit.list("created_date", 500)
      .then(r => { if (alive) { setRows(r || []); setRowsLoaded(true); } })
      .catch(() => { if (alive) { setRowsLoaded(true); showToast("לא הצלחתי לטעון את התמונות. נסו לרענן את הדף.", true); } });
    return () => { alive = false; };
  }, [phase, rowsLoaded]);

  /* engine lifecycle */
  useEffect(() => {
    if (phase !== "open" || !canvasRef.current) return;
    let eng;
    try {
      eng = createMuseum(canvasRef.current, {
        onOpen: it => setLb(it), onNear: it => setNear(it),
        onError: msg => showToast(msg, true),
        title: settings?.title, dedication: settings?.dedication,
      });
    } catch {
      setEngineError("הדפדפן הזה לא תומך בתלת־ממד. נסו לפתוח את הקישור בספארי או בכרום מעודכן.");
      return;
    }
    engineRef.current = eng;
    return () => { eng.dispose(); engineRef.current = null; };
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const eng = engineRef.current; if (!eng) return;
    eng.setExhibits(items);
    if (pendingWalk.current) { eng.walkTo(pendingWalk.current); pendingWalk.current = null; }
  }, [items, phase]);
  useEffect(() => { engineRef.current?.setSign(settings?.title, settings?.dedication); }, [settings, phase]);
  useEffect(() => { engineRef.current?.setPaused(!!lb || showSettings || showGift || intro); }, [lb, showSettings, showGift, intro, phase]);
  useEffect(() => { engineRef.current?.setFirstPerson(firstPerson); }, [firstPerson, phase]);
  useEffect(() => {
    if (!lb) return;
    const row = rows.find(r => r.id === lb.id);
    setCaption(row?.caption || ""); setArmed(false);
    const onKey = e => { if (e.key === "Escape") setLb(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lb]); // eslint-disable-line react-hooks/exhaustive-deps

  /* owner actions */
  async function handleFiles(list) {
    const files = [...list].filter(f => /^(image|video)\//.test(f.type));
    if (!files.length) { showToast("בחר תמונות או סרטונים.", true); return; }
    const added = [];
    let notSaved = 0;
    try {
    for (let i = 0; i < files.length; i++) {
      setBusy(files.length > 1 ? `מעלה ${i + 1} מתוך ${files.length}…` : "מעלה…");
      const f = files[i], isVideo = f.type.startsWith("video/");
      if (isVideo && f.size > MAX_VIDEO_BYTES) { showToast(`"${f.name}" גדול מ־60MB, אז דילגתי עליו.`, true); continue; }
      try {
        const file = isVideo ? f : await prepImage(f);
        const { fields, persistent } = await saveFileLocally(file);
        if (!persistent) notSaved++;
        const row = await Exhibit.create({ ...fields, kind: isVideo ? "video" : "image", caption: "" });
        added.push({ created_date: new Date().toISOString(), ...row });
      } catch (e) {
        showToast(`ההוספה של "${f.name}" נכשלה${e?.message ? " (" + e.message + ")" : ""}.`, true);
      }
    }
    } finally { setBusy(""); }
    if (added.length) {
      pendingWalk.current = added[added.length - 1].id;
      setRows(r => [...r, ...added]);
      if (!showGift || notSaved) showToast((added.length === 1 ? "התמונה נתלתה על הקיר." : `${added.length} מוצגים נתלו על הקירות.`)
        + (notSaved ? " הדפדפן לא הסכים לשמור, אז הם יישארו רק עד הרענון." : ""));
    }
  }
  async function saveCaption() {
    const id = lb.id, text = caption.trim();
    try {
      await Exhibit.update(id, { caption: text });
      setRows(r => r.map(x => (x.id === id ? { ...x, caption: text } : x)));
      showToast("הכיתוב נשמר.");
    } catch (e) { showToast(e?.quota ? e.message : "שמירת הכיתוב נכשלה. נסה שוב.", true); }
  }
  async function removeExhibit() {
    if (!armed) { setArmed(true); return; }
    const id = lb.id;
    try {
      await Exhibit.delete(id);
      setRows(r => r.filter(x => x.id !== id));
      setLb(null); showToast("המוצג הוסר מהקיר.");
    } catch (e) { setArmed(false); showToast(e?.quota ? e.message : "ההסרה נכשלה. נסה שוב.", true); }
  }
  function toggleFs() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  }

  /* ---------- render ---------- */
  if (phase === "loading") return <div className="mz-root mz-center" dir="rtl"><p className="mz-loading">פותחים את דלתות המוזיאון…</p></div>;
  if (phase === "locked") return (
    <div className="mz-root">
      <LockScreen settings={settings} isGift={!!gift} onGift={openGift} onUnlock={() => { setPhase("open"); showToast("ברוכים הבאים · " + (settings?.title || "המוזיאון שלנו")); }} />
      {gift ? null : <p className="mz-demo-note" dir="rtl">מצב דמו</p>}
      {guestPreview ? <button type="button" className="mz-chip" onClick={() => { setGuestPreview(false); setPhase("open"); }}>יציאה מתצוגת אורח</button> : null}
    </div>
  );

  const lbRow = lb && rows.find(r => r.id === lb.id);
  const lbItem = lb && (items.find(i => i.id === lb.id) || lb);
  const n = rows.length;
  const countLine = n ? `${n} ${n === 1 ? "מוצג" : "מוצגים"}` : rowsLoaded ? (admin ? "6 מוצגי דוגמה · הוסף תמונות" : "התערוכה בהכנה") : "טוען…";

  return (
    <div className="mz-root">
      <canvas ref={canvasRef} className="mz-scene" tabIndex={0} aria-label="חדרי המוזיאון. הקישו על תמונה כדי להגדיל אותה" />
      {engineError ? <div className="mz-root mz-center" dir="rtl"><p className="mz-loading">{engineError}</p></div> : null}

      <div className="mz-hud" dir="rtl">
        <header className="mz-top">
          <div className="mz-brand">
            <h1>{settings?.title || "המוזיאון שלנו"}</h1>
            <p>{countLine}</p>
          </div>
          <div className="mz-actions">
            {admin ? (
              <>
                <button type="button" className="mz-btn mz-primary" onClick={() => fileRef.current?.click()} disabled={!!busy}>
                  {Icon.plus}<span>{busy || <>הוסף<span className="mz-lbl"> תמונות</span></>}</span>
                </button>
                <button type="button" className="mz-btn" onClick={() => setShowGift(true)} disabled={!!busy}>{Icon.gift}<span><span className="mz-lbl">הכנת </span>מתנה</span></button>
                <button type="button" className="mz-btn" onClick={() => setShowSettings(true)}>{Icon.gear}<span>הגדרות</span></button>
              </>
            ) : null}
            <button type="button" className="mz-btn" onClick={() => setFirstPerson(v => !v)} title="החלפת זווית מבט">
              {Icon.eye}<span className="mz-lbl">{firstPerson ? "מבט מאחור" : "מבט מהעיניים"}</span><span className="mz-short">{firstPerson ? "עם דמות" : "בלי דמות"}</span>
            </button>
            {canFs ? <button type="button" className="mz-btn" onClick={toggleFs}>{Icon.full}<span>מסך מלא</span></button> : null}
          </div>
        </header>
        <div className="mz-bottom">
          {near ? <button type="button" className="mz-btn mz-near" onClick={() => setLb(near)}>להגדלה: {near.title}</button> : null}
          <p className="mz-hint">{coarse
            ? "הקשה על הרצפה: הליכה לשם · גרירה בצד ימין: הסתכלות · הקשה על תמונה: הגדלה"
            : "WASD, חצים או לחיצה על הרצפה: הליכה · גרירה: הסתכלות · לחיצה על תמונה: הגדלה"}</p>
        </div>
      </div>

      {gift ? null : <p className="mz-demo-note" dir="rtl">מצב דמו · הכול נשמר רק בדפדפן הזה, בלי שרת</p>}
      {gift && !isPage ? <button type="button" className="mz-chip" onClick={() => window.location.reload()}>חזרה למוזיאון שלי</button> : null}
      {guestPreview ? <button type="button" className="mz-chip" onClick={() => setGuestPreview(false)}>יציאה מתצוגת אורח</button> : null}
      {toast ? <div className={"mz-toast" + (toast.err ? " mz-err" : "")} dir="rtl" role="status">{toast.text}</div> : null}
      <input ref={fileRef} type="file" accept="image/*,video/*" multiple hidden onChange={e => { const f = e.target.files; if (f && f.length) handleFiles(f); e.target.value = ""; }} />

      {intro ? (
        <MuseumIntro
          title={settings?.title} dedication={settings?.dedication} count={n} coarse={coarse}
          isGift={!!gift} onEnter={() => setIntro(false)}
        >
          {gift ? null : <OpenGift onOpen={openGift} onFail={m => m && showToast(m, true)} />}
        </MuseumIntro>
      ) : null}

      {lb ? (
        <div className="mz-lightbox" dir="rtl" role="dialog" aria-modal="true" aria-labelledby="mz-lb-title">
          <div className="mz-lb-media">
            {lbItem.kind === "sample" ? <img src={lbItem.canvas.toDataURL("image/jpeg", 0.9)} alt="ציור דוגמה מופשט" />
              : lbItem.kind === "video" ? <video src={lbItem.url} controls playsInline autoPlay />
              : <img src={lbItem.url} alt={lbItem.title} />}
          </div>
          <div className="mz-lb-bar">
            <div className="mz-lb-meta">
              <strong id="mz-lb-title">{lbItem.title}</strong>
              <span>{lbItem.kind === "sample" ? "ציור דוגמה. הוא יתחלף כשיעלו תמונות." : [lbItem.sub, lbItem.date].filter(Boolean).join(" · ")}</span>
              {admin && lbRow ? (
                <form className="mz-caption" onSubmit={e => { e.preventDefault(); saveCaption(); }}>
                  <label htmlFor="mz-cap" className="mz-sr">תיאור לשלט</label>
                  <input id="mz-cap" value={caption} onChange={e => setCaption(e.target.value)} maxLength={60} placeholder="תיאור לשלט, למשל: נוף הררי בשקיעה" />
                  <button type="submit" className="mz-btn">שמור</button>
                </form>
              ) : null}
            </div>
            <div className="mz-lb-actions">
              {admin && lbRow ? <button type="button" className={"mz-btn mz-danger" + (armed ? " mz-armed" : "")} onClick={removeExhibit}>{armed ? "לחץ שוב כדי להסיר" : "הסר מהקיר"}</button> : null}
              {admin && lbItem.kind === "sample" ? <button type="button" className="mz-btn mz-primary" onClick={() => { setLb(null); fileRef.current?.click(); }}>הוסף תמונות</button> : null}
              <button type="button" className="mz-btn" onClick={() => setLb(null)} autoFocus>חזרה למוזיאון</button>
            </div>
          </div>
        </div>
      ) : null}

      {showSettings ? (
        <SettingsPanel
          settings={settings} onGift={openGift}
          onClose={() => setShowSettings(false)}
          onSaved={s => { setSettings(s); setShowSettings(false); showToast("ההגדרות נשמרו."); }}
          onPreview={() => { setShowSettings(false); setGuestPreview(true); if (settings?.answer_hash) setPhase("locked"); }}
        />
      ) : null}

      {showGift ? <GiftPanel settings={settings} rows={rows} adding={busy} onAdd={() => fileRef.current?.click()} onClose={() => setShowGift(false)} /> : null}
    </div>
  );
}

/* ---------- styles ---------- */
// One deliberately dark look: a gallery at night. Ink walls, parchment text, frame brass.
const CSS = `
.mz-root{--ink:#121412;--panel:rgba(18,22,20,.86);--fg:#efe7da;--muted:#a59c8c;--brass:#c9a465;--brass-hi:#d8b577;--line:rgba(239,231,218,.16);--danger:#e07a5f;
  --display:"Frank Ruhl Libre","David","Times New Roman",serif;--ui:"Assistant","Segoe UI",system-ui,sans-serif;
  position:fixed;inset:0;z-index:1000;background:var(--ink);color:var(--fg);font-family:var(--ui);overflow:hidden;color-scheme:dark;overscroll-behavior:none;-webkit-tap-highlight-color:transparent}
.mz-root [hidden]{display:none!important}
.mz-root *{box-sizing:border-box}
.mz-center{display:grid;place-items:center;padding:24px}
.mz-loading{font-family:var(--display);font-size:1.2rem;color:var(--muted);text-align:center;max-width:26em}
.mz-scene{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none;cursor:grab}
.mz-scene:active{cursor:grabbing}
.mz-hud{position:absolute;inset:0;pointer-events:none;display:flex;flex-direction:column;gap:10px;
  padding:calc(env(safe-area-inset-top,0px) + 12px) max(16px,env(safe-area-inset-right,0px)) calc(env(safe-area-inset-bottom,0px) + 14px) max(16px,env(safe-area-inset-left,0px))}
.mz-hud button{pointer-events:auto}
.mz-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.mz-brand{background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:8px 14px 9px;backdrop-filter:blur(6px);min-width:0}
.mz-brand h1{margin:0;font-family:var(--display);font-weight:700;font-size:1.35rem;line-height:1.1;text-wrap:balance}
.mz-brand p{margin:2px 0 0;color:var(--muted);font-size:.82rem;font-variant-numeric:tabular-nums}
.mz-actions{display:flex;gap:8px;flex-wrap:wrap}
.mz-btn{font:inherit;color:var(--fg);background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:9px 14px;font-weight:600;font-size:.9rem;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:7px;backdrop-filter:blur(6px);line-height:1.2}
.mz-btn:hover{border-color:rgba(201,164,101,.6)}
.mz-btn:focus-visible,.mz-root input:focus-visible{outline:2px solid var(--brass);outline-offset:2px}
.mz-btn svg{width:17px;height:17px;flex:none}
.mz-btn[disabled]{opacity:.6;cursor:progress}
.mz-primary{background:var(--brass);color:#1a1510;border-color:var(--brass)}
.mz-primary:hover{background:var(--brass-hi)}
.mz-ghost{background:transparent}
.mz-danger{color:var(--danger);border-color:rgba(224,122,95,.45)}
.mz-armed{background:var(--danger);color:#1a1210;border-color:var(--danger)}
.mz-wide{width:100%;padding:12px 16px;font-size:1rem}
.mz-bottom{margin-top:auto;padding-bottom:14px;display:flex;flex-direction:column;align-items:center;gap:10px}
.mz-near{background:var(--brass);color:#1a1510;border-color:var(--brass);font-size:.95rem;padding:10px 16px;max-width:100%}
.mz-hint{margin:0;opacity:.8;font-size:.82rem;text-align:center;background:rgba(18,22,20,.55);padding:5px 10px;border-radius:3px;max-width:34em}
.mz-toast{position:absolute;top:calc(env(safe-area-inset-top,0px) + 84px);left:50%;transform:translateX(-50%);background:var(--panel);border:1px solid var(--line);border-inline-start:3px solid var(--brass);padding:9px 14px;border-radius:4px;font-size:.9rem;width:max-content;max-width:calc(100% - 32px);pointer-events:none;z-index:30}
.mz-toast.mz-err{border-inline-start-color:var(--danger)}
.mz-demo-note{position:absolute;margin:0;bottom:calc(env(safe-area-inset-bottom,0px) + 1px);left:50%;transform:translateX(-50%);z-index:40;font-size:.72rem;color:var(--muted);background:rgba(18,22,20,.7);padding:2px 10px;border-radius:4px 4px 0 0;pointer-events:none;white-space:nowrap}
.mz-chip{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 86px);z-index:6;font:inherit;font-size:.82rem;font-weight:600;color:#1a1510;background:var(--brass);border:0;border-radius:999px;padding:7px 14px;cursor:pointer}
.mz-joy{position:absolute;width:116px;height:116px;border-radius:50%;border:1.5px solid rgba(239,231,218,.35);background:rgba(18,22,20,.32);pointer-events:none;transform:translate(-50%,-50%);z-index:3;display:grid;place-items:center}
.mz-joy span{position:absolute;bottom:-22px;font-size:.72rem;opacity:.7;white-space:nowrap;font-family:var(--ui)}
.mz-knob{width:46px;height:46px;border-radius:50%;background:rgba(201,164,101,.85);box-shadow:0 2px 10px rgba(0,0,0,.4)}
.mz-lightbox{position:absolute;inset:0;z-index:10;background:rgba(10,11,10,.95);display:flex;flex-direction:column;gap:14px;
  padding:calc(env(safe-area-inset-top,0px) + 14px) max(16px,env(safe-area-inset-right,0px)) calc(env(safe-area-inset-bottom,0px) + 14px) max(16px,env(safe-area-inset-left,0px))}
.mz-lb-media{flex:1;min-height:0;display:grid;grid-template:minmax(0,1fr) / minmax(0,1fr);place-items:center;overflow:hidden}
.mz-lb-media img,.mz-lb-media video{max-width:100%;max-height:100%;object-fit:contain;border:10px solid #f3ede2;box-shadow:0 0 0 2px var(--brass),0 20px 60px rgba(0,0,0,.6);background:#000}
.mz-lb-bar{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap;border-top:1px solid var(--line);padding-top:12px}
.mz-lb-meta{min-width:0;flex:1 1 16em;display:flex;flex-direction:column;gap:2px}
.mz-lb-meta strong{font-family:var(--display);font-size:1.25rem;font-weight:700}
.mz-lb-meta span{color:var(--muted);font-size:.86rem}
.mz-lb-actions{display:flex;gap:8px;flex-wrap:wrap}
.mz-caption{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}
.mz-caption input{flex:1 1 12em;min-width:0}
.mz-root input:not([type=file]):not([type=checkbox]){font:inherit;font-size:16px;color:var(--fg);background:rgba(239,231,218,.06);border:1px solid var(--line);border-radius:4px;padding:10px 12px}
.mz-root input::placeholder{color:var(--muted);opacity:.8}
.mz-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.mz-lock{position:absolute;inset:0;display:grid;place-items:center;overflow-y:auto;
  background:radial-gradient(ellipse at 50% 30%,rgba(201,164,101,.16),transparent 60%),var(--ink);
  padding:calc(env(safe-area-inset-top,0px) + 24px) max(16px,env(safe-area-inset-right,0px)) calc(env(safe-area-inset-bottom,0px) + 24px) max(16px,env(safe-area-inset-left,0px))}
.mz-lock-card{width:100%;max-width:25rem;display:flex;flex-direction:column;align-items:stretch;gap:12px;text-align:center;
  background:#181c19;border:1px solid var(--line);outline:1px solid rgba(201,164,101,.35);outline-offset:-8px;border-radius:6px;padding:34px 26px 26px}
.mz-lock-icon{align-self:center;width:44px;height:44px;color:var(--brass)}
.mz-lock-icon svg{width:100%;height:100%}
.mz-eyebrow{margin:0;color:var(--brass);font-size:.78rem;font-weight:700;letter-spacing:.14em}
.mz-lock-card h1{margin:0;font-family:var(--display);font-weight:700;font-size:2rem;line-height:1.1;text-wrap:balance}
.mz-dedication{margin:-4px 0 4px;color:var(--muted);font-size:.95rem}
.mz-question{font-family:var(--display);font-size:1.15rem;font-weight:500;line-height:1.35;margin-top:8px;text-wrap:balance}
.mz-lock-card input{text-align:center}
.mz-lock-err{margin:0;min-height:1.3em;color:var(--danger);font-size:.9rem}
.mz-lock-hint{margin:0;color:var(--fg);font-size:.9rem;background:rgba(201,164,101,.12);border-radius:4px;padding:8px 10px}
.mz-shake{animation:mz-shake .38s ease}
@keyframes mz-shake{20%{transform:translateX(-8px)}40%{transform:translateX(7px)}60%{transform:translateX(-5px)}80%{transform:translateX(3px)}}
.mz-intro{position:absolute;inset:0;z-index:8;display:grid;place-items:center;overflow-y:auto;
  background:radial-gradient(ellipse at 50% 25%,rgba(201,164,101,.18),transparent 62%),rgba(10,12,11,.95);
  padding:calc(env(safe-area-inset-top,0px) + 20px) max(16px,env(safe-area-inset-right,0px)) calc(env(safe-area-inset-bottom,0px) + 20px) max(16px,env(safe-area-inset-left,0px))}
.mz-intro-card{width:100%;max-width:30rem;display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center;
  background:#181c19;border:1px solid var(--line);outline:1px solid rgba(201,164,101,.35);outline-offset:-8px;border-radius:6px;padding:34px 26px 26px}
.mz-intro-card h1{margin:0;font-family:var(--display);font-weight:700;font-size:2.1rem;line-height:1.1;text-wrap:balance}
.mz-intro-ded{margin:-2px 0 0;font-family:var(--display);font-size:1.15rem;color:var(--brass-hi)}
.mz-intro-what{margin:0;font-size:1.05rem;line-height:1.5;text-wrap:balance}
.mz-intro-count{margin:0;color:var(--muted);font-size:.85rem;font-variant-numeric:tabular-nums}
.mz-intro-how{margin:0;padding:12px 0;list-style:none;display:flex;flex-direction:column;gap:9px;width:100%;text-align:start;border-block:1px solid var(--line)}
.mz-intro-how li{font-size:.9rem;line-height:1.5;display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.mz-key{display:inline-flex;align-items:center;justify-content:center;min-width:23px;height:23px;padding:0 6px;
  border:1px solid var(--line);border-radius:3px;background:rgba(239,231,218,.07);font-size:.72rem;font-weight:700;font-family:var(--ui)}
.mz-modal{position:absolute;inset:0;z-index:20;background:rgba(8,9,8,.7);display:grid;place-items:center;overflow-y:auto;
  padding:calc(env(safe-area-inset-top,0px) + 16px) max(16px,env(safe-area-inset-right,0px)) calc(env(safe-area-inset-bottom,0px) + 16px) max(16px,env(safe-area-inset-left,0px))}
.mz-sheet{width:100%;max-width:30rem;background:#181c19;border:1px solid var(--line);border-radius:6px;padding:22px;display:flex;flex-direction:column;gap:14px}
.mz-sheet h2{margin:0;font-family:var(--display);font-size:1.4rem}
.mz-field{display:flex;flex-direction:column;gap:6px}
.mz-field label{font-size:.86rem;color:var(--muted);font-weight:600}
.mz-fieldset{border:1px solid var(--line);border-radius:4px;padding:12px 14px 14px;margin:0;display:flex;flex-direction:column;gap:12px;min-width:0}
.mz-fieldset legend{padding:0 6px;font-weight:700;color:var(--brass);font-size:.9rem}
.mz-note{margin:0;font-size:.8rem;color:var(--muted);line-height:1.5}
.mz-note-big{font-size:.92rem;color:var(--fg)}
.mz-sheet-actions{display:flex;gap:8px;flex-wrap:wrap}
.mz-sheet-more{border-top:1px solid var(--line);padding-top:12px}
.mz-lock-more{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
.mz-check{display:flex;gap:9px;align-items:center;font-size:.92rem;cursor:pointer;min-height:32px}
.mz-check input{width:19px;height:19px;accent-color:var(--brass);flex:none}
.mz-gift-pics{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;border:1px solid var(--line);border-radius:4px;padding:10px 12px}
.mz-gift-pics p{margin:0;font-size:.92rem;flex:1 1 11em}
.mz-short{display:none}
.mz-gift-ready{display:flex;flex-direction:column;gap:10px;border:1px solid rgba(201,164,101,.5);background:rgba(201,164,101,.1);border-radius:4px;padding:12px 14px}
a.mz-btn{text-decoration:none}
@media (max-width:480px){.mz-brand h1{font-size:1.15rem}.mz-lbl{display:none}.mz-short{display:inline}.mz-btn{padding:9px 11px}
  .mz-actions{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:6px;width:100%}.mz-actions .mz-btn{flex-direction:column;gap:4px;padding:8px 3px 7px;font-size:.76rem;min-height:52px}
  .mz-toast{top:calc(env(safe-area-inset-top,0px) + 146px)}.mz-lock-card h1{font-size:1.7rem}}
@media (prefers-reduced-motion:reduce){.mz-root *{animation:none!important;transition:none!important}}
`;