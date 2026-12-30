import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { jetonEspaceApplicatif } from '@/lib/impersonation';
import { reponseSegmentInvalide, segmentAmont } from '@/lib/segments-amont';
import { urlApiServeur } from '@/lib/api';
import { DELAI_RELAIS_FICHIER_MS, enTetesDuRelais, fetchVersApi } from '@/lib/relais-api';
import { refusDEcritureDAutreSite } from '@/lib/requete-d-un-autre-site';


/**
 * TCK-261 — multipart proxy for the SP onboarding KYC uploader.
 *
 * Server actions don't cleanly forward `multipart/form-data` bodies, so
 * the wizard POSTs directly to this Next route, which re-streams the
 * multipart body to the Laravel backend with the user's bearer token.
 */

type Params = Promise<{ id: string }>;

export async function POST(req: NextRequest, ctx: { params: Params }): Promise<NextResponse> {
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

  const upstream = await fetchVersApi(urlApiServeur(`/me/profiles/${id}/kyc/upload`), {
    method: 'POST',
    // Forward the multipart body byte-for-byte. Do NOT set Content-Type —
    // the boundary header in the original request must be preserved.
    body: req.body,
    // @ts-expect-error — Next supports `duplex: 'half'` to stream a request body
    duplex: 'half',
    headers: {
      ...(await enTetesDuRelais(req)),
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(req.headers.get('content-type')
        ? { 'Content-Type': req.headers.get('content-type')! }
        : {}),
    },
  }, { requete: req, delaiMs: DELAI_RELAIS_FICHIER_MS });

  const text = await upstream.text();
  // Preserve the upstream JSON shape (including 422 validation envelopes).
  return new NextResponse(text, {
    status: upstream.status,
    headers: { 'Content-Type': upstream.headers.get('content-type') ?? 'application/json' },
  });
}
