/**
 * TCK-3678 (P316.03) — la fin d'un envoi : l'écran encore là navigue ; l'écran quitté laisse la personne où elle est,
 * et l'avis « C’est enregistré » porte le lien.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider, Toaster } from '@/components/ui/toast';
import { rendre } from '@/test/rendu';

const routeur = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => routeur, usePathname: () => '/app' }));

import { useFinDEnvoi, type OptionsDeFinDEnvoi } from '../useFinDEnvoi';

let enVol: PromiseWithResolvers<OptionsDeFinDEnvoi | undefined>;

function Ecran() {
  const finDEnvoi = useFinDEnvoi();
  return (
    <button type="button" onClick={() => void enVol.promise.then((options) => finDEnvoi('/app/customers/9', options))}>
      envoyer
    </button>
  );
}

function Coque() {
  const [la, setLa] = useState(true);
  return (
    <ToastProvider>
      <button type="button" onClick={() => setLa(false)}>ailleurs</button>
      {la ? <Ecran /> : <p>un autre écran</p>}
      <Toaster />
    </ToastProvider>
  );
}

const monter = (locale: 'fr' | 'en' = 'fr') => {
  rendre(<StrictMode><Coque /></StrictMode>, { locale });
  fireEvent.click(screen.getByText('envoyer'));
};
const quitter = () => fireEvent.click(screen.getByText('ailleurs'));
/** La réponse arrive. */
const terminer = (options?: OptionsDeFinDEnvoi) => act(async () => enVol.resolve(options));

beforeEach(() => {
  enVol = Promise.withResolvers();
  routeur.push.mockReset();
  routeur.refresh.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('useFinDEnvoi', () => {
  it('écran encore là : la navigation, et la relecture demandée, sans avis', async () => {
    monter();
    await terminer({ rafraichir: true });
    expect(routeur.push).toHaveBeenCalledExactlyOnceWith('/app/customers/9');
    expect(routeur.refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('C’est enregistré')).toBeNull();
  });

  it('la relecture ne part que demandée', async () => {
    monter();
    await terminer();
    expect(routeur.push).toHaveBeenCalledTimes(1);
    expect(routeur.refresh).not.toHaveBeenCalled();
  });

  it.each([['fr', 'C’est enregistré', 'Ouvrir'], ['en', 'Saved', 'Open']] as const)(
    'écran quitté (%s) : ni navigation ni relecture ; l’avis et son lien',
    async (locale, titre, ouvrir) => {
      monter(locale);
      quitter();
      await terminer({ rafraichir: true });
      expect(routeur.push).not.toHaveBeenCalled();
      expect(routeur.refresh).not.toHaveBeenCalled();
      expect(screen.getByText(titre)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: ouvrir })).toHaveAttribute('href', '/app/customers/9');
    },
  );

  it('l’avis reste dix secondes', async () => {
    vi.useFakeTimers();
    monter();
    quitter();
    await terminer();
    await act(() => vi.advanceTimersByTimeAsync(9_500));
    expect(screen.getByText('C’est enregistré')).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(1_500));
    expect(screen.queryByText('C’est enregistré')).toBeNull();
  });

  it('un écran qui a déjà dit son succès n’est pas doublé', async () => {
    monter();
    quitter();
    await terminer({ dejaDit: true });
    expect(routeur.push).not.toHaveBeenCalled();
    expect(screen.queryByText('C’est enregistré')).toBeNull();
  });
});
