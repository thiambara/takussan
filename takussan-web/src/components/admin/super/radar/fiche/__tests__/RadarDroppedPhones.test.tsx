import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { cheminFiche, ecritures, fiche, rendreFiche } from './support';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/radar/1',
}));

Element.prototype.scrollIntoView = vi.fn();

const RETENU = '+221771234567';
const ECARTE = '+221761112233';
const ANNONCEUR = (phone: string) => ({ id: 5, phone, display_name: null, nature: 'unknown' as const, do_not_contact_at: null });

const api = doublerLApi();
const FICHE = cheminFiche(42);
const RATTACHER = cheminFiche(42, '/advertiser');
// Les gestes par défaut, au niveau du module : une déclaration d'un test les recouvre.
api.sur('PATCH', FICHE, { data: fiche() });

beforeEach(() => {
  navigationDeTest.reinitialiser();
});

describe('les numéros de la fiche (TCK-2387, AC6)', () => {
  it('`phones` et `phones_dropped` vivent dans deux blocs distincts, le second avec son avertissement', async () => {
    await rendreFiche(api, fiche());

    const retenus = screen.getByRole('group', { name: 'Numéros retenus' });
    const ecartes = screen.getByRole('group', { name: 'Lus par l’IA, absents de la source' });
    expect(retenus).not.toContainElement(ecartes);
    expect(within(retenus).getByText(RETENU)).toBeInTheDocument();
    expect(within(retenus).queryByText(ECARTE)).toBeNull();
    expect(within(ecartes).getByText(ECARTE)).toBeInTheDocument();
    expect(within(ecartes).queryByText(RETENU)).toBeNull();
    expect(within(ecartes).getByText(/ne figurent pas dans le texte source/)).toBeInTheDocument();
    // Le bloc des retenus ne porte pas l'avertissement.
    expect(within(retenus).queryByText(/ne figurent pas dans le texte source/)).toBeNull();
  });

  it('l\'annonceur rattaché est un lien vers sa fiche (TCK-2388)', async () => {
    await rendreFiche(api, fiche({ advertiser: ANNONCEUR(RETENU), radar_advertiser_id: 5 }));
    expect(screen.getByRole('link', { name: 'Ouvrir la fiche de l’annonceur' })).toHaveAttribute('href', '/super-admin/radar/advertisers/5');
  });

  it('une fiche sans annonceur n\'a pas de lien vers une fiche annonceur', async () => {
    await rendreFiche(api, fiche());
    expect(screen.queryByRole('link', { name: 'Ouvrir la fiche de l’annonceur' })).toBeNull();
  });

  it('sans numéro écarté, le bloc d\'avertissement n\'existe pas', async () => {
    const detail = fiche();
    await rendreFiche(api, { ...detail, extracted: { ...detail.extracted!, phones_dropped: [] } });

    expect(screen.queryByTestId('radar-phones-dropped')).toBeNull();
    expect(screen.getByTestId('radar-phones-kept')).toBeInTheDocument();
  });

  it('« En faire l\'annonceur » demande confirmation, puis envoie `PUT advertiser {phone}`', async () => {
    api.sur('PUT', RATTACHER, { data: fiche({ advertiser: ANNONCEUR(ECARTE), radar_advertiser_id: 5 }) });
    const { user } = await rendreFiche(api, fiche());

    await user.click(screen.getByRole('button', { name: `En faire l’annonceur : ${ECARTE}` }));
    const dialogue = await screen.findByRole('dialog');
    expect(dialogue).toHaveTextContent(`${ECARTE} ne figure pas dans la source`);
    await api.auRepos();
    expect(api.appels(RATTACHER)).toEqual([]);

    await user.click(within(dialogue).getByRole('button', { name: 'Rattacher' }));

    await waitFor(() => expect(api.appels(RATTACHER)).toHaveLength(1));
    expect(api.appels(RATTACHER)[0]!.corps).toEqual({ phone: ECARTE });
    expect(ecritures(api)).toEqual([`PUT ${RATTACHER}`]);
    expect(await screen.findByText('Annonceur rattaché.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('un numéro retenu se confirme avec son propre texte', async () => {
    const { user } = await rendreFiche(api, fiche());
    await user.click(screen.getByRole('button', { name: `En faire l’annonceur : ${RETENU}` }));

    expect(await screen.findByRole('dialog')).toHaveTextContent(`L’annonce sera rattachée à ${RETENU}.`);
  });

  it('annuler n\'envoie rien', async () => {
    const { user } = await rendreFiche(api, fiche());
    await user.click(screen.getByRole('button', { name: `En faire l’annonceur : ${ECARTE}` }));
    const dialogue = await screen.findByRole('dialog');
    await user.click(within(dialogue).getByRole('button', { name: 'Annuler' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await api.auRepos();
    expect(ecritures(api)).toEqual([]);
  });

  it('les corrections en attente partent avant le rattachement', async () => {
    api.sur('PUT', RATTACHER, { data: fiche({ advertiser: ANNONCEUR(RETENU) }) });
    const { user } = await rendreFiche(api, fiche());
    await user.type(screen.getByLabelText('Prix (XOF)'), '0');
    await user.click(screen.getByRole('button', { name: `En faire l’annonceur : ${RETENU}` }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Rattacher' }));

    await waitFor(() => expect(api.appels(RATTACHER)).toHaveLength(1));
    // Le PATCH part, et AVANT le rattachement : l'ordre du journal est celui du fil.
    expect(ecritures(api)).toEqual([`PATCH ${FICHE}`, `PUT ${RATTACHER}`]);
    expect(api.appels(FICHE).find((a) => a.methode === 'PATCH')!.corps).toEqual({ price: 3500000 });
  });

  it('un STOP déjà dit pour ce numéro ferme la fiche : le message le dit et les gestes se désactivent', async () => {
    const { user, serveur } = await rendreFiche(api, fiche());
    // Le serveur d'essai suit le geste : la relecture qui suit l'invalidation rend l'état fermé.
    api.sur('PUT', RATTACHER, () => {
      serveur.courant = fiche({ stage: 'do_not_contact', advertiser: ANNONCEUR(ECARTE) });
      return { data: serveur.courant };
    });
    expect(screen.queryByTestId('radar-do-not-contact')).toBeNull();
    expect(screen.getByRole('button', { name: /^Écarter/ })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: `En faire l’annonceur : ${ECARTE}` }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Rattacher' }));

    expect(await screen.findByTestId('radar-do-not-contact')).toHaveTextContent('a demandé l’arrêt des contacts');
    expect(screen.queryByText('Annonceur rattaché.')).toBeNull();
    expect(screen.getByRole('button', { name: /^Valider/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Doublon/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Écarter/ })).toBeDisabled();
  });

  it('un numéro inconnu (422) s\'affiche par son libellé dans la confirmation', async () => {
    api.refuser('PUT', RATTACHER, 422, { code: 'radar.advertiser.phone_unknown', message: 'prose' });
    const { user } = await rendreFiche(api, fiche());
    await user.click(screen.getByRole('button', { name: `En faire l’annonceur : ${RETENU}` }));
    const dialogue = await screen.findByRole('dialog');
    await user.click(within(dialogue).getByRole('button', { name: 'Rattacher' }));

    expect(await within(dialogue).findByText('Aucun annonceur ne porte ce numéro.')).toBeInTheDocument();
  });

  it('hors étape de relecture, « En faire l\'annonceur » est inerte', async () => {
    await rendreFiche(api, fiche({ stage: 'discarded' }));

    expect(screen.getByRole('button', { name: `En faire l’annonceur : ${RETENU}` })).toBeDisabled();
  });

  it('une erreur d\'enregistrement antérieure ne s\'affiche pas dans la confirmation qui s\'ouvre', async () => {
    api.refuser('PATCH', FICHE, 409, { code: 'radar.listing.stage_conflict', message: 'x' });
    const { user } = await rendreFiche(api, fiche());
    await user.type(screen.getByLabelText('Prix (XOF)'), '0');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Cette fiche a changé d’étape entre-temps ; rechargez-la.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: `En faire l’annonceur : ${RETENU}` }));
    const dialogue = await screen.findByRole('dialog');

    expect(within(dialogue).queryByRole('alert')).toBeNull();
    expect(within(dialogue).queryByText(/changé d’étape/)).toBeNull();
  });
});

