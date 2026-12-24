import { NextRequest, NextResponse } from 'next/server';

import { IMPERSONATION_COOKIE, IMPERSONATION_REPRISE } from '@/lib/impersonation';
import { effacerLaSession } from '@/lib/impersonation-serveur';
import { destinationInterne } from '@/lib/redirection-interne';

/** Une destination du site, jamais cette route elle-même : elle tournerait en rond. */
function destination(brute: string | null): string {
  const chemin = destinationInterne(brute);
  return new URL(chemin, 'https://x.invalid').pathname === IMPERSONATION_REPRISE ? destinationInterne(null) : chemin;
}

/**
 * TCK-3345 (P277.01, ADR-0055 § 6) — le détour d'une page demandée avec le témoin de session mais sans le jeton.
 *
 * Le jeton est en `SameSite=Strict` : une navigation partie d'un autre site (le lien d'un courriel) ne le porte pas, ni
 * aucune des redirections qui la suivent. Une page vide, qui ouvre elle-même l'adresse, repart de la même origine : le
 * jeton revient. `location.reload()` ne suffirait pas, un rechargement garde l'origine du premier départ.
 *
 * Toujours sans jeton alors que le navigateur l'aurait envoyé : le témoin est périmé, il s'efface. `Sec-Fetch-Site` en
 * juge, et non `passage`, qu'un autre site peut écrire dans son lien ; `passage` ne sert qu'aux navigateurs qui
 * n'envoient pas cet en-tête, pour qu'ils ne tournent pas en rond.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const vers = destination(request.nextUrl.searchParams.get('vers'));
  const site = request.headers.get('sec-fetch-site');
  const jeton = request.cookies.get(IMPERSONATION_COOKIE)?.value;
  const jetonAttendu = site === null ? request.nextUrl.searchParams.get('passage') === '2' : site !== 'cross-site';

  if (jeton || jetonAttendu) {
    const reponse = NextResponse.redirect(new URL(vers, request.url));
    reponse.headers.set('Cache-Control', 'no-store');
    if (!jeton) effacerLaSession(reponse);
    return reponse;
  }

  // `URLSearchParams` encode guillemets et chevrons : rien de `vers` ne sort de l'attribut.
  const suite = `${IMPERSONATION_REPRISE}?${new URLSearchParams({ vers, passage: '2' })}`.replaceAll('&', '&amp;');
  return new NextResponse(
    `<!doctype html><html><head><meta charset="utf-8"><title>Takussan</title><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${suite}"></head><body></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );
}
