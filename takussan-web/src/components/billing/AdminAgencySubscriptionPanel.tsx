'use client';

import { useId, useState, type ReactNode } from 'react';
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { SlidersHorizontal } from 'lucide-react';

import {
  assignAdminAgencySubscription,
  cancelAdminAgencySubscription,
  fetchAdminAgencySubscription,
  fetchAdminAgencySubscriptionPreview,
  fetchAdminPlans,
  updateAdminAgencySubscriptionOverrides,
} from '@/lib/queries/super-admin';
import { attendreLaRelecture } from '@/lib/attendre-la-relecture';
import { lireNombre } from '@/lib/clavier';
import { erreursSansChamp } from '@/lib/erreurs-sans-champ';
import { ApiError } from '@/lib/api';
import { lectureManquante } from '@/lib/nature-de-l-erreur';
import { cn } from '@/lib/utils';
import { EchecDeLecture } from '@/components/feedback';
import { RefusDansLaSurface } from '@/components/feedback/RefusDansLaSurface';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Radio, RadioGroup } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { SubscriptionSummary } from './SubscriptionSummary';
import { ConfirmActionDialog } from '@/components/admin/super/ConfirmActionDialog';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import { RecapitulatifDuGeste, type ChangementDuGeste } from '@/components/admin/super/briques/RecapitulatifDuGeste';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { AgencySubscription, AdminSubscriptionPreviewSide } from '@/types/super-admin';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { avecGardeDoubleFacteur, codeDoubleFacteur } from '@/lib/double-facteur';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';

/** La clé de l'abonnement d'une agence : le panneau, les deux dialogues et le menu « ⋯ » de la fiche la partagent. */
export const cleAbonnement = (agencyId: number) => ['super-admin', 'agency', agencyId, 'subscription'] as const;
const cleDesDerogations = (agencyId: number) => [...cleAbonnement(agencyId), 'overrides'] as const;

/**
 * TCK-3084 (audit 09, chantier E) — sous `md`, aucun des trois gestes d'abonnement n'est rendu (ni ici, ni dans le
 * menu « ⋯ ») : un geste d'argent ne se décide pas sur un téléphone. Le seuil est celui de `md:`, en `rem`.
 */
export function useGestesDAbonnementRendus(): boolean {
  const peutEcrire = usePeutAgir('super_admin');
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);
  return peutEcrire && !telephone;
}

/**
 * L'abonnement d'une agence dans la fiche de la console : le résumé, puis — au seul `super_admin`, au bureau — trois
 * gestes qui disent chacun leur effet AVANT d'agir :
 *
 *  · « Modifier les dérogations… » (TCK-2222) : sur place, sans clore ni changer de plan ;
 *  · « Changer de plan… » : `RecapitulatifDuGeste` (TCK-3070) — le plan visé, puis ce qui change, lu dans
 *    `…/subscription/preview` (commission, quota, prix, biens au-delà du quota) ; le `POST` ne part qu'au verbe ;
 *  · « Clore l'abonnement… » : `ConfirmActionDialog` (geste sur UN objet), motif d'au moins 5 caractères, phrase
 *    « CLORE », et les seules phrases d'effet que le code tient (TCK-3080 § 4).
 *
 * Les trois écritures passent sous second facteur : un 403 `two_factor_step_up_required` ouvre la boîte de code, puis
 * l'appel est rejoué une fois.
 */
