import { createContext, useContext } from 'react'
import type { SessionValue } from './Session'
export const SessionContext = createContext<SessionValue | null>(null)
export function useSession() {
  return useContext(SessionContext)!
}
