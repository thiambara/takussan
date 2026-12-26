'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronRight } from 'lucide-react';

import { Geste, PageDeConsole } from '@/components/admin/super/briques';
import type { BoostKind, BoostVariant } from '@/components/boost/types';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';
import { cn } from '@/lib/utils';

/**
 * TCK-3048 (audit 10, chantier F, décision 3a) — le cadre commun des quatre onglets de « Mise en avant » : titre,
 * sous-titre, lien « Crédits › » (deux entrées liées), le geste de tête de l'onglet, puis les onglets de l'inventaire
 * (Annonces · Agences dans l'annuaire · Offres et prix · Mesure). Au téléphone, aucun geste n'est rendu.
 */
export function CadreDeLaMiseEnAvant({ action, children }: { readonly action?: ReactNode; readonly children: ReactNode }) {
  const tPage = useTranslations('superAdmin.pages.boosts');
  const t = useTranslations('superAdmin.miseEnAvant');
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);
  const actions = (
    <>
      <Geste geste={GESTE_SUPER_ADMIN}>
        <Link
          href="/super-admin/credits"
          className="inline-flex items-center gap-1 rounded-sm pr-2 text-[0.8125rem] font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
          data-testid="mise-en-avant-credits"
        >
          {t('lienCredits')}
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </Link>
      </Geste>
      {telephone || !action ? null : <Geste geste={GESTE_SUPER_ADMIN}>{action}</Geste>}
    </>
  );
  // L'en-tête en objet : la garde `aucun-title-porteur-de-donnee` (TCK-361) lit tout attribut `title` du dossier.
  // Clôture 2026-12-04 — au téléphone, ni sous-titre ni actions (aucune maquette n'en dessine) : l'en-tête sort du flux.
  const entete = { title: tPage('title'), description: telephone ? undefined : tPage('subtitle'), actions: telephone ? undefined : actions };
  return (
    <PageDeConsole {...entete} sousNavigation>
      {children}
    </PageDeConsole>
  );
}

/** Une tuile de chiffre (la maquette `ChiffreFiltre`) : un filtre quand `onClick` est donné, une lecture sinon. */
export function Chiffre({
  libelle,
  valeur,
  detail,
  actif = false,
  onClick,
  testid,
  className,
}: {
  readonly libelle: string;
  readonly valeur: string;
  readonly detail?: ReactNode;
  readonly actif?: boolean;
  readonly onClick?: () => void;
  readonly testid: string;
  readonly className?: string;
}) {
  const classes = cn(
    'block min-w-0 rounded-xl border bg-card px-3 py-2.5 text-left md:px-4 md:py-3',
    onClick && 'outline-none transition-colors hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring',
    actif ? 'border-primary ring-2 ring-primary/12' : 'border-border',
    className,
  );
  const contenu = (
    <>
      <span className="block truncate text-detail leading-normal font-medium text-muted-foreground">{libelle}</span>
      <span className="mt-0.5 block truncate font-display text-[1.125rem] font-semibold leading-tight tracking-[-0.02em] tabular-nums md:mt-1 md:text-[1.375rem]">
        {valeur}
      </span>
      {detail ? <span className="mt-0.5 block truncate text-detail leading-normal tabular-nums text-muted-foreground">{detail}</span> : null}
    </>
  );
  return onClick ? (
    <button type="button" aria-pressed={actif} onClick={onClick} data-testid={testid} className={classes}>
      {contenu}
    </button>
  ) : (
    <div data-testid={testid} className={classes}>
      {contenu}
    </div>
  );
}

/** Le nom d'une offre : « Vedette », « Badge Urgent », « Remontée » (jamais « boost » ni « genre »). */
export function useNomDeLOffre() {
  const t = useTranslations('superAdmin.miseEnAvant.offres');
  return (kind: BoostKind, variant: BoostVariant | null) =>
    kind === 'badge' && variant ? t(`badge.${variant}`) : t(`nom.${kind}`);
}

/** Les classes de la table de la console (en-têtes en petites capitales, lignes de 40 px), celles de Reversements. */
export const CLASSES_DE_TABLE =
  '[&_table]:table-fixed [&_thead_tr]:h-[2.25rem] [&_thead]:bg-transparent [&_th]:text-[0.6875rem] [&_th]:font-semibold [&_th]:tracking-[0.05em] [&_th]:uppercase [&_th]:leading-normal [&_tbody_td]:text-ui [&_td]:leading-normal [&_td:first-child]:pl-4 [&_th:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:last-child]:pr-4';
