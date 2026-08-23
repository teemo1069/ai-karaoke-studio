import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { StudioShell } from "@/app/components/studio-shell";
import "@/app/globals.css";

const root = document.getElementById("root");
if (!root) throw new Error("找不到網站根節點。");

createRoot(root).render(
  <StrictMode>
    <StudioShell />
  </StrictMode>,
);
