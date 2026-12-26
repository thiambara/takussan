import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, renderHook, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import userEvent from '@testing-library/user-event';

import { withIntl } from '@/test/intl';
import { avecRequetes } from '@/test/requetes';

/**
 * TCK-997 (P15.06, P50.01, lot C) — le choix du bailleur dans l'assistant de création. Le personnel
 * d'une agence `standard` choisit, facultativement, le bailleur au nom duquel il saisit le bien :
 * le choix part en `owner_id` dans le corps de la création, et sans choix la clé est ABSENTE (le
 * bien reste celui de l'agence, Q1). Le harnais reprend celui de
 * `PropertyWizard.publication.tck-633.test.tsx`.
 */

const requete = vi.hoisted(() => ({ useQuery: vi.fn() }));
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useQuery: (...a: unknown[]) => requete.useQuery(...a),
}));
// Le référentiel des villes est doublé, comme dans `PropertyWizard.test.tsx` : il est la seule autre
// lecture de l'assistant.
vi.mock('@/components/property-form/useReferentielGeo', () => import('@/test/doublure-referentiel-geo'));

const routeur = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => routeur }));

vi.mock('@/components/map/LocationPickerMapLoader', () => ({
  LocationPickerMapLoader: () => <div data-testid="carte" />,
}));

type Localisation = {
  city?: string;
  region?: string;
  country_code?: string;
  currency?: string;
} | null;

const geo = vi.hoisted(() => ({
  valeur: null as Localisation,
  loading: false,
}));
vi.mock('@/components/providers/UserLocationProvider', () => ({
  useUserLocation: () => ({ location: geo.valeur, loading: geo.loading }),
}));

const brouillon = vi.hoisted(() => ({
  etat: {
    isLoading: false,
    isSaving: false,
    error: null as Error | null,
    draft: null as { step: number; data: Record<string, unknown> | null } | null,
    save: vi.fn(),
    flush: vi.fn(),
    clear: vi.fn(),
  },
}));
vi.mock('@/hooks/useWizardDraft', () => ({ useWizardDraft: () => brouillon.etat }));

const reduction = vi.hoisted(() => ({
  reduirePhoto: vi.fn(async (f: File) => f),
  reduirePhotos: vi.fn(async (fs: readonly File[]) => [...fs]),
  reduirePhotosSousPlafond: vi.fn(async (fs: readonly File[]) => [...fs]),
}));
vi.mock('@/lib/reduire-photo', () => reduction);

vi.mock('@/app/actions/dashboard-properties', () => ({
  createPropertyAction: vi.fn(),
  setPropertyTagsAction: vi.fn(),
  updatePropertyVisibilityAction: vi.fn(),
  uploadPropertyPhotosAction: vi.fn(),
}));

const toast = vi.hoisted(() => ({ add: vi.fn() }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => toast }));

const pub = vi.hoisted(() => ({ publier: vi.fn(), contacts: vi.fn() }));
vi.mock('@/app/actions/publish-property', () => ({
  publishPropertyAction: (...a: unknown[]) => pub.publier(...a),
}));
vi.mock('@/app/actions/property-contacts', () => ({
  replacePropertyContactsAction: (...a: unknown[]) => pub.contacts(...a),
}));

const auth = vi.hoisted(() => ({ user: null as Record<string, unknown> | null }));
vi.mock('@/hooks/useProfiles', async () => (await import('@/test/espaces-du-compte')).SANS_ESPACE);
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: auth.user, setUser: vi.fn(), refreshUser: vi.fn() }),
}));

import { createPropertyAction, setPropertyTagsAction, uploadPropertyPhotosAction } from '@/app/actions/dashboard-properties';
import { PropertyWizard } from '../PropertyWizard';
import { ChoixDuBailleur } from '../ChoixDuBailleur';
import { avecBailleur, type PropertyCreatePayload } from '../payload';

const COMPLET = {
  title: 'Villa à Mbour', type: 'villa', contract_type: 'sale', price: 25000000,
  currency: 'XOF', city: 'Mbour', furnished: false, tag_ids: [],
};

