import { NextResponse } from 'next/server';

import { origineSite } from '@/lib/config-publique';

/**
 * TCK-3347 (P277.02, P277.04, ADR-0010, amendement du 2026-12-23) — d'où vient une requête reçue par un route handler.
 *
 * `SameSite=Lax` ne protège que ce qui demande un cookie. Poser ou effacer un cookie n'en demande aucun : le formulaire
 * d'un autre site ouvrait une session (`set-token`) ou la fermait sans révoquer le jeton (`logout`).
 *
 * **Tout gestionnaire qui exporte `POST`, `PUT`, `PATCH` ou `DELETE` appelle {@link refusDEcritureDAutreSite} en
 * premier**, avant de lire un cookie ou un corps. Garde : `src/app/api/__tests__/ecritures-d-un-autre-site.garde.test.ts`.
 */
const LECTURES = ['GET', 'HEAD', 'OPTIONS'];

const refus = (): NextResponse => NextResponse.json({ code: 'cross_site_request' }, { status: 403 });

/** Le refus d'une écriture partie d'un autre site, ou `null`. Une lecture passe toujours. */
export function refusDEcritureDAutreSite(request: Request): NextResponse | null {
  if (LECTURES.includes(request.method)) return null;
  const site = request.headers.get('sec-fetch-site');
  if (site !== null) return site === 'cross-site' ? refus() : null;
  // Navigateur sans `Sec-Fetch-Site` : il pose `Origin` sur toute écriture. Sans l'un ni l'autre, ce n'est pas un
  // navigateur, et il n'a aucun cookie à détourner.
  const origine = request.headers.get('origin');
  return origine === null || estLeFront(origine, request) ? null : refus();
}

/**
 * Le refus d'une LECTURE partie d'un autre site, ou `null` — pour les seules lectures qui laissent une trace ou ferment
 * une session. Sur `Sec-Fetch-Site` seul : un lien ne pose pas d'`Origin`.
 */
export function refusDeLectureDAutreSite(request: Request): NextResponse | null {
  return request.headers.get('sec-fetch-site') === 'cross-site' ? refus() : null;
}

/** L'hôte de `Host`, celui que le navigateur a demandé, et non celui de `request.url` : dans l'image, il est interne. */
function estLeFront(origine: string, request: Request): boolean {
  // `null` (cadre isolé, redirection entre sites) ne s'analyse pas : un autre site.
  if (!URL.canParse(origine)) return false;
  const hote = new URL(origine).host;
  return hote === request.headers.get('host') || hote === new URL(origineSite()).host;
}
