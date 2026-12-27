/**
 * TCK-3460 (P294.04) — un arrêt complet qui commence recouvre la page ouverte au lieu de la quitter.
 *
 * jsdom n'a pas `showModal` : la doublure pose et retire `open`, comme le navigateur. L'inertie elle-même (clavier,
 * lecteur d'écran, panneaux portés dans `<body>`) est celle d'un `<dialog>` MODAL, jugée au navigateur (notes du ticket) ;
 * ici, on garde qu'il s'ouvre par `showModal` et que rien n'en sort.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useQuery } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { rendre, type CompteDeTest } from '@/test/rendu';
import { AvisDeMaintenance } from '../AvisDeMaintenance';

const nav = vi.hoisted(() => ({ chemin: '/app/customers/new', replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.chemin,
  useRouter: () => nav,
}));

const STATUT = '/api/maintenance/status';
const DONNEES = '/api/customers/12';
const FENETRE = {
  id: 1,
  mode: 'down',
  severity: 'interruption',
  starts_at: '2026-05-07T09:00:00.000Z',
  ends_at: '2026-05-07T11:00:00.000Z',
  messages: { fr: 'Retour à midi' },
};
const SANS_FENETRE = { data: { active: false, show_banner: false, window: null } };
const EN_ARRET = { data: { active: true, show_banner: true, window: FENETRE } };
const AGENT: CompteDeTest = { utilisateur: { id: 7, roles: ['agent'] } };

const api = doublerLApi();
const showModal = vi.fn(function (this: HTMLDialogElement) {
  this.setAttribute('open', '');
});
const close = vi.fn(function (this: HTMLDialogElement) {
  this.removeAttribute('open');
});

/** Un formulaire qui, comme bien des fiches, cède la place à une erreur quand sa lecture échoue. */
function Page() {
  // Fraîche 5 minutes, comme dans l'application : le seul retour du réseau ne la relirait pas.
  const fiche = useQuery({ queryKey: ['fiche'], queryFn: () => apiRequest<{ data: string }>(DONNEES), staleTime: 300_000 });
  if (fiche.isError) return <p>Lecture impossible</p>;
  return (
    <form>
      <label>
        Nom <input name="nom" />
      </label>
      <p>{fiche.data?.data}</p>
    </form>
  );
}

function monter(compte: CompteDeTest | null = AGENT) {
  return rendre(
    <>
      <Page />
      <AvisDeMaintenance />
    </>,
    { compte },
  );
}

type Client = ReturnType<typeof monter>['client'];
const relireLeStatut = (client: Client) => act(() => client.refetchQueries({ queryKey: ['maintenance-status'] }));
const AVIS = { name: 'Service temporairement indisponible' };
const avis = () => screen.queryByRole('dialog', AVIS);

/** La page est ouverte, un nom est saisi, puis l'arrêt commence. */
async function saisirPuisArreter(compte: CompteDeTest | null = AGENT) {
  const { client } = monter(compte);
  await screen.findByText('Awa');
  await api.auRepos();
  const champ = screen.getByRole('textbox', { name: 'Nom' });
  fireEvent.change(champ, { target: { value: 'Ndiaye' } });
  api.sur('GET', STATUT, EN_ARRET);
  api.refuser('GET', DONNEES, 503, { code: 'maintenance.in_progress' });
  await relireLeStatut(client);
  if (compte === AGENT) await screen.findByRole('dialog', AVIS);
  return { client, champ };
}

beforeEach(() => {
  nav.chemin = '/app/customers/new';
  nav.replace.mockClear();
  nav.refresh.mockClear();
  showModal.mockClear();
  close.mockClear();
  Object.assign(HTMLDialogElement.prototype, { showModal, close });
  api.sur('GET', STATUT, SANS_FENETRE);
  api.sur('GET', DONNEES, { data: 'Awa' });
});