/** Deux bailleurs actifs ; le troisième, invité sans compte, n'a pas de `user_id` à désigner. */
const BAILLEURS = {
  data: [
    { id: 501, user_id: 71, metadata: null, user: { id: 71, first_name: 'Bineta', last_name: 'Sarr', email: 'b@x.sn' } },
    { id: 502, user_id: 72, metadata: { first_name: 'Ousmane', last_name: 'Ba' }, user: { id: 72, first_name: '', last_name: '', email: '' } },
    { id: 503, user_id: null, metadata: { first_name: 'Invité', last_name: 'Sans compte' }, user: null },
  ],
};

const LIBELLE = 'Au nom de qui saisissez-vous ce bien ?';

async function allerAuBoutDepuisLePremierPas(choisir: string | null, agence: number | null = 3, illisible = false) {
  brouillon.etat.draft = { step: 0, data: COMPLET };
  const user = userEvent.setup();
  render(avecRequetes(withIntl(<PropertyWizard agenceDuChoixDuBailleur={agence} choixDuBailleurIllisible={illisible} />)));
  await screen.findByRole('progressbar', { value: { text: 'Étape 1 sur 6' } });
  if (choisir !== null) {
    await user.click(screen.getByRole('combobox', { name: LIBELLE }));
    await user.click(await screen.findByRole('option', { name: choisir }));
  }
  for (let etape = 2; etape <= 6; etape++) {
    await user.click(screen.getByRole('button', { name: /^continuer$/i }));
    await screen.findByRole('progressbar', { value: { text: `Étape ${etape} sur 6` } });
  }
  await user.click(screen.getByRole('button', { name: /publier/i }));
  await waitFor(() => expect(createPropertyAction).toHaveBeenCalledTimes(1));
  return vi.mocked(createPropertyAction).mock.calls[0][0] as PropertyCreatePayload;
}

beforeEach(() => {
  vi.clearAllMocks();
  brouillon.etat.isLoading = false;
  brouillon.etat.error = null;
  brouillon.etat.flush.mockResolvedValue({ ok: true, ecrit: true });
  brouillon.etat.clear.mockResolvedValue(undefined);
  // TCK-2601 — prénom ET nom (décision 1a) : l'auteur à qui il en manque un voit la feuille de compte avant toute écriture.
  auth.user = { id: 1, first_name: 'Awa', last_name: 'Diop', phone: '+221770000901', phone_verified_at: '2026-10-01T00:00:00Z', terms_accepted_at: null };
  requete.useQuery.mockImplementation(() => ({ data: BAILLEURS, isLoading: false }));
  vi.mocked(createPropertyAction).mockResolvedValue({ ok: true, data: { id: 42 } } as never);
  vi.mocked(setPropertyTagsAction).mockResolvedValue({ ok: true } as never);
  vi.mocked(uploadPropertyPhotosAction).mockResolvedValue({ ok: true } as never);
  pub.publier.mockResolvedValue({ ok: true, data: { id: 42, status: 'available' } });
  pub.contacts.mockResolvedValue({ ok: true });
});

describe('avecBailleur — le corps de la création', () => {
  const corps = { title: 'x' } as unknown as PropertyCreatePayload;

  it('sans choix, la clé `owner_id` est absente', () => {
    expect(avecBailleur(corps, null)).not.toHaveProperty('owner_id');
  });

  it('le bailleur choisi part en `owner_id`', () => {
    expect(avecBailleur(corps, 71)).toEqual({ title: 'x', owner_id: 71 });
  });
});

