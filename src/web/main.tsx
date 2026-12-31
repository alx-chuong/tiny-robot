import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { App } from "../ui/App.tsx";
import "../ui/styles.css";
import { attachModelFile, host } from "./browser-host.ts";
import { checkDevice } from "./device.ts";
import type { Device } from "./device.ts";

function Web() {
  const [device, setDevice] = useState<Device | null>(null);
  const [visit, setVisit] = useState(0); // remounts the app so it finds an attached model
  const [message, setMessage] = useState<string | null>(null), [checking, setChecking] = useState(false);
  useEffect(() => { void checkDevice().then(setDevice); }, []);
  useEffect(() => { const off = host.onProgress(p => { if (checking) setMessage(`Checking file… ${Math.floor(p.received / p.total * 100)}%`); }); return () => { void off.then(f => f()); }; }, [checking]);
  const attach = async (file: File) => {
    setChecking(true); setMessage("Checking file…");
    try { setMessage(`${await attachModelFile(file)} is ready for this visit. Choose it under Models.`); setVisit(n => n + 1); }
    catch (e) { setMessage((e as Error).message); }
    finally { setChecking(false); }
  };
  return <>
    {device && !device.ok && <p className="notice" role="alert">Live play is not available here. {device.reason} You can still browse every room, or use the <a href="https://github.com/alx-chuong/tiny-robot#readme">desktop app</a>.</p>}
    <App key={visit} />
    {device?.ok && <section className="details" aria-label="Browser experiment"><div>
      <h2>Browser experiment</h2>
      <p>Models run on this device’s graphics card ({device.gpu}). Your instructions are not sent anywhere.</p>
      <label>Use a model file you already have <input type="file" accept=".gguf" disabled={checking}
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void attach(file); }} /></label>
      {message && <p role="status">{message}</p>}
    </div></section>}
  </>;
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");
ReactDOM.createRoot(root).render(<React.StrictMode><Web /></React.StrictMode>);
