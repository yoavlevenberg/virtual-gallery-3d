import { HashRouter, Route, Routes } from "react-router-dom";
import Museum from "@/pages/Museum";
import NotFound from "@/pages/NotFound";

// Hash routing, so the static build works from any sub-path (GitHub Pages) with no server rewrites.
export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Museum />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </HashRouter>
  );
}
