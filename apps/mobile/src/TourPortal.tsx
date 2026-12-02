import { createContext, type ReactNode } from "react";

export type TourPortalValue = {
  layer: ReactNode;
  registerPortal: (id: string, active: boolean) => void;
};

export const TourPortalContext = createContext<TourPortalValue | null>(null);
