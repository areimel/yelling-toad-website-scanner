import { useCallback, useEffect, useRef, useState } from "react";
import type { OutputManifest } from "../../../shared/crawl/outputManifest";
import { useAppEvent } from "../../hooks/useAppEvent";
import { errorMessage } from "../../utils/errorMessage";

export interface OutputsState { manifests: OutputManifest[]; status: "loading" | "ready" | "error"; error: string | null; reload(): void }

/** Every crawl's outputs, read again when main pushes a change and when the window gains focus (a CLI may have made some). */
export function useOutputs(): OutputsState {
  const [manifests, setManifests] = useState<OutputManifest[]>([]);
  const [status, setStatus] = useState<OutputsState["status"]>("loading");
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const alive = useRef(true);

  const reload = useCallback(() => {
    const id = ++latest.current;
    window.app.invoke("outputs:list").then(
      (m) => { if (alive.current && id === latest.current) { setManifests(m); setStatus("ready"); setError(null); } },
      (e: unknown) => { if (alive.current && id === latest.current) { setStatus("error"); setError(errorMessage(e)); } },
    );
  }, []);

  useEffect(() => {
    alive.current = true;
    reload();
    window.addEventListener("focus", reload);
    return () => { alive.current = false; window.removeEventListener("focus", reload); };
  }, [reload]);
  useAppEvent("outputs:changed", reload);

  return { manifests, status, error, reload };
}
