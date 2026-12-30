'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ChevronRight, Plus, Repeat } from 'lucide-react';

import { EtatDeLecture, Geste, usePeutAgir } from '@/components/admin/super/briques';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { StatusBadge } from '@/components/console/StatusBadge';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { LigneDeListe } from '@/components/ui/ligne-de-liste';
import { useVueDansLUrl } from '@/hooks/useVueDansLUrl';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { fetchAdminPlans } from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';
import type { Plan } from '@/types/super-admin';

import { PanneauDuPlan } from './PanneauDuPlan';
import { CLE_DES_PLANS, commissionPlafonnee, prixLu, quotasLus } from './plans';

/**
 * TCK-3046 — l'onglet « Plans » : la table lisible (prix « 25 000 F », « Gratuit » pour zéro, commission en %, essai,
 * quotas annonces · agents · agences, agences, revenu par mois, actif). Une ligne ouvre le panneau du plan
 * (`?plan=<id>`), « Nouveau plan… » le panneau vide (`?plan=nouveau`) ; panneau ouvert, la table ne garde que Plan,
 * Prix, Commission et Agences (AC-F6).
 *
 * Au téléphone, les plans en lignes libellées, sans panneau ni bouton (AC6).
 */

interface PlansDeLaPlateformeProps {
  readonly telephone: boolean;
  /** Demande avant un geste qui jetterait la saisie du plan ouvert (`useDemanderAvant`). */
  readonly demander: (geste: () => void) => void;
  readonly onModifies: (nombre: number) => void;
}

