import { useSyncExternalStore } from "react";

const subscribeToHydration = () => () => {};
const isClientHydrated = () => true;
const isServerHydrated = () => false;

export function useHydrationReady() {
  return useSyncExternalStore(subscribeToHydration, isClientHydrated, isServerHydrated);
}
