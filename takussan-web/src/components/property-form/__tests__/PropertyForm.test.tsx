import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { FournisseurDEnTete, useDeclarationDEnTete } from '@/components/layout/en-tete-de-la-coque';
import { AGENT_CRM_QUERY_KEY } from '@/lib/queries/agent-crm';
import { enveloppeDeTest } from '@/test/rendu';
import { PropertyForm } from '../PropertyForm';
import type { Tag } from '@/types/tag';
import type { PropertyDetail } from '@/types/property';

// ── Server actions ──────────────────────────────────────────────────────────
//
// TCK-464 — `PropertyForm` ne sert plus que `mode="edit"` : la création vit désormais dans
// `PropertyWizard` (voir `PropertyWizard.test.tsx`). Seules les deux actions que l'édition
// appelle réellement sont mockées ici.

const routerMocks = vi.hoisted(() => ({
  push: vi.fn(),
  back: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('@/app/actions/dashboard-properties', () => ({
  updatePropertyAction: vi.fn(),
  setPropertyTagsAction: vi.fn(),
}));

const toast = vi.hoisted(() => ({ add: vi.fn() }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => toast }));

vi.mock('next/navigation', () => ({
  useRouter: () => routerMocks,
}));

// TCK-633 — le référentiel géographique, hors de ce que ce fichier éprouve (cf. `ChampsLieu.test.tsx`).
vi.mock('@/components/property-form/useReferentielGeo', () => import('@/test/doublure-referentiel-geo'));
// LocationPickerMapLoader is a dynamic import that touches Leaflet/window — stub it
vi.mock('@/components/map/LocationPickerMapLoader', () => ({
  LocationPickerMapLoader: () => <div data-testid="location-picker-map" />,
}));

import {
  setPropertyTagsAction,
  updatePropertyAction,
} from '@/app/actions/dashboard-properties';

// ── Helpers ─────────────────────────────────────────────────────────────────

/** L'enveloppe commune (TCK-3010), refaite à chaque test : un cache neuf. */
let banc = enveloppeDeTest({});

/** Un bien minimal, apte à la maison — sert aux assertions qui ne portent pas sur la matrice. */
function maison(patch: Record<string, unknown> = {}): PropertyDetail {
  return {
    id: 7,
    title: 'Villa Almadies',
    type: 'house',
    contract_type: 'sale',
    price: 85_000_000,
    currency: 'XOF',
    location: { city: 'Dakar' },
    tags: [],
    ...patch,
  } as never;
}

function renderForm(property: PropertyDetail, tags: Tag[] = []) {
  return render(<PropertyForm mode="edit" property={property} tags={tags} />, { wrapper: banc.Enveloppe });
}

beforeEach(() => {
  vi.clearAllMocks();
  banc = enveloppeDeTest({});
  vi.mocked(updatePropertyAction).mockResolvedValue({
    ok: true,
    data: { id: 7 } as never,
  });
  vi.mocked(setPropertyTagsAction).mockResolvedValue({ ok: true });
});

// ── Tests ────────────────────────────────────────────────────────────────────

describe('PropertyForm — edit mode', () => {
  it('renders all required sections and no photo section', () => {
    renderForm(maison());
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toContain('Informations générales');
    expect(headings).toContain('Prix');
    expect(headings).toContain('Localisation');
    expect(headings).toContain('Caractéristiques');
    expect(headings).toContain('Description');
    // La création possédait sa propre section Photos ; l'édition passe par
    // `PropertyMediaPanel`, monté ailleurs (cf. `PropertyDetailTabs`).
    expect(headings).not.toContain('Photos');
  });

  it('shows the address and GPS section', () => {
    renderForm(maison());
    expect(screen.getByLabelText(/rue \/ adresse/i)).toBeDefined();
    expect(screen.getByLabelText(/code postal/i)).toBeDefined();
    expect(screen.getByLabelText(/pays/i)).toBeDefined();
    expect(screen.getByTestId('location-picker-map')).toBeDefined();
  });

  it('shows year_built and parking_spaces in characteristics for a habitable property', () => {
    renderForm(maison());
    expect(screen.getByLabelText(/année de construction/i)).toBeDefined();
    expect(screen.getByLabelText(/places de parking/i)).toBeDefined();
  });

  it('shows tags section when tags are provided — the catalogue is searched (TCK-633)', async () => {
    const user = userEvent.setup();
    const tags = [
      { id: 1, name: 'Piscine', slug: 'piscine', type: 'amenity' as const, icon: null, color: null, description: null },
      { id: 2, name: 'Parking', slug: 'parking', type: 'amenity' as const, icon: null, color: null, description: null },
    ];
    renderForm(maison(), tags);
    expect(screen.getByText('Équipements')).toBeDefined();
    await user.type(screen.getByLabelText(/équipements/i), 'p');
    expect(await screen.findByRole('option', { name: 'Piscine' })).toBeDefined();
    expect(screen.getByRole('option', { name: 'Parking' })).toBeDefined();
  });

  it('TCK-633 — le champ des équipements est rendu même sans catalogue : on peut toujours en proposer', () => {
    renderForm(maison(), []);
    expect(screen.getByText('Équipements')).toBeDefined();
    expect(screen.getByLabelText(/équipements/i)).toBeDefined();
  });

  it('submits and calls updatePropertyAction with the property id and no tag_ids in the body', async () => {
    const user = userEvent.setup();
    renderForm(maison());
    await user.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));
    await waitFor(() => {
      expect(updatePropertyAction).toHaveBeenCalledOnce();
      const [id, payload] = vi.mocked(updatePropertyAction).mock.calls[0] as [
        number,
        Record<string, unknown>,
      ];
      expect(id).toBe(7);
      expect(payload.title).toBe('Villa Almadies');
      expect('tag_ids' in payload).toBe(false);
    });
  });

  it('TCK-564 — le prix se relit groupé à l’édition, et repart en NOMBRE sans séparateur', async () => {
    const user = userEvent.setup();
    renderForm(maison());

    const prix = screen.getByLabelText(/^prix/i) as HTMLInputElement;
    expect(prix.value).toBe('85\u00a0000\u00a0000');

    await user.clear(prix);
    await user.type(prix, '90000000');
    expect(prix.value).toBe('90\u00a0000\u00a0000');

    await user.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));
    await waitFor(() => expect(updatePropertyAction).toHaveBeenCalledOnce());
    const [, payload] = vi.mocked(updatePropertyAction).mock.calls[0] as [number, Record<string, unknown>];
    expect(payload.price).toBe(90_000_000);
  });

  it('TCK-633 — la devise ne se choisit plus à l’édition : le prix se saisit en francs CFA', () => {
    // ADR-0061 ; le serveur ramène toute devise envoyée à XOF (tâche 8).
    renderForm(maison());

    expect(screen.queryByRole('combobox', { name: /devise/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^prix/i)).toHaveAttribute('inputmode', 'numeric');
  });

  it('TCK-633 — l’identifiant du référentiel lu sur le bien repart avec l’adresse', async () => {
    const user = userEvent.setup();
    renderForm(maison({ location: { city: 'Dakar', quarter: 'Mermoz', geo_city_id: 10, geo_neighborhood_id: 101 } }));

    await user.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));

    await waitFor(() => expect(updatePropertyAction).toHaveBeenCalledOnce());
    const [, payload] = vi.mocked(updatePropertyAction).mock.calls[0] as [number, { address?: Record<string, unknown> }];
    expect(payload.address).toMatchObject({ city: 'Dakar', neighborhood: 'Mermoz', geo_city_id: 10, geo_neighborhood_id: 101 });
  });

  it('TCK-633 — latitude et longitude se lisent et se corrigent à l’édition', () => {
    renderForm(maison({ location: { city: 'Dakar', latitude: 14.6937, longitude: -17.4441 } }));

    expect(screen.getByLabelText(/^latitude$/i)).toHaveValue('14.6937');
    expect(screen.getByLabelText(/^longitude$/i)).toHaveValue('-17.4441');
    expect(screen.getByLabelText(/coller un lien ou une position/i)).toBeInTheDocument();
  });

  it('TCK-633 — un bien d’indépendant n’a pas de frais d’agence', () => {
    renderForm(maison({
      type: 'apartment', contract_type: 'rent', rent_period: 'monthly',
      agency: { id: 3, name: 'Moussa Diop', slug: 'moussa-diop', kind: 'individual' },
    }));

    expect(screen.getByLabelText(/caution/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/frais d.agence/i)).not.toBeInTheDocument();
  });

  it('TCK-633 — une agence standard garde les frais d’agence', () => {
    renderForm(maison({
      type: 'apartment', contract_type: 'rent', rent_period: 'monthly',
      agency: { id: 4, name: 'Teranga Immo', slug: 'teranga-immo', kind: 'standard' },
    }));

    expect(screen.getByLabelText(/frais d.agence/i)).toBeInTheDocument();
  });

  it('shows validation error when city is cleared', async () => {
    const user = userEvent.setup();
    renderForm(maison());
    await user.clear(screen.getByLabelText(/ville/i));
    await user.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));
    await waitFor(() => {
      expect(screen.getByText(/la ville est requise/i)).toBeDefined();
    });
    expect(updatePropertyAction).not.toHaveBeenCalled();
  });

  it('keeps entered values and stays on the form when the update fails', async () => {
    vi.mocked(updatePropertyAction).mockResolvedValue({
      ok: false,
      status: 500,
      message: 'Mise à jour impossible.',
    });
    const user = userEvent.setup();
    renderForm(maison());
    await user.clear(screen.getByLabelText(/titre/i));
    await user.type(screen.getByLabelText(/titre/i), 'Villa modifiée');
    await user.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));

    expect(await screen.findByText('Mise à jour impossible.')).toBeDefined();
    expect(routerMocks.push).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/titre/i)).toHaveValue('Villa modifiée');
  });

  it('shows description character counter', () => {
    renderForm(maison({ description: null }));
    expect(screen.getByText(/0 \/ 10 000 caractères/i)).toBeDefined();
  });
});

