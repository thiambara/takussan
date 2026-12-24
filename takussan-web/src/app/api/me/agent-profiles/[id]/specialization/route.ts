import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { jetonEspaceApplicatif } from '@/lib/impersonation';
import { reponseSegmentInvalide, segmentAmont } from '@/lib/segments-amont';
import { urlApiServeur } from '@/lib/api';
import { enTetesDuRelais, fetchVersApi } from '@/lib/relais-api';
import { refusDEcritureDAutreSite } from '@/lib/requete-d-un-autre-site';


/**
 * TCK-259 — proxy for the Agent specialization + zones step.
 *
 * Forwards the JSON PATCH to the Laravel backend with the user's bearer
 * token. Used by the wizard step 3.
 */

type Params = Promise<{ id: string }>;

export async function PATCH(req: NextRequest, ctx: { params: Params }): Promise<NextResponse> {
  const refus = refusDEcritureDAutreSite(req);
  if (refus) return refus;
  const cookieStore = await cookies();
  const token = jetonEspaceApplicatif(cookieStore);
  if (!token) {
    return NextResponse.json({ code: 'unauthenticated' }, { status: 401 });
  }

  const id = segmentAmont((await ctx.params).id);
  if (id === null) return reponseSegmentInvalide();

  if (!/^\d+$/.test(id)) {
    return NextResponse.json({ code: 'invalid_profile_id' }, { status: 400 });
  }

  const body = await req.text();
  const upstream = await fetchVersApi(urlApiServeur(`/me/agent-profiles/${id}/specialization`), {
    method: 'PATCH',
    body,
    headers: {
      ...(await enTetesDuRelais(req)),
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
  }, { requete: req });

  const text = await upstream.text();
  return new NextResponse(text, {
    status: upstream.status,
    headers: { 'Content-Type': upstream.headers.get('content-type') ?? 'application/json' },
  });
}
