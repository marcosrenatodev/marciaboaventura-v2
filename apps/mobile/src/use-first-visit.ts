import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

// The parent navigation tree is keyed by session and office.
export function useFirstVisit(enabled: boolean, load: () => Promise<void>) {
  const started = useRef(false);
  const [state, setState] = useState<"pending" | "failed" | "ready">("pending");
  const request = useCallback(() => {
    if (!enabled || started.current) return;
    started.current = true;
    setState("pending");
    void load().then(() => setState("ready"), () => setState("failed"));
  }, [enabled, load]);
  useFocusEffect(request);
  return {
    pending: enabled && state === "pending",
    failed: enabled && state === "failed",
    retry: () => { started.current = false; request(); },
  };
}
