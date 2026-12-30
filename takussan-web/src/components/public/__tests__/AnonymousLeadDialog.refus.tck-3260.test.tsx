/**
 * TCK-3260 (P270.03, ADR-0133 § 14) — un message sans compte refusé le dit dans le dialogue, au-dessus du bouton : le
 * toast qui portait seul la raison s'affichait sous le clavier.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider, Toaster } from '@/components/ui/toast';
import fr from '@/messages/fr.json';
import { rendre } from '@/test/rendu';
import { AnonymousLeadDialog } from '../AnonymousLeadDialog';

const T = fr.publicContact;
const onSubmit = vi.fn();

function Banc() {
  const [ouvert, setOuvert] = useState(true);
  return (
    <ToastProvider>
      <button type="button" onClick={() => setOuvert(true)}>Rouvrir</button>
      <AnonymousLeadDialog open={ouvert} onOpenChange={setOuvert} onSubmit={onSubmit} defaultMessage="Bonjour, est-il disponible ?" />
      <Toaster />
    </ToastProvider>
  );
}

async function remplirEtEnvoyer() {
  const user = userEvent.setup();
  rendre(<Banc />, { compte: null });
  await user.type(screen.getByLabelText(T.name), 'Awa Diop');
  await user.type(screen.getByLabelText(/téléphone/i), '771234567');
  await user.click(screen.getByRole('button', { name: T.submit }));
  return user;
}

describe('TCK-3260 — le refus d’un message sans compte', () => {
  beforeEach(() => {
    onSubmit.mockReset();
    window.localStorage.clear();
  });

  it('la raison se lit dans le dialogue, avant le bouton, une seule fois ; la saisie est gardée', async () => {
    onSubmit.mockResolvedValue({ ok: false, message: 'Trop de messages envoyés. Réessayez plus tard.' });
    await remplirEtEnvoyer();

    const dialogue = screen.getByRole('dialog', { name: T.title });
    const refus = await within(dialogue).findByRole('alert');
    expect(refus).toHaveTextContent(T.errorTitle);
    expect(refus).toHaveTextContent('Trop de messages envoyés. Réessayez plus tard.');
    const envoyer = within(dialogue).getByRole('button', { name: T.submit });
    expect(refus.compareDocumentPosition(envoyer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Le toast vivrait dans le même document : la raison n'y est qu'une fois, dans le dialogue.
    expect(screen.getAllByText(/Trop de messages envoyés/)).toHaveLength(1);
    expect(screen.getByLabelText(T.name)).toHaveValue('Awa Diop');
    expect(screen.getByLabelText(T.message)).toHaveValue('Bonjour, est-il disponible ?');
  });

  it('sans raison de l’API, le texte d’attente ; un nouvel essai l’efface, et le succès reste un toast', async () => {
    onSubmit.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true });
    const user = await remplirEtEnvoyer();
    expect(await screen.findByRole('alert')).toHaveTextContent(T.errorBody);

    await user.click(screen.getByRole('button', { name: T.submit }));
    expect(await screen.findByText(T.successTitle)).toBeInTheDocument();
    expect(screen.queryByText(T.errorBody)).toBeNull();
  });

  it('le dialogue refermé puis rouvert ne redit pas un refus passé', async () => {
    onSubmit.mockResolvedValue({ ok: false });
    const user = await remplirEtEnvoyer();
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: T.cancel }));
    await user.click(await screen.findByRole('button', { name: 'Rouvrir' }));
    expect(await screen.findByRole('dialog', { name: T.title })).toBeInTheDocument();
    expect(screen.queryByText(T.errorTitle)).toBeNull();
    expect(screen.getByLabelText(T.name)).toHaveValue('Awa Diop');
  });
});
