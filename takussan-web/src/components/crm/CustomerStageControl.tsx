'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { ReasonDialog } from '@/components/pipeline/ReasonDialog';
import { PIPELINE_STAGES, TERMINAL_STAGES } from '@/components/pipeline/constants';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import { AGENT_CRM_QUERY_KEY } from '@/lib/queries/agent-crm';
import { FIL_QUERY_KEY } from '@/lib/queries/customer-timeline';
import { patchCustomerPipelineStage } from '@/lib/queries/pipeline';
import type { CustomerPipelineStage } from '@/types/customer';

interface CustomerStageControlProps {
  readonly customerId: number;
  readonly name: string;
  readonly stage: CustomerPipelineStage;
  /**
   * TCK-2589 — `puce` : la pastille de l'étape en tête de la fiche (maquette `app-clients-fiche` a),
   * le seul contrôle d'étape de la fiche. Même sélecteur, même motif pour une étape terminale.
   */
  readonly forme?: 'puce';
}

/**
 * TCK-591 §2 — changer l'étape DEPUIS LA FICHE, sans glisser : le même `Select` que la carte du
 * pipeline, le même `ReasonDialog` pour une étape terminale (le motif part au serveur, qui en fait
 * une note épinglée). La fiche se relit ensuite côté serveur (`router.refresh()`).
 */
export function CustomerStageControl({ customerId, name, stage, forme }: CustomerStageControlProps) {
  const t = useTranslations('crm.pipeline');
  const tCrm = useTranslations('agentCrm.pipeline');
  const router = useRouter();
  const { token } = useAuth();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<{ customerId: number; from: CustomerPipelineStage; to: CustomerPipelineStage } | null>(null);

  const mutation = useMutation<unknown, ApiError, { to: CustomerPipelineStage; reason?: string }>({
    mutationFn: ({ to, reason }) => patchCustomerPipelineStage(token ?? '', customerId, to, reason),
    onSuccess: () => {
      router.refresh();
      // TCK-2093 — le changement d'étape est journalisé : l'onglet « Activité » le montre.
      void queryClient.invalidateQueries({ queryKey: AGENT_CRM_QUERY_KEY.activity(customerId) });
      void queryClient.invalidateQueries({ queryKey: FIL_QUERY_KEY.tout(customerId) });
    },
  });

  const erreur = mutation.error ? (mutation.error.proseServeur ?? tCrm('stageFailed')) : null;

  const change = (to: CustomerPipelineStage) => {
    if (to === stage) return;
    if (TERMINAL_STAGES.includes(to)) {
      // P244.01 (TCK-2361) — un dialogue neuf ne reprend pas le refus d'un envoi précédent.
      mutation.reset();
      setPending({ customerId, from: stage, to });
      return;
    }
    mutation.mutate({ to });
  };

  const optionsEtape = PIPELINE_STAGES.map((s) => ({ value: s, label: t(`stage.${s}`) }));

  return (
    <div className={forme === 'puce' ? 'inline-flex flex-wrap items-center gap-2' : 'flex flex-wrap items-center gap-2'} data-testid="customer-stage-control">
      <Select
        value={stage}
        disabled={mutation.isPending}
        onValueChange={(next) => {
          if (next !== null) change(next as CustomerPipelineStage);
        }}
        items={optionsEtape}
      >
        <SelectTrigger
          aria-label={tCrm('stageSelect', { name })}
          size={forme === 'puce' ? 'sm' : 'default'}
          className={
            forme === 'puce'
              ? 'h-7 gap-1 rounded-full border-0 bg-secondary px-2.5 py-0 font-sans text-ui font-semibold text-primary-deep data-[size=sm]:h-7 data-[size=sm]:rounded-full [&_svg]:text-primary-deep'
              : undefined
          }
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {optionsEtape.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {/* P244.01 (TCK-2361) — dialogue ouvert, le refus se dit dans le dialogue, à côté du motif. */}
      {mutation.error && pending === null ? (
        <p role="alert" className="text-sm text-destructive">{erreur}</p>
      ) : null}
      <ReasonDialog
        pending={pending}
        onCancel={() => setPending(null)}
        onSubmit={(reason) => {
          if (!pending) return;
          // P244.01 (TCK-2361) — fermé sur le succès seulement (patron de TCK-2212) : un refus garde
          // le motif saisi, au lieu de démonter le champ avant la réponse.
          mutation.mutate({ to: pending.to, reason }, { onSuccess: () => setPending(null) });
        }}
        erreur={erreur}
        enCours={mutation.isPending}
      />
    </div>
  );
}
