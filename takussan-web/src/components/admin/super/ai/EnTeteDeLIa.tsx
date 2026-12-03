'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ChevronRight, TriangleAlert } from 'lucide-react';

import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import { SousNavigation } from '@/components/admin/super/briques/SousNavigation';
import { Skeleton } from '@/components/ui/skeleton';
import { comparerMontantsIa, estMontantIa, formaterMontantIa, multiplierMontantsIa } from '@/lib/format/montant-ia';
import { optionsDeLIa, periodeParDefautDeLIa } from '@/lib/queries/super-admin-ia';
import { cn } from '@/lib/utils';

import { usagesEnIncoherence, type Incoherence } from './incoherences';
import { libelleMontantIa, useLibelleDUsage, useTelephoneIa } from './pieces';

const ONGLET_DES_ROLES = '/super-admin/ai/roles';

/**
 * TCK-3078 — les lectures du bandeau et du point de l'onglet Rôles : usages et fournisseurs (l'incohérence), et le
 * tableau de bord de la période par défaut de Coûts (`today`). Mêmes clés que les onglets : une lecture par page.
 * Toutes sous `platform.ai.view` : sans le geste, rien ne part (AC6).
 */
function useLecturesDuJour() {
  const lecteur = usePeutAgir('platform.ai.view');
  const { du, au } = periodeParDefautDeLIa();
  const usages = useQuery(optionsDeLIa.usages(lecteur));
  const fournisseurs = useQuery(optionsDeLIa.fournisseurs(lecteur));
  const tableau = useQuery(optionsDeLIa.tableau(du, au, lecteur));
  const incoherences: Incoherence[] =
    usages.data && fournisseurs.data ? usagesEnIncoherence(usages.data.data, fournisseurs.data.data) : [];
  const coupes = usages.data ? usages.data.data.filter((u) => !u.enabled).length : null;
  return { usages, fournisseurs, tableau, incoherences, coupes };
}

/**
 * La part dépensée du plafond, en pour cent entier borné à [0, 100], pour la LARGEUR d'une jauge. Les montants restent
 * des chaînes (ADR-0086) : on cherche le plus grand `p` tel que `dépense ≥ plafond × p / 100`.
 */
export function partDuPlafond(depense: string, plafond: string | null): number | null {
  if (!plafond || !estMontantIa(depense) || !estMontantIa(plafond) || comparerMontantsIa(plafond, '0') === 0) return null;
  if (comparerMontantsIa(depense, plafond) >= 0) return 100;
  for (let p = 99; p > 0; p--) {
    if (comparerMontantsIa(depense, multiplierMontantsIa(plafond, (p / 100).toString())) >= 0) return p;
  }
  return 0;
}

/** La jauge du jour : `primary`, `warning` dès 80 %, `destructive` au plafond. */
export function Jauge({ part, className }: { readonly part: number; readonly className?: string }) {
  return (
    <span className={cn('block h-1.5 rounded-full bg-foreground/10', className)} aria-hidden="true">
      <span
        className={cn('block h-full rounded-full', part >= 100 ? 'bg-destructive' : part >= 80 ? 'bg-warning' : 'bg-primary')}
        style={{ width: `${part}%` }}
      />
    </span>
  );
}

/**
 * TCK-3078 — **le bandeau du jour**, sous l'en-tête et au-dessus des onglets, sur les quatre onglets :
 *
 *  · « Aujourd'hui · 1 240 F CFA dépensés sur 4 998 F CFA » et sa jauge — F CFA d'abord, dollars en infobulle ;
 *  · la case `warning` « N usage(s) actif(s) sur un fournisseur sans clé », qui nomme le rôle, le fournisseur et
 *    l'usage, et mène à la ligne du rôle — ABSENTE sans incohérence ;
 *  · « Usages coupés · N ».
 *
 * Au téléphone : en pile (deux cartes), lisible, sans geste.
 */
