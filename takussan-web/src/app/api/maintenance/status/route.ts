import { NextResponse } from 'next/server';
import { enTetesServeurAmont, urlApiServeur } from '@/lib/api';
import { fetchVersApi } from '@/lib/relais-api';
import type { MaintenanceStatusResponse } from '@/types/super-admin';

/** La durée des copies du statut (TCK-218), ici, dans l'API et dans le navigateur. */
const COPIE_S = 60;

export async function GET() {
  // TCK-894 — appel partagé, mis en cache pour tous : le chemin serveur, sans l'IP ni la langue
  // d'un visiteur, qui entreraient dans la clé du cache de `fetch`.
  // TCK-1221 (P79.06) — `fetchVersApi` : une API sans réponse rend un 502 ou 504 JSON au lieu de
  // faire lever la route. Aucune requête du visiteur transmise : l'appel reste partagé.
  const upstream = await fetchVersApi(urlApiServeur('/maintenance/status'), {
    headers: { ...(await enTetesServeurAmont({ partage: true })), Accept: 'application/json' },
    next: { revalidate: COPIE_S },
  });
  const body = await upstream.text();
  const recalcule = upstream.ok ? aLInstant(body, Date.now()) : null;
  if (recalcule) return new NextResponse(recalcule.corps, { status: upstream.status, headers: { 'Cache-Control': recalcule.cache } });

  const headers: HeadersInit = {};
  const cache = upstream.headers.get('cache-control');
  if (cache) headers['Cache-Control'] = cache;

  return new NextResponse(body, { status: upstream.status, headers });
}

/**
 * TCK-3458 (P294.10) — le statut d'une copie gardée, recalculé à `maintenant` depuis les dates de sa fenêtre, avec les
 * règles de `MaintenanceService::status` et `statusMaxAge`. `null` : pas de fenêtre, ou un corps illisible — il se
 * relaie tel quel.
 */
function aLInstant(body: string, maintenant: number): { corps: string; cache: string } | null {
  let recu: Partial<MaintenanceStatusResponse> | null;
  try {
    recu = JSON.parse(body) as Partial<MaintenanceStatusResponse> | null;
  } catch {
    return null;
  }
  const fenetre = recu?.data?.window;
  if (!recu?.data || !fenetre) return null;

  const debut = Date.parse(fenetre.starts_at);
  const fin = Date.parse(fenetre.ends_at);
  const bandeau = debut - fenetre.banner_lead_minutes * 60_000;
  if (![debut, fin, bandeau].every(Number.isFinite)) return null;

  const finie = fin <= maintenant;
  const data = {
    ...recu.data,
    active: !finie && debut <= maintenant,
    show_banner: !finie && bandeau <= maintenant,
    window: finie ? null : fenetre,
  };
  const attentes = [bandeau, debut, fin].filter((x) => x > maintenant).map((x) => Math.floor((x - maintenant) / 1000));
  return { corps: JSON.stringify({ ...recu, data }), cache: `max-age=${Math.min(COPIE_S, ...attentes)}, public` };
}
