import { createContext, useContext } from "react";

export interface SessionState {
  openRouterKey: string;
  setOpenRouterKey: (value: string) => void;
}

export const SessionContext = createContext<SessionState | null>(null);

export function useSession(): SessionState {
  const value = useContext(SessionContext);
  if (!value) {
    throw new Error("Session context is not available.");
  }
  return value;
}
