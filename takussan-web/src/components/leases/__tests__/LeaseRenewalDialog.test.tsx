import { beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { LeaseRenewalDialog } from '../LeaseRenewalDialog';
import frMessages from '@/messages/fr.json';
import { ApiError } from '@/lib/api';
import type { Lease } from '@/types/lease';

const renouveler = vi.hoisted(() => vi.fn());
vi.mock('@/lib/queries/leases', () => ({
  useRenewLease: () => ({ mutateAsync: renouveler, isPending: false }),
  useLeaseGuarantors: () => ({ data: { data: [] } }),
}));

// The renewal wizard now uses our shadcn `<DatePicker>` (button + popover).
// For these state-level tests we shim it into a native date input so the
// existing assertions (`getElementById('renew-start').value`, fireEvent
// change) keep their intent without depending on the popover internals.
vi.mock('@/components/ui/date-picker', () => ({
  DatePicker: ({
    id,
    value,
    onValueChange,
    min,
  }: {
    id?: string;
    value?: string;
    onValueChange: (v: string) => void;
    min?: string;
  }) => (
    <input
      id={id}
      type="date"
      data-min={min}
      value={value ?? ''}
      onChange={(e) => onValueChange(e.target.value)}
    />
  ),
}));

const parent: Lease = {
  id: 1,
  property_id: 10,
  landlord_id: 20,
  tenant_id: 30,
  agency_id: null,
  booking_id: null,
  renewed_from_lease_id: null,
  reference_number: 'LS-AAAAAAAA',
  type: 'residential_rent',
  status: 'active',
  start_date: '2025-01-01',
  end_date: '2025-12-31',
  renewal_date: null,
  monthly_rent: 400_000,
  sale_price: null,
  currency: 'XOF',
  deposit_amount: 800_000,
  deposit_refunded_amount: null,
  deposit_refunded_at: null,
  deposit_refund_reason: null,
  commission_amount: null,
  commission_rate: null,
  payment_frequency: 'monthly',
  payment_day: 5,
  terms: 'Original terms',
  special_conditions: null,
  signed_at: '2025-01-01T00:00:00Z',
  terminated_at: null,
  created_at: '2025-01-01T00:00:00Z',
};

function withProviders(node: React.ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="fr" messages={frMessages}>
        {node}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('<LeaseRenewalDialog>', () => {
  beforeEach(() => {
    renouveler.mockReset();
    renouveler.mockResolvedValue({ data: { id: 999 } });
  });

  it('renders the wizard at step 1 with start_date defaulting to parent.end_date+1', () => {
    render(withProviders(<LeaseRenewalDialog open onOpenChange={() => {}} parent={parent} />));

    const startInput = document.getElementById('renew-start') as HTMLInputElement;
    // parent.end_date = 2025-12-31 → +1 day → 2026-01-01
    expect(startInput.value).toBe('2026-01-01');
  });

  it('advances steps via Suivant and renders the diff summary at step 3', () => {
    render(withProviders(<LeaseRenewalDialog open onOpenChange={() => {}} parent={parent} />));

    // Step 1 → 2
    fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
    const rentInput = document.getElementById('renew-rent') as HTMLInputElement;
    expect(rentInput).toBeInTheDocument();
    expect(rentInput.value).toBe('400000');

    // Modify the rent so the diff highlight appears in summary
    fireEvent.change(rentInput, { target: { value: '450000' } });

    // Step 2 → 3
    fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
    // Summary surfaces the new rent value as the "to" side of a diff row.
    expect(screen.getByText('450000')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Confirmer/i })).toBeInTheDocument();
  });

  // P372.03 (TCK-4072) — un an proposé d'office changeait la nature du bail sans le dire.
  it('bail sans date de fin : aucune fin proposée, ni au changement de début, et aucune n’est envoyée', async () => {
    render(withProviders(<LeaseRenewalDialog open onOpenChange={() => {}} parent={{ ...parent, end_date: null }} />));
    const fin = () => (document.getElementById('renew-end') as HTMLInputElement).value;
    expect(fin()).toBe('');
    fireEvent.change(document.getElementById('renew-start') as HTMLInputElement, { target: { value: '2027-02-01' } });
    expect(fin()).toBe('');
    fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
    fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirmer/i }));
    await waitFor(() => expect(renouveler).toHaveBeenCalledTimes(1));
    expect(renouveler.mock.calls[0]![0]).toMatchObject({ start_date: '2027-02-01' });
    expect(renouveler.mock.calls[0]![0]).not.toHaveProperty('end_date');
  });

  // P392.01 (TCK-4092) — l'API refuse un renouvellement saisonnier sans fin : la première étape le retient.
  it('location saisonnière : pas d’étape suivante sans date de fin', () => {
    render(withProviders(<LeaseRenewalDialog open onOpenChange={() => {}} parent={{ ...parent, type: 'seasonal_rent' }} />));
    const suivant = screen.getByRole('button', { name: /Suivant/i });
    expect(suivant).toBeEnabled();
    fireEvent.change(document.getElementById('renew-end') as HTMLInputElement, { target: { value: '' } });
    expect(suivant).toBeDisabled();
  });

  it('exposes the tenant_immutable hint on step 1', () => {
    render(withProviders(<LeaseRenewalDialog open onOpenChange={() => {}} parent={parent} />));
    expect(
      screen.getByText(/Le locataire et le bien ne peuvent pas être modifiés/i),
    ).toBeInTheDocument();
  });

  // TCK-670 (P04.04) — `step={1000}` marquait un loyer de 152 500 en `stepMismatch`.
  it('accepte un loyer et une caution hors des milliers', () => {
    render(withProviders(<LeaseRenewalDialog open onOpenChange={() => {}} parent={parent} />));
    fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));

    const rentInput = document.getElementById('renew-rent') as HTMLInputElement;
    const depositInput = document.getElementById('renew-deposit') as HTMLInputElement;
    fireEvent.change(rentInput, { target: { value: '152500' } });
    fireEvent.change(depositInput, { target: { value: '305000' } });

    expect(rentInput.validity.valid).toBe(true);
    expect(depositInput.validity.valid).toBe(true);
  });

  // P133.04 (TCK-1381) — le bail renouvelé reprend la pénalité et le délai de grâce du parent :
  // le dialogue les pré-remplit et le récapitulatif les montre, au lieu de « — → — ».
  describe('pénalité de retard héritée du bail d’origine', () => {
    const parentAvecPenalite: Lease = { ...parent, late_fee_percent: 5, late_fee_grace_days: 7 };

    function etape2() {
      render(
        withProviders(
          <LeaseRenewalDialog open onOpenChange={() => {}} parent={parentAvecPenalite} />,
        ),
      );
      fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
    }

    function ligneDuRecap(libelle: string): HTMLElement {
      const ligne = screen.getByText(libelle).parentElement;
      if (!ligne) throw new Error(`ligne de récapitulatif introuvable : ${libelle}`);
      return ligne;
    }

    it('pré-remplit les deux champs avec les valeurs du parent', () => {
      etape2();
      expect((document.getElementById('renew-late-pct') as HTMLInputElement).value).toBe('5');
      expect((document.getElementById('renew-grace') as HTMLInputElement).value).toBe('7');
    });

    it('le récapitulatif montre la valeur du parent, non surlignée tant qu’elle ne change pas', () => {
      etape2();
      fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));

      const pct = ligneDuRecap(frMessages.lease.renewal.field_late_fee_percent);
      expect(pct.textContent).toContain('5');
      expect(pct.textContent).not.toContain('—');
      expect(pct.className).not.toContain('bg-warning');
      const grace = ligneDuRecap(frMessages.lease.renewal.field_late_fee_grace_days);
      expect(grace.textContent).toContain('7');
      expect(grace.textContent).not.toContain('—');
    });

    it('une pénalité changée se surligne, du parent à la nouvelle valeur', () => {
      etape2();
      fireEvent.change(document.getElementById('renew-late-pct') as HTMLInputElement, {
        target: { value: '8' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));

      const pct = ligneDuRecap(frMessages.lease.renewal.field_late_fee_percent);
      expect(pct.textContent).toContain('5');
      expect(pct.textContent).toContain('8');
      expect(pct.className).toContain('bg-warning');
    });
  });

  // P302.02 (TCK-3554) — un champ vidé n'est pas envoyé, et l'API reprend le texte du bail en cours : le
  // récapitulatif montre ce qu'elle enregistrera.
  describe('conditions reprises du bail en cours', () => {
    const MODIFIEE = 'bg-warning';

    function auRecapitulatif(bail: Lease, saisie?: string): void {
      render(withProviders(<LeaseRenewalDialog open onOpenChange={() => {}} parent={bail} />));
      fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
      if (saisie !== undefined) {
        fireEvent.change(document.getElementById('renew-terms') as HTMLTextAreaElement, { target: { value: saisie } });
      }
      fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
    }

    const ligne = (libelle: string) => screen.getByText(libelle).parentElement as HTMLElement;

    async function envoi(): Promise<Record<string, unknown>> {
      fireEvent.click(screen.getByRole('button', { name: /Confirmer/i }));
      await waitFor(() => expect(renouveler).toHaveBeenCalledTimes(1));
      return renouveler.mock.calls[0]![0] as Record<string, unknown>;
    }

    it('bail tel que l’API le rend : champ prérempli, ligne non surlignée, texte non renvoyé', async () => {
      render(withProviders(<LeaseRenewalDialog open onOpenChange={() => {}} parent={parent} />));
      fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
      expect((document.getElementById('renew-terms') as HTMLTextAreaElement).value).toBe('Original terms');
      fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));

      expect(ligne(frMessages.lease.renewal.field_terms).className).not.toContain(MODIFIEE);
      expect(await envoi()).not.toHaveProperty('terms');
    });

    it.each(['', '   '])('champ vidé (« %s ») : le texte du bail en cours, non surligné, `terms` non envoyé', async (vide) => {
      auRecapitulatif(parent, vide);

      const generales = ligne(frMessages.lease.renewal.field_terms);
      expect(generales).toHaveTextContent('Original terms');
      expect(generales).not.toHaveTextContent('—');
      expect(generales.className).not.toContain(MODIFIEE);
      expect(await envoi()).not.toHaveProperty('terms');
    });

    // Un `<textarea>` rend « \n » pour « \r\n » : renvoyé, ce texte inchangé passerait pour un terme signé
    // renégocié, et le renouvellement naîtrait en attente de signature (`changesSignedTerms`).
    it('un texte enregistré avec des retours « \r\n » n’est pas une modification', async () => {
      auRecapitulatif({ ...parent, terms: 'Article 1\r\nArticle 2 ' }, 'Article 1\nArticle 2');

      expect(ligne(frMessages.lease.renewal.field_terms).className).not.toContain(MODIFIEE);
      expect(await envoi()).not.toHaveProperty('terms');
    });

    it('texte changé : surligné, et envoyé', async () => {
      auRecapitulatif(parent, 'Nouvelles clauses');

      const generales = ligne(frMessages.lease.renewal.field_terms);
      expect(generales).toHaveTextContent('Original terms');
      expect(generales).toHaveTextContent('Nouvelles clauses');
      expect(generales.className).toContain(MODIFIEE);
      expect(await envoi()).toMatchObject({ terms: 'Nouvelles clauses' });
    });

    it('conditions particulières : montrées une seule fois, ni barrées ni surlignées', () => {
      auRecapitulatif({ ...parent, special_conditions: 'AUCUN ANIMAL' });

      const particulieres = ligne(frMessages.lease.specialConditions);
      expect(screen.getAllByText('AUCUN ANIMAL')).toHaveLength(1);
      expect(particulieres).toHaveTextContent('AUCUN ANIMAL');
      expect(particulieres.querySelector('.line-through')).toBeNull();
      expect(particulieres.className).not.toContain(MODIFIEE);
    });

    it('sans conditions particulières : pas de ligne', () => {
      auRecapitulatif(parent);
      expect(screen.queryByText(frMessages.lease.specialConditions)).toBeNull();
    });
  });

  // P339.05 (TCK-3957) — la date se corrige au premier écran : le refus y ramène, et nomme les échéances.
  describe('refus : le début chevauche une échéance déjà réglée', () => {
    const refus = (corps: Record<string, unknown>, statut = 409) =>
      new ApiError(statut, { message: 'Des échéances déjà réglées chevauchent ce début.', ...corps });

    async function renouvelerAvec(erreur: ApiError) {
      renouveler.mockRejectedValue(erreur);
      render(withProviders(<LeaseRenewalDialog open onOpenChange={() => {}} parent={parent} />));
      fireEvent.change(document.getElementById('renew-start')!, { target: { value: '2026-02-01' } });
      fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
      fireEvent.change(document.getElementById('renew-rent')!, { target: { value: '450000' } });
      fireEvent.change(document.getElementById('renew-terms')!, { target: { value: 'Conditions neuves' } });
      fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
      fireEvent.click(screen.getByRole('button', { name: /Confirmer/i }));
      return screen.findByRole('alert');
    }

    it('ramène à la date, nomme chaque échéance et garde la saisie', async () => {
      const alerte = await renouvelerAvec(
        refus({
          code: 'lease.renewal_overlaps_paid_schedule',
          payments: [
            { id: 1, reference_number: 'LP-AAA', due_date: '2026-02-05', status: 'paid' },
            { id: 2, reference_number: 'LP-BBB', due_date: '2026-03-05', status: 'partially_paid' },
          ],
        }),
      );

      expect((document.getElementById('renew-start') as HTMLInputElement).value).toBe('2026-02-01');
      expect(alerte).toHaveTextContent('Des échéances déjà réglées chevauchent ce début.');
      const lignes = within(alerte).getAllByRole('listitem').map((li) => li.textContent);
      expect(lignes).toEqual([
        expect.stringMatching(/LP-AAA.*5 févr\. 2026/),
        expect.stringMatching(/LP-BBB.*5 mars 2026/),
      ]);

      fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
      expect((document.getElementById('renew-rent') as HTMLInputElement).value).toBe('450000');
      expect((document.getElementById('renew-terms') as HTMLTextAreaElement).value).toBe('Conditions neuves');
    });

    it.each([['absent', {}], ['vide', { payments: [] }], ['illisible', { payments: 'x' }]])(
      'dit le message seul quand `payments` est %s',
      async (_cas, corps) => {
        const alerte = await renouvelerAvec(refus({ code: 'lease.renewal_overlaps_paid_schedule', ...corps }));

        expect(document.getElementById('renew-start')).toBeInTheDocument();
        expect(alerte).toHaveTextContent('Des échéances déjà réglées chevauchent ce début.');
        expect(within(alerte).queryByRole('listitem')).toBeNull();
      },
    );

    it('laisse un autre refus au récapitulatif', async () => {
      await renouvelerAvec(refus({ code: 'lease.already_renewed', payments: [{ id: 1, reference_number: 'LP-AAA', due_date: '2026-02-05' }] }));

      expect(document.getElementById('renew-start')).toBeNull();
      expect(screen.getByRole('button', { name: /Confirmer/i })).toBeInTheDocument();
      expect(screen.queryByText(/LP-AAA/)).toBeNull();
    });
  });
});
