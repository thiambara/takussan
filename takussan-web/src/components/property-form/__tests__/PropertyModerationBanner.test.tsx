/**
 * Le bandeau de modération de la fiche d'un bien. TCK-3355 (P279.06) — la page est rendue au serveur : après la
 * resoumission, elle se relit, l'écran le dit, et le bouton ne se rappuie pas entre-temps.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Toaster, ToastProvider } from '@/components/ui/toast';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { PropertyDetail } from '@/types/property';

import { PropertyModerationBanner } from '../PropertyModerationBanner';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const api = doublerLApi();
const RESOUMETTRE = '/api/properties/12/resubmit';
const bien = (extra: object = {}) =>
  ({ id: 12, status: 'rejected', rejection_reason: 'Photos floues.', ...extra }) as unknown as PropertyDetail;
const ecran = (property: PropertyDetail) => (
  <ToastProvider>
    <PropertyModerationBanner property={property} />
    <Toaster />
  </ToastProvider>
);
const bouton = () => screen.getByRole('button', { name: 'Renvoyer pour validation' });

beforeEach(() => refresh.mockReset());

describe('bien refusé — « Renvoyer pour validation »', () => {
  it('au succès : la page se relit, un message le dit, et le bouton ne se rappuie pas', async () => {
    api.sur('POST', RESOUMETTRE, { data: { id: 12, status: 'pending_review' } });
    const { rerender } = rendre(ecran(bien()));

    await userEvent.click(bouton());

    expect(await screen.findByText('Renvoyé pour validation.')).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(bouton()).toBeDisabled();

    // La page relue rend le bien en file ; refusé une seconde fois, il se renvoie de nouveau.
    rerender(ecran(bien({ status: 'pending_review' })));
    expect(screen.queryByRole('button', { name: 'Renvoyer pour validation' })).toBeNull();
    rerender(ecran(bien()));
    expect(bouton()).toBeEnabled();
  });

  it('au refus : le motif rendu par l\'API, aucune relecture, et le bouton revient', async () => {
    api.refuser('POST', RESOUMETTRE, 422, { code: 'property.resubmit_not_rejected', message: 'Ce bien n\'est pas refusé.' });
    rendre(ecran(bien()));

    await userEvent.click(bouton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Ce bien n\'est pas refusé.');
    expect(refresh).not.toHaveBeenCalled();
    await waitFor(() => expect(bouton()).toBeEnabled());
  });

  it('sans motif lisible : le texte de repli', async () => {
    api.refuser('POST', RESOUMETTRE, 422, {});
    rendre(ecran(bien()));

    await userEvent.click(bouton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Erreur lors de la resoumission. Veuillez réessayer.');
  });
});

/** TCK-4020 (P348.01) — un bien retiré par la plateforme ne dit que le motif de la liste. */
describe('bien retiré par la plateforme', () => {
  it.each([
    ['avec un motif de la liste', { platform_hold: { reason_code: 'fraud' }, rejection_reason: null }, 'Annonce retirée du site par la plateforme', 'Motif : Fraude ou arnaque'],
    ['sans motif', { platform_hold: { reason_code: null }, rejection_reason: null }, 'Annonce retirée du site par la plateforme', null],
    ['refusé après le verrou', { platform_hold: { reason_code: 'fraud' }, rejection_reason: 'Photos floues.' }, 'Publication refusée', 'Photos floues.'],
    ['refusé', { platform_hold: null }, 'Publication refusée', 'Photos floues.'],
  ])('%s', (_cas, extra, titre, motif) => {
    rendre(ecran(bien(extra)));

    const lignes = [...screen.getByText(titre).parentElement!.querySelectorAll('p')].map((p) => p.textContent);
    expect(lignes).toEqual(motif === null ? [titre] : [titre, motif]);
  });
});
