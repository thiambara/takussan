import type { NextResponse } from 'next/server';

import { maxAgeDepuis } from '@/app/api/auth/set-token/route';
import { IMPERSONATION_COOKIE, IMPERSONATION_MARKER_COOKIE } from '@/lib/impersonation';

/**
 * TCK-600 (ADR-0055 §6) — les cookies de la session d'impersonation, posés et effacés par les seuls
 * route handlers de `src/app/api/impersonation/`.
 *
 * Le jeton : httpOnly, `SameSite=Strict`, `Secure` en production, durée dérivée d'`expires_at`
 * (15 minutes au plus). Le témoin : même durée, lisible par la page — il ne porte que `1`.
 *
 * TCK-3345 (P277.01) — le témoin est en `Lax` : une navigation partie d'un autre site le porte, et le serveur sait
 * qu'une session est ouverte alors que le jeton, `Strict`, n'est pas venu.
 */
export function poserLaSession(reponse: NextResponse, jeton: string, expiresAt: string): void {
  const commun = {
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: maxAgeDepuis(expiresAt),
  };
  reponse.cookies.set(IMPERSONATION_COOKIE, jeton, { ...commun, sameSite: 'strict', httpOnly: true });
  reponse.cookies.set(IMPERSONATION_MARKER_COOKIE, '1', { ...commun, sameSite: 'lax', httpOnly: false });
}

export function effacerLaSession(reponse: NextResponse): void {
  reponse.cookies.delete(IMPERSONATION_COOKIE);
  reponse.cookies.delete(IMPERSONATION_MARKER_COOKIE);
}
