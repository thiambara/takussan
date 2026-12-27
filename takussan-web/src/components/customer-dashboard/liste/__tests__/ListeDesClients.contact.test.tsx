/**
 * TCK-3522 (P298.06) — un client appelé ou contacté par WhatsApp depuis la liste : sa ligne, gardée à sa place,
 * dit « Contacté aujourd’hui » au lieu de « Relance en retard · N j sans contact », une fois l'envoi réussi et
 * jusqu'à la lecture suivante de la liste. Le vrai geste part : seule l'API est doublée.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { doublerLApi } from '@/test/api-simulee';
import { moduleNavigation } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { PaginatedResponse } from '@/types/api';
import type { CustomerListItem } from '@/types/customer';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/visits/PlanifierUneVisite', () => ({ PlanifierDialog: () => null }));

import { ListeDesClients, type ListeDesClientsProps } from '../ListeDesClients';

const api = doublerLApi();
const refresh = vi.mocked(moduleNavigation.useRouter().refresh);

type Relance = NonNullable<CustomerListItem['follow_up']>['reason'] | null;

function client(id: number, prenom: string, relance: Relance): CustomerListItem {
  return {
    id,
    first_name: prenom,
    last_name: 'Ndiaye',
    email: null,
    phone: `+22177000000${id}`,
    status: 'active',
    pipeline_stage: 'prospect',
    created_at: '2026-11-01T10:00:00Z',
    next_action: relance ? null : { type: 'task', id, at: '2030-11-14T10:00:00Z', label: `Rappeler ${prenom}`, overdue: false },
    follow_up: relance ? { reason: relance, since: '2026-11-01T10:00:00Z', days: 9 } : null,
    referent: null,
    tags: [],
  };
}

const page = (data: CustomerListItem[]): PaginatedResponse<CustomerListItem> => ({ data, meta: { total: data.length, current_page: 1, last_page: 1, per_page: 20 } });

/** Trois retards, un de chaque motif après Awa et Binta, puis la semaine. */
const CLIENTS = [client(1, 'Awa', 'no_contact'), client(2, 'Binta', 'no_contact'), client(3, 'Cheikh', 'overdue_task'), client(4, 'Dieynaba', 'report_missing'), client(5, 'Elhadji', null)];

const BASE: ListeDesClientsProps = {
  page: page(CLIENTS),
  vue: 'a-relancer',
  tri: '-follow_up_days,next_action_at',
  vues: ['a-relancer', 'tous'],
  comptes: { 'a-relancer': 5, tous: 141 },
  personnel: true,
  admin: false,
  crmTags: [],
  filtre: true,
};

const SANS_CONTACT = 'Relance en retard · 9 j sans contact';
const CONTACTE = 'Contacté aujourd’hui';

const monter = (props: Partial<ListeDesClientsProps> = {}, locale: 'fr' | 'en' = 'fr') =>
  rendre(<ToastProvider><ListeDesClients {...BASE} {...props} /></ToastProvider>, { locale, url: 'vue=a-relancer' });

/** Les lignes du téléphone, puis les rangées du bureau (sans l'en-tête) : le même ordre des deux côtés. */
const lignes = () => within(screen.getByRole('list', { name: 'Liste des clients' })).getAllByRole('listitem');
const rangees = () => within(screen.getByRole('table', { name: 'Liste des clients' })).getAllByRole('row').slice(1);
const appeler = (ou: HTMLElement, prenom: string) => fireEvent.click(within(ou).getByRole('link', { name: `Appeler ${prenom} Ndiaye` }));

beforeEach(() => {
  refresh.mockReset();
  api.sur('POST', /^\/api\/customers\/\d+\/contacts$/, {});
});

