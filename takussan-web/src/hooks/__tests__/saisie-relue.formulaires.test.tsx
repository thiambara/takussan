import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FicheDeLAgence } from '@/components/admin-agency/fiche/FicheDeLAgence';
import { AgencyRoleEditor } from '@/components/admin/roles/AgencyRoleEditor';
import { PanneauDuPlan } from '@/components/admin/super/abonnements/PanneauDuPlan';
import { PageDesParametres } from '@/components/admin/super/platform-settings';
import { CustomerForm } from '@/components/customer-form';
import { PropertyForm } from '@/components/property-form/PropertyForm';
import { ToastProvider } from '@/components/ui/toast';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { estIgnoreParGit } from '@/test/ignores-git.mjs';
import { enveloppeDeTest, rendre } from '@/test/rendu';
import type { Agency } from '@/types/agency';
import type { AgencyRole } from '@/types/agency-role';
import type { CustomerDetail } from '@/types/customer';
import type { PropertyDetail } from '@/types/property';
import type { Plan } from '@/types/super-admin';

/**
 * TCK-3579 (P303.09) — **le test commun des formulaires relus** : chaque formulaire qui prend la brique
 * (`lib/saisie-relue`, `useSaisieRelue`, `useFormulaireRelu`) passe les mêmes cas. Un formulaire neuf qui la prend s'ajoute à
 * `FORMULAIRES` ; le recensement du bas rougit tant qu'il n'y est pas.
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/app/actions/admin-agency', () => ({
  updateAgencyAction: vi.fn(),
  uploadAgencyLogoAction: vi.fn(),
  confirmPayoutThresholdAction: vi.fn(),
  regenerateAgencyWatermarksAction: vi.fn(),
}));

vi.mock('@/app/actions/dashboard-properties', () => ({ updatePropertyAction: vi.fn(), setPropertyTagsAction: vi.fn() }));
vi.mock('@/app/actions/dashboard-customers', () => ({ createCustomerAction: vi.fn(), updateCustomerAction: vi.fn() }));
vi.mock('@/components/property-form/useReferentielGeo', () => import('@/test/doublure-referentiel-geo'));
vi.mock('@/components/map/LocationPickerMapLoader', () => ({ LocationPickerMapLoader: () => null }));

const api = doublerLApi();
beforeEach(() => {
  api.sur('GET', '/api/agencies/7/kyc', { data: null });
  api.sur('GET', '/api/capabilities', { data: { domains: [], total: 0, platform_reserved: [] } });
  api.sur('GET', '/api/admin/ai/usages', { data: [], meta: { usd_to_xof: 600 } });
});

const AGENCE = {
  id: 7, name: 'Dakar Immo', slug: 'dakar-immo', kind: 'standard', license_number: null, description: null, email: null,
  phone: null, website: null, commission_rate: 5, currency: 'XOF', is_verified: true, status: 'active', logo_url: null,
  settings: null, primary_admin_id: null,
} as Agency;

const ROLE = {
  id: 7, agency_id: 1, name: '', base_profile_type: 'agent', description: null, is_system: false, is_clonable: true,
  capabilities: [], profiles_count: 2,
} as AgencyRole;

const PLAN = {
  id: 1, code: 'pro', label: 'Pro', description: null, monthly_price_xof: 50_000, platform_fee_pct: 3, trial_days: 0, limits: {},
  is_active: true, sort_order: 1, agencies_count: 0, trialing_count: 0, past_due_count: 0, fee_override_count: 0,
  monthly_revenue: '0.00', created_at: null, updated_at: null,
} as Plan;

const BIEN = {
  id: 7, title: '', type: 'house', contract_type: 'sale', price: 85_000_000, currency: 'XOF', location: { city: 'Dakar' }, tags: [],
} as unknown as PropertyDetail;

const CLIENT = {
  id: 7, first_name: 'Awa', last_name: 'Diop', email: null, phone: '+221771234567', status: 'active', pipeline_stage: 'lead',
  occupation: null, id_type: null, id_number_masked: null, locale: null,
} as unknown as CustomerDetail;

/** Le formulaire retient-il la page (P08.06) ? C'est ainsi que la fiche client annonce une modification. */
function retientLaPage(): boolean {
  const depart = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(depart);
  return depart.defaultPrevented;
}

