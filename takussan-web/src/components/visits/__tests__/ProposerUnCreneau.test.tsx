/**
 * P287.05 (TCK-3405, ADR-0133 § 14) — un créneau refusé se dit dans le dialogue, et n'est plus proposé : la grille ne
 * se relisait qu'en changeant de jour, l'heure prise restait choisie et le même envoi rendait le même refus.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider, Toaster } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { ProposerUnCreneau } from '../dialogues-de-la-visite';

const api = doublerLApi();
const GRILLE = '/api/property-visits/1/slots';
const PROPOSER = '/api/property-visits/1/reschedule';
const PRIS = 'Une autre visite confirmée occupe déjà ce créneau sur ce bien.';

const servirLaGrille = (prises: readonly string[] = []) =>
  api.sur('GET', GRILLE, {
    data: {
      slots: ['09:30', '10:00'].map((label) => ({ start: `2026-11-12T${label}:00Z`, label, available: !prises.includes(label) })),
    },
  });

/** Par son nom : un toast porte lui aussi `role="dialog"`. */
const dialogue = () => screen.getByRole('dialog', { name: 'Proposer un autre créneau' });
const envoi = () => screen.getByRole('button', { name: 'Proposer' });

async function proposerDixHeures() {
  const onClose = vi.fn();
  const user = userEvent.setup();
  rendre(
    <ToastProvider>
      <ProposerUnCreneau visitId={1} onClose={onClose} />
      <Toaster />
    </ToastProvider>,
  );
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-12' } });
  await user.click(await screen.findByRole('button', { name: '10:00' }));
  await user.click(envoi());
  return { onClose, user };
}

describe('<ProposerUnCreneau> — un refus (P287.05)', () => {
  // Le jour saisi doit rester dans la fenêtre de l'API (P230.01).
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-24T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('le créneau vient d’être pris : la raison se lit dans le dialogue, la grille est relue, l’heure n’est plus choisie', async () => {
    servirLaGrille();
    api.sur('POST', PROPOSER, () => {
      servirLaGrille(['10:00']);
      throw new ApiError(422, { code: 'visit.slot_overlap', message: PRIS });
    });
    const { onClose, user } = await proposerDixHeures();

    const alerte = await within(dialogue()).findByRole('alert');
    expect(alerte).toHaveTextContent(PRIS);
    expect(alerte.compareDocumentPosition(envoi()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(PRIS)).toHaveLength(1);

    await waitFor(() => expect(api.appels(GRILLE)).toHaveLength(2));
    expect(await screen.findByRole('button', { name: '10:00' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '10:00' })).toHaveAttribute('aria-pressed', 'false');
    expect(envoi()).toBeDisabled();
    expect(screen.getByLabelText('Date')).toHaveValue('2026-11-12');
    expect(onClose).not.toHaveBeenCalled();

    // Choisir une autre heure : la raison ne parle plus de ce choix.
    await user.click(screen.getByRole('button', { name: '09:30' }));
    expect(screen.queryByText(PRIS)).not.toBeInTheDocument();
  });

  it('un autre refus se dit au même endroit, garde l’heure choisie et ne relit rien', async () => {
    servirLaGrille();
    api.refuser('POST', PROPOSER, 422, { code: 'visit.reschedule_inactive', message: 'Cette visite est terminée.' });
    await proposerDixHeures();

    expect(await within(dialogue()).findByRole('alert')).toHaveTextContent('Cette visite est terminée.');
    expect(screen.getAllByText('Cette visite est terminée.')).toHaveLength(1);
    expect(screen.getByRole('button', { name: '10:00' })).toHaveAttribute('aria-pressed', 'true');
    await api.auRepos();
    expect(api.appels(GRILLE)).toHaveLength(1);
  });

  it('témoin : un créneau accepté part à l’heure de Dakar et ferme le dialogue', async () => {
    servirLaGrille();
    api.sur('POST', PROPOSER, { data: { id: 1 } });
    const { onClose } = await proposerDixHeures();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    // TCK-3855 — la grille se lit par la visite, au jour choisi.
    expect(api.appels(GRILLE)[0].requete.get('date')).toBe('2026-11-12');
    expect(api.appels(PROPOSER)[0].corps).toEqual({ scheduled_at: '2026-11-12T10:00:00Z' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('TCK-3855 — le bien vendu entre-temps : le dialogue dit la raison de l’API, pas « L’action n’a pas abouti. »', async () => {
    const PARTI = 'Ce bien n’est plus disponible : la visite ne change plus de créneau.';
    api.refuser('GET', GRILLE, 422, { code: 'visit.property_closed', message: PARTI });
    rendre(
      <ToastProvider>
        <ProposerUnCreneau visitId={1} onClose={vi.fn()} />
      </ToastProvider>,
    );
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-12' } });

    expect(await within(dialogue()).findByRole('alert')).toHaveTextContent(PARTI);
    expect(envoi()).toBeDisabled();
  });
});
