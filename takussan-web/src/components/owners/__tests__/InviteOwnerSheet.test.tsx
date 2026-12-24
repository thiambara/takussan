/**
 * P287.01 (TCK-3401, ADR-0133 § 14) — un 422 dont la clé n'a pas de champ dans la feuille s'y dit quand même,
 * au-dessus des boutons : il ne rendait ni message, ni toast.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { ToastProvider, Toaster } from '@/components/ui/toast';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { InviteOwnerSheet } from '../InviteOwnerSheet';

const api = doublerLApi();
const CHEMIN = '/api/agencies/7/owners/invite';

function Banc() {
  const [ouvert, setOuvert] = useState(true);
  return (
    <ToastProvider>
      <button type="button" onClick={() => setOuvert(true)}>Rouvrir</button>
      <InviteOwnerSheet open={ouvert} onOpenChange={setOuvert} agencyId={7} />
      <Toaster />
    </ToastProvider>
  );
}

const refuser = (errors: Record<string, string[]>) => api.refuser('POST', CHEMIN, 422, { message: 'Données invalides.', errors });

const envoi = () => screen.getByRole('button', { name: "Envoyer l'invitation" });

async function inviter() {
  const user = userEvent.setup();
  rendre(<Banc />);
  await user.type(screen.getByLabelText('Email'), 'awa@exemple.sn');
  await user.type(screen.getByLabelText('Prénom'), 'Awa');
  await user.type(screen.getByLabelText('Nom'), 'Ndiaye');
  await user.click(envoi());
  return user;
}

describe('<InviteOwnerSheet> — un refus sans champ affiché (P287.01)', () => {
  it('le type de bailleur refusé : la raison se lit dans la feuille, avant le bouton', async () => {
    refuser({ owner_type: ['Type de bailleur invalide.'] });
    await inviter();

    const alerte = await within(screen.getByRole('dialog')).findByRole('alert');
    expect(alerte).toHaveTextContent('Type de bailleur invalide.');
    expect(alerte.compareDocumentPosition(envoi()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('la raison sociale n’a de champ que pour une société : refusée pour un particulier, elle se dit quand même', async () => {
    refuser({ company_name: ['Raison sociale requise.'] });
    const user = await inviter();
    expect(await screen.findByText('Raison sociale requise.')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Société'));
    await waitFor(() => expect(screen.getAllByText('Raison sociale requise.')).toHaveLength(1));
    expect(screen.getByRole('alert')).toHaveAttribute('id', 'invite-owner-company-error');
  });

  it('« Annuler » efface le refus : la feuille rouverte ne le montre plus', async () => {
    refuser({ owner_type: ['Type de bailleur invalide.'] });
    const user = await inviter();
    await screen.findByText('Type de bailleur invalide.');

    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Rouvrir' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText('Type de bailleur invalide.')).not.toBeInTheDocument();
  });
});