describe('ChoixDuBailleur — la liste proposée', () => {
  it('demande les seuls bailleurs actifs de l’agence, en colonnes restreintes, toutes les pages', async () => {
    renderHook(() => ChoixDuBailleur({ agencyId: 3, valeur: null, onChange: () => {} }), {
      wrapper: ({ children }: { children: ReactNode }) => avecRequetes(withIntl(<>{children}</>)),
    });
    const { queryFn } = requete.useQuery.mock.calls[0][0] as {
      queryFn: (c: { signal: AbortSignal }) => Promise<unknown>;
    };
    const urls: URL[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(new URL(String(url), 'http://api.test'));
        return new Response(
          JSON.stringify({ data: [], meta: { current_page: 1, last_page: 1, per_page: 100, total: 0 } }),
          { status: 200 },
        );
      }),
    );
    await queryFn({ signal: new AbortController().signal });
    vi.unstubAllGlobals();

    expect(urls[0].pathname).toBe('/api/owners');
    expect(urls[0].searchParams.get('fields[owner_profiles]')).toBe('id,user_id,metadata');
    expect(urls[0].searchParams.get('include')).toBe('user');
    expect(urls[0].searchParams.get('filter[agency_id]')).toBe('3');
    expect(urls[0].searchParams.get('filter[status]')).toBe('active');
    expect(urls[0].searchParams.get('per_page')).toBe('100');
  });

  it('propose l’agence par défaut, puis les comptes des bailleurs — jamais un invité sans compte', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(avecRequetes(withIntl(<ChoixDuBailleur agencyId={3} valeur={null} onChange={onChange} />)));
    const choix = screen.getByRole('combobox', { name: LIBELLE });

    await user.click(choix);
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual([
      "L'agence (aucun bailleur)",
      'Bineta Sarr',
      'Ousmane Ba',
    ]);
    await user.click(screen.getByRole('option', { name: 'Ousmane Ba' }));
    expect(onChange).toHaveBeenLastCalledWith(72);
    // Le choix est contrôlé (`valeur={null}`) : on rouvre pour revenir à « l'agence ».
    await user.click(choix);
    await user.click(await screen.findByRole('option', { name: "L'agence (aucun bailleur)" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});

describe('TCK-3982 (P342.01) — l’auteur est aussi bailleur de l’agence', () => {
  const QUESTION = /dites si ce bien est à vous ou à l'agence/;
  const options = async () => {
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: LIBELLE }));
    return { user, noms: (await screen.findAllByRole('option')).map((o) => o.textContent) };
  };

  it('la question lui est posée : « à moi » part avec son compte', async () => {
    auth.user = { id: 71 };
    const onChange = vi.fn();
    render(avecRequetes(withIntl(<ChoixDuBailleur agencyId={3} valeur={null} onChange={onChange} />)));
    expect(screen.getByText(QUESTION)).toBeInTheDocument();

    const { user, noms } = await options();
    expect(noms).toEqual(["L'agence (aucun bailleur)", 'À moi (Bineta Sarr)', 'Ousmane Ba']);
    await user.click(screen.getByRole('option', { name: 'À moi (Bineta Sarr)' }));
    expect(onChange).toHaveBeenLastCalledWith(71);
  });

  it('qui ne désigne personne d’autre n’a que ces deux réponses', async () => {
    auth.user = { id: 71 };
    render(avecRequetes(withIntl(<ChoixDuBailleur agencyId={3} valeur={null} onChange={vi.fn()} aMoiSeulement />)));

    expect((await options()).noms).toEqual(["L'agence (aucun bailleur)", 'À moi (Bineta Sarr)']);
  });

  it('un auteur qui n’est pas bailleur ne voit pas la question', () => {
    render(avecRequetes(withIntl(<ChoixDuBailleur agencyId={3} valeur={null} onChange={vi.fn()} />)));

    expect(screen.queryByText(QUESTION)).toBeNull();
  });
});

