/**
 * TCK-3495 (P287.07) — un toast d'erreur reste jusqu'à sa fermeture ; les autres partent à leur terme ; un même refus
 * répété ne s'empile pas. Un toast de cinq secondes levé sous un dialogue ne se lisait ni ne se fermait au clavier.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';

import { ToastProvider, Toaster, useToast } from '../toast';

type Avis = Parameters<ReturnType<typeof useToast>['add']>[0];

let lever: (avis: Avis) => string;
function Prise() {
  const toast = useToast();
  // Gardée au premier rendu : un geste asynchrone tient, lui aussi, une fermeture d'avant le toast.
  lever ??= toast.add;
  return null;
}

const monter = () => {
  lever = undefined as never;
  render(
    withIntl(
      <ToastProvider>
        <Prise />
        <Toaster />
      </ToastProvider>,
    ),
  );
};
const passer = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const lancer = async (avis: Avis) => {
  await act(async () => void lever(avis));
  await passer(50);
};

beforeEach(() => {
  vi.useFakeTimers();
  monter();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('la durée d’un toast', () => {
  it('une erreur est encore là après 60 s, et se ferme par sa croix', async () => {
    await lancer({ title: 'Refusé', description: 'Déjà validé.', type: 'error' });
    await passer(60_000);
    expect(screen.getByText('Refusé')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Fermer la notification'));
    await passer(1_000);
    expect(screen.queryByText('Refusé')).toBeNull();
  });

  it.each(['success', 'info', 'warning', undefined])('un toast « %s » part à son terme', async (type) => {
    await lancer({ title: 'Avis', type });
    await passer(4_000);
    expect(screen.getByText('Avis')).toBeInTheDocument();
    await passer(2_000);
    expect(screen.queryByText('Avis')).toBeNull();
  });

  it('une durée demandée l’emporte, sur une erreur aussi', async () => {
    await lancer({ title: 'Refusé', type: 'error', timeout: 8_000 });
    await passer(7_000);
    expect(screen.getByText('Refusé')).toBeInTheDocument();
    await passer(2_000);
    expect(screen.queryByText('Refusé')).toBeNull();
  });
});

describe('un refus répété', () => {
  it('le même ne s’empile pas ; un autre, si ; un succès répété s’affiche deux fois, comme avant', async () => {
    await lancer({ title: 'Refusé', description: 'Déjà validé.', type: 'error' });
    await lancer({ title: 'Refusé', description: 'Déjà validé.', type: 'error' });
    expect(screen.getAllByText('Refusé')).toHaveLength(1);

    await lancer({ title: 'Refusé', description: 'Bien retiré.', type: 'error' });
    expect(screen.getAllByText('Refusé')).toHaveLength(2);

    await passer(60_000);
    await lancer({ title: 'Fait', type: 'success' });
    await lancer({ title: 'Fait', type: 'success' });
    expect(screen.getAllByText('Fait')).toHaveLength(2);
  });

  it('fermé, le même refus se redit', async () => {
    await lancer({ title: 'Refusé', type: 'error' });
    fireEvent.click(screen.getByLabelText('Fermer la notification'));
    await lancer({ title: 'Refusé', type: 'error' });
    await passer(1_000);
    expect(screen.getAllByText('Refusé')).toHaveLength(1);
  });

  it('trois toasts au plus à l’écran : une erreur poussée dehors revient quand un autre se ferme', async () => {
    for (const n of [1, 2, 3, 4]) await lancer({ title: `Refus ${n}`, type: 'error' });
    const racine = screen.getByText('Refus 1').closest('.rounded-xl')!;
    expect(racine).toHaveAttribute('data-limited');
    expect(racine).toHaveClass('data-limited:hidden');

    fireEvent.click(screen.getAllByLabelText('Fermer la notification')[0]!);
    await passer(1_000);
    expect(screen.queryByText('Refus 4')).toBeNull();
    expect(racine).not.toHaveAttribute('data-limited');
  });
});
