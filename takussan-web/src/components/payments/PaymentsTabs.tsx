'use client';

import { useCallback, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { FileText, Send } from 'lucide-react';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useCan } from '@/hooks/useCan';
import { useDejaOuvert } from '@/hooks/useDejaOuvert';
import { useAuth } from '@/context/AuthContext';
import { useAccesAdmin } from '@/lib/access/acces-admin-contexte';
import { isOwner } from '@/lib/roles';

import { CreatePayoutDialog } from '@/components/dialogues-a-la-demande/CreatePayoutDialog';
import { InvoiceDetailDialog } from '@/components/dialogues-a-la-demande/InvoiceDetailDialog';
import { PayoutDetailDialog } from '@/components/dialogues-a-la-demande/PayoutDetailDialog';
import { useFactureOuverte } from './useFactureOuverte';
import { InvoicesTable } from './InvoicesTable';
import { OwnerStatementPanel } from './OwnerStatementPanel';
import { PayoutsTable } from './PayoutsTable';
import { PaymentsHistoryFilters } from './PaymentsHistoryFilters';
import { PaymentsHistoryTable } from './PaymentsHistoryTable';
import { ReprisesEnCours } from './ReprisesEnCours';
import { ServiceProviderBillsTable } from './ServiceProviderBillsTable';

/**
 * TCK-1041 (P70.04) — le formulaire de facture (zod, react-hook-form) n'est chargé qu'à sa première
 * ouverture : importé statiquement, il pesait dans le JS initial de `/app/payments`. Garde :
 * `src/app/(dashboard)/__tests__/zod-hors-des-ecrans-de-lecture.test.ts`.
 */
const CreateInvoiceDialog = dynamic(() => import('./CreateInvoiceDialog').then((m) => m.CreateInvoiceDialog));

const TAB_VALUES = ['history', 'invoices', 'payouts', 'approvals', 'bills'] as const;
type TabValue = (typeof TAB_VALUES)[number];

function isTabValue(value: string | null): value is TabValue {
  return !!value && (TAB_VALUES as readonly string[]).includes(value);
}