const reglages = (value: number) => ({
  data: {
    limits: [{
      key: 'platform.session_max_minutes', category: 'limits', type: 'integer', value, default_value: 480, options: null,
      nullable: false, public: false, requires_restart: false, updated_at: null, updated_by: null,
    }],
  },
});

interface Formulaire {
  readonly nom: string;
  /** Le fichier qui prend la brique, depuis `src/`. */
  readonly fichier: string;
  readonly champ: string;
  readonly avant: string;
  readonly apres: string;
  readonly saisie: string;
  /** Monte le formulaire sur la valeur `avant`, et rend de quoi le relire avec une autre. */
  readonly monter: (avant: string) => (valeur: string) => Promise<void>;
  /** L'écran annonce-t-il une modification ? */
  readonly annonce: () => boolean;
}

/** Un formulaire qui reçoit sa lecture en prop : la relecture est un rendu avec un objet neuf. */
function parProp(element: (valeur: string) => ReactNode, options: Parameters<typeof enveloppeDeTest>[0] = {}) {
  return (avant: string) => {
    const { Enveloppe } = enveloppeDeTest(options);
    const { rerender } = render(<Enveloppe>{element(avant)}</Enveloppe>);
    return async (valeur: string) => {
      rerender(<Enveloppe>{element(valeur)}</Enveloppe>);
    };
  };
}

