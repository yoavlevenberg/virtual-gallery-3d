// MuseumIntro.jsx — the opening layer at the entrance: the museum's name, its dedication
// and how to walk around. It covers the rooms until the visitor presses the button.
import React from "react";

export default function MuseumIntro({ title, dedication, count, coarse, isGift, onEnter, children }) {
  return (
    <div className="mz-intro" dir="rtl" role="dialog" aria-modal="true" aria-labelledby="mz-intro-title">
      <div className="mz-intro-card">
        <p className="mz-eyebrow">הכניסה לתערוכה</p>
        <h1 id="mz-intro-title">{title || "המוזיאון שלנו"}</h1>
        {dedication ? <p className="mz-intro-ded">{dedication}</p> : null}
        <p className="mz-intro-what">{isGift
          ? "הכינו לך מוזיאון. נכנסים, מסתובבים בין החדרים ומסתכלים על התמונות."
          : "מוזיאון שמסתובבים בו. תולים בו תמונות שלך, כותבים הקדשה על הקיר, ושולחים אותו במתנה."}</p>
        <p className="mz-intro-count">{count
          ? `${count} ${count === 1 ? "מוצג תלוי" : "מוצגים תלויים"} על הקירות`
          : "הקירות עוד ריקים ומחכים למוצגים הראשונים"}</p>
        <ul className="mz-intro-how">
          {coarse ? (
            <>
              <li>הקשה על הרצפה, או גרירה בצד שמאל — ללכת</li>
              <li>גרירה בצד ימין של המסך — להסתכל מסביב</li>
              <li>הקשה על תמונה — הגדלה, והקשה על &quot;חזרה למוזיאון&quot;</li>
            </>
          ) : (
            <>
              <li><b className="mz-key">W</b><b className="mz-key">A</b><b className="mz-key">S</b><b className="mz-key">D</b> או החצים — ללכת מחדר לחדר</li>
              <li>לחיצה על הרצפה — ללכת לשם · גרירה — להסתכל מסביב</li>
              <li>לחיצה על תמונה — הגדלה · <b className="mz-key">Enter</b> פותח את המוצג שמולך</li>
            </>
          )}
        </ul>
        <button type="button" className="mz-btn mz-primary mz-wide" onClick={onEnter} autoFocus>בואו ניכנס</button>
        {children}
      </div>
    </div>
  );
}