describe('adresse — champ vidé exprès contre champ jamais touché (TCK-464)', () => {
  it('un champ vidé exprès part explicitement à `null` dans le bloc address', async () => {
    const user = userEvent.setup();
    renderForm(maison({ location: { city: 'Dakar', street: '12 Rue des Baobabs' } }));

    await user.clear(screen.getByLabelText(/rue \/ adresse/i));
    await user.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));

    await waitFor(() => {
      expect(updatePropertyAction).toHaveBeenCalledWith(
        7,
        expect.objectContaining({ address: expect.objectContaining({ street: null }) }),
      );
    });
  });

  it('un champ resté intact — jamais soumis vide, jamais touché — est OMIS, pas nullifié', async () => {
    const user = userEvent.setup();
    renderForm(maison({ location: { city: 'Dakar', street: '12 Rue des Baobabs' } }));

    // On ne touche à rien qui concerne l'adresse : seul le titre change.
    await user.clear(screen.getByLabelText(/titre/i));
    await user.type(screen.getByLabelText(/titre/i), 'Villa Almadies (rénovée)');
    await user.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));

    await waitFor(() => {
      expect(updatePropertyAction).toHaveBeenCalledOnce();
    });
    const [, payload] = vi.mocked(updatePropertyAction).mock.calls[0] as [
      number,
      { address?: Record<string, unknown> },
    ];
    // `street` est rempli et jamais touché : il doit traverser tel quel, jamais `null`.
    expect(payload.address?.street).toBe('12 Rue des Baobabs');
  });

  it('un champ jamais rempli ET jamais touché reste ABSENT du bloc address (pas nullifié)', async () => {
    const user = userEvent.setup();
    // `region`/`street`/`postal_code`/`country` n'ont jamais eu de valeur : l'utilisateur ne les
    // voit jamais remplis, ne les touche pas. `city` reste seule dans le bloc — elle est requise,
    // donc TOUJOURS présente, ce qui est le témoin qu'`address` lui-même n'est pas vide.
    renderForm(maison({ location: { city: 'Dakar' } }));

    await user.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));

    await waitFor(() => {
      expect(updatePropertyAction).toHaveBeenCalledOnce();
    });
    const [, payload] = vi.mocked(updatePropertyAction).mock.calls[0] as [
      number,
      { address?: Record<string, unknown> },
    ];
    expect(payload.address).toEqual({ city: 'Dakar' });
  });
});

