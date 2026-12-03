'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import type { DernierMouvement, MouvementDeLaConsole } from '@/lib/queries/super-admin-credits';
import { cn } from '@/lib/utils';

/**
 * TCK-3049 — les pièces communes de « Crédits » (liste et portefeuille) : la tuile de chiffre (la maquette
 * `ChiffreFiltre`, en lecture), les classes de table de la famille Argent, et les phrases d'un mouvement.
 */

/** Les classes de la table de la console (en-têtes en petites capitales, lignes de 40 px), celles de Reversements. */
export const CLASSES_DE_TABLE =
  '[&_table]:table-fixed [&_thead_tr]:h-[2.25rem] [&_thead]:bg-transparent [&_th]:text-[0.6875rem] [&_th]:font-semibold [&_th]:tracking-[0.05em] [&_th]:uppercase [&_th]:leading-normal [&_tbody_td]:text-ui [&_td]:leading-normal [&_td:last-child]:pr-4 [&_th:last-child]:pr-4 [&_th_button]:font-semibold! [&_th_button]:tracking-[0.05em]! [&_th_button]:uppercase! [&_td:first-child]:pl-4 [&_th:first-child]:pl-4';

/** Une tuile de chiffre, en lecture : libellé, valeur, détail ; `alerte` pose le point d'avertissement. */
export function Chiffre({
  libelle,
  valeur,
  detail,
  alerte = false,
  testid,
}: {
  readonly libelle: string;
  readonly valeur: string;
  readonly detail?: ReactNode;
  readonly alerte?: boolean;
  readonly testid: string;
}) {
  return (
    <div data-testid={testid} className="min-w-0 rounded-xl border border-border bg-card px-3 py-2.5 md:px-4 md:py-3">
      <p className="flex items-center gap-1.5 truncate text-[0.75rem] leading-normal text-muted-foreground md:font-medium">
        {alerte ? <span className="size-1.5 flex-none rounded-full bg-warning" aria-hidden="true" /> : null}
        {libelle}
      </p>
      <p className="mt-0.5 truncate font-display text-[1.125rem] font-semibold leading-normal tabular-nums md:mt-1 md:text-[1.375rem] md:leading-tight md:tracking-titre">
        {valeur}
      </p>
      {detail ? <p className="truncate text-[0.75rem] leading-normal md:mt-0.5 tabular-nums text-muted-foreground">{detail}</p> : null}
    </div>
  );
}

/** Un nombre de crédits signé : « +20 », « −35 » (le vrai signe moins), jamais « +-35 ». */
export function creditsSignes(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0';
}

/** « 19 nov. · Expiration · −120 » : le dernier mouvement d'une agence, en une ligne. */
export function useLigneDuMouvement() {
  const t = useTranslations('superAdmin.credits');
  const tCredits = useTranslations('credits');
  const fmt = useFormatteurs();
  return (m: DernierMouvement | null) =>
    m ? t('mouvement', { date: fmt.jourMois(m.at), operation: tCredits(`types.${m.kind}`), credits: creditsSignes(m.credits) }) : VALEUR_ABSENTE;
}

/** Le détail d'une ligne du journal : l'offre et le bien, la place de l'annuaire, le lot expiré, ou le motif et son auteur. */
export function useDetailDuMouvement() {
  const t = useTranslations('superAdmin.credits.portefeuille');
  const tCredits = useTranslations('credits');
  return (m: MouvementDeLaConsole): string => {
    if (m.boost) {
      const offre = tCredits(`offres.${m.boost.kind === 'badge' && m.boost.variant ? m.boost.variant : m.boost.kind}.nom`);
      return m.boost.property ? `${offre} · ${m.boost.property.title}` : offre;
    }
    if (m.agency_spotlight_id !== null && m.agency_spotlight_id !== undefined) {
      const ville = m.spotlight?.city?.name;
      return ville ? t('detailPlaceVille', { ville }) : t('detailPlace');
    }
    if (m.type === 'expire' && m.lot) return t('detailExpiration', { origin: tCredits(`origins.${m.lot.origin}`) });
    const morceaux = [m.reason, m.actor?.name].filter((x): x is string => Boolean(x));
    return morceaux.length > 0 ? morceaux.join(' · ') : VALEUR_ABSENTE;
  };
}

export function classeDesCredits(n: number) {
  return cn('font-semibold tabular-nums', n > 0 && 'text-success');
}