export function AdminAgencySubscriptionPanel({ agencyId, agencyName }: { agencyId: number; agencyName?: string }) {
  const t = useTranslations('billing.agencySubscription');
  const tFiche = useTranslations('superAdmin.ficheAgence.abonnement');
  const subscriptionQuery = useQuery({
    queryKey: cleAbonnement(agencyId),
    queryFn: () => fetchAdminAgencySubscription(agencyId),
  });
  // TCK-3082 (ADR-0142 § 2) — écrire l'abonnement et lire les plans : `super_admin` seul. Sans lui, le panneau est un
  // résumé en lecture, et `admin/plans` n'est pas lu.
  const peutEcrire = usePeutAgir('super_admin');
  const gestesRendus = useGestesDAbonnementRendus();
  // P287.03 — fermé pendant l'envoi, le dialogue emporterait le refus : il se dit sur place.
  const derogationsEnVol = useIsMutating({ mutationKey: cleDesDerogations(agencyId) }) > 0;
  const [ouvert, setOuvert] = useState<'derogations' | 'plan' | 'clore' | null>(null);

  if (subscriptionQuery.isLoading) return <Skeleton className="h-72 rounded-xl" />;

  // P269.10 (TCK-3283) — l'API rend 200 et `data: null` à une agence sans abonnement : un échec n'en est pas une, et
  // aucun geste d'argent ne s'offre sur un abonnement non lu.
  if (lectureManquante(subscriptionQuery)) return <EchecDeLecture lectures={[subscriptionQuery]} />;

  const subscription = subscriptionQuery.data?.data ?? null;

  const gestes = !peutEcrire ? (
    <p className="border-t border-border px-4 py-2.5 text-pretty text-detail text-muted-foreground">{t('readOnly')}</p>
  ) : gestesRendus ? (
    <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3 max-md:hidden" data-testid="gestes-abonnement">
      {subscription ? (
        <Button type="button" variant="outline" size="sm" className={BOUTON_DE_CONSOLE} onClick={() => setOuvert('derogations')}>
          {tFiche('boutons.derogations')}
        </Button>
      ) : null}
      <Button type="button" variant="outline" size="sm" className={BOUTON_DE_CONSOLE} onClick={() => setOuvert('plan')}>
        {tFiche('boutons.plan')}
      </Button>
      {subscription ? (
        <Button type="button" variant="ghost" size="sm" className={cn(BOUTON_DE_CONSOLE, 'ml-auto text-destructive')} onClick={() => setOuvert('clore')}>
          {tFiche('boutons.clore')}
        </Button>
      ) : null}
    </div>
  ) : null;

  return (
    <div className="space-y-3">
      {subscription ? <ResumeDeLAbonnement subscription={subscription} gestes={gestes} /> : (
        <>
          <SubscriptionSummary subscription={null} />
          {gestes}
        </>
      )}
      {gestesRendus ? (
        <>
          {subscription ? (
            <Dialog open={ouvert === 'derogations'} onOpenChange={(o) => !derogationsEnVol && setOuvert(o ? 'derogations' : null)}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t('overrides.title')}</DialogTitle>
                  <DialogDescription>{t('overrides.hint')}</DialogDescription>
                </DialogHeader>
                <OverridesCard
                  key={cleDuFormulaire(subscription)}
                  agencyId={agencyId}
                  subscription={subscription}
                  onSaved={() => setOuvert(null)}
                />
              </DialogContent>
            </Dialog>
          ) : null}
          <DialogueChangerDePlan
            agencyId={agencyId}
            agencyName={agencyName}
            ouvert={ouvert === 'plan'}
            surChangementOuvert={(o) => setOuvert(o ? 'plan' : null)}
          />
          <DialogueClore
            agencyId={agencyId}
            agencyName={agencyName}
            ouvert={ouvert === 'clore'}
            surChangementOuvert={(o) => setOuvert(o ? 'clore' : null)}
          />
        </>
      ) : null}
    </div>
  );
}

/**
 * TCK-3575 (P303.08) — l'identité du formulaire des dérogations : l'abonnement et ses quatre dérogations, jamais
 * `updated_at`. Un renouvellement ou une fin d'essai écrit l'abonnement sans y toucher : la saisie en cours reste. Des
 * dérogations changées par un autre remplacent le formulaire, qui renvoie toujours les quatre.
 */
function cleDuFormulaire({ id, platform_fee_pct_override: commission, platform_fee_cap_xof_override: plafond, limits_override: limites }: AgencySubscription): string {
  return JSON.stringify([id, commission ?? null, plafond ?? null, ...LIMITES.map((cle) => limites?.[cle] ?? null)]);
}

/** Maquette (`BoutonConsole`) : 32 px, `px-3`, 13 px. */
const BOUTON_DE_CONSOLE = 'h-[2rem] px-3 text-ui';

