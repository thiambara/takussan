import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SearchPreferencesForm } from '../SearchPreferencesForm';
import { withIntl } from '@/test/intl';
import type { SavedSearch } from '@/lib/queries/saved-searches';

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ token: 'test-token' }),
}));

function mockFetch(response: { ok?: boolean; status?: number; payload: unknown }) {
  const fakeResponse = {
    ok: response.ok ?? true,
    status: response.status ?? 200,
    json: async () => response.payload,
    text: async () => JSON.stringify(response.payload),
  };
  const spy = vi.fn(async (..._args: Parameters<typeof fetch>) => fakeResponse);
  vi.stubGlobal('fetch', spy);
  return spy;
}

function renderForm(props: {
  initial: SavedSearch | null;
  emailVerified: boolean;
}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(withIntl(
    <QueryClientProvider client={queryClient}>
      <SearchPreferencesForm {...props} />
    </QueryClientProvider>,
  ));
}

const SAMPLE: SavedSearch = {
  id: 42,
  user_id: 1,
  name: 'Mes préférences',
  criteria: { type: ['apartment'], cities: ['Dakar'], price_max: 200_000 },
  notification_frequency: 'daily',
  is_active: true,
  results_count: 0,
  created_at: '2026-05-03T00:00:00Z',
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('<SearchPreferencesForm>', () => {
  it('renders empty state when no SavedSearch provided', () => {
    renderForm({ initial: null, emailVerified: true });
    expect(screen.getByTestId('pref-budget')).toHaveValue('');
    expect(screen.getByTestId('pref-cities')).toHaveValue('');
    expect(screen.getByTestId('pref-alerts-toggle')).not.toBeChecked();
  });

  it('hydrates form fields from an existing SavedSearch', () => {
    renderForm({ initial: SAMPLE, emailVerified: true });
    expect(screen.getByTestId('pref-budget')).toHaveValue('200000');
    expect(screen.getByTestId('pref-cities')).toHaveValue('Dakar');
    expect(screen.getByTestId('pref-type-apartment')).toBeChecked();
    expect(screen.getByTestId('pref-alerts-toggle')).toBeChecked();
  });

  it('disables the alerts toggle when email is not verified', () => {
    renderForm({ initial: SAMPLE, emailVerified: false });
    expect(screen.getByTestId('pref-alerts-toggle')).toBeDisabled();
    expect(screen.getByTestId('pref-alerts-unverified')).toBeInTheDocument();
    // TCK-632 — vers les coordonnées, qui ajoutent l'adresse d'un compte ouvert par téléphone.
    expect(screen.getByRole('link', { name: 'Vérifier mon email' })).toHaveAttribute(
      'href',
      '/app/profile/contact',
    );
  });

  it('creates a SavedSearch via POST when none exists', async () => {
    const user = userEvent.setup();
    const fetchSpy = mockFetch({
      payload: { data: { ...SAMPLE, id: 99, criteria: { type: ['apartment'] } } },
      status: 201,
    });

    renderForm({ initial: null, emailVerified: true });
    await user.click(screen.getByTestId('pref-type-apartment'));
    await user.click(screen.getByTestId('pref-save'));

    await waitFor(() =>
      expect(screen.getByTestId('pref-feedback')).toHaveTextContent(
        /préférences enregistrées/i,
      ),
    );

    const call = fetchSpy.mock.calls[0];
    expect(String(call[0])).toContain('/api/saved-searches');
    expect((call[1] as RequestInit).method).toBe('POST');
    const body = JSON.parse(((call[1] as RequestInit).body as string) ?? '{}');
    expect(body.name).toBe('Mes préférences');
    expect(body.criteria.type).toEqual(['apartment']);
    expect(body.notification_frequency).toBe('off');
  });

  it('updates existing SavedSearch via PATCH and forces frequency=off when alerts toggled off', async () => {
    const user = userEvent.setup();
    const fetchSpy = mockFetch({
      payload: { data: { ...SAMPLE, notification_frequency: 'off' } },
    });

    renderForm({ initial: SAMPLE, emailVerified: true });
    await user.click(screen.getByTestId('pref-alerts-toggle'));
    await user.click(screen.getByTestId('pref-save'));

    await waitFor(() =>
      expect(screen.getByTestId('pref-feedback')).toHaveTextContent(
        /préférences enregistrées/i,
      ),
    );

    const call = fetchSpy.mock.calls[0];
    expect(String(call[0])).toContain('/api/saved-searches/42');
    expect((call[1] as RequestInit).method).toBe('PATCH');
    const body = JSON.parse(((call[1] as RequestInit).body as string) ?? '{}');
    expect(body.notification_frequency).toBe('off');
  });

  // TCK-3993 (P347.01) — l'adresse vérifiée n'est exigée que pour ACTIVER les alertes (TCK-136).
  describe('la fréquence ne part que si on y a touché', () => {
    async function corpsApres(emailVerified: boolean, geste: (user: ReturnType<typeof userEvent.setup>) => Promise<void>) {
      const user = userEvent.setup();
      const fetchSpy = mockFetch({ payload: { data: SAMPLE } });
      renderForm({ initial: SAMPLE, emailVerified });
      await geste(user);
      await user.click(screen.getByTestId('pref-save'));
      await waitFor(() => expect(screen.getByTestId('pref-feedback')).toHaveTextContent(/préférences enregistrées/i));
      return JSON.parse(((fetchSpy.mock.calls[0][1] as RequestInit).body as string) ?? '{}');
    }

    it.each([
      ['non vérifiée', false],
      ['vérifiée', true],
    ])('adresse %s, seul le budget changé : la clé est absente, l’alerte reste active', async (_cas, emailVerified) => {
      const body = await corpsApres(emailVerified, async (user) => {
        await user.clear(screen.getByTestId('pref-budget'));
        await user.type(screen.getByTestId('pref-budget'), '250000');
      });
      expect(body.criteria.price_max).toBe(250_000);
      expect(body).not.toHaveProperty('notification_frequency');
    });

    it('la fréquence changée part', async () => {
      const body = await corpsApres(true, async (user) => {
        await user.click(screen.getByTestId('pref-alerts-frequency'));
        await user.click(await screen.findByRole('option', { name: /semaine|hebdo/i }));
      });
      expect(body.notification_frequency).toBe('weekly');
    });
  });

  // TCK-1839 (P185.01) — le profil édite une alerte que la recherche a pu enregistrer avec toutes
  // ses clés : il ne remplace que `contract_type`, `type`, `cities` et `price_max`, et garde les autres.
  describe('édition d\'une alerte enregistrée depuis la recherche', () => {
    const ALERTE: SavedSearch = {
      ...SAMPLE,
      id: 7,
      criteria: {
        contract_type: 'rent',
        city: 'Dakar',
        region: 'Dakar',
        bedrooms: 3,
        price_min: 100_000,
        price_max: 300_000,
        type: ['apartment'],
        furnished: true,
      },
    };

    async function enregistrer(initial: SavedSearch, saisir?: (user: ReturnType<typeof userEvent.setup>) => Promise<void>) {
      const user = userEvent.setup();
      const fetchSpy = mockFetch({ payload: { data: initial } });
      renderForm({ initial, emailVerified: true });
      if (saisir) await saisir(user);
      await user.click(screen.getByTestId('pref-save'));
      await waitFor(() =>
        expect(screen.getByTestId('pref-feedback')).toHaveTextContent(/préférences enregistrées/i),
      );
      const call = fetchSpy.mock.calls[0];
      expect((call[1] as RequestInit).method).toBe('PATCH');
      return JSON.parse(((call[1] as RequestInit).body as string) ?? '{}');
    }

    it('sans modification, « Enregistrer » est inactif et rien ne part (TCK-2635)', async () => {
      const user = userEvent.setup();
      const fetchSpy = mockFetch({ payload: { data: ALERTE } });
      renderForm({ initial: ALERTE, emailVerified: true });
      expect(screen.getByTestId('pref-save')).toBeDisabled();
      await user.click(screen.getByTestId('pref-save'));
      expect(fetchSpy).not.toHaveBeenCalled();
      // Une saisie annulée n'est pas une modification.
      await user.type(screen.getByTestId('pref-cities'), 'x');
      expect(screen.getByTestId('pref-save')).toBeEnabled();
      await user.type(screen.getByTestId('pref-cities'), '{Backspace}');
      expect(screen.getByTestId('pref-save')).toBeDisabled();
    });

    it('n’enregistrer que les alertes laisse les critères inchangés', async () => {
      const body = await enregistrer(ALERTE, async (user) => {
        await user.click(screen.getByTestId('pref-alerts-toggle'));
      });
      expect(body.criteria).toEqual(ALERTE.criteria);
      expect(body.notification_frequency).toBe('off');
    });

    it('changer les villes écrit `cities`, retire `city` et garde les autres critères', async () => {
      const body = await enregistrer(ALERTE, async (user) => {
        await user.clear(screen.getByTestId('pref-cities'));
        await user.type(screen.getByTestId('pref-cities'), 'Thiès, Mbour');
      });
      expect(body.criteria).toEqual({
        contract_type: 'rent',
        region: 'Dakar',
        bedrooms: 3,
        price_min: 100_000,
        price_max: 300_000,
        type: ['apartment'],
        furnished: true,
        cities: ['Thiès', 'Mbour'],
      });
    });

    it('un champ vidé retire sa clé, sans toucher aux autres', async () => {
      const body = await enregistrer(ALERTE, async (user) => {
        await user.clear(screen.getByTestId('pref-budget'));
        await user.click(screen.getByTestId('pref-type-apartment'));
      });
      expect(body.criteria).toEqual({
        contract_type: 'rent',
        city: 'Dakar',
        region: 'Dakar',
        bedrooms: 3,
        price_min: 100_000,
        furnished: true,
      });
    });

    it('vider les villes retire `city` et n\'écrit pas `cities`', async () => {
      const body = await enregistrer(ALERTE, async (user) => {
        await user.clear(screen.getByTestId('pref-cities'));
      });
      expect(body.criteria).not.toHaveProperty('city');
      expect(body.criteria).not.toHaveProperty('cities');
      expect(body.criteria.contract_type).toBe('rent');
    });

    // TCK-3898 (P332.08) — l'alerte montre son contrat, et le garde tant qu'on n'y touche pas.
    it('une location modifiée sur le budget reste une location', async () => {
      const body = await enregistrer(ALERTE, async (user) => {
        expect(screen.getByRole('radio', { name: 'Louer' })).toBeChecked();
        await user.clear(screen.getByTestId('pref-budget'));
        await user.type(screen.getByTestId('pref-budget'), '250000');
      });
      expect(body.criteria).toEqual({ ...ALERTE.criteria, price_max: 250_000 });
    });

    it('« Les deux » retire `contract_type`, et lui seul', async () => {
      const body = await enregistrer(ALERTE, async (user) => {
        await user.click(screen.getByRole('radio', { name: 'Les deux' }));
      });
      const { contract_type: _contrat, ...reste } = ALERTE.criteria as Record<string, unknown>;
      expect(body.criteria).toEqual(reste);
    });
  });

  // TCK-3898 (P332.08) — sans ce choix, un budget d'achat ne rendait que des loyers.
  describe('louer ou acheter, dans une alerte neuve', () => {
    async function creer(choix?: string) {
      const user = userEvent.setup();
      const fetchSpy = mockFetch({ payload: { data: SAMPLE }, status: 201 });
      renderForm({ initial: null, emailVerified: true });
      expect(screen.getByRole('radio', { name: 'Les deux' })).toBeChecked();
      if (choix) await user.click(screen.getByRole('radio', { name: choix }));
      await user.click(screen.getByTestId('pref-type-apartment'));
      await user.click(screen.getByTestId('pref-save'));
      await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
      return JSON.parse(((fetchSpy.mock.calls[0][1] as RequestInit).body as string) ?? '{}').criteria;
    }

    it.each([
      ['Acheter', { contract_type: 'sale', type: ['apartment'] }],
      ['Louer', { contract_type: 'rent', type: ['apartment'] }],
      [undefined, { type: ['apartment'] }],
    ])('%s', async (choix, attendu) => {
      expect(await creer(choix)).toEqual(attendu);
    });
  });
});
