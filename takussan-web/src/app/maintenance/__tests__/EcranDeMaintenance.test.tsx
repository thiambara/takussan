import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { EcranDeMaintenance } from '../EcranDeMaintenance';

const STATUT = '/api/maintenance/status';
const PANNE = 'Service temporairement indisponible';
const OUVERT = 'Takussan est ouvert';

const FENETRE_DOWN = {
  id: 1,
  mode: 'down',
  severity: 'interruption',
  starts_at: '2026-05-07T09:00:00.000Z',
  ends_at: '2026-05-07T11:00:00.000Z',
  messages: { fr: 'Retour à midi' },
};
const EN_COURS = { data: { active: true, show_banner: true, window: FENETRE_DOWN } };
const SANS_FENETRE = { data: { active: false, show_banner: false, window: null } };

const api = doublerLApi();

async function attendreOuvert() {
  expect(await screen.findByRole('heading', { name: OUVERT })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Aller à l’accueil' })).toHaveAttribute('href', '/');
  // Ni titre de panne, ni surtitre, ni message (le nôtre ou celui de l'opérateur), ni heure de retour.
  expect(screen.queryByText(PANNE)).toBeNull();
  expect(screen.queryByText('Maintenance')).toBeNull();
  expect(screen.queryByText('Takussan est temporairement en maintenance.')).toBeNull();
  expect(screen.queryByText('Retour à midi')).toBeNull();
  expect(screen.queryByText(/Retour prévu/)).toBeNull();
}

function attendrePanne() {
  expect(screen.getByRole('heading', { name: PANNE })).toBeInTheDocument();
  expect(screen.queryByText(OUVERT)).toBeNull();
  expect(screen.queryByRole('link', { name: 'Aller à l’accueil' })).toBeNull();
}

describe('<EcranDeMaintenance>', () => {
  // TCK-3009 — le 502 `{ code }` du relais devenait la DONNÉE de la requête, et l'écran levait au rendu.
  it('le relais en échec (502) : le texte de panne, avec le message par défaut', async () => {
    api.refuser('GET', STATUT, 502, { code: 'upstream_unavailable' });
    rendre(<EcranDeMaintenance />, { compte: null });
    attendrePanne(); // avant toute lecture
    await api.auRepos();
    expect(api.appels(STATUT)).toHaveLength(1);
    attendrePanne();
    expect(screen.getByText('Takussan est temporairement en maintenance.')).toBeInTheDocument();
  });

  it('une fenêtre `down` en cours : le message de l’opérateur et l’heure de retour', async () => {
    api.sur('GET', STATUT, EN_COURS);
    rendre(<EcranDeMaintenance />, { compte: null });
    expect(await screen.findByText('Retour à midi')).toBeInTheDocument();
    expect(screen.getByText(/Retour prévu/)).toBeInTheDocument();
    attendrePanne();
  });

  // TCK-3452 (P294.03) — l'écran ne lisait que `window` : la fenêtre finie, il disait toujours le site fermé.
  it('la fenêtre finie : « Takussan est ouvert », et un lien vers l’accueil', async () => {
    api.sur('GET', STATUT, EN_COURS);
    const { client } = rendre(<EcranDeMaintenance />, { compte: null });
    await screen.findByText('Retour à midi');
    api.sur('GET', STATUT, SANS_FENETRE);
    await client.refetchQueries({ queryKey: ['maintenance-status'] });
    await attendreOuvert();
  });

  it.each([
    ['aucune fenêtre', SANS_FENETRE],
    ['une fenêtre `down` annoncée', { data: { ...EN_COURS.data, active: false } }],
    ['une fenêtre en lecture seule', { data: { ...EN_COURS.data, window: { ...FENETRE_DOWN, mode: 'read_only' } } }],
  ])('%s, à l’ouverture directe : « Takussan est ouvert »', async (_cas, statut) => {
    api.sur('GET', STATUT, statut);
    rendre(<EcranDeMaintenance />, { compte: null });
    await attendreOuvert();
  });

  it('une lecture qui échoue après un statut ouvert : le texte de panne revient', async () => {
    api.sur('GET', STATUT, SANS_FENETRE);
    const { client } = rendre(<EcranDeMaintenance />, { compte: null });
    await attendreOuvert();
    api.refuser('GET', STATUT, 502, { code: 'upstream_unavailable' });
    await client.refetchQueries({ queryKey: ['maintenance-status'] });
    await waitFor(attendrePanne);
  });

  it('le `null` que `MaintenanceBanner` met en cache sur un échec n’est pas un statut lu', async () => {
    // Même clé de requête : le bandeau, monté sur la même page, y range `null` quand le relais échoue.
    api.sur('GET', STATUT, SANS_FENETRE);
    const { client } = rendre(<EcranDeMaintenance />, { compte: null });
    await attendreOuvert();
    client.setQueryData(['maintenance-status'], null);
    await waitFor(attendrePanne);
  });
});
