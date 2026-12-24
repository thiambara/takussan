/**
 * TCK-3553 (P289.02, ADR-0098) — « Remettre en brouillon » : offert par `abilities.return_to_draft` seul, confirmé en
 * disant que la signature posée est effacée, envoyé une fois, et un refus de l'API se dit dans le dialogue.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { Inventory } from '@/types/inventory';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

import { InventoryDetail } from '../InventoryDetail';

const api = doublerLApi();
const CHEMIN = '/api/inventories/7/return-to-draft';

function etat(partiel: Partial<Inventory> = {}): Inventory {
  return {
    id: 7,
    lease_id: 3,
    property_id: 2,
    type: 'move_in',
    conducted_by: 1,
    tenant_id: 4,
    conducted_at: '2026-10-01T09:00:00Z',
    status: 'pending_signature',
    general_condition: 'good',
    rooms: [],
    notes: null,
    tenant_signed: true,
    tenant_signed_at: '2026-10-01T10:00:00Z',
    owner_signed: false,
    owner_signed_at: null,
    created_at: '2026-10-01T09:00:00Z',
    room_photos: [],
    can_sign_as: [],
    sign_on_behalf_of: null,
    abilities: { update: true, edit: false, submit: false, return_to_draft: true, dispute: false },
    ...partiel,
  };
}

const ouvrirLeDialogue = async () => {
  await userEvent.click(await screen.findByRole('button', { name: 'Remettre en brouillon' }));
  return screen.findByRole('dialog');
};

describe('TCK-3553 — remettre un état des lieux en brouillon', () => {
  it('se confirme en disant que la signature est effacée, puis part une fois et rouvre le brouillon', async () => {
    let courant = etat();
    api.sur('GET', '/api/inventories/7', () => ({ data: courant }));
    api.sur('POST', CHEMIN, () => {
      courant = etat({ status: 'draft', tenant_signed: false, tenant_signed_at: null, abilities: { update: true, edit: true, submit: true, return_to_draft: false } });
      return { data: courant };
    });
    rendre(<InventoryDetail id={7} />);

    const dialogue = await ouvrirLeDialogue();
    expect(dialogue).toHaveTextContent('La signature déjà posée sera effacée');
    await api.auRepos();
    expect(api.appels(CHEMIN)).toHaveLength(0);

    await userEvent.click(within(dialogue).getByRole('button', { name: 'Remettre en brouillon' }));

    expect(await screen.findByRole('button', { name: 'Soumettre pour signature' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Remettre en brouillon' })).not.toBeInTheDocument());
    expect(api.appels(CHEMIN)).toHaveLength(1);
  });

  it('sans signature posée, la confirmation n’en annonce aucune', async () => {
    api.sur('GET', '/api/inventories/7', { data: etat({ tenant_signed: false, tenant_signed_at: null }) });
    rendre(<InventoryDetail id={7} />);

    expect(await ouvrirLeDialogue()).not.toHaveTextContent('signature déjà posée');
  });

  it('un refus de l’API se dit dans le dialogue', async () => {
    const message = 'Cet état des lieux ne peut plus revenir en brouillon.';
    api.sur('GET', '/api/inventories/7', { data: etat() });
    api.refuser('POST', CHEMIN, 409, { code: 'inventory.cannot_return_to_draft', message });
    rendre(<InventoryDetail id={7} />);

    const dialogue = await ouvrirLeDialogue();
    await userEvent.click(within(dialogue).getByRole('button', { name: 'Remettre en brouillon' }));

    expect(await within(dialogue).findByRole('alert')).toHaveTextContent(message);
  });

  it('sans `return_to_draft`, le geste n’est pas offert (une partie, un état des lieux signé)', async () => {
    api.sur('GET', '/api/inventories/7', { data: etat({ abilities: { update: true, dispute: true } }) });
    rendre(<InventoryDetail id={7} />);

    expect(await screen.findByRole('button', { name: 'Contester' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remettre en brouillon' })).not.toBeInTheDocument();
  });
});
