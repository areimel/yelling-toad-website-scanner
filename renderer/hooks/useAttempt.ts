import { useCallback } from "react";
import { useShell } from "../shell/ShellContext";
import { errorMessage } from "../utils/errorMessage";

/**
 * Runs an action and, if it fails, says so in a toast: "Could not <what>. <why>". Resolves true when it worked, so a
 * dialog can stay open after a failure. Never rejects.
 */
export function useAttempt(): (what: string, work: () => Promise<unknown>) => Promise<boolean> {
  const { toast } = useShell();
  return useCallback(async (what, work) => {
    try { await work(); return true; } catch (e) {
      toast("error", `Could not ${what}. ${errorMessage(e)}`);
      return false;
    }
  }, [toast]);
}
