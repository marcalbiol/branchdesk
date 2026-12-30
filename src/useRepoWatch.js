import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isDesktop } from "./api";

let sequence = 0;
const generation = () => Date.now() * 1000 + (++sequence % 1000);
const watch = path => invoke("watch_repository", { path, generation: generation() });

export default function useRepoWatch(path, onChange) {
  const callback = useRef(onChange);
  callback.current = onChange;
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(false);
    if (!path || !isDesktop()) return;
    let disposed = false, unlisten;
    const start = () => watch(path).then(() => { if (!disposed) setReady(true); })
      .catch(() => { if (!disposed) setReady(false); });
    listen("repository-change", event => {
      if (disposed || event.payload.path !== path) return;
      callback.current(path, event.payload.kind);
      if (event.payload.kind === "rescan") start();
    }).then(stop => {
      if (disposed) { stop(); return; }
      unlisten = stop;
      start();
    }).catch(() => {});
    return () => {
      disposed = true;
      unlisten?.();
      watch(null).catch(() => {});
    };
  }, [path]);
  return ready;
}
