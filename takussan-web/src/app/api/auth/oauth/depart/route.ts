import { NextRequest, NextResponse } from 'next/server';

import { departDemande, garderLeDepart } from '@/lib/depart-oauth';
import { refusDEcritureDAutreSite } from '@/lib/requete-d-un-autre-site';

/** TCK-3351 (P277.03) — le navigateur part chez le fournisseur : il garde l'empreinte du `state` émis par l'API. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const refus = refusDEcritureDAutreSite(request);
  if (refus) return refus;
  const depart = await departDemande(request);
  if (!depart?.state) return NextResponse.json({ code: 'invalid_json_body' }, { status: 400 });

  const reponse = new NextResponse(null, { status: 204 });
  garderLeDepart(reponse, depart.provider, depart.state);
  return reponse;
}
