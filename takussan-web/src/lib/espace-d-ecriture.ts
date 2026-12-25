import type { EspaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { enImpersonation } from '@/lib/impersonation';

/**
 * TCK-3724 (P316.01, ADR-0004, amendement du 2026-12-25) — l'espace sous lequel une action serveur
 * écrit : celui que l'onglet a envoyé, à passer en `activeProfileId`. Le cookie n'est jamais un repli.
 *
 * `null` (aucun indice, l'API résout seule) quand l'onglet n'en tient aucun, quand la valeur n'a pas la
 * forme d'un profil — un argument d'action vient du navigateur, son type n'existe pas à l'exécution —,
 * et sous impersonation, où l'espace de l'opérateur n'est jamais transmis (ADR-0055, invariant 11).
 */
export async function espaceDEcriture(espace: EspaceDeLOnglet): Promise<string | null> {
  if (typeof espace !== 'string' || !/^[a-z_]+:\d+$/.test(espace)) return null;
  try {
    const { cookies } = await import('next/headers');
    return enImpersonation(await cookies()) ? null : espace;
  } catch {
    return null;
  }
}
