import type { ReactNode } from 'react';
import { cache } from 'react';
import { getTranslations } from 'next-intl/server';

import { FamilleReservee, PageReservee } from '@/components/admin/super/briques/PageReservee';
import { fetchPlatformAbilities } from '@/lib/platform-abilities';
import { getOperatorToken } from '@/lib/session';

import { autorisationDesHabilitations, cleDuNomDeLaPage, familleEnCarte, niveauRequis } from './gestes-de-console';
import { pagesDeLInventaire } from './inventaire-console';

/**
 * TCK-3037 (ADR-0142 § 2) — la face SERVEUR de la garde de page de la console.
 *
 * Une page serveur de `/super-admin` qui lit (accueil, `web-vitals`, `plans`, `audit`, `users/[id]`…) lit AVANT que
 * la coque cliente ne monte : la garde de la coque (`GardeDePageDeConsole`) l'empêcherait d'être AFFICHÉE, pas de
 * PARTIR — et le refus de l'API arriverait quand même. D'où cet appel, première instruction de chaque page serveur,
 * avant toute lecture :
 *
 * ```tsx
 * export default async function Page() {
 *   const reservee = await garderPageDeConsole('/super-admin/payouts');
 *   if (reservee) return reservee;
 *   …
 * }
 * ```
 *
 * Il rend l'état « Réservé » (jamais un `redirect` : la page reste dans la coque, la navigation intacte) ou `null`.
 * Le motif est celui de la page dans l'inventaire (`[id]` compris) ; la garde de recensement
 * (`inventaire-console.test.ts`) vérifie que chaque page serveur l'appelle, avec SON motif, avant toute lecture.
 *
 * Coût : aucune requête de plus. Les gestes sont ceux que le layout a déjà lus, par la même promesse
 * {@link habilitationsDuRendu}, mémoïsée par rendu.
 */

/**
 * `GET /api/admin/me/abilities` avec le jeton de l'opérateur, UNE fois par rendu : le layout de la console et la
 * garde de page partagent la promesse (`cache()` de React, clé = le jeton).
 */
export const habilitationsDuRendu = cache((token: string) => fetchPlatformAbilities(token));

export async function garderPageDeConsole(motif: string): Promise<ReactNode | null> {
  const page = pagesDeLInventaire().find((p) => p.motif === motif);
  if (page === undefined) {
    throw new Error(`garderPageDeConsole : « ${motif} » n'est pas une page de l'inventaire de la console.`);
  }
  const token = await getOperatorToken();
  const lues = token ? await habilitationsDuRendu(token) : null;
  // Sans opérateur, ou refusé faute de second facteur : le layout redirige ou demande le code ; la page, elle, ne lit
  // rien en attendant.
  const habilitations = lues && !('doubleFacteur' in lues) ? lues : null;
  if (autorisationDesHabilitations(habilitations)(page.geste)) return null;

  const t = await getTranslations('nav.superAdmin.items');
  // Lot fidélité 5 — la même forme que la garde de la coque (`ReserveeDeLaPage`) : le Radar en carte sous sa tête.
  const famille = familleEnCarte(page);
  if (famille) {
    const tFamilles = await getTranslations('nav.superAdmin.familles');
    return (
      <FamilleReservee
        famille={famille}
        nomDeLaPage={t(cleDuNomDeLaPage(page))}
        nomDeLaFamille={tFamilles(page.famille.cleLibelle)}
        niveau={habilitations?.level ?? null}
      />
    );
  }
  return (
    <PageReservee
      nomDeLaPage={t(cleDuNomDeLaPage(page))}
      niveauRequis={niveauRequis(page.geste, habilitations?.minimum_levels)}
      niveau={habilitations?.level ?? null}
    />
  );
}
