/**
 * TCK-3254 (P270.02, ADR-0133 § 13) — au téléphone, la barre basse du tunnel de réservation se pose sur le clavier :
 * « Recevoir le code », puis « Confirmer et envoyer la demande », restent sous les yeux pendant la frappe.
 *
 * jsdom n'a pas de géométrie : ce fichier garde l'abonnement à la mesure et le réglage que le CSS lit.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { rendre } from '@/test/rendu';
import type { PropertyDetail } from '@/types/property';
import { BookingTunnel } from '../BookingTunnel';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('../useNuitsPrises', () => ({ useNuitsPrises: () => ({ plages: [], etat: 'chargement' }) }));
vi.mock('@/lib/connexion-telephone', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/connexion-telephone')>()),
  connexionParTelephoneActive: async () => true,
  demanderCodeTelephone: async () => ({ attente: 60, codeApercu: null }),
}));

const BIEN = {
  id: 7, slug: 'bien-7', title: 'Studio vue mer', price: 20_000, currency: 'XOF', contract_type: 'rent', rent_period: 'daily',
  main_photo_url: null, location: { city: 'Dakar', quarter: 'Ngor' }, owner: null, primary_contact: null,
} as unknown as PropertyDetail;

const racine = document.documentElement;
const avantMedia = window.matchMedia;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
  window.matchMedia = ((requete: string) => ({
    matches: requete.includes('coarse'), media: requete, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});
afterEach(() => {
  vi.useRealTimers();
  window.matchMedia = avantMedia;
});

/** La barre basse : le dernier bouton de ce nom (le premier est celui du bureau, dans le flux). */
function barreDe(nom: string): HTMLElement {
  return screen.getAllByRole('button', { name: nom }).at(-1)!.closest<HTMLElement>('.sticky')!;
}
const EN_SAISIE = ['max-lg:saisie:bottom-[var(--clavier,0px)]', 'max-lg:saisie:pb-3'];

describe('TCK-3254 — le tunnel de réservation au-dessus du clavier', () => {
  it('le numéro puis le code : la saisie est publiée, et la barre porte son réglage, prix compris', async () => {
    rendre(<BookingTunnel property={BIEN} sejourInitial={{ debut: '2026-12-13', fin: '2026-12-16', personnes: 2 }} />, { compte: null });

    const numero = await screen.findByLabelText('Votre numéro');
    expect(racine.dataset.saisie).toBeUndefined();
    act(() => numero.focus());
    expect(racine.dataset.saisie).toBe('ouvert');
    expect(barreDe('Recevoir le code')).toHaveClass('bottom-0', ...EN_SAISIE);
    expect(barreDe('Recevoir le code')).toHaveTextContent(/60\s000/);

    fireEvent.change(numero, { target: { value: '771234567' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Recevoir le code' }).at(-1)!);

    const code = await screen.findByLabelText('Code reçu par SMS');
    // Le focus vient d'un effet, après l'affichage du champ : on l'attend.
    await waitFor(() => expect(code).toHaveFocus());
    expect(racine.dataset.saisie).toBe('ouvert');
    expect(barreDe('Confirmer et envoyer la demande')).toHaveClass(...EN_SAISIE);
  });

  it('le champ focalisé est ramené en vue, au-dessus de la barre', async () => {
    const vers = vi.fn();
    const avant = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = vers;
    try {
      rendre(<BookingTunnel property={BIEN} sejourInitial={{ debut: '2026-12-13', fin: '2026-12-16', personnes: 2 }} />, { compte: null });
      const numero = await screen.findByLabelText('Votre numéro');
      act(() => numero.focus());
      expect(vers).toHaveBeenCalledWith({ block: 'nearest' });
      expect(vers.mock.contexts.at(-1)).toBe(numero);
      // La marge de défilement du champ compte la barre et le clavier ; la cale laisse de quoi défiler jusque-là.
      expect(numero.closest('[data-slot="tunnel-corps"]')).toHaveClass(
        'max-lg:saisie:pb-[calc(var(--clavier,0px)+var(--spacing)*8)]',
        'max-lg:saisie:[&_:is(input,textarea)]:scroll-mb-[calc(var(--clavier,0px)+var(--spacing)*30)]',
      );
    } finally {
      HTMLElement.prototype.scrollIntoView = avant;
    }
  });
});