export function PaymentsTabs() {
  const t = useTranslations('payments');
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab: TabValue = isTabValue(searchParams.get('tab'))
    ? (searchParams.get('tab') as TabValue)
    : 'history';

  // TCK-528 — chaque bouton suit la capacité que l'API juge désormais sur le profil actif
  // (`InvoicePolicy::create`, `PayoutPolicy::create`). Un propriétaire membre d'agence ne porte ni
  // l'une ni l'autre ; un rôle personnalisé peut porter l'une sans l'autre. Cacher un bouton
  // n'autorise rien : c'est le serveur qui refuse.
  // Les deux appels partagent la même requête (`['me','capabilities','active']`).
  const { can: peutFacturer, isLoading: facturationEnCours } = useCan('invoices.create');
  const { can: peutReverser, isLoading: reversementEnCours } = useCan('payouts.create');
  // P281.05 (TCK-3475) — l'hôte d'une agence `individual` garde la capacité (il paie ses prestataires), mais aucun
  // reversement ne lui est possible : ni à un tiers, ni à lui-même. Le geste ne lui est pas offert.
  const hote = useAccesAdmin()?.espaceIndividuel === true;
  const creeUnReversement = peutReverser && !hote;
  // TCK-594 (ADR-0039 §4) — la file « À approuver » n'existe que pour qui peut approuver : les deux
  // capacités (P273.02, TCK-3343 ; `PayoutPolicy::approve`). Sans `payouts.create`, elle se lirait vide.
  const { can: tientLApprobation } = useCan('payouts.approve');
  const peutApprouver = tientLApprobation && peutReverser;
  // Tant que le catalogue n'est pas arrivé, on réserve la place sans rien proposer : un bouton
  // rendu puis retiré (le locataire) ou absent puis apparu (l'agent) se verrait.
  const capacitesEnCours = facturationEnCours || reversementEnCours;
  // TCK-594 (ADR-0039 §3) — le bailleur trouve son relevé de gérance à côté de ses versements.
  const { user } = useAuth();
  const estBailleur = isOwner(user?.roles ?? []);

  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const invoiceMonte = useDejaOuvert(invoiceOpen);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const { factureOuverte: invoiceId, ouvrir: setInvoiceId, fermer: fermerLaFacture } = useFactureOuverte();
  const [payoutId, setPayoutId] = useState<number | null>(null);

  const setTab = useCallback(
    (next: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === 'history') {
        params.delete('tab');
      } else {
        params.set('tab', next);
      }
      params.delete('page');
      const qs = params.toString();
      router.replace(qs ? `?${qs}` : '?');
    },
    [router, searchParams],
  );

  return (
    <div className="space-y-5">
      <Tabs value={tab} onValueChange={setTab}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="history">{t('tabs.history')}</TabsTrigger>
            <TabsTrigger value="invoices">{t('tabs.invoices')}</TabsTrigger>
            <TabsTrigger value="payouts">{t('tabs.payouts')}</TabsTrigger>
            {peutApprouver ? <TabsTrigger value="approvals">{t('tabs.approvals')}</TabsTrigger> : null}
            {/* TCK-594 (ADR-0039 §8) — les factures des prestataires, à valider puis à payer. */}
            {peutReverser ? <TabsTrigger value="bills">{t('tabs.bills')}</TabsTrigger> : null}
          </TabsList>
          {capacitesEnCours ? (
            <Skeleton className="h-8 w-72 max-w-full" aria-hidden="true" data-testid="payments-actions-loading" />
          ) : peutFacturer || creeUnReversement ? (
            <div className="flex flex-wrap gap-2">
              {peutFacturer ? (
                <Button type="button" variant="outline" size="sm" onClick={() => setInvoiceOpen(true)}>
                  <FileText className="mr-1 size-4" aria-hidden="true" />
                  {t('actions.createInvoice')}
                </Button>
              ) : null}
              {creeUnReversement ? (
                <Button type="button" size="sm" onClick={() => setPayoutOpen(true)}>
                  <Send className="mr-1 size-4" aria-hidden="true" />
                  {t('actions.createPayout')}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        <TabsContent value="history" className="space-y-4">
          <PaymentsHistoryFilters />
          <PaymentsHistoryTable />
        </TabsContent>

        <TabsContent value="invoices" className="space-y-4">
          <InvoicesTable onSelect={setInvoiceId} />
        </TabsContent>

        <TabsContent value="payouts" className="space-y-4">
          {estBailleur ? <OwnerStatementPanel /> : null}
          {peutReverser ? <ReprisesEnCours /> : null}
          <PayoutsTable onSelect={setPayoutId} />
        </TabsContent>

        {peutApprouver ? (
          <TabsContent value="approvals" className="space-y-4">
            <PayoutsTable onSelect={setPayoutId} status="awaiting_approval" />
          </TabsContent>
        ) : null}

        {peutReverser ? (
          <TabsContent value="bills" className="space-y-4">
            <ServiceProviderBillsTable mode="agency" onPaid={setPayoutId} />
          </TabsContent>
        ) : null}
      </Tabs>

      {invoiceMonte ? (
        <CreateInvoiceDialog
          open={invoiceOpen}
          onOpenChange={setInvoiceOpen}
          onCreated={(id) => setInvoiceId(id)}
        />
      ) : null}
      {creeUnReversement ? (
        <CreatePayoutDialog
          open={payoutOpen}
          onOpenChange={setPayoutOpen}
          onCreated={(id) => setPayoutId(id)}
        />
      ) : null}
      <InvoiceDetailDialog invoiceId={invoiceId} onClose={fermerLaFacture} />
      <PayoutDetailDialog payoutId={payoutId} onClose={() => setPayoutId(null)} />
    </div>
  );
}