/**
 * Passe de fidélité (2026-12-03, maquette `console-f09-agence` a, écran « Abonnement ») — la boîte « Abonnement » en
 * deux colonnes (plan, prix, commission, quota, renouvellement, depuis) avec ses gestes en pied, et la boîte
 * « Dérogations » à côté. Les valeurs sont celles que `…/subscription` sert ; `SubscriptionSummary` reste l'écran de
 * facturation de l'agence.
 */
function ResumeDeLAbonnement({ subscription, gestes }: { readonly subscription: AgencySubscription; readonly gestes: ReactNode }) {
  const t = useTranslations('superAdmin.ficheAgence.abonnement.resume');
  const tSub = useTranslations('billing.subscription');
  const fmt = useFormatteurs();
  const pourcent = usePourcent();
  const quota = subscription.effective_limits?.max_active_listings;
  const plafond = subscription.effective_platform_fee_cap_xof;
  const statut = subscription.status !== 'active' && tSub.has(`status.${subscription.status}`) ? tSub(`status.${subscription.status}`) : null;
  const plan = subscription.plan?.label ?? `#${subscription.plan_id}`;
  const lignes: [string, string][] = [
    [t('plan'), statut ? `${plan} · ${statut}` : plan],
    [t('prix'), subscription.plan ? t('prixValeur', { prix: fmt.montant(subscription.plan.monthly_price_xof) }) : '—'],
    [
      t('commission'),
      typeof plafond === 'number'
        ? t('commissionPlafonnee', { commission: pourcent(subscription.effective_platform_fee_pct), plafond: fmt.montant(plafond) })
        : t('commissionValeur', { commission: pourcent(subscription.effective_platform_fee_pct) }),
    ],
    [t('quota'), quota === null || quota === undefined ? t('illimite') : t('quotaValeur', { count: quota })],
    // Un abonnement clos ne se renouvelle pas ; un essai se renouvelle à sa fin d'essai.
    [t('renouvellement'), subscription.status === 'ended' ? '—' : fmt.date(subscription.status === 'trialing' && subscription.trial_ends_at ? subscription.trial_ends_at : subscription.current_period_end)],
    // « Depuis » : l'attribution du plan (création de l'abonnement), à défaut le début de la période.
    [t('depuis'), fmt.date(subscription.created_at ?? subscription.current_period_start)],
  ];
  const limites = subscription.limits_override ?? {};
  const libelles = { max_active_listings: tSub('activeListings'), max_agents: tSub('agents'), max_branches: tSub('branches') };
  const derogations: { label: string; value: string }[] = [];
  if (subscription.platform_fee_pct_override !== null) derogations.push({ label: tSub('platformFee'), value: `${subscription.platform_fee_pct_override}%` });
  if (typeof subscription.platform_fee_cap_xof_override === 'number') derogations.push({ label: tSub('platformFeeCap'), value: fmt.montant(subscription.platform_fee_cap_xof_override) });
  for (const [cle, label] of Object.entries(libelles)) {
    const valeur = limites[cle];
    if (valeur !== undefined && valeur !== null) derogations.push({ label, value: String(valeur) });
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21.25rem]" data-testid="resume-de-l-abonnement">
      <section className="min-w-0 rounded-xl border border-border bg-card">
        <div className="flex h-[3rem] items-center border-b border-border px-4">
          <h2 className="min-w-0 flex-1 truncate text-corps leading-normal font-semibold">{t('titre')}</h2>
        </div>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 px-4 py-4 text-ui sm:grid-cols-2">
          {lignes.map(([libelle, valeur]) => (
            <div key={libelle}>
              <dt className="text-detail text-muted-foreground">{libelle}</dt>
              <dd className="mt-0.5 font-medium tabular-nums">{valeur}</dd>
            </div>
          ))}
        </dl>
        {gestes}
      </section>
      <section className="min-w-0 rounded-xl border border-border bg-card">
        <div className="flex h-[3rem] items-center border-b border-border px-4">
          <h2 className="min-w-0 flex-1 truncate text-corps leading-normal font-semibold">{t('derogations')}</h2>
        </div>
        <div className="space-y-2.5 px-4 py-3 text-ui">
          {derogations.length === 0 ? (
            <p className="text-muted-foreground">{tSub('overrides.none')}</p>
          ) : (
            <ul aria-label={tSub('overrides.title')} className="space-y-1 font-medium tabular-nums">
              {derogations.map((d) => (
                <li key={d.label}>{tSub('overrides.item', { label: d.label, value: d.value })}</li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

interface DialogueDAbonnementProps {
  readonly agencyId: number;
  readonly agencyName?: string;
  readonly ouvert: boolean;
  readonly surChangementOuvert: (ouvert: boolean) => void;
}

/** Une commission (chaîne décimale « 3.00 » ou nombre) en pourcentage lisible : « 3 % ». */
function usePourcent() {
  const fmt = useFormatteurs();
  return (valeur: string | number | null | undefined) =>
    valeur === null || valeur === undefined || valeur === '' ? '—' : fmt.pourcentage(Number(valeur) / 100, { maximumFractionDigits: 2 });
}

/**
 * « Changer de plan… » — le plan visé, puis ce qui change dès aujourd'hui (lu dans `preview`, jamais recalculé ici) ;
 * le verbe « Passer en <plan> » reste inactif tant que l'aperçu n'est pas lu. Une seule phrase d'effet sur les biens :
 * `over_quota`, la seule que l'API calcule (aucun délai de grâce ni choix des biens n'existe).
 */
export function DialogueChangerDePlan({ agencyId, agencyName, ouvert, surChangementOuvert }: DialogueDAbonnementProps) {
  const t = useTranslations('superAdmin.ficheAgence.abonnement.plan');
  const tToast = useTranslations('billing.agencySubscription.toast');
  const fmt = useFormatteurs();
  const pourcent = usePourcent();
  const toast = useToast();
  const queryClient = useQueryClient();
  const idChoix = useId();
  const [planId, setPlanId] = useState<number | null>(null);

  const abonnement = useQuery({ queryKey: cleAbonnement(agencyId), queryFn: () => fetchAdminAgencySubscription(agencyId), enabled: ouvert });
  const plans = useQuery({ queryKey: ['super-admin', 'plans'], queryFn: fetchAdminPlans, enabled: ouvert });
  const apercu = useQuery({
    queryKey: [...cleAbonnement(agencyId), 'preview', planId],
    queryFn: () => fetchAdminAgencySubscriptionPreview(agencyId, planId as number),
    enabled: ouvert && planId !== null,
  });

  const courant = abonnement.data?.data ?? null;
  const vise = (plans.data?.data ?? []).find((p) => p.id === planId) ?? null;
  const lu = apercu.data?.data ?? null;
  const prix = (cote: AdminSubscriptionPreviewSide | null | undefined) =>
    cote?.monthly_amount === null || cote?.monthly_amount === undefined ? '—' : t('prixParMois', { prix: fmt.montant(Number(cote.monthly_amount)) });
  const plafond = (cote: AdminSubscriptionPreviewSide | null | undefined) =>
    cote?.fee_cap === null || cote?.fee_cap === undefined ? t('sansPlafond') : fmt.montant(Number(cote.fee_cap));
  const quota = (cote: AdminSubscriptionPreviewSide | null | undefined) => {
    const n = cote?.limits?.max_active_listings;
    return n === null || n === undefined ? t('illimite') : t('biens', { count: n });
  };

  const changements: ChangementDuGeste[] = lu
    ? [
        { cle: 'commission', libelle: t('commission'), avant: pourcent(lu.from?.fee_pct), apres: pourcent(lu.to.fee_pct) },
        ...(plafond(lu.from) === plafond(lu.to) ? [] : [{ cle: 'plafond', libelle: t('plafond'), avant: plafond(lu.from), apres: plafond(lu.to) }]),
        { cle: 'quota', libelle: t('quota'), avant: quota(lu.from), apres: quota(lu.to) },
        { cle: 'prix', libelle: t('prix'), avant: prix(lu.from), apres: prix(lu.to) },
      ]
    : [];
  const depassements = lu
    ? [
        lu.over_quota.properties > 0 ? t('depassementBiens', { count: lu.over_quota.properties, plan: vise?.label ?? '' }) : null,
        lu.over_quota.agents > 0 ? t('depassementAgents', { count: lu.over_quota.agents, plan: vise?.label ?? '' }) : null,
      ].filter((p): p is string => p !== null)
    : [];

  const aujourdhui = courant?.plan
    ? t('aujourdhui', {
        plan: courant.plan.label,
        prix: fmt.montant(courant.plan.monthly_price_xof),
        commission: pourcent(courant.effective_platform_fee_pct),
      })
    : t('aucunPlan');

  return (
    <RecapitulatifDuGeste
      ouvert={ouvert}
      surChangementOuvert={(o) => {
        if (!o) setPlanId(null);
        surChangementOuvert(o);
      }}
      largeur={600}
      titre={t('titre', { agence: agencyName ?? '' })}
      choix={
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{aujourdhui}</p>
          <div className="space-y-2">
            <p id={idChoix} className="text-sm font-medium">{t('nouveauPlan')}</p>
            {plans.isLoading ? (
              <Skeleton className="h-10" />
            ) : (
              <RadioGroup
                aria-labelledby={idChoix}
                value={planId === null ? '' : String(planId)}
                onValueChange={(v) => setPlanId(Number(v))}
                className="flex flex-wrap gap-2"
              >
                {(plans.data?.data ?? [])
                  .filter((p) => p.is_active !== false)
                  .map((p) => {
                    const actuel = courant?.plan_id === p.id;
                    return (
                      <label key={p.id} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm has-data-checked:border-primary">
                        <Radio value={String(p.id)} disabled={actuel} />
                        {actuel ? t('actuel', { plan: p.label }) : p.label}
                      </label>
                    );
                  })}
              </RadioGroup>
            )}
          </div>
        </div>
      }
      effet={
        planId === null ? (
          <p>{t('choisir')}</p>
        ) : apercu.isError ? (
          <p>{t('apercuIndisponible')}</p>
        ) : !lu ? (
          <p>{t('lecture')}</p>
        ) : (
          <p>{t('effet', { agence: agencyName ?? '', plan: vise?.label ?? '' })}</p>
        )
      }
      changements={changements}
      avertissement={depassements.length > 0 ? <div className="space-y-1">{depassements.map((p) => <p key={p} className="font-semibold">{p}</p>)}</div> : undefined}
      libelleConfirmer={vise ? t('passerEn', { plan: vise.label }) : t('verbe')}
      ton="primary"
      confirmerInactif={planId === null || !lu}
      surConfirmer={() => assignAdminAgencySubscription(agencyId, { plan_id: planId as number })}
      surSucces={async () => {
        toast.add({ title: tToast('assigned'), type: 'success' });
        setPlanId(null);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: cleAbonnement(agencyId) }),
          queryClient.invalidateQueries({ queryKey: ['super-admin', 'agency', agencyId], exact: true }),
        ]);
      }}
    />
  );
}

/**
 * « Clore l'abonnement… » — un geste sur UN objet : `ConfirmActionDialog`, motif (≥ 5 caractères, exigé par l'API et
 * journalisé), phrase « CLORE », et le récapitulatif « Ce qui se passe à la clôture » — les SEULES phrases que le code
 * tient (`AgencySubscriptionService::cancel` ne dépublie rien : aucune phrase sur les biens).
 */
export function DialogueClore({ agencyId, agencyName, ouvert, surChangementOuvert }: DialogueDAbonnementProps) {
  const t = useTranslations('superAdmin.ficheAgence.abonnement.clore');
  const tToast = useTranslations('billing.agencySubscription.toast');
  const toast = useToast();
  const fmt = useFormatteurs();
  const queryClient = useQueryClient();
  const garde = useGardeDoubleFacteur();
  const abonnement = useQuery({ queryKey: cleAbonnement(agencyId), queryFn: () => fetchAdminAgencySubscription(agencyId), enabled: ouvert });
  const courant: AgencySubscription | null = abonnement.data?.data ?? null;

  const mutation = useMutation({
    mutationFn: (reason: string) => avecGardeDoubleFacteur(() => cancelAdminAgencySubscription(agencyId, reason), garde),
    onSuccess: async () => {
      surChangementOuvert(false);
      toast.add({ title: tToast('closed'), type: 'success' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cleAbonnement(agencyId) }),
        queryClient.invalidateQueries({ queryKey: ['super-admin', 'agency', agencyId], exact: true }),
      ]);
    },
  });

  const plan = courant?.plan?.label ?? '';
  return (
    <ConfirmActionDialog
      open={ouvert}
      onOpenChange={(o) => {
        if (!o) mutation.reset();
        surChangementOuvert(o);
      }}
      title={t('titre', { agence: agencyName ?? '' })}
      description={t('description')}
      recapitulatif={
        <div className="rounded-lg border border-destructive/25 bg-destructive/[0.05] px-4 py-3 text-onglet leading-relaxed" data-testid="recapitulatif-cloture">
          <p className="font-semibold">{t('ceQuiSePasse')}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            <li>
              {courant?.current_period_end
                ? t('arret', { plan, date: fmt.jourMois(courant.current_period_end) })
                : t('arretSansDate', { plan })}
            </li>
            <li>{t('continuent')}</li>
          </ul>
        </div>
      }
      confirmPhrase="CLORE"
      confirmLabel={t('verbe')}
      destructive
      pending={mutation.isPending}
      reason={{ label: t('motif'), maxLength: 500, minLength: 5 }}
      // TCK-3070 — une preuve annulée n'est pas un échec à annoncer.
      error={codeDoubleFacteur(mutation.error) === null ? mutation.error : null}
      onConfirm={(reason) => mutation.mutate(reason)}
    />
  );
}

