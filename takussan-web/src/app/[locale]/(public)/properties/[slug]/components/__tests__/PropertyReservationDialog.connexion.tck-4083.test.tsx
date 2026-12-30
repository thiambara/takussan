/**
 * TCK-4083 (P383) — la connexion au milieu d'une offre ou d'un dossier : l'offre rouvre sa boîte au retour, et une
 * session fermée à l'envoi offre la connexion et rend la saisie.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import type { PropertyDetail } from '@/types/property';
import { submitBookingRequest, submitPurchaseOffer } from '@/app/actions/property';
import { PropertyReservationDialog } from '../PropertyReservationDialog';

vi.mock('@/components/ui/date-picker', () => ({
  DatePicker: ({ value, onValueChange, placeholder }: { value?: string; onValueChange: (v: string) => void; placeholder?: string }) => (
    <input aria-label={placeholder} value={value ?? ''} onChange={(e) => onValueChange(e.target.value)} />
  ),
}));
let utilisateur: { id: number } | null = { id: 5 };
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: utilisateur, token: null, isLoading: false }) }));
vi.mock('@/hooks/useTriggerMinimalProfileOnce', () => ({ useTriggerMinimalProfileOnce: () => ({ triggerIfNeeded: vi.fn() }) }));
const refus = { ok: false as const, status: 401, message: 'Authentification requise.' };
vi.mock('@/app/actions/property', () => ({ submitPurchaseOffer: vi.fn(async () => refus), submitBookingRequest: vi.fn(async () => refus) }));

const vente = {
  id: 7, slug: 'villa-ngor', title: 'Villa Ngor', price: 50_000_000, currency: 'XOF', contract_type: 'sale',
  owner: { id: 3, name: 'Awa', slug: 'awa', avatar_url: null, is_agent: true, member_since: null },
} as unknown as PropertyDetail;
const location = { ...vente, contract_type: 'rent', rent_period: 'monthly', price: 300_000 } as PropertyDetail;

const ouvrir = (property: PropertyDetail) => render(withIntl(<PropertyReservationDialog property={property} open onOpenChange={() => {}} />));
const formulaire = () => document.querySelector('form') as HTMLFormElement;
const message = () => document.querySelector('textarea') as HTMLTextAreaElement;
const lien = () => decodeURIComponent(screen.getByRole('link', { name: 'Se connecter' }).getAttribute('href') ?? '');

afterEach(() => {
  utilisateur = { id: 5 };
  window.sessionStorage.clear();
  vi.mocked(submitPurchaseOffer).mockClear();
  vi.mocked(submitBookingRequest).mockClear();
});

describe('TCK-4083 — se connecter au milieu du geste', () => {
  it('sans compte, l’offre d’achat ramène à SA boîte, pas à une fiche fermée', () => {
    utilisateur = null;
    ouvrir(vente);
    expect(lien()).toContain('/properties/villa-ngor?action=reserver');
  });

  it('offre refusée faute de session : la connexion est offerte, le montant et le message reviennent', async () => {
    ouvrir(vente);
    fireEvent.change(screen.getByPlaceholderText('50000000'), { target: { value: '45000000' } });
    fireEvent.change(message(), { target: { value: 'Paiement comptant.' } });
    fireEvent.submit(formulaire());
    await screen.findByRole('link', { name: 'Se connecter' });
    expect(lien()).toContain('action=reserver');

    cleanup();
    ouvrir(vente);
    expect((screen.getByPlaceholderText('50000000') as HTMLInputElement).value.replace(/\D/g, '')).toBe('45000000');
    expect(message().value).toBe('Paiement comptant.');
    expect(screen.getByRole('checkbox')).not.toBeChecked();

    // Rendue une fois : la boîte suivante repart à vide.
    cleanup();
    ouvrir(vente);
    expect(message().value).toBe('');
  });

  it('dossier refusé faute de session : le message revient, sur ce bien seulement', async () => {
    ouvrir(location);
    fireEvent.change(message(), { target: { value: 'Je suis enseignante à Dakar.' } });
    fireEvent.submit(formulaire());
    await screen.findByRole('link', { name: 'Se connecter' });

    cleanup();
    ouvrir({ ...location, id: 8 } as PropertyDetail);
    expect(message().value).toBe('');
    cleanup();
    ouvrir(location);
    expect(message().value).toBe('Je suis enseignante à Dakar.');
  });
});
