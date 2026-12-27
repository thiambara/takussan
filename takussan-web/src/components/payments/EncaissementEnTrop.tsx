'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { useInvoiceDuplicateRefunded } from '@/lib/queries/payments';

/**
 * TCK-3742 (P320.02) — un paiement en ligne reçu sur une facture déjà réglée ou annulée : tout lecteur voit
 * que son remboursement est en cours, et qui rembourse constate qu'il est fait. Aucune somme ne part d'ici.
 */
export function EncaissementEnTrop({
  invoiceId,
  peutConstater,
  parTakussan,
  reste,
  agir,
}: {
  readonly invoiceId: number;
  readonly peutConstater: boolean;
  /** P352.01 — Takussan a encaissé cette somme et la rend ; `false` pour le client, qui n'a pas à savoir qui. */
  readonly parTakussan: boolean;
  /** Ce qui reste à rendre, mis en forme ; `null` quand la somme n'est pas connue. */
  readonly reste: string | null;
  /** L'exécution de la fiche, qui montre l'échec avec les siens. */
  readonly agir: (geste: () => Promise<unknown>) => Promise<void>;
}) {
  const t = useTranslations('payments.invoiceDetail');
  const constater = useInvoiceDuplicateRefunded(invoiceId);
  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-3 text-sm text-foreground" data-testid="encaissement-en-trop">
      <p>{t(parTakussan ? 'remboursementParTakussan' : peutConstater ? 'remboursementATraiter' : 'remboursementEnCours')}</p>
      {reste !== null ? <p className="font-medium tabular-nums">{t('resteARembourser', { montant: reste })}</p> : null}
      {peutConstater ? (
        <Button type="button" variant="outline" disabled={constater.isPending} onClick={() => void agir(() => constater.mutateAsync())}>
          {constater.isPending ? t('working') : t('doublonRembourse')}
        </Button>
      ) : null}
    </div>
  );
}
