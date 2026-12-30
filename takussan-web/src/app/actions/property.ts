'use server';

import { ApiError, apiRequest, refusDAction, type RefusDAction } from '@/lib/api';
import { espaceDEcriture } from '@/lib/espace-d-ecriture';
import type { EspaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { getToken } from '@/lib/session';
import { segmentDeSlug } from '@/lib/slug-de-bien';
import { getTranslations } from 'next-intl/server';
import type { AnonymousLeadPayload } from '@/types/contact-lead';
import type {
  BookingRequestPayload,
  OfferRequestPayload,
  ReportPayload,
  VisitRequestPayload,
} from '@/types/visit';
import { cheminApi } from '@/lib/chemin-api';
import { journaliserErreurInattendue } from '@/lib/journal-erreur-action';

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | ({ ok: false; status?: number; errors?: Record<string, string[]> } & RefusDAction);

/**
 * TCK-1406 (ADR-0072 § 7) — la clé d'idempotence REÇUE du composant client part telle quelle dans
 * l'en-tête : l'action ne l'engendre jamais (neuve à chaque appel, elle ne protégerait de rien).
 */
function enTeteIdempotence(cleIdempotence: string | undefined): { headers?: Record<string, string> } {
  return cleIdempotence ? { headers: { 'Idempotency-Key': cleIdempotence } } : {};
}

async function errorFromApi(
  e: unknown,
): Promise<{ status?: number; errors?: Record<string, string[]> } & RefusDAction> {
  journaliserErreurInattendue('property', e);
  const [tRacine, t] = await Promise.all([
    getTranslations(),
    getTranslations('serverActions.properties'),
  ]);
  if (e instanceof ApiError) {
    const data = (e.data ?? {}) as { errors?: Record<string, string[]> };
    // TCK-590 — personne ne lirait la demande (bien sans contact joignable, agence sans admin
    // actif) : l'API refuse AVANT d'écrire, et le visiteur l'apprend dans sa langue, sans
    // croire qu'on le rappellera.
    if (e.status === 409 && e.codeMetier === 'lead.contact_unavailable') {
      return { status: 409, code: e.codeMetier, message: tRacine('publicLeadErrors.contactUnavailable') };
    }
    return {
      status: e.status,
      // TCK-1406 — le composant renouvelle sa clé sur `idempotency.key_reused` (ADR-0072 § 7) : le code
      // vient de `refusDAction`, qui le rend pour tout refus (TCK-3008).
      // ⚠️ C'était `data.message ?? t('apiError', …)`, et `data.message` relayait TEL QUEL le
      // « Unauthenticated. » anglais de Laravel — le cas le plus fréquent d'un 401. Le repli
      // `Erreur (404).` est un gabarit interpolé, donc invisible au scanner de check-i18n ;
      // il s'affichait bien (TCK-292, lot K).
      ...refusDAction(e, tRacine, t('apiError', { status: String(e.status) })),
      errors: data.errors,
    };
  }
  return { message: t('networkError') };
}

/**
 * TCK-598, après verif-598 (m5) — le slug est un ARGUMENT DU CLIENT : interpolé brut, il faisait
 * poster le serveur Next sur n'importe quel chemin de l'hôte de l'API. Hors de la forme d'un slug
 * de bien (`lib/slug-de-bien.ts`), rien ne part, et l'appelant reçoit le 404 d'un bien inconnu.
 */
async function bienIntrouvable(): Promise<ActionResult<never>> {
  return { ok: false, ...(await errorFromApi(new ApiError(404, null))) };
}

/** Le jeton manque : aucune requête n'est partie. */
async function authRequise(): Promise<ActionResult<never>> {
  const t = await getTranslations('serverActions.shared');
  return { ok: false, status: 401, message: t('authRequired') };
}

/**
 * TCK-597 (V12) — signaler ne demande pas de compte. Le jeton part QUAND il existe : il
 * rattache le signalement au compte, qui sera prévenu de l'issue. Sans lui, l'API retient une
 * empreinte de l'adresse, jamais l'adresse. `company` est le pot de miel (cf. `submitContactLead`).
 */
export async function submitPropertyReport(
  slug: string,
  payload: ReportPayload,
): Promise<ActionResult> {
  const segment = segmentDeSlug(slug);
  if (segment === null) return bienIntrouvable();
  const token = await getToken();
  try {
    await apiRequest(cheminApi`/api/public/properties/${segment}/report`, {
      method: 'POST',
      body: payload,
      token,
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, ...(await errorFromApi(e)) };
  }
}

/**
 * TCK-597 (V12) — la jumelle pour un avis public : même régime, sans compte, jeton si connecté.
 * Raccord TCK-598 (m5) : l'identifiant vient du client comme le slug ; hors d'un entier positif,
 * rien ne part, et l'appelant reçoit le 404 d'un élément inconnu.
 */
export async function submitReviewReport(
  reviewId: number,
  payload: ReportPayload,
): Promise<ActionResult> {
  if (!Number.isSafeInteger(reviewId) || reviewId <= 0) return bienIntrouvable();
  const token = await getToken();
  try {
    await apiRequest(cheminApi`/api/public/reviews/${reviewId}/report`, {
      method: 'POST',
      body: payload,
      token,
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, ...(await errorFromApi(e)) };
  }
}

export async function submitVisitRequest(
  slug: string,
  payload: VisitRequestPayload,
): Promise<ActionResult> {
  const segment = segmentDeSlug(slug);
  if (segment === null) return bienIntrouvable();
  const token = await getToken();
  try {
    await apiRequest(cheminApi`/api/public/properties/${segment}/visit-request`, {
      method: 'POST',
      body: payload,
      token,
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, ...(await errorFromApi(e)) };
  }
}

export async function submitBookingRequest(
  slug: string,
  payload: BookingRequestPayload,
  cleIdempotence?: string,
): Promise<ActionResult> {
  const segment = segmentDeSlug(slug);
  if (segment === null) return bienIntrouvable();
  const token = await getToken();
  if (!token) return authRequise();
  try {
    await apiRequest(cheminApi`/api/public/properties/${segment}/booking-request`, {
      method: 'POST',
      body: payload,
      token,
      ...enTeteIdempotence(cleIdempotence),
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, ...(await errorFromApi(e)) };
  }
}

/**
 * TCK-180 — review eligibility for the connected user on a given property.
 * Anonymous → returns `{ eligible: false, alreadyReviewed: false }` without
 * calling the backend (the route is gated by sanctum).
 */
export async function getReviewEligibility(
  slug: string,
): Promise<{ eligible: boolean; alreadyReviewed: boolean }> {
  const token = await getToken();
  if (!token) return { eligible: false, alreadyReviewed: false };
  try {
    const res = await apiRequest<{
      data: { eligible: boolean; reason: string; already_reviewed: boolean };
    }>(cheminApi`/api/public/properties/${slug}/review-eligibility`, {
      token,
    });
    return {
      eligible: !!res.data.eligible,
      alreadyReviewed: !!res.data.already_reviewed,
    };
  } catch (err) {
    journaliserErreurInattendue('property', err);
    return { eligible: false, alreadyReviewed: false };
  }
}

/**
 * TCK-176 — purchase-offer submission. Same endpoint as
 * `submitBookingRequest`, but with the offer payload (no dates / guests).
 * Backend branches on `Property.contract_type === 'sale'`.
 */
export async function submitPurchaseOffer(
  slug: string,
  payload: OfferRequestPayload,
  cleIdempotence?: string,
): Promise<ActionResult> {
  const segment = segmentDeSlug(slug);
  if (segment === null) return bienIntrouvable();
  const token = await getToken();
  if (!token) return authRequise();
  try {
    await apiRequest(cheminApi`/api/public/properties/${segment}/booking-request`, {
      method: 'POST',
      body: payload,
      token,
      ...enTeteIdempotence(cleIdempotence),
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, ...(await errorFromApi(e)) };
  }
}

export async function submitContactMessage(
  slug: string,
  message: string,
  cleIdempotence?: string,
): Promise<ActionResult<{ conversation_id: number; redirect_to: string }>> {
  const segment = segmentDeSlug(slug);
  if (segment === null) return bienIntrouvable();
  const token = await getToken();
  if (!token) return authRequise();
  try {
    const res = await apiRequest<{ data: { conversation_id: number; redirect_to: string } }>(
      cheminApi`/api/public/properties/${segment}/contact-message`,
      { method: 'POST', body: { message }, token, ...enTeteIdempotence(cleIdempotence) },
    );
    return { ok: true, data: res.data };
  } catch (e) {
    return { ok: false, ...(await errorFromApi(e)) };
  }
}

/**
 * TCK-161 — anonymous lead capture. Public endpoint, no auth required.
 * The `company` field is a honeypot; bots fill all visible inputs and
 * the backend silently accepts but skips persistence when it's not empty.
 */
export async function submitContactLead(
  slug: string,
  payload: AnonymousLeadPayload,
  cleIdempotence?: string,
): Promise<ActionResult> {
  const segment = segmentDeSlug(slug);
  if (segment === null) return bienIntrouvable();
  try {
    await apiRequest(cheminApi`/api/public/properties/${segment}/contact-lead`, {
      method: 'POST',
      body: payload,
      ...enTeteIdempotence(cleIdempotence),
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, ...(await errorFromApi(e)) };
  }
}

/**
 * TCK-441 — contact ANONYME d'un AGENT, jumelle de `submitContactLead` ci-dessus.
 *
 * Elle remplace le `mailto:` que la fiche d'agent composait à partir de `agent.email`,
 * c'est-à-dire l'adresse de CONNEXION de l'agent, servie jusqu'ici sur un endpoint public
 * énumérable par slug.
 *
 * ⚠️ Aucun jeton n'est lu, et c'est délibéré : le régime du contact public de ce dépôt est
 * anonyme depuis TCK-161. La barrière est le `throttle` côté API et le pot de miel `company`,
 * jamais un compte à créer.
 *
 * Elle vit dans ce module — et non dans un module « agent » — parce qu'elle partage
 * `errorFromApi` avec sa jumelle : deux mappings d'erreur pour le même formulaire
 * divergeraient sans que rien ne le dise.
 */
export async function submitAgentContactLead(
  slug: string,
  payload: AnonymousLeadPayload,
  cleIdempotence?: string,
): Promise<ActionResult> {
  try {
    await apiRequest(cheminApi`/api/public/agents/${slug}/contact-lead`, {
      method: 'POST',
      body: payload,
      ...enTeteIdempotence(cleIdempotence),
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, ...(await errorFromApi(e)) };
  }
}

export async function submitReview(
  propertyId: number,
  payload: { rating: number; title?: string; content?: string },
  espace: EspaceDeLOnglet,
): Promise<ActionResult> {
  const token = await getToken();
  if (!token) return authRequise();
  try {
    await apiRequest(cheminApi`/api/properties/${propertyId}/reviews`, {
      method: 'POST',
      body: payload,
      token,
      activeProfileId: await espaceDEcriture(espace),
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, ...(await errorFromApi(e)) };
  }
}

/**
 * Post (or overwrite) the public reply on a review. Backend exposes a single
 * `POST /api/reviews/{review}/reply` endpoint that performs an upsert — we
 * reuse it for both initial post and edit (see TCK-073 notes).
 */
export async function submitReviewReply(
  reviewId: number,
  replyContent: string,
  espace: EspaceDeLOnglet,
): Promise<ActionResult> {
  const token = await getToken();
  if (!token) return authRequise();
  try {
    await apiRequest(cheminApi`/api/reviews/${reviewId}/reply`, {
      method: 'POST',
      body: { reply_content: replyContent },
      token,
      activeProfileId: await espaceDEcriture(espace),
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, ...(await errorFromApi(e)) };
  }
}
