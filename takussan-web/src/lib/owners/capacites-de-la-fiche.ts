import { capacitesDuProfilActif } from '@/lib/access/pages-admin-server';
import { isAgencyAdmin, isAgent } from '@/lib/roles';
import type { UserRole } from '@/types/user';

/**
 * TCK-3505 (P291.04) — les capacités que `ouvreLaFicheDuBailleur` attend. Elles n'ouvrent la fiche qu'à un
 * agent : rien n'est lu pour l'admin d'agence (son rôle suffit) ni pour les autres. C'est la lecture mémoïsée du
 * rendu (`capacitesDuProfilActif`), partagée par le layout, le titre et la page ; `null` : lecture en panne.
 */
export async function capacitesPourLaFiche(roles: readonly UserRole[]): Promise<readonly string[] | null> {
  return isAgent([...roles]) && !isAgencyAdmin([...roles]) ? capacitesDuProfilActif() : [];
}
