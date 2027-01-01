import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { AdminApp } from "./AdminApp";
import { TimetableView } from "./TimetableView";

type View = "student" | "admin";

function App() {
  const [view, setView] = useState<View>("student");
  return (
    <div>
      <nav aria-label="View">
        <button type="button" aria-pressed={view === "student"} onClick={() => setView("student")}>
          Student
        </button>
        <button type="button" aria-pressed={view === "admin"} onClick={() => setView("admin")}>
          Administrator
        </button>
      </nav>
      {view === "student" ? <TimetableView /> : <AdminApp />}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
