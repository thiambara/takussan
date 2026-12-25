import { ACTIVE_PROFILE_COOKIE, fetchMyProfiles, patchActiveProfile } from '@/lib/profiles';
import { ApiError } from '@/lib/api';
import { NextRequest, NextResponse } from 'next/server';
import { jetonEspaceApplicatif } from '@/lib/impersonation';
import { refusDEcritureDAutreSite } from '@/lib/requete-d-un-autre-site';

const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

function poserLEspace(response: NextResponse, profil: string): NextResponse {
  response.cookies.set(ACTIVE_PROFILE_COOKIE, profil, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: COOKIE_MAX_AGE,
  });
  return response;
}

/**
 * TCK-3210 — la personne quitte un espace qu'elle a perdu : le cookie tombe, l'API n'a rien à écrire. Sans cela, chaque
 * page et chaque écriture porteraient l'indice d'un profil qui n'est plus le sien.
 */
export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const refus = refusDEcritureDAutreSite(request);
  if (refus) return refus;
  const response = new NextResponse(null, { status: 204 });
  response.cookies.delete(ACTIVE_PROFILE_COOKIE);
  return response;
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const refus = refusDEcritureDAutreSite(request);
  if (refus) return refus;
  const token = jetonEspaceApplicatif(request.cookies);
  if (!token) return NextResponse.json(null, { status: 401 });

  let payload: { profile_id?: unknown; remember?: unknown };
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ code: 'invalid_json_body' }, { status: 400 });
  }

  if (typeof payload.profile_id !== 'string' || payload.profile_id.length === 0) {
    return NextResponse.json({ code: 'profile_id_required' }, { status: 422 });
  }

  // TCK-2621 — « Se souvenir de mon choix » (TCK-2620) : relayé tel quel, booléen ou absent. Il était
  // perdu ici : le relais ne transmettait que `profile_id`, et l'API retenait toujours.
  if (payload.remember !== undefined && typeof payload.remember !== 'boolean') {
    return NextResponse.json({ code: 'remember_must_be_boolean' }, { status: 422 });
  }

  try {
    const result = await patchActiveProfile(token, payload.profile_id, payload.remember);
    return poserLEspace(NextResponse.json(result), result.data.id);
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json(err.data, { status: err.status });
    }
    console.error('[BFF] Failed to switch profile.', err);
    return NextResponse.json({ code: 'server_error' }, { status: 500 });
  }
}

/**
 * P305.07 (TCK-3597) — l'espace d'une invitation acceptée devient l'espace ACTIF : le cookie, et lui seul. `PATCH` retient
 * aussi l'espace sur le compte (`last_active_profile`), ce que l'ADR-0004 réserve à un choix de la personne.
 *
 * Un route handler et non l'action serveur qui accepte : une action qui pose un cookie re-rend la page, et celle de
 * l'invitation, désormais acceptée, montrerait son écran « déjà acceptée » avant l'assistant.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const refus = refusDEcritureDAutreSite(request);
  if (refus) return refus;
  const token = jetonEspaceApplicatif(request.cookies);
  if (!token) return NextResponse.json(null, { status: 401 });

  const corps = (await request.json().catch(() => null)) as { profile_id?: unknown } | null;
  const demande = corps?.profile_id;
  if (typeof demande !== 'string' || demande.length === 0) {
    return NextResponse.json({ code: 'profile_id_required' }, { status: 422 });
  }

  try {
    // Seul un profil que le compte porte : la valeur posée est celle de l'API, jamais celle de la requête.
    const profil = (await fetchMyProfiles(token)).data.find((p) => p.id === demande);
    if (!profil) return NextResponse.json({ code: 'profile_not_found' }, { status: 404 });
    return poserLEspace(NextResponse.json({ data: { id: profil.id } }), profil.id);
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json(err.data, { status: err.status });
    }
    console.error('[BFF] Failed to activate the joined profile.', err);
    return NextResponse.json({ code: 'server_error' }, { status: 500 });
  }
}
