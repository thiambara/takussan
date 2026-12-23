'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import { SousNavigation } from '@/components/admin/super/briques/SousNavigation';
import { clesDesAlertes, fetchReglesDAlerte } from '@/lib/queries/alertes';
import { queueCountQueryOptions } from '@/lib/queries/super-admin-queues';

/** La pastille d'un onglet : un compte, sobre ; `warning` pour ce qui est « à voir ». */
function Compte({ n, aVoir, libelle }: { readonly n: number; readonly aVoir?: boolean; readonly libelle: string }) {
  return (
    <span
      className={
        aVoir && n > 0
          ? 'rounded-full bg-warning/15 px-1.5 text-xs font-semibold text-warning tabular-nums'
          : 'rounded-full bg-muted px-1.5 text-xs font-medium text-muted-foreground tabular-nums'
      }
    >
      <span aria-hidden="true">{n}</span>
      <span className="sr-only">{libelle}</span>
    </span>
  );
}

/**
 * Le compte des règles : LU SEULEMENT au `super_admin` (`admin/alert-rules` ne déclare aucun geste). `viewer` et
 * `support` ne déclenchent aucune requête vers les règles (TCK-3039, AC1).
 */
export function useReglesSiSuperAdmin() {
  const superAdmin = usePeutAgir('super_admin');
  return useQuery({ queryKey: clesDesAlertes.regles, queryFn: fetchReglesDAlerte, staleTime: 30_000, enabled: superAdmin });
}

/** Le compte « à voir », sous la clé de la pastille de la colonne : une seule lecture, un seul cache. */
export function useCompteAVoir() {
  return useQuery(queueCountQueryOptions('alerts-to-see'));
}

/**
 * TCK-3039 — les deux onglets « Déclenchées · Règles » (des routes, lues dans l'inventaire et filtrées par geste :
 * `SousNavigation`), avec leurs comptes. Au `viewer` et au `support`, un seul onglet ouvert : la rangée n'est pas
 * rendue (TCK-3037, « une rangée d'un seul onglet ne mène nulle part »).
 */
export function OngletsDesAlertes(): ReactNode {
  const t = useTranslations('superAdmin.alerts.tabs');
  const aVoir = useCompteAVoir().data;
  const regles = useReglesSiSuperAdmin().data?.data.length;
  return (
    <SousNavigation
      aria={t('aria')}
      pastilles={{
        '/super-admin/alerts': aVoir !== undefined ? <Compte n={aVoir} aVoir libelle={t('toSeeCount', { count: aVoir })} /> : null,
        '/super-admin/alerts/rules': regles !== undefined ? <Compte n={regles} libelle={t('rulesCount', { count: regles })} /> : null,
      }}
    />
  );
}
