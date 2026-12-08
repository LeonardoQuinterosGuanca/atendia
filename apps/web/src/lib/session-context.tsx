'use client';

import { createContext, useContext } from 'react';
import type { Business, User } from './types';

export interface SessionValue {
  user: User;
  business: Business;
  isOwner: boolean;
  logout: () => Promise<void>;
}

export const SessionContext = createContext<SessionValue | null>(null);

/**
 * Quién está usando el panel, o null mientras carga (y en el servidor, que no
 * ve la sesión): las páginas muestran su esqueleto hasta tenerla.
 */
export function useSession(): SessionValue | null {
  return useContext(SessionContext);
}
