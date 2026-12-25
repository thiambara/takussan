import { ApiError } from '@/lib/api';
import { getMe } from '@/lib/auth';
import { AUTH_COOKIE_NAME } from '@/lib/constants';
import { IMPERSONATION_COOKIE, IMPERSONATION_MARKER_COOKIE } from '@/lib/impersonation';
import { ACTIVE_PROFILE_COOKIE } from '@/lib/profiles';
import { avecRedirection } from '@/lib/redirection-interne';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';

/** L'API refuse-t-elle ce jeton ? Une panne ou un délai ne le dit pas. */
async function sessionMorte(jeton: string): Promise<boolean> {
  try {
    await getMe(jeton);
    return false;
  } catch (erreur) {
    return erreur instanceof ApiError && erreur.status === 401;
  }
}

// Called when a Server Component detects a 401 from the API. RSC render
// cannot mutate cookies; redirecting here moves cleanup into a Route
// Handler, which can.
//
// TCK-3186 (P264.06) — l'adresse se relit : ouverte depuis un autre site, elle déconnectait une session valide.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const cookieStore = await cookies();
  const vers = (chemin: string) => NextResponse.redirect(new URL(chemin, request.url));
  const impersonation = cookieStore.get(IMPERSONATION_COOKIE)?.value;
  const session = cookieStore.get(AUTH_COOKIE_NAME)?.value;

  // TCK-600 (ADR-0055 §6) — c'est la session d'impersonation qui a expiré, pas celle de
  // l'opérateur : on n'efface qu'elle, et l'opérateur revient à la console.
  if (impersonation && (await sessionMorte(impersonation))) {
    cookieStore.delete(IMPERSONATION_COOKIE);
    cookieStore.delete(IMPERSONATION_MARKER_COOKIE);
    return vers('/super-admin/users');
  }
  // P305.03 — la page d'où l'on sort (`redirect`, bornée au site) : la connexion y ramène.
  const connexion = avecRedirection('/auth/login', request.nextUrl.searchParams.get('redirect'));
  if (!session) return vers(connexion);
  if (!(await sessionMorte(session))) return vers('/app');

  cookieStore.delete(AUTH_COOKIE_NAME);
  cookieStore.delete(ACTIVE_PROFILE_COOKIE);
  // L'impersonation tient à l'opérateur : son témoin laissé seul ferait passer la connexion par le relais.
  cookieStore.delete(IMPERSONATION_COOKIE);
  cookieStore.delete(IMPERSONATION_MARKER_COOKIE);
  return vers(connexion);
}