export function BandeauDuJour() {
  const t = useTranslations('superAdmin.ia.bandeau');
  const tRoles = useTranslations('superAdmin.pages.ai.roles.names');
  const libelle = useLibelleDUsage();
  const { usages, tableau, incoherences, coupes } = useLecturesDuJour();

  if (tableau.isPending && usages.isPending) {
    return <Skeleton className="h-[5.5rem] rounded-xl" data-testid="bandeau-de-l-ia-chargement" />;
  }

  const aujourdhui = tableau.data?.data.today;
  const taux = tableau.data?.data.usd_to_xof;
  const part = aujourdhui ? partDuPlafond(aujourdhui.spent_usd, aujourdhui.daily_budget_usd) : null;
  const premiere = incoherences[0];

  const caseDuJour = (
    <div className="min-w-0 px-4 py-3 md:px-5 md:py-3.5" data-testid="bandeau-ia-jour">
      <p className="text-[0.75rem] font-semibold tracking-[0.05em] text-muted-foreground uppercase">{t('aujourdhui')}</p>
      {aujourdhui ? (
        <p className="mt-1 text-[0.9375rem]">
          <strong
            className="font-display text-[1.25rem] font-semibold tabular-nums"
            title={
              aujourdhui.daily_budget_usd !== null
                ? t('infobulle', { depense: formaterMontantIa(aujourdhui.spent_usd), plafond: formaterMontantIa(aujourdhui.daily_budget_usd) })
                : formaterMontantIa(aujourdhui.spent_usd)
            }
          >
            {libelleMontantIa(aujourdhui.spent_usd, taux)}
          </strong>{' '}
          <span className="text-muted-foreground">
            {aujourdhui.daily_budget_usd !== null
              ? t('depensesSur', { plafond: libelleMontantIa(aujourdhui.daily_budget_usd, taux) })
              : t('depensesSansPlafond')}
          </span>
        </p>
      ) : (
        <p className="mt-1 text-[0.875rem] text-muted-foreground">{t('indisponible')}</p>
      )}
      {part !== null ? <Jauge part={part} className="mt-2" /> : null}
    </div>
  );

  const caseDeLIncoherence = premiere ? (
    <div className="flex min-w-0 items-start gap-2.5 bg-warning/[0.07] px-4 py-3 md:px-5 md:py-3.5" data-testid="bandeau-ia-incoherence">
      <TriangleAlert className="mt-0.5 size-4 flex-none text-warning" strokeWidth={1.75} aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-[0.875rem] font-semibold">{t('incoherences', { count: incoherences.length })}</p>
        <p className="mt-0.5 text-[0.8125rem] text-foreground/75">
          {t('incoherencePhrase', { role: tRoles(premiere.role), fournisseur: premiere.fournisseur, usage: libelle(premiere.usage.key) })}
        </p>
        <Link
          href={`${ONGLET_DES_ROLES}#role-${premiere.role}`}
          className="mt-1 inline-flex items-center gap-0.5 rounded-sm text-[0.8125rem] font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
        >
          {t('choisirUnAutreModele')}
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  ) : null;

  const caseDesCoupes = (
    <div className="min-w-0 px-4 py-3 md:px-5 md:py-3.5" data-testid="bandeau-ia-coupes">
      <p className="text-[0.75rem] font-semibold tracking-[0.05em] text-muted-foreground uppercase">{t('coupes')}</p>
      <p className="mt-1 font-display text-[1.25rem] font-semibold tabular-nums">{coupes ?? '—'}</p>
      <p className="text-[0.75rem] text-muted-foreground">{coupes ? t('coupesPhrase', { count: coupes }) : t('aucuneCoupe')}</p>
    </div>
  );

  return (
    <section
      aria-label={t('aria')}
      data-testid="bandeau-de-l-ia"
      className={cn(
        'grid rounded-xl border border-border bg-card max-md:divide-y max-md:divide-border md:divide-x md:divide-border',
        premiere ? 'md:grid-cols-[1.1fr_1.6fr_0.6fr]' : 'md:grid-cols-[1.1fr_0.6fr]',
      )}
    >
      {caseDuJour}
      {caseDeLIncoherence}
      {caseDesCoupes}
    </section>
  );
}

/**
 * TCK-3078 — les onglets de l'IA (Rôles · Usages · Fournisseurs et modèles · Coûts), lus dans l'inventaire par
 * `SousNavigation`. Le point `alerte` de Rôles suit l'incohérence (mêmes lectures que le bandeau).
 */
export function OngletsDeLIa() {
  const t = useTranslations('superAdmin.ia.onglets');
  const { incoherences } = useLecturesDuJour();
  return (
    <SousNavigation
      aria={t('aria')}
      pastilles={{
        [ONGLET_DES_ROLES]:
          incoherences.length > 0 ? (
            <span data-testid="point-des-roles" className="size-2 rounded-full bg-warning">
              <span className="sr-only">{t('alerte', { count: incoherences.length })}</span>
            </span>
          ) : null,
      }}
    />
  );
}

/**
 * Le dessous de l'en-tête : le bandeau, puis les onglets. Au téléphone, la rangée d'onglets colle sous l'en-tête
 * (`PageHeader`) et le bandeau ne doit pas coller avec elle : il est rendu dans le contenu, sous les onglets
 * (`BandeauDuJourAuTelephone`). Un seul des deux est monté.
 */
export function DessousDeLIa() {
  const telephone = useTelephoneIa();
  return (
    <div className="space-y-5">
      {telephone ? null : <BandeauDuJour />}
      <OngletsDeLIa />
    </div>
  );
}

export function BandeauDuJourAuTelephone() {
  const telephone = useTelephoneIa();
  return telephone ? (
    <div className="pt-4">
      <BandeauDuJour />
    </div>
  ) : null;
}