describe('<AvisDeMaintenance>', () => {
  it('le layout racine le monte : il vaut pour toute page', () => {
    expect(readFileSync(join(process.cwd(), 'src/app/layout.tsx'), 'utf8')).toMatch(/^\s*<AvisDeMaintenance \/>$/m);
  });

  it('l’arrêt commence puis finit : aucune navigation, la saisie intacte, puis tout se relit', async () => {
    const { client, champ } = await saisirPuisArreter();

    expect(avis()).toBeInTheDocument();
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Retour à midi')).toBeInTheDocument();
    expect(screen.getByText(/Retour prévu/)).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();
    expect(nav.refresh).not.toHaveBeenCalled();
    expect(champ).toBeInTheDocument();

    api.sur('GET', STATUT, SANS_FENETRE);
    api.sur('GET', DONNEES, { data: 'Awa, relue' });
    await relireLeStatut(client);

    await waitFor(() => expect(avis()).toBeNull());
    expect(await screen.findByText('Awa, relue')).toBeInTheDocument();
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect(nav.replace).not.toHaveBeenCalled();
    expect(champ).toBeInTheDocument();
    expect(champ).toHaveValue('Ndiaye');
  });

  it('sous l’avis, les lectures de la page attendent, même après un retour du réseau', async () => {
    const { client, champ } = await saisirPuisArreter();
    api.oublierLesAppels();

    act(() => void client.invalidateQueries({ queryKey: ['fiche'] }));
    act(() => void window.dispatchEvent(new Event('online')));
    await api.auRepos();

    expect(api.appels(DONNEES)).toHaveLength(0);
    expect(champ).toBeInTheDocument();
    // Le statut, lui, se lit toujours : c'est lui qui dit la fin.
    await relireLeStatut(client);
    expect(api.appels(STATUT)).not.toHaveLength(0);
  });

  it('un statut illisible (502 du relais) ne retire pas l’avis', async () => {
    const { client } = await saisirPuisArreter();
    api.refuser('GET', STATUT, 502, { code: 'upstream_unavailable' });
    await relireLeStatut(client);
    await api.auRepos();
    expect(client.getQueryData(['maintenance-status'])).toBeNull();
    expect(avis()).toBeInTheDocument();
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it('rien n’y mène ailleurs, et aucun geste n’atteint la page', async () => {
    await saisirPuisArreter();
    const dialogue = avis()!;
    expect(dialogue.querySelector('a, button, input')).toBeNull();

    const entendu = vi.fn();
    const noms = ['pointerdown', 'mousedown', 'click', 'keydown', 'focusout'];
    noms.forEach((nom) => document.addEventListener(nom, entendu, true));
    noms.forEach((nom) => dialogue.dispatchEvent(new Event(nom, { bubbles: true })));
    noms.forEach((nom) => document.removeEventListener(nom, entendu, true));
    expect(entendu).not.toHaveBeenCalled();
  });

  it('fermé par le navigateur, il se rouvre', async () => {
    await saisirPuisArreter();
    const dialogue = avis() as HTMLDialogElement;
    expect(fireEvent(dialogue, new Event('cancel', { cancelable: true }))).toBe(false);
    dialogue.close();
    fireEvent(dialogue, new Event('close'));
    expect(dialogue).toHaveAttribute('open');
  });

  it('le super-admin n’est ni recouvert ni envoyé ailleurs', async () => {
    await saisirPuisArreter({ utilisateur: { id: 1, roles: ['super_admin'] } });
    await api.auRepos();
    expect(avis()).toBeNull();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it('une page chargée pendant l’arrêt part sur `/maintenance`, sans avis', async () => {
    api.sur('GET', STATUT, EN_ARRET);
    monter(null);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/maintenance'));
    expect(avis()).toBeNull();
  });

  it('un premier statut illisible, puis l’arrêt : la page était ouverte, elle est recouverte', async () => {
    api.refuser('GET', STATUT, 502, { code: 'upstream_unavailable' });
    const { client } = monter(null);
    await api.auRepos();
    api.sur('GET', STATUT, EN_ARRET);
    await relireLeStatut(client);
    expect(await screen.findByRole('dialog', AVIS)).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it('sur `/maintenance`, ni avis ni renvoi', async () => {
    nav.chemin = '/maintenance';
    api.sur('GET', STATUT, EN_ARRET);
    monter(null);
    await api.auRepos();
    expect(avis()).toBeNull();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it.each([
    ['une fenêtre en lecture seule', { data: { ...EN_ARRET.data, window: { ...FENETRE, mode: 'read_only' } } }],
    ['un arrêt annoncé', { data: { ...EN_ARRET.data, active: false } }],
  ])('%s ne recouvre rien', async (_cas, statut) => {
    api.sur('GET', STATUT, statut);
    monter();
    await screen.findByText('Awa');
    await api.auRepos();
    expect(avis()).toBeNull();
    expect(nav.replace).not.toHaveBeenCalled();
  });
});