describe('contact réussi', () => {
  it('« Contacté aujourd’hui » au téléphone et au bureau, même rang, sans rouge ni point ; ni relecture ni compte changé', async () => {
    monter();
    expect(within(lignes()[0]!).getByText(SANS_CONTACT)).toBeInTheDocument();
    appeler(lignes()[0]!, 'Awa');
    const dite = await within(lignes()[0]!).findByText(CONTACTE);

    for (const ligne of [lignes()[0]!, rangees()[0]!]) {
      expect(ligne).toHaveTextContent('Awa Ndiaye');
      expect(ligne).toHaveTextContent(CONTACTE);
      expect(ligne).not.toHaveTextContent('sans contact');
      expect(ligne.querySelector('.text-destructive')).toBeNull();
      expect(ligne.querySelector('.bg-destructive')).toBeNull();
    }
    expect(dite).toBeInTheDocument();
    // Binta, non contactée, garde la sienne.
    expect(lignes()[1]!).toHaveTextContent(SANS_CONTACT);
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByText('141 clients · 5 à relancer')).toBeInTheDocument();
  });

  it('WhatsApp aussi, depuis le bureau', async () => {
    monter();
    fireEvent.click(within(rangees()[1]!).getByRole('link', { name: 'Écrire à Binta Ndiaye sur WhatsApp' }));
    await waitFor(() => expect(rangees()[1]!).toHaveTextContent(CONTACTE));
  });

  it('en anglais : « Contacted today »', async () => {
    monter({}, 'en');
    fireEvent.click(screen.getAllByRole('link', { name: 'Call Awa Ndiaye' })[0]!);
    expect((await screen.findAllByText('Contacted today')).length).toBe(2);
  });

  it('deux appels coup sur coup : les deux lignes le disent', async () => {
    monter();
    appeler(lignes()[0]!, 'Awa');
    appeler(lignes()[1]!, 'Binta');
    await waitFor(() => expect(lignes()[1]!).toHaveTextContent(CONTACTE));
    expect(lignes()[0]!).toHaveTextContent(CONTACTE);
  });

  it('« Relances prévues cette semaine » ne bouge pas, même quand la première ligne en retard est marquée', async () => {
    monter();
    const rang = () => lignes().map((li) => Boolean(li.querySelector('[data-slot="relances-de-la-semaine"]')));
    expect(rang()).toEqual([false, false, false, false, true]);
    appeler(lignes()[0]!, 'Awa');
    await within(lignes()[0]!).findByText(CONTACTE);
    expect(rang()).toEqual([false, false, false, false, true]);
  });

  it('une tâche échue et un compte rendu manquant gardent leur texte', async () => {
    monter();
    appeler(lignes()[2]!, 'Cheikh');
    appeler(lignes()[3]!, 'Dieynaba');
    // Awa, contactée en dernier, date la réponse des deux autres.
    appeler(lignes()[0]!, 'Awa');
    await within(lignes()[0]!).findByText(CONTACTE);
    await api.auRepos();
    expect(lignes()[2]!).toHaveTextContent('Tâche en retard · 9 j');
    expect(lignes()[3]!).toHaveTextContent(/Compte rendu du .+ manquant/);
  });
});

it('la mention tient jusqu’à la lecture suivante, qui dit ce que rend l’API', async () => {
  const { rerender } = monter();
  appeler(lignes()[0]!, 'Awa');
  await within(lignes()[0]!).findByText(CONTACTE);
  rerender(<ToastProvider><ListeDesClients {...BASE} page={page(CLIENTS)} /></ToastProvider>);
  expect(lignes()[0]!).toHaveTextContent(SANS_CONTACT);
});

it('un envoi refusé laisse la ligne telle quelle, avec l’alerte', async () => {
  api.refuser('POST', '/api/customers/1/contacts', 403, { message: 'refusé' });
  monter();
  appeler(lignes()[0]!, 'Awa');
  expect(await screen.findByRole('alert')).toHaveTextContent('Le contact n’a pas été noté sur la fiche du client.');
  expect(lignes()[0]!).toHaveTextContent(SANS_CONTACT);
});