describe('PropertyWizard — le choix du bailleur (TCK-997)', () => {
  it('le bailleur choisi part en `owner_id` à la création', async () => {
    const corps = await allerAuBoutDepuisLePremierPas('Bineta Sarr');

    expect(corps.owner_id).toBe(71);
  });

  it('sans choix, le corps ne porte pas `owner_id` : le bien est celui de l’agence', async () => {
    const corps = await allerAuBoutDepuisLePremierPas(null);

    expect(corps).not.toHaveProperty('owner_id');
  });

  // TCK-2601 — le contact d'un bien saisi au nom d'un bailleur est ce bailleur (`PrimaryPropertyContact`) :
  // la feuille de compte ne juge pas l'auteur, l'API juge le contact.
  it('un bailleur désigné : l’auteur sans numéro vérifié ni nom ne voit pas la feuille, la création part', async () => {
    auth.user = { id: 1, first_name: 'Awa', phone: null, phone_verified_at: null, terms_accepted_at: null };
    const corps = await allerAuBoutDepuisLePremierPas('Bineta Sarr');

    expect(corps.owner_id).toBe(71);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  // TCK-3982 — « à moi » : le contact du bien reste l'auteur, la feuille de compte le juge comme sans choix.
  it('« à moi » : l’auteur sans numéro vérifié voit la feuille de compte', async () => {
    auth.user = { id: 71, first_name: 'Bineta', phone: null, phone_verified_at: null, terms_accepted_at: null };
    brouillon.etat.draft = { step: 0, data: COMPLET };
    const user = userEvent.setup();
    render(avecRequetes(withIntl(<PropertyWizard agenceDuChoixDuBailleur={3} />)));
    await user.click(await screen.findByRole('combobox', { name: LIBELLE }));
    await user.click(await screen.findByRole('option', { name: 'À moi (Bineta Sarr)' }));
    for (let etape = 2; etape <= 6; etape++) {
      await user.click(screen.getByRole('button', { name: /^continuer$/i }));
      await screen.findByRole('progressbar', { value: { text: `Étape ${etape} sur 6` } });
    }
    await user.click(screen.getByRole('button', { name: /publier/i }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(createPropertyAction).not.toHaveBeenCalled();
  });

  it('sans agence du choix (bailleur, indépendant, agent sans `update_any`), le choix n’est pas offert', async () => {
    const corps = await allerAuBoutDepuisLePremierPas(null, null);

    expect(screen.queryByLabelText(LIBELLE)).toBeNull();
    expect(requete.useQuery).not.toHaveBeenCalled();
    expect(corps).not.toHaveProperty('owner_id');
  });
});

describe('P269.11 (TCK-3285) — bailleurs non lus', () => {
  it('l’échec et « Réessayer », sans « Aucun bailleur actif »', async () => {
    const refetch = vi.fn();
    requete.useQuery.mockImplementation(() => ({ data: undefined, isLoading: false, isError: true, error: new Error('panne'), refetch }));
    render(avecRequetes(withIntl(<ChoixDuBailleur agencyId={7} valeur={null} onChange={vi.fn()} />)));
    expect(screen.queryByText(/^Aucun bailleur actif/)).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe('P286.08 (TCK-3394) — l’agence n’a pas pu être lue : le choix absent se dit', () => {
  it('le libellé du champ, l’erreur commune et « Réessayer » ; le choix revient sans perdre la saisie', async () => {
    const user = userEvent.setup();
    const { rerender } = render(avecRequetes(withIntl(<PropertyWizard choixDuBailleurIllisible />)));
    const bloc = await screen.findByRole('group', { name: LIBELLE });
    expect(within(bloc).getByRole('alert')).toHaveTextContent('Une erreur est survenue');
    expect(screen.queryByRole('combobox', { name: LIBELLE })).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Villa' }));
    await user.click(within(bloc).getByRole('button', { name: 'Réessayer' }));
    expect(routeur.refresh).toHaveBeenCalledTimes(1);

    rerender(avecRequetes(withIntl(<PropertyWizard agenceDuChoixDuBailleur={3} />)));
    expect(await screen.findByRole('combobox', { name: LIBELLE })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: LIBELLE })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Villa' })).toBeChecked();
  });

  it('la publication reste possible, au nom de personne d’autre', async () => {
    expect(await allerAuBoutDepuisLePremierPas(null, null, true)).not.toHaveProperty('owner_id');
  });

  it('sans ce signal, rien ne s’affiche', async () => {
    render(avecRequetes(withIntl(<PropertyWizard />)));
    await screen.findByRole('progressbar', { value: { text: 'Étape 1 sur 6' } });
    expect(screen.queryByText(LIBELLE)).not.toBeInTheDocument();
  });
});
