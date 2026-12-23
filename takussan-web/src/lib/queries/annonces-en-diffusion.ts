/**
 * TCK-3055 — le compte des annonces en diffusion, lu par la coque de la console (point vert d'« Annonces »).
 * Module à part : `lib/queries/super-admin.ts` n'entre pas dans le graphe client de la coque (TCK-1202).
 */
import { cheminApi } from '@/lib/chemin-api';
import { appelBff } from '@/lib/bff';
import type { AnnouncementsResponse } from '@/types/super-admin';

// TCK-3055 — le point « en diffusion » de l'entrée « Annonces » : les annonces actives, lues avec les colonnes de `state`.
// ⚠ Pas de filtre d'état à l'API : une page de 100 annonces ACTIVES (brouillons et arrêtées exclues par `is_active`).
export async function fetchAnnoncesEnDiffusion(): Promise<number> {
  const qs = new URLSearchParams();
  qs.set('fields[announcements]', 'id,is_active,starts_at,ends_at,stopped_at');
  qs.set('filter[is_active]', '1');
  qs.set('sort', '-starts_at');
  qs.set('per_page', '100');
  const reponse = await appelBff<AnnouncementsResponse>(cheminApi`/api/super-admin/announcements?${qs.toString()}`);
  return reponse.data.filter((a) => a.state === 'live').length;
}