describe('conditionnalité en édition (TCK-464)', () => {
  function bien(patch: Record<string, unknown> = {}) {
    return {
      id: 7, title: 'Terrain Diamniadio', type: 'land', contract_type: 'sale',
      price: 25_000_000, currency: 'XOF', title_type: 'bail',
      location: { city: 'Diamniadio' }, tags: [], ...patch,
    } as never;
  }

  it('AC2 — éditer un terrain ne demande plus ses chambres', () => {
    render(<PropertyForm mode="edit" property={bien()} tags={[]} />, { wrapper: banc.Enveloppe });
    expect(screen.queryByLabelText(/chambres/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/année de construction/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/statut foncier/i)).toBeInTheDocument();
  });

  it('AC5 — le statut foncier existant est pré-rempli', () => {
    render(<PropertyForm mode="edit" property={bien()} tags={[]} />, { wrapper: banc.Enveloppe });
    // ⚠ `FormSelect` (base-ui) rend un `<button role="combobox">`, pas un `<select>` natif : sa
    // valeur DOM (`.value`) est toujours `""`, ce que `toHaveValue()` ne distingue pas d'un champ
    // réellement vide (vérifié : le même assert échoue aussi sur un champ non pré-rempli). Le
    // libellé RENDU (« Bail », résolu par `PROPERTY_ENUM_NAMESPACES.titleType`) est l'unique
    // témoin observable du pré-remplissage pour ce composant.
    expect(screen.getByLabelText(/statut foncier/i)).toHaveTextContent('Bail');
  });

  it('AC3 — éditer un appartement demande son étage, pas ses niveaux', () => {
    render(
      <PropertyForm mode="edit" property={bien({ type: 'apartment', contract_type: 'rent' })} tags={[]} />,
      { wrapper: banc.Enveloppe },
    );
    expect(screen.getByLabelText(/étage/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/nombre de niveaux/i)).not.toBeInTheDocument();
  });

  it('AC1 — la ville modifiée part dans le bloc address du PUT', async () => {
    const user = userEvent.setup();
    vi.mocked(updatePropertyAction).mockResolvedValue({ ok: true, data: { id: 7 } } as never);
    render(<PropertyForm mode="edit" property={bien()} tags={[]} />, { wrapper: banc.Enveloppe });

    await user.clear(screen.getByLabelText(/ville/i));
    await user.type(screen.getByLabelText(/ville/i), 'Thiès');
    await user.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));

    await waitFor(() => {
      expect(updatePropertyAction).toHaveBeenCalledWith(
        7, expect.objectContaining({ address: expect.objectContaining({ city: 'Thiès' }) }),
      );
    });
  });
});

