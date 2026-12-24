import { NextRequest, NextResponse } from 'next/server';

import { IMPERSONATION_COOKIE } from '@/lib/impersonation';
import { effacerLaSession } from '@/lib/impersonation-serveur';
import { cheminAmont, reponseSegmentInvalide } from '@/lib/segments-amont';
import { relayerVersApi } from '@/lib/relais-api';
import { refusDEcritureDAutreSite, refusDeLectureDAutreSite } from '@/lib/requete-d-un-autre-site';

/**
 * TCK-600 (ADR-0055 §6) — le relais same-origin de l'espace applicatif pendant une session.
 *
 * `apiRequest`, dans le navigateur, y envoie ses appels quand le témoin de session est posé : le
 * jeton d'impersonation est ajouté ICI, côté serveur, et n'atteint jamais la page. Ne sont transmis
 * ni le profil actif de l'opérateur (`X-Profile-Id`, `X-Active-Profile-Hint`, invariant 11), ni ses
 * cookies. Toute méthode est relayée : c'est l'API qui refuse l'écriture (403
 * `impersonation.read_only`), avec son message traduit — une seule règle, un seul endroit.
 */
async function relayer(request: NextRequest, segments: string[]): Promise<NextResponse> {
  // TCK-3349 (P277.06) — une lecture aussi : partie d'un autre site, elle vient sans le jeton (`Strict`), et effaçait
  // les cookies d'une session encore ouverte à l'API.
  const refus = refusDEcritureDAutreSite(request) ?? refusDeLectureDAutreSite(request);
  if (refus) return refus;
  const chemin = cheminAmont(segments);
  if (chemin === null) return reponseSegmentInvalide();
  const jeton = request.cookies.get(IMPERSONATION_COOKIE)?.value;
  if (!jeton) {
    const reponse = NextResponse.json({ code: 'impersonation.no_session' }, { status: 401 });
    effacerLaSession(reponse);
    return reponse;
  }

  const reponse = await relayerVersApi(request, `/${chemin}${request.nextUrl.search}`, {
    jeton,
    accepteDeLaRequete: true,
    init: { cache: 'no-store' },
  });
  // 401 : la session est échue, fermée, ou l'opérateur n'est plus `super_admin` — le jeton est mort.
  if (reponse.status === 401) effacerLaSession(reponse);
  return reponse;
}

type Ctx = { params: Promise<{ path: string[] }> };

async function gerer(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const { path } = await ctx.params;
  return relayer(request, path ?? []);
}

export const GET = gerer;
export const POST = gerer;
export const PUT = gerer;
export const PATCH = gerer;
export const DELETE = gerer;
