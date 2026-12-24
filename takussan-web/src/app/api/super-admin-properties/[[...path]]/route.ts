import { AUTH_COOKIE_NAME } from '@/lib/constants';
import { NextRequest, NextResponse } from 'next/server';
import { cheminAmont, reponseSegmentInvalide } from '@/lib/segments-amont';
import { relayerVersApi } from '@/lib/relais-api';
import { refusDEcritureDAutreSite } from '@/lib/requete-d-un-autre-site';

/**
 * TCK-3053 — le relais du catalogue des biens de la console : `/api/admin/properties[/...]`, l'espace de la console
 * (`super_admin` seul : 403 à tout autre niveau). Il visait `/api/properties`, la route de l'AGENCE, qui rendait à un
 * `viewer` 200 et `total = 0` — la page concluait « Aucun bien à afficher » devant 572 biens. Lire, retirer
 * (`{id}/withdraw`) et archiver en lot (`bulk-archive`) : GET et POST seulement — publier, dépublier et supprimer sont
 * des gestes de l'agence (décision 3a).
 */
async function forward(request: NextRequest, segments: string[]): Promise<NextResponse> {
  const refus = refusDEcritureDAutreSite(request);
  if (refus) return refus;
  const chemin = cheminAmont(segments);
  if (chemin === null) return reponseSegmentInvalide();
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token) return NextResponse.json({ code: 'unauthenticated' }, { status: 401 });

  const suffix = chemin !== '' ? `/${chemin}` : '';
  return relayerVersApi(request, `/admin/properties${suffix}${request.nextUrl.search}`, { jeton: token });
}

type Ctx = { params: Promise<{ path?: string[] }> };

export async function GET(request: NextRequest, ctx: Ctx) {
  const { path } = await ctx.params;
  return forward(request, path ?? []);
}
export async function POST(request: NextRequest, ctx: Ctx) {
  const { path } = await ctx.params;
  return forward(request, path ?? []);
}
