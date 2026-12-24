/**
 * P287.04 (TCK-3403, ADR-0133 § 14) — « Attribuer » dit dans le dialogue la raison que l'API donne, et l'échec de la
 * liste des collègues : l'un se lisait « L’action n’a pas abouti. » dans un toast, l'autre comme une liste vide.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider, Toaster } from '@/components/ui/toast';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { AttribuerDialog } from '../AttribuerDialog';

const api = doublerLApi();
const MEMBRES = '/api/agencies/9/members';
const ATTRIBUER = '/api/contact-leads/41/assign';
const RAISON = 'L’agent choisi doit faire partie du personnel de l’agence du bien.';
const REPLI = 'L’action n’a pas abouti.';

const servirLesCollegues = () =>
  api.sur('GET', MEMBRES, {
    data: [
      { id: 5, first_name: 'Moussa', last_name: 'Fall' },
      { id: 6, first_name: 'Awa', last_name: 'Diop' },
    ],
    meta: { total: 2 },
  });

function monter() {
  const onClose = vi.fn();
  rendre(
    <ToastProvider>
      <AttribuerDialog leadId={41} agencyId={9} onClose={onClose} />
      <Toaster />
    </ToastProvider>,
  );
  return { onClose, user: userEvent.setup() };
}

/** Par son nom : un toast porte lui aussi `role="dialog"`. */
const dialogue = () => screen.getByRole('dialog', { name: 'Attribuer la demande' });
const envoi = () => screen.getByRole('button', { name: 'Attribuer' });

async function choisir(user: ReturnType<typeof userEvent.setup>, nom: string) {
  await api.auRepos();
  await user.click(screen.getByRole('combobox'));
  await user.click(await screen.findByRole('option', { name: nom }));
}

describe('<AttribuerDialog> — un échec se dit dans le dialogue (P287.04)', () => {
  it('la raison de l’API se lit au-dessus du bouton, une seule fois, et le choix est gardé', async () => {
    servirLesCollegues();
    api.refuser('POST', ATTRIBUER, 422, { message: 'Données invalides.', errors: { user_id: [RAISON] } });
    const { onClose, user } = monter();
    await choisir(user, 'Moussa Fall');
    await user.click(envoi());

    const alerte = await within(dialogue()).findByRole('alert');
    expect(alerte).toHaveTextContent(RAISON);
    expect(alerte.compareDocumentPosition(envoi()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(RAISON)).toHaveLength(1);
    expect(screen.queryByText(REPLI)).not.toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveTextContent('Moussa Fall');
    expect(onClose).not.toHaveBeenCalled();

    // Choisir quelqu'un d'autre : la raison ne parle plus de ce choix.
    await choisir(user, 'Awa Diop');
    expect(screen.queryByText(RAISON)).not.toBeInTheDocument();
  });

  it('un refus sans raison garde « L’action n’a pas abouti. », dans le dialogue', async () => {
    servirLesCollegues();
    api.refuser('POST', ATTRIBUER, 409, {});
    const { user } = monter();
    await choisir(user, 'Moussa Fall');
    await user.click(envoi());

    expect(await within(dialogue()).findByRole('alert')).toHaveTextContent(REPLI);
    expect(screen.getAllByText(REPLI)).toHaveLength(1);
  });

  it('la liste illisible se dit et se relit, au lieu de paraître vide', async () => {
    api.refuser('GET', MEMBRES, 500, {});
    const { user } = monter();

    const reessayer = await within(dialogue()).findByRole('button', { name: 'Réessayer' });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();

    servirLesCollegues();
    await user.click(reessayer);
    await choisir(user, 'Moussa Fall');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('témoin : une attribution réussie ferme le dialogue et le dit par un toast', async () => {
    servirLesCollegues();
    api.sur('POST', ATTRIBUER, { data: { id: 41 } });
    const { onClose, user } = monter();
    await choisir(user, 'Moussa Fall');
    await user.click(envoi());

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.appels(ATTRIBUER)[0].corps).toEqual({ user_id: 5 });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
