'use client';

import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Clock, Loader2, RefreshCw } from 'lucide-react';

import { useAuth } from '@/context/AuthContext';
import { resubmitProperty } from '@/lib/queries/property-moderation';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { usePerimer } from '@/hooks/useEcriture';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import type { PropertyDetail } from '@/types/property';
import { useTranslations } from 'next-intl';
import { useFormatteurs } from '@/lib/format/useFormatteurs';

interface PropertyModerationBannerProps {
  readonly property: PropertyDetail;
}

export function PropertyModerationBanner({ property }: PropertyModerationBannerProps) {
  const t = useTranslations('propertyModeration');
  const tMotifs = useTranslations('common.moderationReasons');
  const fmt = useFormatteurs();
  const { token } = useAuth();
  const perimer = usePerimer();
  const router = useRouter();
  const toast = useToast();
  const messageErreur = useMessageErreurApi();

  const resubmitMutation = useMutation({
    mutationFn: (bien: PropertyDetail) => resubmitProperty(bien.id, token ?? ''),
    onSuccess: () => {
      void perimer('bien', [property.id]);
      toast.add({ title: t('resubmitted'), type: 'success' });
      // TCK-3355 (P279.06) — le bien vient d'une page rendue au serveur : elle seule peut le montrer en file.
      router.refresh();
    },
  });
  // Renvoyé, le bouton reste fermé jusqu'à ce que la page relue rende un autre bien : un second appui serait refusé.
  const renvoi =
    resubmitMutation.isPending || (resubmitMutation.isSuccess && resubmitMutation.variables === property);

  const status = property.status;
  // TCK-3357 (P279.01) — l'approbation ne publie pas : la mise en ligne ne se promet qu'à un bien ni privé ni jamais
  // publié, d'après les motifs que l'API a jugés. Sans eux, l'écran ne promet rien.
  const motifs = property.offline_reasons;
  const enLigneUneFoisApprouve = motifs !== undefined && !motifs.includes('private') && !motifs.includes('not_published');

  if (status === 'pending_review') {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3">
        <Clock className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold text-warning">{t('pendingTitle')}</p>
          <p className="mt-0.5 text-xs text-warning">{t(enLigneUneFoisApprouve ? 'pendingBody' : 'pendingBodyOffline')}</p>
        </div>
      </div>
    );
  }

  if (status === 'rejected') {
    // TCK-4020 — retiré par la plateforme : le motif de la liste, s'il y en a un, jamais la précision de l'opérateur.
    // Un refus écrit après le verrou est écrit pour l'auteur : il se lit comme un refus.
    const retrait = property.platform_hold && !property.rejection_reason ? property.platform_hold : null;
    const codeDuRetrait = retrait?.reason_code;
    const motif = codeDuRetrait && tMotifs.has(codeDuRetrait) ? t('heldReason', { motif: tMotifs(codeDuRetrait) }) : property.rejection_reason;
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
          <div className="flex-1">
            <p className="text-sm font-semibold text-destructive">{t(retrait ? 'heldTitle' : 'rejectedTitle')}</p>
            {motif ? (
              <p className="mt-1 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {motif}
              </p>
            ) : null}
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="self-start border-destructive/30 text-destructive hover:bg-destructive/10"
          onClick={() => resubmitMutation.mutate(property)}
          disabled={renvoi}
        >
          {renvoi ? (
            <Loader2 className="mr-1.5 size-3.5 animate-spin" />
          ) : (
            <RefreshCw className="mr-1.5 size-3.5" />
          )}
          {t('resubmit')}
        </Button>
        {resubmitMutation.isError ? (
          <p className="text-xs text-destructive" role="alert">
            {messageErreur(resubmitMutation.error, t('resubmitError'))}
          </p>
        ) : null}
      </div>
    );
  }

  if (status === 'available' && property.approved_at) {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-success/30 bg-success/10 px-4 py-3">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold text-success">{t(property.is_online === false ? 'approvedOfflineTitle' : 'approvedTitle')}</p>
          <p className="mt-0.5 text-xs text-success">
            {t('approvedOn', {
              date: fmt.date(property.approved_at, {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              }),
            })}
          </p>
        </div>
      </div>
    );
  }

  return null;
}
