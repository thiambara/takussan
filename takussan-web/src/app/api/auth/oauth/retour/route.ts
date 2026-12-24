import { NextRequest, NextResponse } from 'next/server';

import { departDemande, departReconnu, oublierLeDepart } from '@/lib/depart-oauth';
import { refusDEcritureDAutreSite } from '@/lib/requete-d-un-autre-site';

/**
 * TCK-3351 (P277.03) — au retour du fournisseur, avant tout appel à l'API : ce navigateur a-t-il demandé ce `state` ?
 * L'empreinte s'efface dans tous les cas, un `state` ne sert qu'une fois.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const refus = refusDEcritureDAutreSite(request);
  if (refus) return refus;
  const retour = await departDemande(request);
  if (!retour) return NextResponse.json({ code: 'invalid_json_body' }, { status: 400 });

  const reponse = NextResponse.json({ reconnu: departReconnu(request, retour.provider, retour.state) });
  oublierLeDepart(reponse, retour.provider);
  return reponse;
}
