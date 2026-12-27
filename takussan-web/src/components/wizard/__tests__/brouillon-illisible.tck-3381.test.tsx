import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ToastProvider } from '@/components/ui/toast';
import { withIntl } from '@/test/intl';
import { avecRequetes } from '@/test/requetes';

/**
 * TCK-3381 (P285.01) — les assistants, avec le VRAI `useWizardDraft` : une lecture du brouillon en 500 se dit avec
 * « Réessayer », le formulaire vierge ne s'offre pas, et rien ne s'écrit. Chaque cas a son témoin : relu, le brouillon
 * revient en entier.
 */
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() }) }));
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, first_name: 'Fatou', phone: '+221775305678', phone_verified_at: '2026-01-01T00:00:00Z', roles: [] },
    token: 'jeton',
    refreshUser: vi.fn(),
  }),
}));
vi.mock('@/components/property-form/useReferentielGeo', () => import('@/test/doublure-referentiel-geo'));
vi.mock('@/components/map/LocationPickerMapLoader', () => ({ LocationPickerMapLoader: () => null }));
// L'écran 2 de l'agent : ce que l'assistant lui donne, sans ses lectures.
vi.mock('@/components/onboarding/invite/ProspectDeLAgent', () => ({
  SPECIALISATIONS: ['residential'],
  ProspectDeLAgent: ({ zones }: { readonly zones: { readonly zones: readonly string[] } }) => (
    <p data-testid="zones">{zones.zones.join(', ') || 'aucune'}</p>
  ),
}));

import { UpgradeRequestForm } from '@/components/agency/UpgradeRequestForm';
import { AgentOnboardingWizard } from '@/components/onboarding/AgentOnboardingWizard';
import { PropertyWizard } from '@/components/property-form/PropertyWizard';
import { WizardReprenable } from '../WizardReprenable';

let lecture: number;
let brouillon: { step: number; data: Record<string, unknown> };
let ecritures: string[];

beforeEach(() => {
  lecture = 500;
  ecritures = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      if (!String(url).includes('/api/me/wizard-drafts/')) return new Response('{"data":[]}', { status: 200 });
      const methode = init.method ?? 'GET';
      if (methode !== 'GET') ecritures.push(methode);
      if (methode === 'GET' && lecture !== 200) return new Response('{}', { status: lecture });
      return new Response(JSON.stringify({ data: { id: 1, key: 'k', updated_at: null, ...brouillon } }), { status: 200 });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const monter = (enfant: ReactNode) => render(avecRequetes(withIntl(<ToastProvider>{enfant}</ToastProvider>)));

/** L'échec est à l'écran, aucun champ n'est offert, et rien ne s'écrit passé l'attente de 800 ms. */
async function echecDit() {
  expect(await screen.findByText('Une erreur est survenue')).toBeInTheDocument();
  expect(screen.queryAllByRole('textbox')).toHaveLength(0);
  await act(async () => void (await new Promise((r) => setTimeout(r, 900))));
  expect(ecritures).toEqual([]);
}
const reessayer = () => {
  lecture = 200;
  fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
};

describe('TCK-3381 — un brouillon illisible ne passe pas pour vide', () => {
  it('assistant reprenable', async () => {
    brouillon = { step: 0, data: { titre: 'Villa' } };
    monter(
      <WizardReprenable<{ titre: string }>
        storageKey="host-individual-wizard"
        initialData={{ titre: '' }}
        onComplete={vi.fn()}
        steps={[
          {
            id: 'titre',
            title: 'Titre',
            render: ({ data, setData }) => <input aria-label="titre" value={data.titre} onChange={(e) => setData({ titre: e.target.value })} />,
          },
        ]}
      />,
    );
    await echecDit();
    reessayer();
    await waitFor(() => expect(screen.getByLabelText('titre')).toHaveValue('Villa'));
  });

  it('agent invité : ses zones enregistrées ne se montrent jamais vides', async () => {
    brouillon = {
      step: 1,
      data: { phone: { number: '+221775305678', code: '', verified: true }, specialization: { value: 'residential', zones: ['Almadies', 'Ngor'], saved: true } },
    };
    monter(<AgentOnboardingWizard agentProfileId={11} />);
    await echecDit();
    expect(screen.queryByTestId('zones')).not.toBeInTheDocument();
    reessayer();
    expect(await screen.findByTestId('zones')).toHaveTextContent('Almadies, Ngor');
  });

  it('demande de passage en agence', async () => {
    brouillon = { step: 0, data: { company_legal_name: 'Teranga SARL' } };
    monter(<UpgradeRequestForm agencyId={3} />);
    await echecDit();
    reessayer();
    await waitFor(() => expect(screen.getByDisplayValue('Teranga SARL')).toBeInTheDocument());
  });

  it('dépôt d’un bien', async () => {
    brouillon = { step: 0, data: { type: 'villa' } };
    monter(<PropertyWizard />);
    await echecDit();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    reessayer();
    await waitFor(() => expect(screen.getByRole('radio', { name: /villa/i })).toBeChecked());
  });
});
