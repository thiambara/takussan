/**
 * TCK-504 — le panneau « Agent principal » de la fiche pro : voir qui répond et pourquoi, désigner
 * un autre agent en un geste, comprendre ce que ça change, et lire le refus du serveur.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import type { PropertyCollaboratorsPayload } from '@/lib/queries/property-collaborators';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { PropertyCollaboratorsPanel } from '../PropertyCollaboratorsPanel';

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: nav.refresh }) }));
beforeEach(() => nav.refresh.mockReset());

const api = doublerLApi();
const LISTE = '/api/properties/7/collaborators';
const DESIGNER_MOUSSA = `${LISTE}/2/primary`;
const SANS_NUMERO = "Aucun numéro ne s'affiche sur l'annonce : le numéro de ce contact n'est pas vérifié.";

const ligne = (id: number, prenom: string, role: string, isPrimary = false) => ({
  id,
  user_id: 100 + id,
  role,
  is_primary: isPrimary,
  commission_share: null,
  user: { id: 100 + id, first_name: prenom, last_name: 'Diop', username: null },
});

const parOrdre: PropertyCollaboratorsPayload = {
  data: [ligne(1, 'Awa', 'agent'), ligne(2, 'Moussa', 'agent'), ligne(3, 'Fatou', 'viewer')] as never,
  primary_contact: { user_id: 101, collaborator_id: 1, designated_collaborator_id: null, source: 'invitation_order', has_phone: true },
  can_designate: true,
};

const moussaDesigne: PropertyCollaboratorsPayload = {
  data: [ligne(1, 'Awa', 'agent'), ligne(2, 'Moussa', 'agent', true), ligne(3, 'Fatou', 'viewer')] as never,
  primary_contact: { user_id: 102, collaborator_id: 2, designated_collaborator_id: 2, source: 'designated', has_phone: true },
  can_designate: true,
};

const rendu = (locale: 'fr' | 'en' = 'fr') => rendre(<PropertyCollaboratorsPanel propertyId={7} />, { locale });

describe('PropertyCollaboratorsPanel', () => {
  it('dit ce que le choix change, et qui répond sans choix — sans alerte', async () => {
    api.sur('GET', LISTE, parOrdre);
    rendu();

    expect(await screen.findByTestId('primary-contact-source')).toHaveTextContent(
      "Aucun choix n'est posé : l'agent associé au bien le premier répond.",
    );
    expect(screen.getByText(/la fiche publique du bien nomme, qui reçoit les messages/)).toBeInTheDocument();
    expect(within(screen.getByTestId('collaborator-1')).getByText('Répond par défaut')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('seul un agent non désigné porte le geste ; un lecteur, jamais', async () => {
    api.sur('GET', LISTE, moussaDesigne);
    rendu();

    const moussa = await screen.findByTestId('collaborator-2');
    expect(within(moussa).getByText('Agent principal')).toBeInTheDocument();
    expect(within(moussa).queryByRole('button')).toBeNull();
    expect(within(screen.getByTestId('collaborator-1')).getByRole('button', { name: 'Désigner Awa Diop comme agent principal' })).toBeInTheDocument();
    expect(within(screen.getByTestId('collaborator-3')).queryByRole('button')).toBeNull();
    // TCK-1476 (P86.02, D-66) — l'API n'ouvre aucune lecture au `viewer` : son libellé ne la promet pas.
    expect(within(screen.getByTestId('collaborator-3')).getByText('Lecteur (sans accès)')).toBeInTheDocument();
    expect(screen.queryByText('Lecture seule')).toBeNull();
    expect(screen.getByTestId('primary-contact-source')).toHaveTextContent("Choisi par l'agence.");
  });

  it('désigner appelle l’API pour CETTE ligne et affiche la réponse du serveur', async () => {
    // La relecture qui suit la désignation rend l'état du serveur, désormais désigné.
    let designe = false;
    api.sur('GET', LISTE, () => (designe ? moussaDesigne : parOrdre));
    api.sur('PUT', DESIGNER_MOUSSA, () => {
      designe = true;
      return moussaDesigne;
    });
    rendu();

    await userEvent.click(await screen.findByRole('button', { name: 'Désigner Moussa Diop comme agent principal' }));

    await waitFor(() =>
      expect(within(screen.getByTestId('collaborator-2')).getByText('Agent principal')).toBeInTheDocument(),
    );
    expect(api.appels(DESIGNER_MOUSSA)).toHaveLength(1);
    expect(screen.getByTestId('primary-contact-source')).toHaveTextContent("Choisi par l'agence.");
    // TCK-3512 (P298.01) — l'en-tête et la carte du responsable viennent de la page serveur : elle se relit.
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
  });

  it('affiche le refus du serveur tel quel', async () => {
    api.sur('GET', LISTE, parOrdre);
    api.refuser('PUT', DESIGNER_MOUSSA, 422, {
      code: 'property.primary_not_eligible',
      message: "Seul un agent actif de l'agence du bien peut en être l'agent principal.",
    });
    rendu();

    await userEvent.click(await screen.findByRole('button', { name: 'Désigner Moussa Diop comme agent principal' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("Seul un agent actif de l'agence du bien peut en être l'agent principal.");
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it('sans collaborateur, le propriétaire répond, sobrement', async () => {
    api.sur('GET', LISTE, { data: [], primary_contact: { user_id: 9, collaborator_id: null, designated_collaborator_id: null, source: 'owner', has_phone: true }, can_designate: true });
    rendu();

    expect(await screen.findByText("Aucun collaborateur n'est associé à ce bien.")).toBeInTheDocument();
    expect(screen.getByTestId('primary-contact-source')).toHaveTextContent('le propriétaire répond');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('sans le droit de désigner, aucun bouton — mais qui répond reste dit', async () => {
    // Vérification adverse m2 : un agent lit la liste sans tenir `update` du bien.
    api.sur('GET', LISTE, { ...parOrdre, can_designate: false });
    rendu();

    expect(await screen.findByTestId('primary-contact-source')).toHaveTextContent("Aucun choix n'est posé");
    expect(within(screen.getByTestId('collaborator-1')).getByText('Répond par défaut')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('une marque sur un agent inactif est dite indisponible, et le repli porte le badge de qui répond', async () => {
    // Vérification adverse m3 : la forme exacte que l'API rend après la suspension du désigné.
    api.sur('GET', LISTE, {
      data: [ligne(1, 'Awa', 'agent'), ligne(2, 'Moussa', 'agent', true)],
      primary_contact: { user_id: 101, collaborator_id: 1, designated_collaborator_id: 2, source: 'designated_unavailable', has_phone: true },
      can_designate: true,
    });
    rendu();

    expect(await screen.findByTestId('primary-contact-source')).toHaveTextContent(
      "L'agent choisi par l'agence n'est plus actif : l'agent associé au bien le premier répond à sa place",
    );
    expect(screen.getByTestId('primary-contact-source')).not.toHaveTextContent("Aucun choix n'est posé");
    const moussa = screen.getByTestId('collaborator-2');
    expect(within(moussa).getByText('Choisi, indisponible')).toBeInTheDocument();
    expect(within(moussa).queryByText('Agent principal')).toBeNull();
    expect(within(screen.getByTestId('collaborator-1')).getByText('Répond par défaut')).toBeInTheDocument();
  });

  it('marque indisponible et aucun autre agent : le propriétaire répond à sa place', async () => {
    api.sur('GET', LISTE, {
      data: [ligne(2, 'Moussa', 'agent', true)],
      primary_contact: { user_id: 9, collaborator_id: null, designated_collaborator_id: 2, source: 'designated_unavailable', has_phone: true },
      can_designate: true,
    });
    rendu();

    expect(await screen.findByTestId('primary-contact-source')).toHaveTextContent('le propriétaire répond à sa place');
    expect(within(screen.getByTestId('collaborator-2')).getByText('Choisi, indisponible')).toBeInTheDocument();
  });

  // TCK-3308 (P278.07) — la désignation reste permise, et l'annonce en ligne : l'agence apprend ici que
  // personne ne peut appeler.
  it.each([
    ['fr', SANS_NUMERO],
    ['en', "No number is shown on the listing: this contact's number is not verified."],
  ] as const)('aucun numéro servi : le panneau le signale (%s), et le geste reste offert', async (locale, phrase) => {
    api.sur('GET', LISTE, { ...moussaDesigne, primary_contact: { ...moussaDesigne.primary_contact, has_phone: false } });
    rendu(locale);

    expect(await screen.findByText(phrase)).toBeInTheDocument();
    expect(within(screen.getByTestId('collaborator-1')).getByRole('button')).toBeEnabled();
  });

  it('un numéro servi : rien à signaler', async () => {
    api.sur('GET', LISTE, moussaDesigne);
    rendu();

    await screen.findByTestId('primary-contact-source');
    expect(screen.queryByText(SANS_NUMERO)).toBeNull();
  });

  it('désigner un agent sans numéro servi le signale aussitôt', async () => {
    const sansNumero = { ...moussaDesigne, primary_contact: { ...moussaDesigne.primary_contact, has_phone: false } };
    api.sur('GET', LISTE, parOrdre);
    api.sur('PUT', DESIGNER_MOUSSA, sansNumero);
    rendu();

    const geste = await screen.findByRole('button', { name: 'Désigner Moussa Diop comme agent principal' });
    expect(screen.queryByText(SANS_NUMERO)).toBeNull();
    api.sur('GET', LISTE, sansNumero);
    await userEvent.click(geste);

    expect(await screen.findByText(SANS_NUMERO)).toBeInTheDocument();
  });

  it('TCK-2639 — une panne de lecture le dit, et se réessaie', async () => {
    let enPanne = true;
    api.sur('GET', LISTE, () => {
      if (enPanne) throw new ApiError(500, { message: 'Boom' });
      return { data: [], primary_contact: null, can_designate: false };
    });
    rendu();
    // Le squelette porte le même `data-testid` : on attend le message, pas le bloc.
    await screen.findByText('Les intervenants du bien n’ont pas pu être lus.');
    const bloc = screen.getByTestId('property-collaborators');
    enPanne = false;
    await userEvent.click(within(bloc).getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText("Aucun collaborateur n'est associé à ce bien.")).toBeInTheDocument();
    expect(api.appels(LISTE)).toHaveLength(2);
  });

  it('se tait sur un refus de lecture', async () => {
    api.refuser('GET', LISTE, 403, { message: 'Forbidden' });
    rendu();
    await waitFor(() => expect(screen.queryByTestId('property-collaborators')).toBeNull());
    expect(api.appels(LISTE)).toHaveLength(1);
  });

  it('TCK-4071 — la part de commission d’un agent se fixe ici, virgule comprise', async () => {
    api.sur('GET', LISTE, parOrdre);
    api.sur('PUT', `${LISTE}/2`, { data: {} });
    rendu();

    const champ = await screen.findByRole('textbox', { name: 'Part de commission de Moussa Diop (%)' });
    expect(within(screen.getByTestId('collaborator-3')).queryByRole('textbox')).toBeNull();
    await userEvent.type(champ, '12,5');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer la part' }));

    await waitFor(() => expect(api.appels(`${LISTE}/2`)).toHaveLength(1));
    expect(api.appels(`${LISTE}/2`)[0]).toMatchObject({ corps: { commission_share: 12.5 } });
  });

  it('TCK-4071 — le plafond refusé se lit sous le champ ; une part impossible ne part pas', async () => {
    api.sur('GET', LISTE, parOrdre);
    api.refuser('PUT', `${LISTE}/2`, 422, { message: 'Invalide', errors: { commission_share: ['La somme des parts dépasse 100 %.'] } });
    rendu();

    const champ = await screen.findByRole('textbox', { name: 'Part de commission de Moussa Diop (%)' });
    await userEvent.type(champ, '120');
    expect(screen.getByRole('button', { name: 'Enregistrer la part' })).toBeDisabled();
    await userEvent.clear(champ);
    await userEvent.type(champ, '90');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer la part' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('La somme des parts dépasse 100 %.');
  });

  it('TCK-4071 — sans la clé (le bailleur), aucun champ de part', async () => {
    const sansPart = parOrdre.data.map((l) => ({ ...l, commission_share: undefined }));
    api.sur('GET', LISTE, { ...parOrdre, data: sansPart });
    rendu();
    await screen.findByTestId('collaborator-1');
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
