/**
 * TCK-633 (lot C, vérification adverse) — les contacts sur place d'une annonce EXISTANTE : lus
 * (`GET …/contacts`), corrigés, retirés puis enregistrés d'un bloc (`PUT …/contacts`). Ils ne se
 * posaient qu'à la création.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { PROPERTY_COLLABORATORS_QUERY_KEY } from '@/lib/queries/property-collaborators';
import { withIntl } from '@/test/intl';
import { ContactsSurPlaceDuBien } from '../ContactsSurPlaceDuBien';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1 }, token: 'jeton', isLoading: false }),
}));
const lireContactsDuBien = vi.fn();
vi.mock('../contacts-du-bien', async (original) => ({
  ...(await original<typeof import('../contacts-du-bien')>()),
  lireContactsDuBien: (...a: unknown[]) => lireContactsDuBien(...a),
}));
const replacePropertyContactsAction = vi.fn();
vi.mock('@/app/actions/property-contacts', () => ({
  replacePropertyContactsAction: (...a: unknown[]) => replacePropertyContactsAction(...a),
}));

const gardien = { label: 'Gardien', phone: '+221770000803', has_whatsapp: true };
const voisine = { label: 'Voisine', phone: '+221770000804', has_whatsapp: false };

function rendu() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(withIntl(
    <QueryClientProvider client={client}>
      <ContactsSurPlaceDuBien propertyId={7} />
    </QueryClientProvider>,
  ));
  return client;
}

describe('<ContactsSurPlaceDuBien> — TCK-633', () => {
  beforeEach(() => {
    lireContactsDuBien.mockReset();
    replacePropertyContactsAction.mockReset();
  });

  it('lit les contacts déjà posés sur l’annonce', async () => {
    lireContactsDuBien.mockResolvedValue([gardien, voisine]);
    rendu();

    expect(await screen.findByDisplayValue('Gardien')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Voisine')).toBeInTheDocument();
    expect(lireContactsDuBien).toHaveBeenCalledWith('jeton', 7);
    // Rien n'a changé : rien à enregistrer.
    expect(screen.getByRole('button', { name: 'Enregistrer les contacts' })).toBeDisabled();
  });

  it('corrige un contact puis enregistre la liste entière', async () => {
    lireContactsDuBien.mockResolvedValue([gardien, voisine]);
    replacePropertyContactsAction.mockResolvedValue({ ok: true, data: [] });
    rendu();

    fireEvent.change(await screen.findByDisplayValue('Gardien'), { target: { value: 'Gardien de nuit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les contacts' }));

    await waitFor(() => expect(replacePropertyContactsAction).toHaveBeenCalledWith(7, [
      { ...gardien, label: 'Gardien de nuit' },
      voisine,
    ], null));
    expect(await screen.findByText('Contacts sur place enregistrés.')).toBeInTheDocument();
  });

  // TCK-1777 (P95.04) — le cache reçoit la liste que l'API a écrite (libellé rogné, `null` rendu
  // vide), pas le brouillon envoyé : il le gardait jusqu'à la relecture.
  it('après l’enregistrement, l’éditeur montre la liste que l’API a écrite', async () => {
    lireContactsDuBien.mockResolvedValue([gardien]);
    replacePropertyContactsAction.mockResolvedValue({
      ok: true,
      data: [{ label: 'Concierge', phone: '+221770000803', has_whatsapp: true }],
    });
    rendu();

    fireEvent.change(await screen.findByDisplayValue('Gardien'), { target: { value: 'Concierge du soir' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les contacts' }));

    expect(await screen.findByText('Contacts sur place enregistrés.')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Concierge')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Concierge du soir')).not.toBeInTheDocument();
  });

  // TCK-3308 (P278.07) — le panneau « Agent principal », sur la même fiche, dit si l'annonce sert un numéro,
  // contacts sur place compris : enregistrés, ils périment sa lecture.
  it('après l’enregistrement, « Agent principal » se relit', async () => {
    lireContactsDuBien.mockResolvedValue([gardien]);
    replacePropertyContactsAction.mockResolvedValue({ ok: true, data: [] });
    const client = rendu();
    const cle = PROPERTY_COLLABORATORS_QUERY_KEY.list(7);
    client.setQueryData(cle, {});

    await screen.findByDisplayValue('Gardien');
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le contact 1' }));
    expect(client.getQueryState(cle)?.isInvalidated).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les contacts' }));

    await waitFor(() => expect(client.getQueryState(cle)?.isInvalidated).toBe(true));
  });

  it('retire un contact, et le retrait s’enregistre', async () => {
    lireContactsDuBien.mockResolvedValue([gardien, voisine]);
    replacePropertyContactsAction.mockResolvedValue({ ok: true, data: [] });
    rendu();

    await screen.findByDisplayValue('Gardien');
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le contact 1' }));
    expect(screen.queryByDisplayValue('Gardien')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les contacts' }));

    await waitFor(() => expect(replacePropertyContactsAction).toHaveBeenCalledWith(7, [voisine], null));
  });

  it('ajoute un contact à une annonce qui n’en a aucun', async () => {
    lireContactsDuBien.mockResolvedValue([]);
    replacePropertyContactsAction.mockResolvedValue({ ok: true, data: [] });
    rendu();

    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter un contact' }));
    fireEvent.change(screen.getByLabelText('Qui ?'), { target: { value: 'Gardien' } });
    fireEvent.change(screen.getByLabelText('Numéro'), { target: { value: '770000803' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les contacts' }));

    await waitFor(() => expect(replacePropertyContactsAction).toHaveBeenCalledWith(7, [
      { label: 'Gardien', phone: '+221770000803', has_whatsapp: false },
    ], null));
  });

  it('dit le refus du serveur et garde la saisie', async () => {
    lireContactsDuBien.mockResolvedValue([gardien]);
    replacePropertyContactsAction.mockResolvedValue({ ok: false, message: 'Ce numéro n’est pas joignable.' });
    rendu();

    fireEvent.change(await screen.findByDisplayValue('Gardien'), { target: { value: 'Concierge' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les contacts' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ce numéro n’est pas joignable.');
    expect(screen.getByDisplayValue('Concierge')).toBeInTheDocument();
  });

  // Correction du lot C, tour 2 — une lecture en échec (500, coupure) faisait disparaître le
  // panneau sans un mot : l'annonceur ignorait que ses contacts existaient, sans reprise possible.
  it('une lecture en échec se dit, et « Réessayer » relit', async () => {
    lireContactsDuBien
      .mockRejectedValueOnce(new ApiError(500, { message: 'Server Error' }))
      .mockResolvedValueOnce([gardien]);
    rendu();

    expect(await screen.findByRole('alert')).toHaveTextContent('Les contacts sur place n’ont pas pu être chargés.');
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByDisplayValue('Gardien')).toBeInTheDocument();
    expect(lireContactsDuBien).toHaveBeenCalledTimes(2);
  });

  it('un refus de lecture (403, 404) reste silencieux : la page l’aurait refusé', async () => {
    lireContactsDuBien.mockRejectedValue(new ApiError(403, { message: 'Forbidden' }));
    rendu();

    await waitFor(() => expect(lireContactsDuBien).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByTestId('contacts-du-bien-chargement')).not.toBeInTheDocument());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByTestId('contacts-du-bien')).not.toBeInTheDocument();
  });
});
