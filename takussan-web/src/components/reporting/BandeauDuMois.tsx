'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { cn } from '@/lib/utils';
import type { MonthReport, MonthReportSide } from '@/types/super-admin';

import { avecLesAutresDevises } from './autres-devises';
import { useLibelleDeMois } from './mois';

/** Variation d'un montant en pourcentage entier, `null` sans base (une variation sur zéro n'est pas une variation). */
function variationPct(valeur: string | null, avant: string | null): number | null {
  if (valeur === null || avant === null) return null;
  const a = Number(avant);
  if (!(a > 0)) return null;
  return Math.round(((Number(valeur) - a) / a) * 100);
}

function variationCompte(valeur: number | null, avant: number | null): number | null {
  return valeur === null || avant === null ? null : valeur - avant;
}

function Variation({ valeur, texte }: { readonly valeur: number | null; readonly texte: string }) {
  const t = useTranslations('reporting.bandeau');
  if (valeur === null) return null;
  return (
    <span
      className={cn('flex-none text-[0.8125rem] font-semibold tabular-nums', valeur > 0 ? 'text-success' : 'text-muted-foreground')}
      aria-label={t('variationAria', { variation: texte })}
    >
      {texte}
    </span>
  );
}

function Bloc({
  libelle,
  valeur,
  variation,
  detail,
  precedent,
  className,
  children,
}: {
  readonly libelle: string;
  readonly valeur: string;
  readonly variation?: ReactNode;
  readonly detail?: ReactNode;
  readonly precedent?: string | null;
  readonly className?: string;
  readonly children?: ReactNode;
}) {
  return (
    <div className={cn('min-w-0 p-4 lg:px-5', className)}>
      <p className="truncate text-[0.75rem] font-semibold tracking-[0.05em] text-muted-foreground uppercase">{libelle}</p>
      <p className="mt-1.5 flex items-baseline gap-2">
        <span className="font-display text-[1.625rem] leading-none font-semibold tracking-[-0.02em] whitespace-nowrap tabular-nums">
          {valeur}
        </span>
        {variation}
      </p>
      {detail ? <p className="mt-1.5 truncate text-[0.75rem] text-muted-foreground">{detail}</p> : null}
      {precedent ? <p className="mt-1 truncate text-[0.75rem] text-muted-foreground tabular-nums">{precedent}</p> : null}
      {children}
    </div>
  );
}

/**
 * TCK-3047 — **le rapport du mois**, en tête de Rapports : le revenu de la plateforme ventilé (commissions sur les
 * flux, abonnements, crédits vendus), l'encaissé pour les agences, les agences, les biens publiés et les utilisateurs,
 * chacun avec sa variation sur le mois précédent.
 *
 * Les montants sont ceux de l'API, jamais additionnés ici : `revenue.total` est la somme que l'API a faite. Aucun
 * chiffre n'est un lien — la page est ouverte aux trois niveaux, et `/payouts` ou `/plans` ne le sont pas.
 * Les crédits n'ont pas de prix avant la phase 2 d'ADR-0061 : « pas encore en vente », jamais « 0 F ».
 */