describe('la matrice, lue jusqu’au bout par l’édition (TCK-488)', () => {
  const AMENITES: Tag[] = [
    { id: 1, name: 'Piscine', slug: 'piscine', type: 'amenity', icon: null, color: null, description: null },
    { id: 2, name: 'Climatisation', slug: 'clim', type: 'amenity', icon: null, color: null, description: null },
  ] as never;

  function terrain(patch: Record<string, unknown> = {}): PropertyDetail {
    return {
      id: 7, title: 'Terrain Diamniadio', type: 'land', contract_type: 'sale',
      price: 25_000_000, currency: 'XOF', location: { city: 'Diamniadio' }, tags: [], ...patch,
    } as never;
  }

  it('AC2 — un terrain ne se voit proposer aucun équipement, même quand la liste en porte', () => {
    renderForm(terrain(), AMENITES);
    expect(screen.queryByText('Équipements')).toBeNull();
    expect(screen.queryByText('Piscine')).toBeNull();
  });

  it.each(['garage', 'parking'])('AC2 — un %s non plus', (type) => {
    renderForm(terrain({ type }), AMENITES);
    expect(screen.queryByText('Équipements')).toBeNull();
  });

  it('AC2 — une maison, elle, les propose toujours', () => {
    renderForm(maison(), AMENITES);
    expect(screen.getByText('Équipements')).toBeDefined();
  });

  it('AC3 — un terrain nomme sa surface comme le parcours la nomme', () => {
    renderForm(terrain());
    expect(screen.getByLabelText(/surface du terrain/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^superficie/i)).not.toBeInTheDocument();
  });

  it('AC3 — un appartement parle de surface habitable', () => {
    renderForm(terrain({ type: 'apartment', contract_type: 'rent' }));
    expect(screen.getByLabelText(/surface habitable/i)).toBeInTheDocument();
  });

  it('AC4 — retirer le dernier équipement envoie bien la liste VIDE', async () => {
    const user = userEvent.setup();
    renderForm(maison({ tags: [{ id: 1, name: 'Piscine', slug: 'piscine', type: 'amenity' }] }), AMENITES);

    // TCK-633 — l'équipement retenu est une puce, qui se retire.
    await user.click(screen.getByRole('button', { name: 'Retirer Piscine' }));
    await user.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));

    await waitFor(() => {
      expect(setPropertyTagsAction).toHaveBeenCalledWith(7, [], []);
    });
  });

  it('TCK-633 — un équipement PROPOSÉ à l’édition part en nom, à côté des autres', async () => {
    const user = userEvent.setup();
    renderForm(maison({ tags: [{ id: 1, name: 'Piscine', slug: 'piscine', type: 'amenity' }] }), AMENITES);

    await user.type(screen.getByLabelText(/équipements/i), 'Forage{Enter}');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));

    await waitFor(() => {
      expect(setPropertyTagsAction).toHaveBeenCalledWith(7, [1], ['Forage']);
    });
  });

  it('TCK-633 — un équipement du bien absent du catalogue garde son nom, et son attente (proposé par un autre)', () => {
    renderForm(
      maison({ tags: [{ id: 50, name: 'Forage', slug: 'forage', type: 'amenity', status: 'pending' }] }),
      AMENITES,
    );

    expect(screen.getByRole('button', { name: 'Retirer Forage' }).parentElement)
      .toHaveTextContent(/forage.*en attente de vérification/i);
  });

  it('AC5 — un tag qui n’est pas un équipement ne part jamais dans la liste', async () => {
    const user = userEvent.setup();
    renderForm(
      maison({
        tags: [
          { id: 1, name: 'Piscine', slug: 'piscine', type: 'amenity' },
          { id: 99, name: 'Coup de cœur', slug: 'coup-de-coeur', type: 'feature' },
        ],
      }),
      AMENITES,
    );

    await user.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));

    await waitFor(() => {
      expect(setPropertyTagsAction).toHaveBeenCalledWith(7, [1], []);
    });
  });

  it('AC6 — un échec des équipements est affiché, et ne fait pas croire à un échec du bien', async () => {
    vi.mocked(setPropertyTagsAction).mockResolvedValue({ ok: false, status: 500, message: 'boom' });
    const user = userEvent.setup();
    renderForm(maison(), AMENITES);

    // TCK-633 — l'équipement se cherche, se choisit ; Échap referme la liste.
    await user.type(screen.getByLabelText(/équipements/i), 'pisc');
    await user.click(await screen.findByRole('option', { name: 'Piscine' }));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));

    expect(await screen.findByText(/le bien est enregistré/i)).toBeDefined();
    // On ne quitte pas la page : c'est ici qu'on réessaie.
    expect(routerMocks.push).not.toHaveBeenCalled();
  });

  it.each([
    { cas: 'enregistré', bien: { ok: true, data: { id: 7 } }, equipements: { ok: true }, relus: true },
    { cas: 'enregistré, ses équipements refusés', bien: { ok: true, data: { id: 7 } }, equipements: { ok: false, status: 500, message: 'boom' }, relus: true },
    { cas: 'refusé', bien: { ok: false, status: 500, message: 'boom' }, equipements: { ok: true }, relus: false },
  ])('TCK-3518 (P298.04) — bien $cas : clients rapprochés à relire = $relus', async ({ bien, equipements, relus }) => {
    vi.mocked(updatePropertyAction).mockResolvedValue(bien as never);
    vi.mocked(setPropertyTagsAction).mockResolvedValue(equipements as never);
    const cle = AGENT_CRM_QUERY_KEY.matchingCustomers(7);
    renderForm(maison(), AMENITES);
    banc.client.setQueryData(cle, { data: [], meta: { total: 4 } });
    await userEvent.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));
    if (relus) await waitFor(() => expect(banc.client.getQueryState(cle)?.isInvalidated).toBe(true));
    else {
      expect(await screen.findByText('boom')).toBeInTheDocument();
      expect(banc.client.getQueryState(cle)?.isInvalidated).toBe(false);
    }
  });

  it('un terrain ne touche pas aux équipements : la matrice les déclare sans objet', async () => {
    const user = userEvent.setup();
    renderForm(terrain({ tags: [{ id: 1, name: 'Piscine', slug: 'piscine', type: 'amenity' }] }), AMENITES);

    await user.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));

    await waitFor(() => {
      expect(updatePropertyAction).toHaveBeenCalledOnce();
    });
    expect(setPropertyTagsAction).not.toHaveBeenCalled();
  });
});

