import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { InvoiceDetailDialog } from '../InvoiceDetailDialog';

/**
 * P283.07 (TCK-3485) — un brouillon garde le taux saisi (ADR-0039 § 7) même si celui de l'agence a changé
 * depuis : la fiche d'où il s'émet dit l'écart, sans bloquer ni changer le taux.
 */
const api = doublerLApi();

const GESTES = { send: true, mark_paid: false, cancel: true, pay: false };
const BROUILLON = {
  id: 12, reference_number: 'FAC-2026-0012', status: 'draft', kind: 'invoice', agency_id: 3, customer_id: 8,
  subtotal: 100000, tax_rate: 0, tax_amount: 0, total_amount: 100000, currency: 'XOF', issue_date: '2026-10-01', due_date: null,
  notes: null, credited_invoice_id: null, credit_notes: [], abilities: GESTES,
};

async function ouvrir(facture: object, tauxDeLAgence: number | null) {
  api.sur('GET', '/api/invoices/12', { data: { ...BROUILLON, ...facture } });
  api.sur('GET', '/api/agencies/3', { data: { id: 3, default_tax_rate: tauxDeLAgence, currency: 'XOF' } });
  rendre(<InvoiceDetailDialog invoiceId={12} onClose={() => {}} />, { compte: { utilisateur: { id: 9, roles: ['agent'], agency_id: 3 } } });
  await screen.findByText('Sous-total');
  await api.auRepos();
}

const phrase = () => screen.queryByText(/^TVA de cette facture/)?.textContent?.replace(/[\s\u202f\u00a0]+/g, ' ') ?? null;

describe('InvoiceDetailDialog — taux de TVA différent de celui de l’agence (P283.07)', () => {
  it('brouillon à 0 %, agence à 18 % : les deux taux se lisent, et « Envoyer » reste offert', async () => {
    await ouvrir({}, 18);
    expect(phrase()).toBe('TVA de cette facture : 0 %. Taux de votre agence : 18 %.');
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeEnabled();
  });

  it('dit les vraies valeurs, décimales comprises', async () => {
    await ouvrir({ tax_rate: 18 }, 7.5);
    expect(phrase()).toBe('TVA de cette facture : 18 %. Taux de votre agence : 7,5 %.');
  });

  it('même taux : rien', async () => {
    await ouvrir({ tax_rate: 18 }, 18);
    expect(phrase()).toBeNull();
  });

  it('sans taux sur la facture ni à l’agence : 0 % des deux côtés, rien', async () => {
    await ouvrir({ tax_rate: null }, null);
    expect(phrase()).toBeNull();
  });

  it('réglages de l’agence en échec : la panne se dit, « Envoyer » reste offert, et la relance dit l’écart', async () => {
    api.sur('GET', '/api/invoices/12', { data: BROUILLON });
    api.sur('GET', '/api/agencies/3', { message: 'panne' }, 500);
    rendre(<InvoiceDetailDialog invoiceId={12} onClose={() => {}} />, { compte: { utilisateur: { id: 9, roles: ['agent'], agency_id: 3 } } });
    const relancer = await screen.findByRole('button', { name: 'Réessayer' });
    expect(phrase()).toBeNull();
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeEnabled();

    api.sur('GET', '/api/agencies/3', { data: { id: 3, default_tax_rate: 18, currency: 'XOF' } });
    await userEvent.setup().click(relancer);
    await api.auRepos();
    expect(phrase()).toBe('TVA de cette facture : 0 %. Taux de votre agence : 18 %.');
  });

  it('qui ne peut pas émettre ne lit ni la phrase ni les réglages de l’agence', async () => {
    await ouvrir({ status: 'sent', abilities: { ...GESTES, send: false } }, 18);
    expect(phrase()).toBeNull();
    expect(api.appels('/api/agencies/3')).toHaveLength(0);
  });
});
