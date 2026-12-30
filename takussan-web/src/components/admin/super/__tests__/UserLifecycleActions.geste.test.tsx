import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import { FinDeBailParLaConsole } from '@/components/admin/super/FinDeBailParLaConsole';
import { UserLifecycleActions } from '@/components/admin/super/UserLifecycleActions';

/**
 * TCK-3087, TCK-3037 — le dialogue d'un geste grave juge LUI-MÊME son geste (`useAutorisation`) : l'appelant qui le
 * monte avec une action que l'opérateur ne porte pas n'ouvre rien. Le menu « ⋯ » filtre déjà ; ce test garde la
 * seconde ligne, pour qu'un appelant neuf ne puisse pas la court-circuiter.
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

// La matrice de l'ADR-0047 : le support porte `users.block`, jamais `users.erase`.
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.users.view', 'platform.users.support', 'platform.users.block'],
};

function monter(gestes: PlatformAbilities, action: 'block' | 'erase') {
  return rendre(
    <ToastProvider>
      <UserLifecycleActions userId={2} action={action} onClose={() => {}} />
    </ToastProvider>,
    { compte: { utilisateur: { id: 1, roles: [] } }, gestes },
  );
}

describe('UserLifecycleActions — le geste jugé par le dialogue', () => {
  it('support : « effacer » n’ouvre aucun dialogue', () => {
    monter(SUPPORT, 'erase');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('support : « bloquer » ouvre son dialogue', async () => {
    monter(SUPPORT, 'block');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('super_admin : « effacer » ouvre son dialogue', async () => {
    monter(SUPER_ADMIN, 'erase');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});

/** P345.05 (TCK-3987) — un effacement refusé dit l'agence, le rôle et le geste, et n'ouvre que la fiche de l'agence. */
describe('UserLifecycleActions — un effacement refusé dit qui lève l’obligation', () => {
  const api = doublerLApi();

  async function effacerEtLire(obligations: readonly object[]) {
    api.refuser('POST', '/api/admin/users/2/erase', 422, { code: 'account_deletion.has_obligations', message: 'Engagements en cours.', obligations });
    monter(SUPER_ADMIN, 'erase');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Motif (journalisé)'), 'Fraude');
    await user.type(screen.getByTestId('confirm-action-input'), 'EFFACER');
    await user.click(screen.getByTestId('confirm-action-submit'));
    return screen.findByRole('alert');
  }

  it('seul administrateur bloqué, reversement dû : la fiche de l’agence et « nommer un administrateur »', async () => {
    const alerte = await effacerEtLire([
      { type: 'third_party_payout_due', id: 9, reference: null, label: 'Reversement dû par Teranga Immo à Awa Ndoye.', role: 'agency_admin', gesture: 'make_payout', agency: { id: 7, name: 'Teranga Immo', needs_administrator: true } },
    ]);
    expect(alerte).toHaveTextContent('Administrateur de Teranga Immo.');
    expect(alerte).toHaveTextContent('L\'agence prépare et verse le reversement.');
    expect(within(alerte).getByRole('link', { name: 'nommer un administrateur' })).toHaveAttribute('href', '/super-admin/agencies/7');
  });

  it('bail : l’agence et le rôle, aucun lien vers le bail ; un code inconnu se tait', async () => {
    const alerte = await effacerEtLire([
      { type: 'lease', id: 41, reference: 'LS-41', label: 'Bail actif LS-41 à terminer.', role: 'landlord', gesture: 'end_lease', agency: { id: 7, name: 'Teranga Immo', needs_administrator: false } },
      { type: 'neuf', id: 1, reference: null, label: 'Autre chose.', role: 'inconnu', gesture: 'inconnu', agency: null },
    ]);
    expect(alerte).toHaveTextContent('Bailleur chez Teranga Immo.');
    expect(alerte).toHaveTextContent('L\'agence ou le bailleur met fin au bail, ou le locataire donne congé.');
    expect(within(alerte).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/super-admin/agencies/7']);
    expect(within(alerte).getAllByRole('listitem')[1]).toHaveTextContent(/^Autre chose\.$/);
  });

  /** P345.02 (TCK-3991) */
  it('bail d’un hôte bloqué : la console y met fin, motif à l’appui, puis la ligne dit la date attendue', async () => {
    const alerte = await effacerEtLire([
      { type: 'lease', id: 41, reference: 'LS-41', label: 'Bail actif LS-41 à terminer.', role: 'landlord', gesture: 'end_lease_by_console', effective_date: '2027-02-24', agency: null },
    ]);
    expect(alerte).toHaveTextContent('il s\'arrêterait le 24 févr. 2027');
    api.sur('POST', '/api/admin/leases/41/end', { data: { id: 41, effective_date: '2027-02-24' } });

    const user = userEvent.setup();
    await user.click(within(alerte).getByRole('button', { name: 'Mettre fin au bail' }));
    const dialogue = await screen.findByRole('dialog', { name: 'Mettre fin au bail' });
    expect(dialogue).toHaveTextContent('ne paie aucune pénalité');
    const confirmer = within(dialogue).getByRole('button', { name: 'Mettre fin au bail' });
    expect(confirmer).toBeDisabled();
    await user.type(within(dialogue).getByLabelText(/Motif/), 'Fraude, dossier 345');
    await user.click(confirmer);

    expect(await within(alerte).findByRole('status')).toHaveTextContent('Le bail prend fin le 24 févr. 2027.');
    expect(api.appels('/api/admin/leases/41/end')[0].corps).toEqual({ reason: 'Fraude, dossier 345' });
  });

  it('bail d’un hôte bloqué : sans le geste du super-admin, la date se lit et aucun bouton ne s’offre', () => {
    const { container } = rendre(<FinDeBailParLaConsole bailId={41} date="2027-02-24" />, { compte: { utilisateur: { id: 1, roles: [] } }, gestes: SUPPORT });
    expect(container).toHaveTextContent('il s\'arrêterait le 24 févr. 2027');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('fin déjà prévue : la date, sans bouton', async () => {
    const alerte = await effacerEtLire([
      { type: 'lease', id: 41, reference: 'LS-41', label: 'Bail actif LS-41 à terminer.', role: 'landlord', gesture: 'await_lease_end', effective_date: '2027-02-24', agency: null },
    ]);
    expect(alerte).toHaveTextContent('Le bail prend fin le 24 févr. 2027.');
    expect(within(alerte).queryByRole('button')).not.toBeInTheDocument();
  });
});
