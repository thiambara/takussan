/**
 * TCK-633 (lot C, vérification adverse) — les contacts sur place d'une annonce EXISTANTE : lus
 * (`GET …/contacts`), corrigés, retirés puis enregistrés. Ils ne se posaient qu'à la création.
 *
 * P330.03 — l'envoi ne porte que les contacts touchés, ajoutés ou retirés.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
const changePropertyContactsAction = vi.fn();
vi.mock('@/app/actions/property-contacts', () => ({
  changePropertyContactsAction: (...a: unknown[]) => changePropertyContactsAction(...a),
}));

const gardien = { id: 1, label: 'Gardien', phone: '+221770000803', has_whatsapp: true };
const voisine = { id: 2, label: 'Voisine', phone: '+221770000804', has_whatsapp: false };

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
    changePropertyContactsAction.mockReset();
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

  it('corrige un contact puis n’enregistre que ce qui a changé', async () => {
    lireContactsDuBien.mockResolvedValue([gardien, voisine]);
    changePropertyContactsAction.mockResolvedValue({ ok: true, data: [] });
    rendu();

    fireEvent.change(await screen.findByDisplayValue('Gardien'), { target: { value: 'Gardien de nuit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les contacts' }));

    await waitFor(() => expect(changePropertyContactsAction).toHaveBeenCalledWith(7, { touches: [{ id: 1, label: 'Gardien de nuit' }], retires: [] }, null));
    expect(await screen.findByText('Contacts sur place enregistrés.')).toBeInTheDocument();
  });

  // TCK-1777 (P95.04) — le cache reçoit la liste que l'API a écrite (libellé rogné, `null` rendu
  // vide), pas le brouillon envoyé : il le gardait jusqu'à la relecture.
  it('après l’enregistrement, l’éditeur montre la liste que l’API a écrite', async () => {
    lireContactsDuBien.mockResolvedValue([gardien]);
    changePropertyContactsAction.mockResolvedValue({
      ok: true,
      data: [{ id: 1, label: 'Concierge', phone: '+221770000803', has_whatsapp: true }],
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
    changePropertyContactsAction.mockResolvedValue({ ok: true, data: [] });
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
    changePropertyContactsAction.mockResolvedValue({ ok: true, data: [] });
    rendu();

    await screen.findByDisplayValue('Gardien');
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le contact 1' }));
    expect(screen.queryByDisplayValue('Gardien')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les contacts' }));

    await waitFor(() => expect(changePropertyContactsAction).toHaveBeenCalledWith(7, { touches: [], retires: [1] }, null));
  });

  it('ajoute un contact à une annonce qui n’en a aucun', async () => {
    lireContactsDuBien.mockResolvedValue([]);
    changePropertyContactsAction.mockResolvedValue({ ok: true, data: [] });
    rendu();

    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter un contact' }));
    fireEvent.change(screen.getByLabelText('Qui ?'), { target: { value: 'Gardien' } });
    fireEvent.change(screen.getByLabelText('Numéro'), { target: { value: '770000803' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les contacts' }));

    await waitFor(() => expect(changePropertyContactsAction).toHaveBeenCalledWith(7, {
      touches: [{ label: 'Gardien', phone: '+221770000803', has_whatsapp: false }], retires: [],
    }, null));
  });

  it('dit le refus du serveur et garde la saisie', async () => {
    lireContactsDuBien.mockResolvedValue([gardien]);
    changePropertyContactsAction.mockResolvedValue({ ok: false, message: 'Ce numéro n’est pas joignable.' });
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

  // P330.03 — la liste se relit pendant la saisie : un collègue l'a changée.
  describe('relue pendant la saisie', () => {
    const NOUVEAU = '+221770000899';
    const LIGNE = /La valeur enregistrée a changé entre-temps/;
    const numero = (i: number) => (document.getElementById(`contact-sur-place-phone-${i}`) as HTMLInputElement).value;
    const enregistrer = () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les contacts' }));

    async function ouvrir(avant: object[]) {
      lireContactsDuBien.mockResolvedValue(avant);
      changePropertyContactsAction.mockResolvedValue({ ok: true, data: [] });
      const client = rendu();
      await screen.findByTestId('contacts-du-bien');
      return async (apres: object[]) => {
        lireContactsDuBien.mockResolvedValue(apres);
        await act(async () => {
          await client.refetchQueries();
          // React Query prévient ses lecteurs au tour suivant.
          await new Promise((fini) => setTimeout(fini, 0));
        });
      };
    }

    it('sans saisie, la liste suit et rien n’est à enregistrer', async () => {
      const relire = await ouvrir([gardien]);
      await relire([{ ...gardien, phone: NOUVEAU }, voisine]);

      expect(numero(0)).toBe('770000899');
      expect(screen.getByDisplayValue('Voisine')).toBeInTheDocument();
      expect(screen.queryByText(LIGNE)).toBeNull();
      expect(screen.getByRole('button', { name: 'Enregistrer les contacts' })).toBeDisabled();
    });

    it('un contact touché dont le numéro a changé le dit, et l’ancien numéro ne part pas', async () => {
      const relire = await ouvrir([gardien]);
      fireEvent.change(screen.getByDisplayValue('Gardien'), { target: { value: 'Concierge' } });
      await relire([{ ...gardien, phone: NOUVEAU }, voisine]);

      expect(screen.getByText(LIGNE)).toHaveTextContent(NOUVEAU);
      expect(screen.getByDisplayValue('Concierge')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Voisine')).toBeInTheDocument();
      enregistrer();
      await waitFor(() => expect(changePropertyContactsAction).toHaveBeenCalledWith(7, { touches: [{ id: 1, label: 'Concierge' }], retires: [] }, null));
    });

    it('« Reprendre cette valeur » pose le nouveau numéro et garde le libellé tapé', async () => {
      const relire = await ouvrir([gardien]);
      fireEvent.change(screen.getByDisplayValue('Gardien'), { target: { value: 'Concierge' } });
      await relire([{ ...gardien, phone: NOUVEAU }]);
      fireEvent.click(screen.getByRole('button', { name: 'Reprendre cette valeur' }));

      expect(numero(0)).toBe('770000899');
      expect(document.getElementById('contact-sur-place-phone-0')).toHaveFocus();
      expect(screen.getByDisplayValue('Concierge')).toBeInTheDocument();
      expect(screen.queryByText(LIGNE)).toBeNull();
    });

    it('un numéro tapé des deux côtés : la saisie reste, le dit, et part', async () => {
      const relire = await ouvrir([gardien]);
      fireEvent.change(screen.getByLabelText('Numéro'), { target: { value: '770000855' } });
      await relire([{ ...gardien, phone: NOUVEAU }]);

      expect(numero(0)).toBe('770000855');
      expect(screen.getByText(LIGNE)).toHaveTextContent(NOUVEAU);
      enregistrer();
      await waitFor(() => expect(changePropertyContactsAction).toHaveBeenCalledWith(7, { touches: [{ id: 1, phone: '+221770000855' }], retires: [] }, null));
    });

    it('un contact retiré ailleurs quitte l’écran, sauf si son numéro vient d’être tapé', async () => {
      const relire = await ouvrir([gardien, voisine]);
      fireEvent.change(screen.getByDisplayValue('Voisine'), { target: { value: 'Voisine du 2e' } });
      fireEvent.change(document.getElementById('contact-sur-place-phone-0')!, { target: { value: '770000855' } });
      await relire([]);

      expect(screen.queryByDisplayValue('Voisine du 2e')).toBeNull();
      expect(screen.getByText(LIGNE)).toHaveTextContent('vide');
      enregistrer();
      await waitFor(() => expect(changePropertyContactsAction).toHaveBeenCalledWith(7, { touches: [{ ...gardien, phone: '+221770000855' }], retires: [] }, null));
    });

    it('un contact neuf garde sa saisie quand un autre paraît avant lui', async () => {
      const relire = await ouvrir([]);
      fireEvent.click(screen.getByRole('button', { name: 'Ajouter un contact' }));
      const champ = screen.getByLabelText('Qui ?');
      champ.focus();
      fireEvent.change(champ, { target: { value: 'Voisin' } });
      await relire([gardien]);

      expect(screen.getByDisplayValue('Gardien')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Voisin')).toHaveFocus();
    });

    it('une retouche défaite ne retient plus rien : la suivante part de la valeur du jour', async () => {
      const relire = await ouvrir([gardien]);
      fireEvent.change(screen.getByDisplayValue('Gardien'), { target: { value: 'G' } });
      fireEvent.change(screen.getByDisplayValue('G'), { target: { value: 'Gardien' } });
      await relire([{ ...gardien, phone: NOUVEAU }]);
      expect(numero(0)).toBe('770000899');
      fireEvent.change(screen.getByDisplayValue('Gardien'), { target: { value: 'Concierge' } });
      expect(screen.queryByText(LIGNE)).toBeNull();
      enregistrer();
      await waitFor(() => expect(changePropertyContactsAction).toHaveBeenCalledWith(7, { touches: [{ id: 1, label: 'Concierge' }], retires: [] }, null));
    });

    it('un refus relit la liste : le contact ajouté par un autre se voit', async () => {
      await ouvrir([gardien]);
      changePropertyContactsAction.mockResolvedValue({ ok: false, message: 'Trois au plus.' });
      lireContactsDuBien.mockResolvedValue([gardien, voisine]);
      fireEvent.change(screen.getByDisplayValue('Gardien'), { target: { value: 'Concierge' } });
      enregistrer();

      expect(await screen.findByDisplayValue('Voisine')).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent('Trois au plus.');
      expect(screen.getByDisplayValue('Concierge')).toBeInTheDocument();
    });
  });
});

describe('TCK-4078 (P378.07) — pendant l’envoi', () => {
  it('les contacts ne se modifient plus : le brouillon se vide avec la réponse', async () => {
    let repondre = () => {};
    lireContactsDuBien.mockReset().mockResolvedValue([gardien]);
    changePropertyContactsAction.mockReset().mockImplementation(() => new Promise((r) => (repondre = () => r({ ok: true, data: [{ ...gardien, label: 'Concierge' }] }))));
    rendu();
    fireEvent.change(await screen.findByDisplayValue('Gardien'), { target: { value: 'Concierge' } });
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les contacts' })));
    expect(screen.getByDisplayValue('Concierge')).toBeDisabled();
    await act(async () => repondre());
    await waitFor(() => expect(screen.getByDisplayValue('Concierge')).toBeEnabled());
  });
});