const FORMULAIRES: readonly Formulaire[] = [
  {
    nom: 'les réglages de la plateforme',
    fichier: 'components/admin/super/platform-settings.tsx',
    champ: 'Durée maximale d’une session opérateur',
    avant: '480',
    apres: '600',
    saisie: '300',
    monter: (avant) => {
      let valeur = avant;
      api.sur('GET', '/api/admin/settings', () => reglages(Number(valeur)));
      const { client } = rendre(<PageDesParametres />, { gestes: SUPER_ADMIN });
      return async (suivante) => {
        valeur = suivante;
        await act(() => client.refetchQueries({ queryKey: ['super-admin', 'platform-settings'] }));
      };
    },
    annonce: () => screen.queryByTestId('barre-d-enregistrement') !== null,
  },
  {
    nom: 'un rôle d’agence',
    fichier: 'components/admin/roles/AgencyRoleEditor.tsx',
    champ: 'Nom du rôle',
    avant: 'Agent senior',
    apres: 'Agent relu',
    saisie: 'Agent confirmé',
    monter: parProp((name) => <AgencyRoleEditor agencyId={1} role={{ ...ROLE, name }} canEdit />),
    annonce: () => !(screen.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled,
  },
  {
    nom: 'la fiche de l’agence',
    fichier: 'components/admin-agency/fiche/FicheDeLAgence.tsx',
    champ: 'Téléphone',
    avant: '+221338210000',
    apres: '+221338210099',
    saisie: '+221338215555',
    monter: parProp((phone) => <FicheDeLAgence agency={{ ...AGENCE, phone }} vitrine={false} filigranes={false} origineSite="https://www.takussan.com" />),
    annonce: () => document.querySelector('[data-slot="barre-de-la-fiche"]') !== null,
  },
  {
    nom: 'le panneau d’un plan',
    fichier: 'components/admin/super/abonnements/PanneauDuPlan.tsx',
    champ: 'Nom',
    avant: 'Pro',
    apres: 'Pro relu',
    saisie: 'Pro confirmé',
    monter: parProp((label) => <ToastProvider><PanneauDuPlan plan={{ ...PLAN, label }} surFermer={() => {}} /></ToastProvider>, { gestes: SUPER_ADMIN }),
    annonce: () => !(screen.getByRole('button', { name: 'Enregistrer…' }) as HTMLButtonElement).disabled,
  },
  {
    nom: 'la fiche d’un bien',
    fichier: 'components/property-form/PropertyForm.tsx',
    champ: 'Titre',
    avant: 'Villa Almadies',
    apres: 'Villa relue',
    saisie: 'Villa rénovée',
    monter: parProp((title) => <ToastProvider><PropertyForm mode="edit" property={{ ...BIEN, title }} /></ToastProvider>),
    annonce: () => screen.queryByText('Aucune modification.') === null,
  },
  {
    nom: 'la fiche d’un client',
    fichier: 'components/customer-form/CustomerForm.tsx',
    champ: 'Profession',
    avant: 'Comptable',
    apres: 'Commerçante',
    saisie: 'Couturière',
    monter: parProp((occupation) => <CustomerForm mode="edit" customer={{ ...CLIENT, occupation }} />),
    annonce: retientLaPage,
  },
];

const LIGNE = /La valeur enregistrée a changé entre-temps/;

describe.each(FORMULAIRES)('un formulaire relu pendant qu’il est ouvert — $nom', (f) => {
  const champ = () => screen.getByLabelText(new RegExp(`^${f.champ}`));

  async function ouvrir() {
    const relire = f.monter(f.avant);
    await waitFor(() => expect(champ()).toHaveValue(f.avant));
    return relire;
  }
  async function saisir(user: ReturnType<typeof userEvent.setup>, valeur: string) {
    await user.clear(champ());
    await user.type(champ(), valeur);
  }

  it('valeur changée, champ non touché : il suit, sans modification annoncée ni message', async () => {
    const relire = await ouvrir();
    await relire(f.apres);
    await waitFor(() => expect(champ()).toHaveValue(f.apres));
    expect(f.annonce()).toBe(false);
    expect(screen.queryByText(LIGNE)).toBeNull();
  });

  it('valeur changée, champ touché : la saisie reste, la ligne le dit, et le geste reprend la valeur', async () => {
    const user = userEvent.setup();
    const relire = await ouvrir();
    await saisir(user, f.saisie);
    expect(screen.queryByText(LIGNE)).toBeNull();

    await relire(f.apres);
    expect(await screen.findByText(LIGNE)).toHaveTextContent(f.apres);
    expect(champ()).toHaveValue(f.saisie);
    expect(f.annonce(), '« Enregistrer » reste offert').toBe(true);

    await user.click(screen.getByRole('button', { name: 'Reprendre cette valeur' }));
    expect(champ()).toHaveValue(f.apres);
    expect(champ()).toHaveFocus();
    expect(f.annonce()).toBe(false);
    expect(screen.queryByText(LIGNE)).toBeNull();
  });

  it('relecture identique : la saisie reste, rien ne se dit', async () => {
    const user = userEvent.setup();
    const relire = await ouvrir();
    await saisir(user, f.saisie);
    await relire(f.avant);
    expect(champ()).toHaveValue(f.saisie);
    expect(screen.queryByText(LIGNE)).toBeNull();
  });

  it('la valeur enregistrée devient celle qu’on a tapée : rien à dire, et la frappe suivante n’accuse personne', async () => {
    const user = userEvent.setup();
    const relire = await ouvrir();
    await saisir(user, f.saisie);
    await relire(f.saisie);
    await waitFor(() => expect(f.annonce()).toBe(false));
    await user.type(champ(), '1');
    expect(f.annonce()).toBe(true);
    expect(screen.queryByText(LIGNE)).toBeNull();
  });
});

it('chaque formulaire qui prend la brique est dans ce test', () => {
  const racine = path.join(process.cwd(), 'src');
  const preneurs = (readdirSync(racine, { recursive: true }) as string[])
    .filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__') && !estIgnoreParGit(path.join(racine, f)))
    .filter((f) => !['lib/saisie-relue.ts', 'hooks/useSaisieRelue.ts', 'hooks/useFormulaireRelu.ts'].includes(f))
    .filter((f) => /\b(useSaisieRelue|useFormulaireRelu|suivreLaRelecture)[<(]/.test(readFileSync(path.join(racine, f), 'utf8')));
  expect(preneurs.sort()).toEqual(FORMULAIRES.map((f) => f.fichier).sort());
});
