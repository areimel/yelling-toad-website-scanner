import { useEffect, useRef, useState } from "react";
import type { QueueStatus } from "../../shared/jobs/types";
import { useAppEvent } from "./useAppEvent";

const INITIAL: QueueStatus = { held: false, reason: null };

/** `jobs:status` on mount, then `jobs:status-changed` pushes. A push is newer than the first answer, so a late answer is dropped. */
export function useQueueStatus(): QueueStatus {
  const [status, setStatus] = useState<QueueStatus>(INITIAL);
  const pushed = useRef(false);

  useEffect(() => {
    let alive = true;
    window.app.invoke("jobs:status").then(
      (s) => { if (alive && !pushed.current) setStatus(s); },
      () => { /* main may not answer yet: the queue reads as running */ },
    );
    return () => { alive = false; };
  }, []);

  useAppEvent("jobs:status-changed", (s) => { pushed.current = true; setStatus(s); });
  return status;
}
