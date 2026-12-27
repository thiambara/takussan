import { getMyProfilesAction } from '@/app/actions/profiles';
import { fetchInterventionDOrigine, type InterventionDOrigine } from '@/lib/service-provider-onboarding';
import { getToken } from '@/lib/session';

export interface InterventionQuiAttend {
  readonly spProfileId: number;
  readonly intervention: InterventionDOrigine;
}

/**
 * P305.03 (TCK-3591) — l'intervention jointe à une invitation acceptée et pas encore prise, pour le rappel de l'accueil
 * du prestataire. L'API seule juge si elle attend encore (`demandeDOrigine` : lien non consommé, encore à prendre).
 * Une panne ne rend rien : l'accueil s'ouvre sans rappel.
 */
export async function lireInterventionQuiAttend(profilActif: string | null): Promise<InterventionQuiAttend | null> {
  try {
    const [token, spProfileId] = await Promise.all([getToken(), profilPrestataire(profilActif)]);
    if (!token || spProfileId === null) return null;
    const { data } = await fetchInterventionDOrigine(token, spProfileId, 'title,agency,respond_by');
    return data ? { spProfileId, intervention: data } : null;
  } catch {
    return null;
  }
}

/** Le profil actif s'il est prestataire ; sans lui (aucun cookie), le premier profil prestataire actif du compte. */
async function profilPrestataire(profilActif: string | null): Promise<number | null> {
  const id = /^service_provider:(\d+)$/.exec(profilActif ?? '')?.[1];
  if (id !== undefined) return Number(id);
  const profils = await getMyProfilesAction();
  if (!profils.ok) return null;
  return profils.data.data.find((p) => p.type === 'service_provider' && p.status === 'active')?.numeric_id ?? null;
}
