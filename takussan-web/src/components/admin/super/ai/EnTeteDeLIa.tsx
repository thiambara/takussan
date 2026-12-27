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

import { usagesEnIncoherence, usagesSansVision, type Incoherence } from './incoherences';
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
  const sansVision = usages.data && fournisseurs.data ? usagesSansVision(usages.data.data, fournisseurs.data.data) : [];
  const coupes = usages.data ? usages.data.data.filter((u) => !u.enabled).length : null;
  return { usages, fournisseurs, tableau, incoherences, sansVision, coupes };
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
 * Au téléphone (maquette `TelUsages`) : deux cartes compactes, sans geste — la dépense du jour sur une ligne et sa
 * jauge, puis, s'il y a quelque chose à dire, la carte `warning` en une phrase (« 1 usage actif sur un fournisseur sans
 * clé (Voyage AI) · 0 usage coupé »). Les trois cases du bureau, empilées, faisaient 600 px et poussaient la liste
 * des usages sous le pli.
 */
export function BandeauDuJour() {
  const t = useTranslations('superAdmin.ia.bandeau');
  const tRoles = useTranslations('superAdmin.pages.ai.roles.names');
  const libelle = useLibelleDUsage();
  const { usages, tableau, incoherences, sansVision, coupes } = useLecturesDuJour();
  const telephone = useTelephoneIa();

  if (tableau.isPending && usages.isPending) {
    return <Skeleton className="h-[5.5rem] rounded-xl" data-testid="bandeau-de-l-ia-chargement" />;
  }
  // Lectures du jour en échec toutes les deux : pas de bandeau (maquette a-5, « Lecture en échec »). Un « aucun usage
  // coupé » ou un « — » dirait un état qu'on n'a pas lu ; la panne se dit une fois, dans l'onglet.
  if (!tableau.data && !usages.data && tableau.isError && usages.isError) return null;

  const aujourdhui = tableau.data?.data.today;
  const taux = tableau.data?.data.usd_to_xof;
  const part = aujourdhui ? partDuPlafond(aujourdhui.spent_usd, aujourdhui.daily_budget_usd) : null;
  const premiere = incoherences[0];
  const phraseDesIncoherences = t(incoherences.every((i) => i.cleAbsente) ? 'incoherences' : 'incoherencesNonPret', { count: incoherences.length });
  const nomsSansVision = sansVision.map((u) => libelle(u.key)).join(', ');

  if (telephone) {
    const fournisseurs = [...new Set(incoherences.map((i) => i.fournisseur))].join(', ');
    return (
      <section aria-label={t('aria')} data-testid="bandeau-de-l-ia" className="space-y-2">
        <div className="rounded-xl border border-border bg-card px-4 py-3" data-testid="bandeau-ia-jour">
          {aujourdhui ? (
            <p className="text-[0.9375rem]">
              <strong className="font-semibold tabular-nums">{libelleMontantIa(aujourdhui.spent_usd, taux)}</strong>
              <span className="text-muted-foreground">
                {' '}
                {aujourdhui.daily_budget_usd !== null
                  ? t('telephone.surPlafond', { plafond: libelleMontantIa(aujourdhui.daily_budget_usd, taux) })
                  : t('telephone.sansPlafond')}
              </span>
            </p>
          ) : (
            <p className="text-[0.875rem] text-muted-foreground">{t('indisponible')}</p>
          )}
          {part !== null ? <Jauge part={part} className="mt-2" /> : null}
        </div>
        {premiere || nomsSansVision || coupes ? (
          <div
            className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/[0.08] px-4 py-3 text-[0.875rem]"
            data-testid="bandeau-ia-incoherence"
          >
            <TriangleAlert className="mt-0.5 size-4 flex-none text-warning" aria-hidden="true" />
            <span>
              {premiere ? `${phraseDesIncoherences} (${fournisseurs}) · ` : null}
              {nomsSansVision ? `${nomsSansVision} : ${t('sansVision')} · ` : null}
              {t('telephone.coupes', { count: coupes ?? 0 })}
            </span>
          </div>
        ) : null}
      </section>
    );
  }

  const caseDuJour = (
    <div className="min-w-0 px-4 py-3 md:px-5 md:py-3.5" data-testid="bandeau-ia-jour">
      <p className="text-detail font-semibold tracking-[0.05em] text-muted-foreground uppercase">{t('aujourdhui')}</p>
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
          </strong>
          {/* L'espace DANS la phrase atténuée, comme la maquette : la boîte du texte commence au bord du montant. */}
          <span className="text-muted-foreground">
            {' '}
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

  const lienDuRole = (role: string) => (
    <Link
      href={`${ONGLET_DES_ROLES}#role-${role}`}
      className="mt-1 flex w-fit items-center gap-0.5 rounded-sm text-[0.8125rem] font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
    >
      {t('choisirUnAutreModele')}
      <ChevronRight className="size-3.5" aria-hidden="true" />
    </Link>
  );
  const caseDeLIncoherence = premiere || nomsSansVision ? (
    <div className="flex min-w-0 items-start gap-2.5 bg-warning/[0.07] px-4 py-3 md:px-5 md:py-3.5" data-testid="bandeau-ia-incoherence">
      <TriangleAlert className="mt-0.5 size-4 flex-none text-warning" strokeWidth={1.75} aria-hidden="true" />
      <div className="min-w-0">
        {premiere ? (
          <>
            <p className="text-[0.875rem] font-semibold">{phraseDesIncoherences}</p>
            <p className="mt-0.5 text-[0.8125rem] text-encre-douce">
              {t('incoherencePhrase', { role: tRoles(premiere.role), fournisseur: premiere.fournisseur, usage: libelle(premiere.usage.key) })}
            </p>
            {lienDuRole(premiere.role)}
          </>
        ) : null}
        {/* P274.07 — une panne partielle : le texte passe, les captures non. */}
        {nomsSansVision ? (
          <div className={cn(premiere && 'mt-2')}>
            <p className="text-[0.875rem] font-semibold">{nomsSansVision}</p>
            <p className="mt-0.5 text-[0.8125rem] text-encre-douce">{t('sansVision')}</p>
            {lienDuRole('vision')}
          </div>
        ) : null}
      </div>
    </div>
  ) : null;

  const caseDesCoupes = (
    <div className="min-w-0 px-4 py-3 md:px-5 md:py-3.5" data-testid="bandeau-ia-coupes">
      <p className="text-detail font-semibold tracking-[0.05em] text-muted-foreground uppercase">{t('coupes')}</p>
      <p className="mt-1 font-display text-[1.25rem] font-semibold tabular-nums">{coupes ?? '—'}</p>
      <p className="text-detail text-muted-foreground">{coupes ? t('coupesPhrase', { count: coupes }) : t('aucuneCoupe')}</p>
    </div>
  );

  return (
    <section
      aria-label={t('aria')}
      data-testid="bandeau-de-l-ia"
      className={cn(
        'grid rounded-xl border border-border bg-card max-md:divide-y max-md:divide-border md:divide-x md:divide-border',
        caseDeLIncoherence ? 'md:grid-cols-[1.1fr_1.6fr_0.6fr]' : 'md:grid-cols-[1.1fr_0.6fr]',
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
  const tBandeau = useTranslations('superAdmin.ia.bandeau');
  const { incoherences, sansVision } = useLecturesDuJour();
  return (
    <SousNavigation
      aria={t('aria')}
      pastilles={{
        [ONGLET_DES_ROLES]:
          incoherences.length + sansVision.length > 0 ? (
            <span data-testid="point-des-roles" className="size-2 rounded-full bg-warning">
              <span className="sr-only">{incoherences.length > 0 ? t('alerte', { count: incoherences.length }) : tBandeau('sansVision')}</span>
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