/** TCK-3361 (P279.07) — une retouche peut retirer l'annonce du site (ADR-0043, amendement du 2026-11-16) : l'écran le dit. */
describe('PropertyForm — ce que dit l’enregistrement', () => {
  const RETIREE = "Modifications enregistrées. L'annonce est retirée du site jusqu'à sa validation par l'administrateur de l'agence.";
  const enregistrer = async (ouverture: string, apresLeBien: string, apresLesEquipements?: string) => {
    vi.mocked(updatePropertyAction).mockResolvedValue({ ok: true, data: { id: 7, status: apresLeBien } as never });
    vi.mocked(setPropertyTagsAction).mockResolvedValue({ ok: true, data: { status: apresLesEquipements ?? apresLeBien } });
    renderForm(maison({ status: ouverture }));
    await userEvent.click(screen.getByRole('button', { name: /enregistrer les modifications/i }));
    await waitFor(() => expect(routerMocks.push).toHaveBeenCalledWith('/app/properties'));
  };

  it.each([
    ['le bien enregistré est en file', 'pending_review', undefined],
    ['seuls les équipements l’y envoient', 'available', 'pending_review'],
  ])('%s : le message dit le retrait, et survit au retour à la liste', async (_cas, apresLeBien, apresLesEquipements) => {
    await enregistrer('available', apresLeBien, apresLesEquipements);
    expect(toast.add).toHaveBeenCalledTimes(1);
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ title: RETIREE }));
    expect(screen.queryByText('Modifications enregistrées.')).toBeNull();
  });

  it.each([
    ['déjà en file à l’ouverture', 'pending_review', 'pending_review'],
    ['resté en ligne', 'available', 'available'],
  ])('%s : le texte d’avant', async (_cas, ouverture, apres) => {
    await enregistrer(ouverture, apres);
    expect(screen.getByText('Modifications enregistrées.')).toBeInTheDocument();
    expect(toast.add).not.toHaveBeenCalled();
  });
});

