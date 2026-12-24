import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div className="nf" dir="rtl">
      <h1>404</h1>
      <p>העמוד לא נמצא.</p>
      <Link to="/">חזרה לאולם</Link>
    </div>
  );
}
