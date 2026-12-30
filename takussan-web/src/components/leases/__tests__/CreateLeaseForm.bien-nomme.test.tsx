import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { CreateLeaseForm } from '../CreateLeaseForm';

/**
 * TCK-3604 (P300.02, décision du porteur du 2026-12-25) — le sélecteur ne propose pas un bien « Loué », sauf celui que
 * `?property=` nomme : loué et sans bail en cours, il est choisi ; sinon le formulaire dit pourquoi il ne l'est pas.
 */
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('@/hooks/useWizardDraft', () => import('@/test/doublure-sans-brouillon'));

const api = doublerLApi();
const page = (data: unknown[]) => ({ data, meta: { current_page: 1, last_page: 1, per_page: 100, total: data.length } });
const bien = (id: number, title: string, status: string, state: string) => ({
  id, title, status, reference_number: `REF-${id}`, price: 250_000, currency: 'XOF', type: 'apartment', contract_type: 'rent',
  user_id: 7, owner: { id: 7, name: 'Bineta Sarr' }, main_photo_url: null, occupancy: { state, lease: null },
});
const PROPOSE = bien(11, 'Villa Almadies', 'available', 'vacant');

/** L'API : la liste du sélecteur (`filter[status]`), et le bien nommé seul (`filter[id]`). */
function servir(nomme: ReturnType<typeof bien> | null) {
  api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 50, total: 0 } });
  api.sur('GET', '/api/properties', ({ requete }) => page(requete.has('filter[id]') ? (nomme ? [nomme] : []) : [PROPOSE]));
}
const lectures = () => api.appels('/api/properties').map((a) => [a.requete.get('filter[id]'), a.requete.get('filter[status]')]);

it('bien « Loué » dont le bail est échu : proposé et choisi', async () => {
  servir(bien(12, 'Studio Plateau', 'rented', 'vacant'));
  const user = userEvent.setup();
  rendre(<CreateLeaseForm propertyId={12} />);

  await user.click(await screen.findByRole('button', { name: 'Changer le bien' }));
  expect(screen.getAllByText(/Studio Plateau/).length).toBeGreaterThan(0);
  expect(screen.queryByTestId('bien-non-retenu')).toBeNull();
  await user.click(screen.getByRole('combobox', { name: /^Bien/ }));
  expect(await screen.findByRole('option', { name: /Studio Plateau/ })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: /Villa Almadies/ })).toBeInTheDocument();
  const nommee = api.appels('/api/properties').find((a) => a.requete.has('filter[id]'))!;
  expect(nommee.requete.get('include')).toContain('occupancy');
  expect(nommee.requete.get('fields[properties]')).toContain('status');
});

it.each([
  ['loué, bail en cours', bien(12, 'Studio Plateau', 'rented', 'occupied'), /Studio Plateau.*un bail y est en cours/],
  ['loué, préavis donné', bien(12, 'Studio Plateau', 'rented', 'notice'), /Studio Plateau.*un bail y est en cours/],
  ['vendu', bien(12, 'Studio Plateau', 'sold', 'vacant'), /Studio Plateau.*est vendu/],
  ['archivé', bien(12, 'Studio Plateau', 'archived', 'vacant'), /Studio Plateau.*est archivé/],
  ['introuvable', null, /n’a pas été trouvé/],
])('%s : non retenu, et le formulaire dit pourquoi', async (_cas, nomme, raison) => {
  servir(nomme);
  rendre(<CreateLeaseForm propertyId={12} />);

  expect(await screen.findByTestId('bien-non-retenu')).toHaveTextContent(raison);
  expect(screen.getByRole('combobox', { name: /^Bien/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Changer le bien' })).toBeNull();
});

it('sans ?property= : la liste est inchangée, et aucun bien n’est lu à part', async () => {
  servir(bien(12, 'Studio Plateau', 'rented', 'vacant'));
  rendre(<CreateLeaseForm />);
  await screen.findByRole('combobox', { name: /^Bien/ });
  await api.auRepos();
  expect(lectures().length).toBeGreaterThan(0);
  lectures().forEach((lecture) => expect(lecture).toEqual([null, expect.not.stringContaining('rented')]));
});

it('bien déjà dans la liste : choisi sans autre lecture', async () => {
  servir(null);
  rendre(<CreateLeaseForm propertyId={11} />);
  await screen.findByRole('button', { name: 'Changer le bien' });
  await api.auRepos();
  expect(lectures().every(([id]) => id === null)).toBe(true);
});