/** P08.06 (TCK-755) — quitter la page avertit seulement quand le formulaire est modifié. */
describe('PropertyForm — avertissement de départ (TCK-755)', () => {
  const quitterLaPage = () => {
    const evenement = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(evenement);
    return evenement.defaultPrevented;
  };

  it("n'avertit pas sur un bien relu sans changement, avertit dès qu'un champ est modifié", async () => {
    const user = userEvent.setup();
    renderForm(maison());
    expect(quitterLaPage()).toBe(false);

    await user.type(screen.getByLabelText(/code postal/i), '1');

    expect(quitterLaPage()).toBe(true);
  });
});

/**
 * TCK-3145 (P259.01) — au téléphone, le pied du formulaire suit la règle de `PiedDEnregistrement` (TCK-2635) : collé
 * au bas de l'écran, il passait sous la barre d'onglets, puis sous le clavier.
 */
describe('PropertyForm — « Enregistrer » au téléphone', () => {
  function Temoin() {
    return <span data-testid="declaration">{useDeclarationDEnTete().formulaire ? 'formulaire' : 'rien'}</span>;
  }
  function monter(telephone: boolean) {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: telephone && query === '(width < 48rem)',
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList);
    return render(
      <FournisseurDEnTete>
        <PropertyForm mode="edit" property={maison()} tags={[]} />
        <Temoin />
      </FournisseurDEnTete>,
      { wrapper: banc.Enveloppe },
    );
  }
  const enregistrer = () => screen.getAllByRole('button', { name: /enregistrer les modifications/i });
  const barre = () => document.querySelector('[data-slot="barre-d-action"]');
  afterEach(() => vi.restoreAllMocks());

  it('sans modification : ni barre ni déclaration, le bouton sous le formulaire, non collant', () => {
    monter(true);
    expect(enregistrer()).toHaveLength(1);
    expect(barre()).toBeNull();
    expect(screen.getByTestId('declaration')).toHaveTextContent('rien');
    const pied = enregistrer()[0]!.closest('[data-slot="pied-du-formulaire"]')!;
    expect(pied).toHaveTextContent('Aucune modification.');
    expect(pied).not.toHaveClass('sticky');
    expect(pied).not.toHaveClass('bottom-0');
  });

  it('modifié : le bouton, seul, passe dans la barre d’action et enregistre ; le compte et « Annuler » restent', async () => {
    const user = userEvent.setup();
    monter(true);
    await user.type(screen.getByLabelText(/titre/i), ' bis');

    expect(enregistrer()).toHaveLength(1);
    expect(barre()).toContainElement(enregistrer()[0]!);
    expect(screen.getByTestId('declaration')).toHaveTextContent('formulaire');
    const pied = document.querySelector('[data-slot="pied-du-formulaire"]')!;
    expect(pied).toHaveTextContent(/1 .*modifi/i);
    expect(pied).toContainElement(screen.getByRole('button', { name: 'Annuler' }));

    // Dans la coque, la barre est en portail, hors du `<form>` : le bouton nomme le sien.
    expect(enregistrer()[0]).toHaveAttribute('form', document.querySelector('form')!.id);
    await user.click(enregistrer()[0]!);
    await waitFor(() => expect(updatePropertyAction).toHaveBeenCalledOnce());
  });

  it('modifié puis rendu à l’identique : les gestes du bien et les onglets reviennent', async () => {
    const user = userEvent.setup();
    monter(true);
    await user.type(screen.getByLabelText(/titre/i), 'x');
    expect(barre()).not.toBeNull();
    await user.type(screen.getByLabelText(/titre/i), '{Backspace}');
    expect(barre()).toBeNull();
    expect(screen.getByTestId('declaration')).toHaveTextContent('rien');
  });

  it('dès `md`, rien ne change : le pied colle au bas, modifié ou non', async () => {
    const user = userEvent.setup();
    monter(false);
    await user.type(screen.getByLabelText(/titre/i), ' bis');
    expect(barre()).toBeNull();
    expect(screen.getByTestId('declaration')).toHaveTextContent('rien');
    const pied = enregistrer()[0]!.closest('[data-slot="pied-du-formulaire"]')!;
    expect(pied).toHaveClass('md:sticky', 'md:bottom-0');
    expect((pied as HTMLElement).style.paddingBottom).toContain('safe-area-inset-bottom');
  });
});