const LIMITES = ['max_active_listings', 'max_agents', 'max_branches'] as const;
type Limite = (typeof LIMITES)[number];
const LIBELLE_LIMITE: Record<Limite, 'listings' | 'agents' | 'branches'> = {
  max_active_listings: 'listings',
  max_agents: 'agents',
  max_branches: 'branches',
};

/** Les clés de l'API qui ont leur champ ici : leur erreur se dit dessous, celle de toute autre au-dessus du bouton. */
const CHAMPS_DES_DEROGATIONS = ['platform_fee_pct', 'platform_fee_cap_xof', ...LIMITES.map((cle) => `limits.${cle}`)];

function enChamp(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

/** ADR-0135 — un champ texte (profil `entier`/`decimal`) : « 12,5 » se lit 12.5, vide se lit `null`. */
function enValeur(champ: string, milliers = true): number | null {
  const lu = lireNombre(champ.trim(), milliers);
  return typeof lu === 'number' ? lu : null;
}

/** Vide, ou un nombre : une saisie illisible (« 12a ») bloque l'envoi au lieu d'effacer la dérogation. */
function lisible(champ: string): boolean {
  return champ.trim() === '' || typeof lireNombre(champ.trim()) === 'number';
}

/**
 * TCK-2222 (P214.01, décision du porteur du 2026-10-24) — « Modifier les dérogations », séparé de
 * « Changer de plan » : modifie sur place l'abonnement ouvert (commission, son plafond, trois quotas), sans le
 * clore ; la période et l'essai restent. Les champs partent des dérogations en cours, et tous
 * partent toujours : un champ vide retire la dérogation, la valeur du plan revient.
 */
function OverridesCard({
  agencyId,
  subscription,
  onSaved,
}: {
  readonly agencyId: number;
  readonly subscription: AgencySubscription;
  readonly onSaved?: () => void;
}) {
  const t = useTranslations('billing.agencySubscription');
  const tBilling = useTranslations('billing');
  const messageErreur = useMessageErreurApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const garde = useGardeDoubleFacteur(); // TCK-3070
  const idTitre = useId();
  const idChamp = useId();
  const [fee, setFee] = useState(enChamp(subscription.platform_fee_pct_override));
  const [plafond, setPlafond] = useState(enChamp(subscription.platform_fee_cap_xof_override));
  const [limits, setLimits] = useState<Record<Limite, string>>({
    max_active_listings: enChamp(subscription.limits_override?.max_active_listings),
    max_agents: enChamp(subscription.limits_override?.max_agents),
    max_branches: enChamp(subscription.limits_override?.max_branches),
  });

  const [erreurs, setErreurs] = useState<Record<string, string[]>>({});

  const mutation = useMutation({
    mutationKey: cleDesDerogations(agencyId),
    mutationFn: () => avecGardeDoubleFacteur(() => updateAdminAgencySubscriptionOverrides(agencyId, {
      platform_fee_pct: enValeur(fee, false),
      platform_fee_cap_xof: enValeur(plafond),
      limits: {
        max_active_listings: enValeur(limits.max_active_listings),
        max_agents: enValeur(limits.max_agents),
        max_branches: enValeur(limits.max_branches),
      },
    }), garde),
    onSuccess: async () => {
      toast.add({ title: t('toast.overridesSaved'), type: 'success' });
      // Le formulaire se remplit de la lecture : rouvert, il remontrerait les anciennes dérogations.
      await attendreLaRelecture(queryClient, cleAbonnement(agencyId));
      onSaved?.();
    },
    onMutate: () => setErreurs({}),
    onError: (error) => setErreurs((error instanceof ApiError && error.validationErrors) || {}),
  });
  // P287.03, P287.09 — un refus se dit sous son champ, sinon au-dessus du bouton ; une preuve annulée n'est pas un échec.
  const deValidation = mutation.error instanceof ApiError && mutation.error.messagesDeValidation().length > 0;
  const raisons = deValidation
    ? erreursSansChamp(erreurs, CHAMPS_DES_DEROGATIONS)
    : mutation.error && codeDoubleFacteur(mutation.error) === null
      ? [messageErreur(mutation.error, tBilling('retryLater'))]
      : [];
  const corriger = (cle: string) => setErreurs((courantes) => ({ ...courantes, [cle]: [] }));
  const reliure = (cle: string, id: string) => ({
    'aria-invalid': Boolean(erreurs[cle]?.[0]),
    'aria-describedby': erreurs[cle]?.[0] ? `${id}-erreur` : undefined,
  });
  const erreurDe = (cle: string, id: string) =>
    erreurs[cle]?.[0] ? (
      <p id={`${id}-erreur`} role="alert" className="text-xs text-destructive">
        {erreurs[cle][0]}
      </p>
    ) : null;

  return (
    <Card role="region" aria-labelledby={idTitre} className="shadow-none ring-0">
      <CardHeader className="sr-only">
        <CardTitle id={idTitre}>{t('overrides.title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 px-0">
        <div className="space-y-1.5">
          <Label htmlFor={`${idChamp}-fee`}>{t('overrides.fee')}</Label>
          <Input
            id={`${idChamp}-fee`}
            profil="decimal"
            placeholder={t('overrides.planValue')}
            value={fee}
            onChange={(event) => {
              setFee(event.target.value);
              corriger('platform_fee_pct');
            }}
            {...reliure('platform_fee_pct', `${idChamp}-fee`)}
          />
          {erreurDe('platform_fee_pct', `${idChamp}-fee`)}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idChamp}-plafond`}>{t('overrides.cap')}</Label>
          <Input
            id={`${idChamp}-plafond`}
            profil="montant"
            placeholder={t('overrides.planValue')}
            value={plafond}
            onChange={(event) => {
              setPlafond(event.target.value);
              corriger('platform_fee_cap_xof');
            }}
            {...reliure('platform_fee_cap_xof', `${idChamp}-plafond`)}
          />
          {erreurDe('platform_fee_cap_xof', `${idChamp}-plafond`)}
        </div>
        {LIMITES.map((cle) => (
          <div key={cle} className="space-y-1.5">
            <Label htmlFor={`${idChamp}-${cle}`}>{t(`overrides.${LIBELLE_LIMITE[cle]}`)}</Label>
            <Input
              id={`${idChamp}-${cle}`}
              profil="entier"
              placeholder={t('overrides.planValue')}
              value={limits[cle]}
              onChange={(event) => {
                setLimits((courant) => ({ ...courant, [cle]: event.target.value }));
                corriger(`limits.${cle}`);
              }}
              {...reliure(`limits.${cle}`, `${idChamp}-${cle}`)}
            />
            {erreurDe(`limits.${cle}`, `${idChamp}-${cle}`)}
          </div>
        ))}
        <RefusDansLaSurface titre={t('toast.overridesFailed')} raisons={raisons} />
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={mutation.isPending || !lisible(fee) || !lisible(plafond) || LIMITES.some((cle) => !lisible(limits[cle]))}
            focusableWhenDisabled={mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            <SlidersHorizontal className="mr-2 size-4 stroke-2" aria-hidden="true" />
            {t('overrides.save')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