export function BandeauDuMois({ mois, comparer }: { readonly mois: MonthReport; readonly comparer: boolean }) {
  const t = useTranslations('reporting.bandeau');
  const fmt = useFormatteurs();
  const libelleDeMois = useLibelleDeMois();
  const avant = mois.previous;

  const montant = (valeur: string | null, cote?: MonthReportSide, flux: 'collected' | 'commissions' = 'commissions') =>
    valeur === null ? t('unmeasured') : avecLesAutresDevises(valeur, cote?.other_currencies, flux, fmt.montantCourt);
  const compte = (valeur: number | null) => (valeur === null ? t('unmeasured') : fmt.nombre(valeur));
  const pct = (v: number | null) => (v === null ? '' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt.nombre(Math.abs(v))} %`);
  const ecart = (v: number | null) => (v === null ? '' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt.nombre(Math.abs(v))}`);
  const precedent = (valeur: string) => (comparer ? t('previous', { mois: libelleDeMois(avant.period), valeur }) : null);

  const vRevenu = variationPct(mois.revenue.total, avant.revenue.total);
  const vEncaisse = variationPct(mois.collected, avant.collected);
  const vBiens = variationCompte(mois.properties_published, avant.properties_published);
  const vUtilisateurs = variationCompte(mois.users, avant.users);

  const ventilation: readonly (readonly [string, string])[] = [
    [t('commissions'), montant(mois.revenue.commissions, mois)],
    [t('subscriptions'), montant(mois.revenue.subscriptions)],
    [t('credits'), mois.revenue.credits_sold === null ? t('creditsNotForSale') : montant(mois.revenue.credits_sold)],
  ];
  const detailAgences =
    mois.agencies.verified !== null && mois.agencies.trialing !== null
      ? t('agenciesDetail', { verified: mois.agencies.verified, trialing: mois.agencies.trialing })
      : undefined;
  const detailUtilisateurs =
    mois.users === null ? undefined : `${t('users', { count: mois.users })}${vUtilisateurs === null ? '' : ` (${ecart(vUtilisateurs)})`}`;

  return (
    <section aria-label={t('aria')} data-testid="bandeau-du-mois" className="space-y-2 lg:space-y-0">
      <div className="grid rounded-xl border border-border bg-card lg:grid-cols-[1.55fr_1.1fr_0.7fr_0.7fr] lg:divide-x lg:divide-border">
        <Bloc
          libelle={t('revenue')}
          valeur={montant(mois.revenue.total, mois)}
          variation={<Variation valeur={vRevenu} texte={pct(vRevenu)} />}
          precedent={precedent(montant(avant.revenue.total, avant))}
        >
          <dl className="mt-2.5 space-y-0.5 text-ui lg:text-[0.75rem]">
            {ventilation.map(([libelle, valeur]) => (
              <div key={libelle} className="flex items-baseline gap-2">
                <dt className="min-w-0 flex-1 truncate text-muted-foreground">{libelle}</dt>
                <dd className="flex-none tabular-nums">{valeur}</dd>
              </div>
            ))}
          </dl>
        </Bloc>
        {/* Au bureau, les trois autres blocs sont des colonnes de la même bande ; au téléphone, une grille 2 × 2. */}
        <Bloc
          className="max-lg:hidden"
          libelle={t('collected')}
          valeur={montant(mois.collected, mois, 'collected')}
          variation={<Variation valeur={vEncaisse} texte={pct(vEncaisse)} />}
          detail={t('collectedDetail')}
          precedent={precedent(montant(avant.collected, avant, 'collected'))}
        />
        <Bloc
          className="max-lg:hidden"
          libelle={t('agencies')}
          valeur={compte(mois.agencies.total)}
          detail={detailAgences}
          precedent={precedent(compte(avant.agencies.total))}
        />
        <Bloc
          className="max-lg:hidden"
          libelle={t('properties')}
          valeur={compte(mois.properties_published)}
          variation={<Variation valeur={vBiens} texte={ecart(vBiens)} />}
          detail={detailUtilisateurs}
          precedent={precedent(compte(avant.properties_published))}
        />
      </div>
      <div className="grid grid-cols-2 gap-2 lg:hidden" data-testid="bandeau-du-mois-telephone">
        {(
          [
            [t('collectedShort'), montant(mois.collected, mois, 'collected'), pct(vEncaisse)],
            [t('agencies'), compte(mois.agencies.total), detailAgences ?? ''],
            [t('properties'), compte(mois.properties_published), ecart(vBiens)],
            [t('usersShort'), compte(mois.users), ecart(vUtilisateurs)],
          ] as const
        ).map(([libelle, valeur, dessous]) => (
          <div key={libelle} className="min-w-0 rounded-xl border border-border bg-card px-3 py-2.5">
            <p className="truncate text-[0.75rem] text-muted-foreground">{libelle}</p>
            <p className="mt-0.5 truncate font-display text-[1.125rem] font-semibold tabular-nums">{valeur}</p>
            <p className="truncate text-[0.75rem] text-muted-foreground tabular-nums">{dessous || ' '}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
