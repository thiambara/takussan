'use client';

import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { PageDeConsole, SousNavigation, usePeutAgir, type EtatDeLectureProps } from '@/components/admin/super/briques';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { compteDeFile, optionsAccueilConsole } from '@/lib/queries/accueil-console-cles';
import { cn } from '@/lib/utils';

/** L'onglet « Propositions » : la file unique (TCK-3056). */
export const ONGLET_PROPOSITIONS = '/super-admin/tags/proposals';

/**
 * TCK-3057 — le compte des propositions en attente : la file `proposals` de l'accueil (TCK-3038, LE compte de
 * `ReferentialProposals::compter()`, `meta.counts.total` de la file), lue dans le MÊME cache que l'accueil et la
 * colonne — une décision invalide `CLE_ACCUEIL_CONSOLE`, et les trois baissent ensemble. Rien n'est lu sans le geste.
 */
export function useCompteDesPropositions(): number | undefined {
  const permis = usePeutAgir(GESTE_SUPER_ADMIN);
  const { data } = useQuery({
    ...optionsAccueilConsole,
    select: (a) => compteDeFile(a, 'proposals'),
    enabled: permis,
  });
  return permis ? data : undefined;
}

function PastilleDeCompte({ n, actif }: { readonly n: number; readonly actif: boolean }) {
  return (
    <span
      data-testid="pastille-propositions"
      className={cn(
        'inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1.5 text-[0.6875rem] font-semibold tabular-nums leading-none',
        actif ? 'bg-primary text-primary-foreground' : 'bg-primary/12 text-primary-deep',
      )}
    >
      {n}
    </span>
  );
}

interface PageDesReferentielsProps {
  /** L'onglet courant, pour la pastille pleine. */
  readonly onglet: 'tags' | 'geo' | 'proposals' | 'enums';
  readonly lecture?: Omit<EtatDeLectureProps, 'children' | 'className'>;
  readonly children: ReactNode;
}

/**
 * TCK-3057 (ADR-0142 § 4, décision 12a) — l'en-tête commun des quatre onglets des Référentiels : « Référentiels »,
 * puis « Équipements et tags · Quartiers · Propositions N · Valeurs métier » (`SousNavigation`, lue dans
 * l'inventaire). Sans pastille à zéro (maquette « Propositions vide »).
 */
export function PageDesReferentiels({ onglet, lecture, children }: PageDesReferentielsProps) {
  const t = useTranslations('superAdmin.referentiels');
  const compte = useCompteDesPropositions();
  const pastilles = { [ONGLET_PROPOSITIONS]: compte ? <PastilleDeCompte n={compte} actif={onglet === 'proposals'} /> : null };
  return (
    <PageDeConsole
      title={t('titre')}
      description={t('sousTitre')}
      sousNavigation={<SousNavigation pastilles={pastilles} />}
      lecture={lecture}
    >
      {children}
    </PageDeConsole>
  );
}