export function PlansDeLaPlateforme({ telephone, demander, onModifies }: PlansDeLaPlateformeProps) {
  const t = useTranslations('superAdmin.abonnements');
  const { params, remplacer } = useVueDansLUrl();
  const peutAgir = usePeutAgir(GESTE_SUPER_ADMIN);
  const query = useQuery({ queryKey: CLE_DES_PLANS, queryFn: fetchAdminPlans });
  const plans = query.data?.data ?? [];

  const brut = params.get('plan');
  const selection: number | 'nouveau' | null = brut === 'nouveau' ? 'nouveau' : /^[1-9]\d*$/.test(brut ?? '') ? Number(brut) : null;
  const planOuvert = typeof selection === 'number' ? plans.find((p) => p.id === selection) ?? null : null;
  // Le panneau n'est rendu qu'au bureau, et qu'à qui porte le geste : il n'existe pas en lecture (AC6).
  const panneauOuvert = !telephone && peutAgir && (selection === 'nouveau' || planOuvert !== null);

  const ouvrir = (id: number) => {
    if (id !== selection) demander(() => remplacer({ plan: id }));
  };
  const fermer = () => {
    const id = selection;
    remplacer({ plan: null });
    if (typeof id === 'number') {
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-plan-ligne="${id}"]`)?.focus());
    }
  };

  return (
    // Dès `xl`, le panneau se pose à côté de la table ; en dessous, il prend la ligne (ADR-0106 § 4).
    <div className={cn(panneauOuvert && 'xl:flex xl:items-start xl:gap-5')} data-testid="abonnements-plans">
      <div className={cn('min-w-0 flex-1 space-y-3', panneauOuvert && 'max-xl:hidden')}>
        <EtatDeLecture
          chargement={query.isPending}
          erreur={query.error}
          donnee={query.data}
          onRetry={() => void query.refetch()}
          quoi="liste"
          lignesDeSquelette={4}
          classeDeLigne="h-10"
          vide={query.data !== undefined && plans.length === 0}
          etatVide={
            <div className="rounded-xl bg-card ring-1 ring-border" data-testid="plans-vide">
              <EmptyState
                variant="nue"
                icon={<Repeat className="size-6" aria-hidden="true" />}
                title={t('plans.vide.titre')}
                description={t('plans.vide.texte')}
                action={
                  telephone ? undefined : (
                    <Geste geste={GESTE_SUPER_ADMIN}>
                      <Button type="button" onClick={() => remplacer({ plan: 'nouveau' })}>
                        <Plus className="size-4" aria-hidden="true" />
                        {t('nouveauPlan')}
                      </Button>
                    </Geste>
                  )
                }
              />
            </div>
          }
        >
          {query.data && plans.length > 0 ? (
            telephone ? (
              <ListeTelephone plans={plans} />
            ) : (
              <TableDesPlans plans={plans} etroite={panneauOuvert} selection={typeof selection === 'number' ? selection : null} ouvrir={peutAgir ? ouvrir : null} />
            )
          ) : null}
        </EtatDeLecture>
        {query.data && plans.length > 0 && !panneauOuvert ? (
          <p className="text-detail text-muted-foreground" data-testid="plans-note">
            {telephone ? t('plans.noteTelephone') : t('plans.note')}
          </p>
        ) : null}
      </div>
      {panneauOuvert ? (
        <PanneauDuPlan
          key={selection === 'nouveau' ? 'nouveau' : planOuvert?.id}
          plan={planOuvert}
          surFermer={fermer}
          surQuitter={() => demander(fermer)}
          onModifies={onModifies}
        />
      ) : null}
    </div>
  );
}

interface TableDesPlansProps {
  readonly plans: readonly Plan[];
  readonly etroite: boolean;
  readonly selection: number | null;
  /** `null` : sans le geste, une ligne n'ouvre rien. */
  readonly ouvrir: ((id: number) => void) | null;
}

function TableDesPlans({ plans, etroite, selection, ouvrir }: TableDesPlansProps) {
  const t = useTranslations('superAdmin.abonnements.plans');
  const fmt = useFormatteurs();

  const plan: DataTableColumn<Plan> = {
    id: 'plan',
    header: t('colonnes.plan'),
    className: 'truncate',
    cell: (p) =>
      ouvrir ? (
        <button
          type="button"
          data-plan-ligne={p.id}
          onClick={(e) => {
            e.stopPropagation();
            ouvrir(p.id);
          }}
          className="min-w-0 truncate rounded-sm text-left font-semibold text-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
        >
          {p.label}
        </button>
      ) : (
        <span className="font-semibold">{p.label}</span>
      ),
  };
  const prix: DataTableColumn<Plan> = {
    id: 'prix',
    header: t('colonnes.prix'),
    align: 'end',
    className: 'w-[7.375rem] whitespace-nowrap tabular-nums',
    cell: (p) => <span className={cn(Number(p.monthly_price_xof) === 0 && 'text-muted-foreground')}>{prixLu(p.monthly_price_xof, fmt, t('gratuit'))}</span>,
  };
  const commission: DataTableColumn<Plan> = {
    id: 'commission',
    header: t('colonnes.commission'),
    align: 'end',
    className: 'w-[9.5rem] truncate tabular-nums',
    cell: (p) => commissionPlafonnee(p, fmt, (montant) => t('plafond', { montant })),
  };
  const agences: DataTableColumn<Plan> = { id: 'agences', header: t('colonnes.agences'), kind: 'nombre', className: 'w-[5rem]', valeur: (p) => p.agencies_count };

  const colonnes: DataTableColumn<Plan>[] = etroite
    ? [plan, prix, commission, agences]
    : [
        plan,
        prix,
        commission,
        {
          id: 'essai',
          header: t('colonnes.essai'),
          className: 'w-[6rem] truncate',
          cell: (p) => (p.trial_days > 0 ? t('essaiJours', { count: p.trial_days }) : <span className="text-muted-foreground">{t('sansEssai')}</span>),
        },
        { id: 'quotas', header: t('colonnes.quotas'), className: 'w-[9.375rem] truncate tabular-nums', cell: (p) => quotasLus(p.limits, fmt, t('sansLimite')) },
        agences,
        { id: 'revenu', header: t('colonnes.revenu'), kind: 'montant', className: 'w-[8.25rem] font-semibold', valeur: (p) => p.monthly_revenue, devise: () => 'XOF' },
        {
          id: 'actif',
          header: t('colonnes.actif'),
          className: 'w-[4rem]',
          cell: (p) => <StatusBadge label={p.is_active ? t('oui') : t('non')} tone={p.is_active ? 'success' : 'neutral'} />,
        },
        {
          id: 'ouvrir',
          header: t('colonnes.ouvrir'),
          headerSrOnly: true,
          align: 'end',
          className: 'w-[2.5rem]',
          cell: () => (ouvrir ? <ChevronRight className="ml-auto size-4 text-muted-foreground" aria-hidden="true" /> : null),
        },
      ];

  return (
    <DataTable
      caption={t('caption')}
      columns={colonnes}
      rows={plans}
      rowKey={(p) => p.id}
      rowProps={(p) => ({
        'data-testid': `plan-${p.id}`,
        onClick: ouvrir ? () => ouvrir(p.id) : undefined,
        className: cn(
          'h-[2.5rem] [&>td]:align-middle [&>td]:whitespace-nowrap',
          ouvrir && 'cursor-pointer',
          p.id === selection && 'bg-primary/[0.06] [&>td:first-child]:shadow-[inset_2px_0_0_var(--primary)]',
        ),
      })}
      density="compact"
      // La largeur de la maquette (900, ou les quatre colonnes du panneau ouvert) : la table défile dans son cadre, la colonne du nom ne s'écrase pas.
      className={cn(
        etroite ? '[&_table]:min-w-[30.25rem]' : '[&_table]:min-w-[59.5rem]',
        '[&_table]:table-fixed [&_thead_tr]:h-[2.25rem] [&_thead]:bg-transparent [&_th]:text-[0.6875rem] [&_th]:font-semibold [&_th]:tracking-[0.05em] [&_th]:uppercase [&_th]:leading-normal [&_tbody_td]:text-ui [&_td]:leading-normal [&_td:first-child]:pl-4 [&_th:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:last-child]:pr-4',
      )}
      data-testid="plans-table"
    />
  );
}

function ListeTelephone({ plans }: { readonly plans: readonly Plan[] }) {
  const t = useTranslations('superAdmin.abonnements.plans');
  const fmt = useFormatteurs();
  return (
    <ul className="-mx-4 border-y border-border bg-card" aria-label={t('caption')} data-testid="plans-telephone">
      {plans.map((p) => (
        <li key={p.id}>
          <LigneDeListe
            className="min-h-16"
            titre={p.label}
            detail={t('telephone.detail', {
              commission: commissionPlafonnee(p, fmt, (montant) => t('plafond', { montant })),
              essai: (p.trial_days > 0 ? t('essaiJours', { count: p.trial_days }) : t('sansEssai')).toLocaleLowerCase(fmt.locale),
              agences: t('telephone.agences', { count: p.agencies_count ?? 0 }),
              quotas: quotasLus(p.limits, fmt, t('sansLimite')),
            })}
            fin={
              <span className="flex-none whitespace-nowrap text-sm font-medium tabular-nums">
                {Number(p.monthly_price_xof) === 0 ? t('gratuit') : t('telephone.parMois', { montant: fmt.montantCourt(Number(p.monthly_price_xof), 'XOF') })}
              </span>
            }
          />
        </li>
      ))}
    </ul>
  );
}
