'use client';

import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { SlidersHorizontal, Save, XCircle } from 'lucide-react';

import {
  assignAdminAgencySubscription,
  cancelAdminAgencySubscription,
  fetchAdminAgencySubscription,
  fetchAdminPlans,
  updateAdminAgencySubscriptionOverrides,
} from '@/lib/queries/super-admin';
import { lireNombre } from '@/lib/clavier';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { SubscriptionSummary } from './SubscriptionSummary';
import { ConfirmActionDialog } from '@/components/admin/super/ConfirmActionDialog';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import type { AgencySubscription } from '@/types/super-admin';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { avecGardeDoubleFacteur, codeDoubleFacteur } from '@/lib/double-facteur';

export function AdminAgencySubscriptionPanel({ agencyId }: { agencyId: number }) {
  const t = useTranslations('billing.agencySubscription');
  const tBilling = useTranslations('billing');
  const messageErreur = useMessageErreurApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  // TCK-3070 (relevé de TCK-3045) — assigner, clore et modifier les dérogations passent sous step-up : un refus ouvre
  // la boîte de code, puis le geste est rejoué. Le récapitulatif de l'effet vient avec TCK-3084.
  const garde = useGardeDoubleFacteur();
  const [planId, setPlanId] = useState('');
  const [fee, setFee] = useState('');
  const [maxListings, setMaxListings] = useState('');
  // TCK-3080 — « Clôturer » ouvre une confirmation avec un motif, envoyé en `reason` (exigé par l'API).
  const [closing, setClosing] = useState(false);
  const subscriptionQuery = useQuery({
    queryKey: ['super-admin', 'agency', agencyId, 'subscription'],
    queryFn: () => fetchAdminAgencySubscription(agencyId),
  });
  // TCK-3082 (ADR-0142 § 2) — écrire l'abonnement et lire les plans : `super_admin` seul (`admin/plans` et les
  // trois routes d'écriture ne déclarent aucun geste). Sans lui, le panneau est un résumé en lecture, et
  // `admin/plans` n'est pas lu : la requête ne part pas, elle n'est pas seulement masquée.
  const peutEcrire = usePeutAgir('super_admin');
  const plansQuery = useQuery({ queryKey: ['super-admin', 'plans'], queryFn: fetchAdminPlans, enabled: peutEcrire });

  const assignMutation = useMutation({
    mutationFn: () => {
      const quota = enValeur(maxListings);
      return avecGardeDoubleFacteur(() => assignAdminAgencySubscription(agencyId, {
        plan_id: Number(planId),
        overrides: {
          platform_fee_pct: enValeur(fee, false) ?? undefined,
          limits: quota === null ? undefined : { max_active_listings: quota },
        },
      }), garde);
    },
    onSuccess: async () => {
      toast.add({ title: t('toast.assigned'), type: 'success' });
      await queryClient.invalidateQueries({ queryKey: ['super-admin', 'agency', agencyId, 'subscription'] });
    },
    // TCK-3070 — une preuve annulée n'est pas un échec à annoncer.
    onError: (error) => codeDoubleFacteur(error) === null && toast.add({ title: t('toast.assignFailed'), description: messageErreur(error, tBilling('retryLater')), type: 'error' }),
  });

  const cancelMutation = useMutation({
    mutationFn: (reason: string) => avecGardeDoubleFacteur(() => cancelAdminAgencySubscription(agencyId, reason), garde),
    onSuccess: async () => {
      setClosing(false);
      toast.add({ title: t('toast.closed'), type: 'success' });
      await queryClient.invalidateQueries({ queryKey: ['super-admin', 'agency', agencyId, 'subscription'] });
    },
    onError: (error) => codeDoubleFacteur(error) === null && toast.add({ title: t('toast.closeFailed'), description: messageErreur(error, tBilling('retryLater')), type: 'error' }),
  });

  if (subscriptionQuery.isLoading || (peutEcrire && plansQuery.isLoading)) return <Skeleton className="h-72 rounded-xl" />;

  const subscription = subscriptionQuery.data?.data ?? null;

  // TCK-3082 — la consultation seule : plan, statut, période, commission, quotas, dérogations, et la phrase qui dit
  // à qui reviennent les changements ; ni « Modifier les dérogations », ni « Changer de plan », ni « Clore ».
  if (!peutEcrire) {
    return (
      <div className="space-y-3">
        <SubscriptionSummary subscription={subscription} showOverrides />
        <p className="text-pretty text-sm text-muted-foreground">{t('readOnly')}</p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
      <SubscriptionSummary subscription={subscription} showOverrides />
      <div className="space-y-4">
        {subscription && (
          // La clé remonte le formulaire quand l'abonnement change : ses champs repartent de la ligne.
          <OverridesCard key={`${subscription.id}-${subscription.updated_at ?? ''}`} agencyId={agencyId} subscription={subscription} />
        )}
        <Card>
          <CardHeader>
            <CardTitle>{t('changePlan')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Select value={planId} onValueChange={(value) => setPlanId(value ?? '')}>
              <SelectTrigger>
                <SelectValue placeholder={t('choosePlan')} />
              </SelectTrigger>
              <SelectContent>
                {(plansQuery.data?.data ?? []).map((plan) => (
                  <SelectItem key={plan.id} value={String(plan.id)}>{plan.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input profil="decimal" aria-label={t('feeOverride')} placeholder={t('exempleCommission')} value={fee} onChange={(event) => setFee(event.target.value)} />
            <Input profil="entier" enterKeyHint="done" aria-label={t('listingsOverride')} placeholder={t('exempleQuota')} value={maxListings} onChange={(event) => setMaxListings(event.target.value)} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" disabled={!planId || assignMutation.isPending || !lisible(fee) || !lisible(maxListings)} onClick={() => assignMutation.mutate()}>
                <Save className="mr-2 size-4" aria-hidden="true" />
                {t('assign')}
              </Button>
              <Button type="button" variant="destructive" disabled={!subscriptionQuery.data?.data || cancelMutation.isPending} onClick={() => setClosing(true)}>
                <XCircle className="mr-2 size-4" aria-hidden="true" />
                {t('close')}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
      <ConfirmActionDialog
        open={closing}
        onOpenChange={(open) => {
          if (!open) cancelMutation.reset();
          setClosing(open);
        }}
        title={t('closeDialog.title')}
        description={t('closeDialog.description')}
        confirmPhrase="CLORE"
        confirmLabel={t('closeDialog.confirm')}
        destructive
        pending={cancelMutation.isPending}
        reason={{ label: t('closeDialog.reason'), maxLength: 500 }}
        error={codeDoubleFacteur(cancelMutation.error) === null ? cancelMutation.error : null}
        onConfirm={(reason) => cancelMutation.mutate(reason)}
      />
    </div>
  );
}

const LIMITES = ['max_active_listings', 'max_agents', 'max_branches'] as const;
type Limite = (typeof LIMITES)[number];
const LIBELLE_LIMITE: Record<Limite, 'listings' | 'agents' | 'branches'> = {
  max_active_listings: 'listings',
  max_agents: 'agents',
  max_branches: 'branches',
};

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
 * « Changer de plan » : modifie sur place l'abonnement ouvert (commission, trois quotas), sans le
 * clore ; la période et l'essai restent. Les champs partent des dérogations en cours, et les quatre
 * partent toujours : un champ vide retire la dérogation, la valeur du plan revient.
 */
function OverridesCard({ agencyId, subscription }: { readonly agencyId: number; readonly subscription: AgencySubscription }) {
  const t = useTranslations('billing.agencySubscription');
  const tBilling = useTranslations('billing');
  const messageErreur = useMessageErreurApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const garde = useGardeDoubleFacteur(); // TCK-3070
  const idTitre = useId();
  const idChamp = useId();
  const [fee, setFee] = useState(enChamp(subscription.platform_fee_pct_override));
  const [limits, setLimits] = useState<Record<Limite, string>>({
    max_active_listings: enChamp(subscription.limits_override?.max_active_listings),
    max_agents: enChamp(subscription.limits_override?.max_agents),
    max_branches: enChamp(subscription.limits_override?.max_branches),
  });

  const mutation = useMutation({
    mutationFn: () => avecGardeDoubleFacteur(() => updateAdminAgencySubscriptionOverrides(agencyId, {
      platform_fee_pct: enValeur(fee, false),
      limits: {
        max_active_listings: enValeur(limits.max_active_listings),
        max_agents: enValeur(limits.max_agents),
        max_branches: enValeur(limits.max_branches),
      },
    }), garde),
    onSuccess: async () => {
      toast.add({ title: t('toast.overridesSaved'), type: 'success' });
      await queryClient.invalidateQueries({ queryKey: ['super-admin', 'agency', agencyId, 'subscription'] });
    },
    onError: (error) => codeDoubleFacteur(error) === null && toast.add({ title: t('toast.overridesFailed'), description: messageErreur(error, tBilling('retryLater')), type: 'error' }),
  });

  return (
    <Card role="region" aria-labelledby={idTitre}>
      <CardHeader>
        <CardTitle id={idTitre}>{t('overrides.title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{t('overrides.hint')}</p>
        <div className="space-y-1.5">
          <Label htmlFor={`${idChamp}-fee`}>{t('overrides.fee')}</Label>
          <Input
            id={`${idChamp}-fee`}
            profil="decimal"
            placeholder={t('overrides.planValue')}
            value={fee}
            onChange={(event) => setFee(event.target.value)}
          />
        </div>
        {LIMITES.map((cle) => (
          <div key={cle} className="space-y-1.5">
            <Label htmlFor={`${idChamp}-${cle}`}>{t(`overrides.${LIBELLE_LIMITE[cle]}`)}</Label>
            <Input
              id={`${idChamp}-${cle}`}
              profil="entier"
              placeholder={t('overrides.planValue')}
              value={limits[cle]}
              onChange={(event) => setLimits((courant) => ({ ...courant, [cle]: event.target.value }))}
            />
          </div>
        ))}
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={mutation.isPending || !lisible(fee) || LIMITES.some((cle) => !lisible(limits[cle]))}
            onClick={() => mutation.mutate()}
          >
            <SlidersHorizontal className="mr-2 size-4" aria-hidden="true" />
            {t('overrides.save')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

