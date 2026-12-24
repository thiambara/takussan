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
import { InviteServiceProviderSheet } from '../InviteServiceProviderSheet';

const api = doublerLApi();
const CHEMIN = '/api/agencies/7/service-providers/invite';

function Banc() {
  const [ouvert, setOuvert] = useState(true);
  return (
    <ToastProvider>
      <button type="button" onClick={() => setOuvert(true)}>Rouvrir</button>
      <InviteServiceProviderSheet open={ouvert} onOpenChange={setOuvert} agencyId={7} fromMaintenanceRequestId={12} />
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

describe('<InviteServiceProviderSheet> — un refus sans champ affiché (P287.01)', () => {
  const RAISON = 'Cette demande est close ou n’appartient pas à votre agence.';

  it('l’intervention close entre-temps : la raison se lit dans la feuille, avant le bouton, la saisie gardée', async () => {
    refuser({ 'metadata.from_maintenance_request_id': [RAISON] });
    await inviter();

    const alerte = await within(screen.getByRole('dialog')).findByRole('alert');
    expect(alerte).toHaveTextContent(RAISON);
    expect(alerte.compareDocumentPosition(envoi()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(RAISON)).toHaveLength(1);
    expect(screen.getByLabelText('Email')).toHaveValue('awa@exemple.sn');
  });

  it('une erreur de champ reste sous son champ, et l’autre se dit une seule fois', async () => {
    refuser({
      email: ['Adresse invalide.'],
      'intervention_zones.0': ['Zone trop longue.'],
      'intervention_zones.1': ['Zone trop longue.'],
    });
    await inviter();

    expect(await screen.findByText('Zone trop longue.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Adresse invalide.');
    expect(screen.getAllByText('Adresse invalide.')).toHaveLength(1);
  });

  it('témoin : une erreur de champ seule n’ajoute aucun autre message', async () => {
    refuser({ email: ['Adresse invalide.'] });
    await inviter();

    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Adresse invalide.'));
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('un nouvel essai efface le refus, même s’il n’a pas encore abouti', async () => {
    refuser({ 'metadata.from_maintenance_request_id': [RAISON] });
    const user = await inviter();
    await screen.findByText(RAISON);

    const { promise: reponse, resolve: repondre } = Promise.withResolvers<{ data: { id: number }; meta: object }>();
    api.sur('POST', CHEMIN, () => reponse);
    await user.click(envoi());
    await waitFor(() => expect(screen.queryByText(RAISON)).not.toBeInTheDocument());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await waitFor(() => expect(api.appels(CHEMIN)).toHaveLength(2));
    repondre({ data: { id: 1 }, meta: {} });
    // Le toast de succès porte lui aussi `role="dialog"` : c'est la feuille que l'on cherche.
    await waitFor(() => expect(screen.queryByLabelText('Email')).not.toBeInTheDocument());
  });

  it('« Annuler » efface le refus : la feuille rouverte ne le montre plus', async () => {
    refuser({ 'metadata.from_maintenance_request_id': [RAISON] });
    const user = await inviter();
    await screen.findByText(RAISON);

    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Rouvrir' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText(RAISON)).not.toBeInTheDocument();
  });

  it('un 422 sans aucun message de validation dit au moins la phrase de l’API', async () => {
    refuser({});
    await inviter();

    expect(await screen.findByText('Données invalides.')).toBeInTheDocument();
  });
});
