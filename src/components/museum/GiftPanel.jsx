// GiftPanel.jsx — packs the museum into one file that can be sent to someone.
import React, { useEffect, useState } from "react";
import { buildGift } from "@/lib/gift";

const megabytes = n => (n < 1048576 ? "פחות מ־1MB" : Math.round(n / 1048576) + "MB");

export default function GiftPanel({ settings, rows, demoLock, onClose }) {
  const mine = rows.filter(r => !r.seeded), samples = rows.length - mine.length;
  const [title, setTitle] = useState(settings?.title || "");
  const [dedication, setDedication] = useState(settings?.dedication || "");
  const [withSamples, setWithSamples] = useState(!mine.length);
  const [withLock, setWithLock] = useState(!demoLock && !!settings?.answer_hash);
  const [busy, setBusy] = useState("");
  const [file, setFile] = useState(null);
  const [err, setErr] = useState("");
  const [url, setUrl] = useState("");
  const chosen = (withSamples ? rows : mine).filter(r => r.file_url);

  useEffect(() => { setFile(null); setErr(""); }, [title, dedication, withSamples, withLock]);   // a change needs a new file
  useEffect(() => {
    if (!file) { setUrl(""); return; }
    const u = URL.createObjectURL(file); setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  const canShare = !!file && !!navigator.canShare?.({ files: [file] });

  async function pack(e) {
    e.preventDefault(); if (busy) return;
    setErr(""); setBusy("אורזים…");
    try {
      const s = { title: title.trim() || "המוזיאון שלנו", dedication: dedication.trim() };
      if (withLock) Object.assign(s, { question: settings.question, hint: settings.hint, answer_hash: settings.answer_hash });
      setFile(await buildGift(s, chosen, (i, n) => setBusy(`אורזים ${i} מתוך ${n}…`)));
    } catch (x) {
      setErr("לא הצלחתי להכין את הקובץ" + (/[א-ת]/.test(x?.message || "") ? ". " + x.message : ". בדקו שיש חיבור לאינטרנט ונסו שוב."));
    } finally { setBusy(""); }
  }
  async function share() {
    try { await navigator.share({ files: [file], title: file.name.replace(/\.html$/, "") }); }
    catch (x) { if (x?.name !== "AbortError") setErr("השיתוף לא עבד. שמרו את הקובץ ושלחו אותו בעצמכם."); }
  }

  return (
    <div className="mz-modal" dir="rtl" role="dialog" aria-modal="true" aria-labelledby="mz-gift-title">
      <form className="mz-sheet" onSubmit={pack}>
        <h2 id="mz-gift-title">מוזיאון במתנה</h2>
        <p className="mz-note mz-note-big">מכינים קובץ אחד עם כל התמונות והכיתובים שתלויים כאן. מי שמקבל אותו פותח אותו ומסתובב במוזיאון שלך.</p>
        <div className="mz-field"><label htmlFor="mz-g-title">השם מעל הפתח</label>
          <input id="mz-g-title" value={title} onChange={e => setTitle(e.target.value)} maxLength={80} /></div>
        <div className="mz-field"><label htmlFor="mz-g-ded">הקדשה</label>
          <input id="mz-g-ded" value={dedication} onChange={e => setDedication(e.target.value)} maxLength={60} placeholder="למשל: ליום ההולדת, באהבה" /></div>
        {samples && mine.length ? (
          <label className="mz-check"><input type="checkbox" checked={withSamples} onChange={e => setWithSamples(e.target.checked)} />לצרף גם את ציורי הדוגמה ({samples})</label>
        ) : null}
        {settings?.answer_hash && !demoLock ? (
          <label className="mz-check"><input type="checkbox" checked={withLock} onChange={e => setWithLock(e.target.checked)} />לשאול בכניסה: {settings.question}</label>
        ) : null}
        {!mine.length ? <p className="mz-note">עוד לא הוספת תמונות משלך, אז בקובץ יהיו רק ציורי הדוגמה.</p> : null}
        <p className="mz-lock-err" role="alert">{err}</p>
        {file ? (
          <div className="mz-gift-ready" role="status">
            <strong>הקובץ מוכן · {megabytes(file.size)}</strong>
            <div className="mz-sheet-actions">
              <a className="mz-btn mz-primary" href={url} download={file.name}>שמירת הקובץ</a>
              {canShare ? <button type="button" className="mz-btn" onClick={share}>שיתוף</button> : null}
            </div>
            <p className="mz-note">במחשב ובאנדרואיד פותחים את הקובץ בדפדפן. באייפון נכנסים לאתר הזה ובוחרים ״פתיחת קובץ מתנה״ במסך הכניסה או בהגדרות.</p>
          </div>
        ) : null}
        <div className="mz-sheet-actions">
          {!file ? <button type="submit" className="mz-btn mz-primary" disabled={!!busy || !chosen.length}>{busy || `הכנת הקובץ (${chosen.length} מוצגים)`}</button> : null}
          <button type="button" className="mz-btn" onClick={onClose}>סגירה</button>
        </div>
        <p className="mz-note">התמונות נמצאות רק בקובץ ולא עולות לשום מקום. מי שמחזיק בקובץ יכול להגיע אליהן גם בלי לענות על שאלת הכניסה.</p>
      </form>
    </div>
  );
}
