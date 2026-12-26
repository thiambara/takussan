import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ApiError } from '@/lib/api';
import { withIntl } from '@/test/intl';
import { avecRequetes } from '@/test/requetes';
import type { Tag } from '@/types/tag';

/**
 * TCK-464 — l'assemblage : validation PAR ÉTAPE, brouillon, soumission en plusieurs écritures.
 *
 * Ce fichier n'éprouve QUE ce que l'assemblage décide. La pertinence des champs
 * (`field-matrix.test.ts`), la forme du corps de requête (`payload.test.ts`), la coquille
 * (`WizardShell.test.tsx`) et chaque étape (`wizard-steps.test.tsx`, `StepBien.test.tsx`,
 * `StepCaracteristiques.test.tsx`) ont les leurs. Ce qui n'appartient qu'ici : quelles clés on
 * déclenche à quel moment, ce qu'on écrit dans le brouillon, et ce que devient un bien créé dont
 * l'envoi des photos échoue.
 */

const routeur = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => routeur }));

// TCK-633 — le référentiel géographique, hors de ce que ce fichier éprouve.
vi.mock('@/components/property-form/useReferentielGeo', () => import('@/test/doublure-referentiel-geo'));
vi.mock('@/components/map/LocationPickerMapLoader', () => ({
  LocationPickerMapLoader: () => <div data-testid="carte" />,
}));

/**
 * On remplace le FOURNISSEUR de géolocalisation, pas `useGeoSuggestion` : c'est justement le
 * partage de `defaults` entre le hook et l'assemblage qui est en jeu ici (le pays et la devise
 * que la note de l'étape 1 promet). Mocker le hook rendrait le test vert sans que rien ne soit
 * posé.
 */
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

// TCK-542 : la réduction des photos, doublée pour que l'envoi se voie. Par défaut elle rend
// l'original ; un test la fait rendre un fichier marqué pour prouver que c'est LUI qui part.
const reduction = vi.hoisted(() => ({
  reduirePhoto: vi.fn(async (f: File) => f),
  reduirePhotos: vi.fn(async (fs: readonly File[]) => [...fs]),
  // TCK-596 — la zone de dépôt réduit sous plafond avant de valider ; ici elle rend l'original.
  reduirePhotosSousPlafond: vi.fn(async (fs: readonly File[]) => [...fs]),
}));
vi.mock('@/lib/reduire-photo', () => reduction);

function reduite(f: File): File {
  return new File(['r'], `reduite-${f.name}`, { type: f.type });
}

vi.mock('@/app/actions/dashboard-properties', () => ({
  createPropertyAction: vi.fn(),
  setPropertyTagsAction: vi.fn(),
  updatePropertyVisibilityAction: vi.fn(),
  uploadPropertyPhotosAction: vi.fn(),
}));
vi.mock('@/app/actions/publish-property', () => ({ publishPropertyAction: vi.fn() }));
vi.mock('@/app/actions/property-contacts', () => ({ replacePropertyContactsAction: vi.fn() }));

const toast = vi.hoisted(() => ({ add: vi.fn() }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => toast }));

import {
  createPropertyAction,
  setPropertyTagsAction,
  updatePropertyVisibilityAction,
  uploadPropertyPhotosAction,
} from '@/app/actions/dashboard-properties';
import { publishPropertyAction } from '@/app/actions/publish-property';

import { PropertyWizard } from '../PropertyWizard';

function monter(tags: Tag[] | null = [], props: { readonly fraisDAgence?: boolean } = {}) {
  return render(avecRequetes(withIntl(<PropertyWizard tags={tags} {...props} />)));
}

const WIFI: Tag = {
  id: 7, name: 'WiFi', slug: 'wifi', type: 'amenity', icon: null, color: null, description: null,
};

const suivant = () => screen.getByRole('button', { name: /^continuer$/i });
const typeBien = (nom: RegExp) => screen.getByRole('radio', { name: nom });

/** Étape 1 → étape 3 : le type, le contrat, la ville. Le chemin le plus court jusqu'aux champs
 *  conditionnels, qui est aussi le chemin nominal. */
async function allerAuxCaracteristiques(
  user: ReturnType<typeof userEvent.setup>,
  type: RegExp,
  contrat: RegExp = /^vendre$/i,
) {
  await user.click(typeBien(type));
  await user.click(screen.getByRole('radio', { name: contrat }));
  await user.click(suivant()); //                          → étape 2 (où)
  await user.type(screen.getByLabelText(/ville/i), 'Dakar');
  await user.click(suivant()); //                          → étape 3 (caractéristiques)
}

beforeEach(() => {
  vi.clearAllMocks();
  geo.valeur = null;
  geo.loading = false;
  brouillon.etat.isLoading = false;
  brouillon.etat.draft = null;
  brouillon.etat.error = null;
  // TCK-465 — `flush()` rend désormais le SORT de l'écriture. `undefined` ne serait plus le
  // silence d'avant, ce serait une valeur que l'appelant ne sait pas lire.
  brouillon.etat.flush.mockResolvedValue({ ok: true, ecrit: true });
  brouillon.etat.clear.mockResolvedValue(undefined);
  vi.mocked(createPropertyAction).mockResolvedValue({ ok: true, data: { id: 42 } } as never);
  vi.mocked(setPropertyTagsAction).mockResolvedValue({ ok: true } as never);
  vi.mocked(uploadPropertyPhotosAction).mockResolvedValue({ ok: true } as never);
  vi.mocked(updatePropertyVisibilityAction).mockResolvedValue({
    ok: true,
    data: { id: 42, status: 'available' },
  } as never);
  vi.mocked(publishPropertyAction).mockResolvedValue({
    ok: true,
    data: { id: 42, status: 'available' },
  } as never);
});

describe('PropertyWizard — composition des étapes', () => {
  it('bloque l’avance tant que le type ET le contrat ne sont pas choisis', async () => {
    const user = userEvent.setup();
    monter();

    expect(suivant()).toBeDisabled();

    await user.click(typeBien(/^villa$/i));
    expect(suivant()).toBeDisabled();

    await user.click(screen.getByRole('radio', { name: /^vendre$/i }));
    expect(suivant()).toBeEnabled();
  });

  it('AC2 — un terrain ne demande ni chambres, ni meublé, ni année de construction', async () => {
    const user = userEvent.setup();
    monter();
    await allerAuxCaracteristiques(user, /^terrain$/i);

    expect(screen.queryByLabelText(/chambres/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/meublé/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/année de construction/i)).not.toBeInTheDocument();
    expect(screen.getByText(/statut foncier/i)).toBeInTheDocument();
  });

  it('AC3 — un appartement demande son étage, pas son nombre de niveaux', async () => {
    const user = userEvent.setup();
    monter();
    await allerAuxCaracteristiques(user, /^appartement$/i);

    expect(screen.getByLabelText(/chambres/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^étage/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/nombre de niveaux/i)).not.toBeInTheDocument();
  });
});

describe('PropertyWizard — l’aperçu suit le formulaire (TCK-631)', () => {
  it('le contrat, la ville et le prix choisis apparaissent dans la carte, au fil des étapes', async () => {
    const user = userEvent.setup();
    monter();
    const apercu = () => within(screen.getByRole('complementary', { name: /aperçu de l’annonce/i }));

    expect(apercu().getByText('Votre annonce')).toBeInTheDocument();

    await user.click(typeBien(/^villa$/i));
    await user.click(screen.getByRole('radio', { name: /^vendre$/i }));
    expect(apercu().getByText('En vente')).toBeInTheDocument();
    expect(apercu().getByText('Villa')).toBeInTheDocument();

    await user.click(suivant());
    await user.type(screen.getByLabelText(/ville/i), 'Saly');
    expect(apercu().getByText('Saly')).toBeInTheDocument();
    expect(apercu().getByText('Villa à Saly')).toBeInTheDocument();
  });

  it('la liste « Pour publier » rouvre une étape franchie', async () => {
    const user = userEvent.setup();
    monter();
    await user.click(typeBien(/^terrain$/i));
    await user.click(screen.getByRole('radio', { name: /^vendre$/i }));
    await user.click(suivant());
    expect(screen.getByRole('progressbar', { value: { text: 'Étape 2 sur 6' } })).toBeInTheDocument();

    const apercu = within(screen.getByRole('complementary', { name: /aperçu de l’annonce/i }));
    await user.click(apercu.getByRole('button', { name: /revenir à : le type et le contrat/i }));

    expect(await screen.findByRole('progressbar', { value: { text: 'Étape 1 sur 6' } })).toBeInTheDocument();
  });
});

describe('PropertyWizard — ce que la géo-IP pose et ce qu’elle propose', () => {
  it('AC6 — la ville reste vide tant que la suggestion n’est pas acceptée', async () => {
    geo.valeur = { city: 'Dakar', region: 'Dakar', country_code: 'SN', currency: 'XOF' };
    const user = userEvent.setup();
    monter();

    await user.click(typeBien(/^villa$/i));
    await user.click(screen.getByRole('radio', { name: /^louer$/i }));
    await user.click(suivant());

    const ville = screen.getByLabelText(/ville/i) as HTMLInputElement;
    expect(ville.value).toBe('');

    await user.click(screen.getByTestId('geo-suggestion'));
    expect(ville.value).toBe('Dakar');
  });

  it('pose le Sénégal que la note de l’étape 1 annonce — JAMAIS le pays ni la devise de la connexion (TCK-633)', async () => {
    // ⚠ Volontairement connecté AILLEURS qu'au Sénégal : une localisation sénégalaise rendrait
    // l'assertion vraie même si la géo-IP posait encore le pays. ADR-0062 §4 — le Sénégal est le
    // seul pays servi, et l'API réécrit `SN` sur toute adresse du référentiel : un « FR » posé ici
    // s'afficherait puis disparaîtrait à l'enregistrement.
    geo.valeur = { city: 'Paris', region: 'Île-de-France', country_code: 'FR', currency: 'EUR' };
    const user = userEvent.setup();
    monter();

    await user.click(typeBien(/^villa$/i));
    await user.click(screen.getByRole('radio', { name: /^vendre$/i }));
    await user.click(suivant());

    await waitFor(() => {
      expect((screen.getByLabelText(/pays/i) as HTMLInputElement).value).toBe('SN');
    });

    await user.type(screen.getByLabelText(/ville/i), 'Paris');
    await user.click(suivant()); // → caractéristiques
    await user.click(suivant()); // → prix

    // ADR-0061 — le prix se publie en francs CFA : pas de choix, et pas de décimales d'euro.
    expect(screen.queryByRole('combobox', { name: /devise/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^prix/i)).toHaveAttribute('inputmode', 'numeric');
  });
});

describe('PropertyWizard — la validation ne déborde jamais de l’étape courante', () => {
  it('n’exige PAS le prix, qui appartient à une étape non atteinte', async () => {
    const user = userEvent.setup();
    monter();

    await user.click(typeBien(/^villa$/i));
    await user.click(screen.getByRole('radio', { name: /^vendre$/i }));
    await user.click(suivant());

    // Le prix est requis par le schéma, et l'étape 2 s'ouvre quand même : on ne réclame pas ce
    // qui n'a pas été demandé. C'est ce qui rend un parcours guidé supportable.
    expect(screen.getByLabelText(/ville/i)).toBeInTheDocument();
    expect(screen.queryByText(/prix.*requis/i)).not.toBeInTheDocument();
  });

  it('exige EN REVANCHE les champs de l’étape courante — la ville ne se saute pas', async () => {
    const user = userEvent.setup();
    monter();

    await user.click(typeBien(/^villa$/i));
    await user.click(screen.getByRole('radio', { name: /^vendre$/i }));
    await user.click(suivant());
    await user.click(suivant()); // ville vide : refusé

    expect(await screen.findByText(/la ville est requise/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/ville/i)).toBeInTheDocument();
  });

  it('ne déclenche à l’étape 3 que les champs que la MATRICE juge pertinents pour le type', async () => {
    const user = userEvent.setup();

    // Un appartement a un étage : la valeur hors bornes bloque, ce qui prouve que l'étape
    // déclenche bien ses propres clés. TCK-633 — l'étage se CHOISIT désormais dans une liste
    // bornée : la valeur hors bornes arrive par un brouillon repris, seul chemin qui le permet.
    brouillon.etat.draft = {
      step: 2,
      data: {
        title: null, type: 'apartment', contract_type: 'sale', currency: 'XOF', city: 'Dakar',
        furnished: false, tag_ids: [], floor_number: 500,
      },
    };
    monter();
    await screen.findByRole('progressbar', { value: { text: 'Étape 3 sur 6' } });
    await user.click(suivant());
    expect(await screen.findByText(/valeur irréaliste/i)).toBeInTheDocument();

    // Retour à l'étape 1, bascule sur un terrain : `floor_number` garde sa valeur invalide dans
    // l'état du formulaire, mais la matrice ne le déclare plus pertinent. Le déclencher
    // bloquerait l'utilisateur sur une erreur portant un champ qu'il ne VOIT PAS.
    await user.click(screen.getByRole('button', { name: /précédent/i }));
    await user.click(screen.getByRole('button', { name: /précédent/i }));
    await user.click(typeBien(/^terrain$/i));
    await user.click(suivant()); // → où
    await user.click(suivant()); // → caractéristiques
    await user.click(suivant()); // → prix, et c'est le point du test

    expect(screen.getByLabelText(/^prix/i)).toBeInTheDocument();
  });
});

describe('PropertyWizard — le brouillon', () => {
  it('enregistre à chaque changement, en portant l’étape courante', async () => {
    const user = userEvent.setup();
    monter();

    await user.click(typeBien(/^villa$/i));
    await user.click(screen.getByRole('radio', { name: /^vendre$/i }));
    await user.click(suivant());
    await user.type(screen.getByLabelText(/ville/i), 'Thiès');

    await waitFor(() => {
      expect(brouillon.etat.save).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ city: 'Thiès', type: 'villa' }),
      );
    });
  });

  it('reprend un brouillon serveur à l’étape où il s’était arrêté, valeurs comprises', async () => {
    brouillon.etat.draft = {
      step: 3,
      data: { type: 'land', contract_type: 'sale', city: 'Mbour', price: 7000000 },
    };
    monter();

    expect(await screen.findByRole('progressbar', { value: { text: 'Étape 4 sur 6' } })).toBeInTheDocument();
    // TCK-564 — le prix repris se RELIT groupé (espace fine insécable de `fr-SN`).
    expect((screen.getByLabelText(/^prix/i) as HTMLInputElement).value).toBe('7\u00a0000\u00a0000');
    expect(screen.getByText(/repris votre brouillon/i)).toHaveAttribute('role', 'status');
    // TCK-631 — l'en-tête dit l'état du brouillon : celui-ci existe sur le serveur.
    expect(screen.getByRole('banner')).toHaveTextContent('Brouillon enregistré');
  });

  // TCK-3974 (P344.06) — ni les photos ni les contacts sur place ne sont au brouillon du compte : l'écran le dit.
  it('à la reprise, dit que les photos et les contacts sur place sont à remettre, puis se tait au premier pas', async () => {
    brouillon.etat.draft = { step: 3, data: { type: 'land', contract_type: 'sale', city: 'Mbour', price: 7000000 } };
    const user = userEvent.setup();
    monter();

    expect(await screen.findByTestId('reprise-incomplete')).toHaveTextContent(
      'Les photos et les contacts sur place ne sont pas gardés avec le brouillon',
    );
    await user.click(suivant());
    await screen.findByRole('progressbar', { value: { text: 'Étape 5 sur 6' } });
    expect(screen.queryByTestId('reprise-incomplete')).toBeNull();
  });

  it('à la première saisie, rien n’est dit d’une reprise', async () => {
    const user = userEvent.setup();
    monter();
    await user.click(typeBien(/^villa$/i));
    expect(screen.queryByTestId('reprise-incomplete')).toBeNull();
    expect(screen.queryByText(/repris votre brouillon/i)).toBeNull();
  });

  it('sous les contacts sur place, dit qu’ils ne sont pas gardés si l’on quitte la page', async () => {
    brouillon.etat.draft = { step: 5, data: { type: 'land', contract_type: 'sale', city: 'Mbour', price: 7000000 } };
    monter();
    expect((await screen.findByTestId('contacts-sur-place')).nextElementSibling).toHaveTextContent(
      'Ces contacts ne sont pas gardés si vous quittez la page.',
    );
  });

  it('un brouillon d’avant ADR-0062 reprend au Sénégal, pas au pays de la géo-IP (TCK-633)', async () => {
    brouillon.etat.draft = {
      step: 1,
      data: { type: 'villa', contract_type: 'sale', city: 'Dakar', country: 'FR' },
    };
    monter();

    expect(await screen.findByRole('progressbar', { value: { text: 'Étape 2 sur 6' } })).toBeInTheDocument();
    expect((screen.getByLabelText(/pays/i) as HTMLInputElement).value).toBe('SN');
  });

  /**
   * Revue adverse v2 — un brouillon tel que le SERVEUR le rend. L'autosave écrit `''` dans les
   * champs texte laissés vides ; l'API les rend `null` (`ConvertEmptyStringsToNull`, middleware
   * global de Laravel). Repris tel quel, `street: null` échouait au schéma (`optional()` n'admet
   * pas `null`) : « Continuer » ne faisait rien, et l'erreur — le message brut de zod, en anglais —
   * était posée dans la section REPLIÉE. Mesuré au navigateur sur la pile locale.
   */
  const BROUILLON_TEL_QUE_RENDU = {
    title: null, type: 'villa', contract_type: 'sale', currency: 'XOF', city: 'Mbour',
    quarter: null, region: null, street: null, postal_code: null, country: null,
    furnished: false, description: null, tag_ids: [],
  };

  it('un brouillon repris tel que le serveur le rend (vides → null) ne bloque pas l’étape 2', async () => {
    brouillon.etat.draft = { step: 1, data: BROUILLON_TEL_QUE_RENDU };
    const user = userEvent.setup();
    monter();

    expect(await screen.findByRole('progressbar', { value: { text: 'Étape 2 sur 6' } })).toBeInTheDocument();
    expect(screen.getByLabelText(/ville/i)).toHaveValue('Mbour');
    await user.click(suivant());

    expect(await screen.findByRole('progressbar', { value: { text: 'Étape 3 sur 6' } })).toBeInTheDocument();
    expect(screen.queryByText(/expected string/i)).not.toBeInTheDocument();
  });

  it('un brouillon repris tel que le serveur le rend part SANS les champs vides', async () => {
    brouillon.etat.draft = {
      step: 5,
      data: { ...BROUILLON_TEL_QUE_RENDU, title: 'Villa à Mbour', price: 25000000 },
    };
    const { container } = monter();

    await screen.findByRole('progressbar', { value: { text: 'Étape 6 sur 6' } });
    fireEvent.submit(container.querySelector('form')!);

    await waitFor(() => expect(createPropertyAction).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(createPropertyAction).mock.calls[0][0] as Record<string, unknown>;
    expect(JSON.stringify(payload)).not.toMatch(/"street"|"postal_code"|"quarter"/);
  });

  /**
   * TCK-3962 (P344.02) — un équipement choisi puis refusé ou fusionné par la console n'est plus au catalogue : gardé, il
   * faisait refuser toute la liste, et « Publier » échouait à chaque essai.
   */
  const REPRIS_AU_TITRE = { ...BROUILLON_TEL_QUE_RENDU, title: 'Villa à Mbour', price: 25000000, tag_ids: [7, 8, 999] };
  const REFUSE: Tag = { ...WIFI, id: 8, name: 'Puits', slug: 'puits', status: 'rejected' };

  it('à la reprise, un équipement que le catalogue ne sert plus, ou sert refusé, sort de l’envoi et du brouillon', async () => {
    brouillon.etat.draft = { step: 5, data: REPRIS_AU_TITRE };
    const { container } = monter([WIFI, REFUSE]);
    await screen.findByRole('progressbar', { value: { text: 'Étape 6 sur 6' } });
    fireEvent.submit(container.querySelector('form')!);

    await waitFor(() => expect(setPropertyTagsAction).toHaveBeenCalledTimes(1));
    expect(vi.mocked(setPropertyTagsAction).mock.calls[0]![1]).toEqual([7]);
    expect(brouillon.etat.save).toHaveBeenLastCalledWith(5, expect.objectContaining({ tag_ids: [7] }));
  });

  it('catalogue illisible (`null`) : aucun équipement n’est oublié', async () => {
    brouillon.etat.draft = { step: 5, data: REPRIS_AU_TITRE };
    const { container } = monter(null);
    await screen.findByRole('progressbar', { value: { text: 'Étape 6 sur 6' } });
    fireEvent.submit(container.querySelector('form')!);

    await waitFor(() => expect(setPropertyTagsAction).toHaveBeenCalledTimes(1));
    expect(vi.mocked(setPropertyTagsAction).mock.calls[0]![1]).toEqual([7, 8, 999]);
  });

  it('une erreur posée dans la section REPLIÉE du détail d’adresse la déplie — elle se voit', async () => {
    const user = userEvent.setup();
    monter();

    await user.click(typeBien(/^villa$/i));
    await user.click(screen.getByRole('radio', { name: /^vendre$/i }));
    await user.click(suivant());
    await user.type(screen.getByLabelText(/ville/i), 'Dakar');
    const bascule = screen.getByRole('button', { name: /ajouter la rue/i });
    await user.click(bascule);
    // Le pays part à `SN` (ADR-0062 §4) : on le vide pour y poser un code invalide.
    await user.clear(screen.getByLabelText(/pays/i));
    await user.type(screen.getByLabelText(/pays/i), 'S');
    await user.click(screen.getByRole('button', { name: /masquer la rue/i }));
    expect(screen.getByTestId('details-adresse')).toHaveAttribute('aria-hidden', 'true');

    await user.click(suivant()); // « S » n'est pas un code pays : refusé

    expect(await screen.findByText(/code pays doit être sur 2 caractères/i)).toBeVisible();
    expect(screen.getByTestId('details-adresse')).toHaveAttribute('aria-hidden', 'false');
    expect(screen.getByRole('button', { name: /masquer la rue/i })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('progressbar', { value: { text: 'Étape 2 sur 6' } })).toBeInTheDocument();
  });

  /**
   * TCK-574 (solde de TCK-564) — la section ne se dépliait que quand une erreur y APPARAISSAIT.
   * Repliée à la main après l'avoir vue, puis « Continuer » : l'erreur était déjà posée, aucune
   * transition n'avait lieu, et la section restait repliée — le « Continuer ne fait rien »
   * d'origine revenait. Chaque tentative refusée la redéplie.
   */
  it('replier la section après l’erreur, puis Continuer : elle se redéplie', async () => {
    const user = userEvent.setup();
    monter();

    await user.click(typeBien(/^villa$/i));
    await user.click(screen.getByRole('radio', { name: /^vendre$/i }));
    await user.click(suivant());
    await user.type(screen.getByLabelText(/ville/i), 'Dakar');
    await user.click(screen.getByRole('button', { name: /ajouter la rue/i }));
    // Le pays part à `SN` (ADR-0062 §4) : on le vide pour y poser un code invalide.
    await user.clear(screen.getByLabelText(/pays/i));
    await user.type(screen.getByLabelText(/pays/i), 'S');
    await user.click(suivant());
    expect(screen.getByTestId('details-adresse')).toHaveAttribute('aria-hidden', 'false');

    await user.click(screen.getByRole('button', { name: /masquer la rue/i }));
    expect(screen.getByTestId('details-adresse')).toHaveAttribute('aria-hidden', 'true');
    await user.click(suivant());

    await waitFor(() =>
      expect(screen.getByTestId('details-adresse')).toHaveAttribute('aria-hidden', 'false'),
    );
    expect(screen.getByText(/code pays doit être sur 2 caractères/i)).toBeVisible();
    expect(screen.getByRole('progressbar', { value: { text: 'Étape 2 sur 6' } })).toBeInTheDocument();
  });

  // TCK-574 — AC24 ne citait que le pays : une régression limitée au pays (mutation M-D de la
  // vérification) restait verte. La rue et le code postal le disent aussi.
  it.each([
    ['rue', /^rue/i, 'x'.repeat(256), /la rue est trop longue/i],
    ['code postal', /^code postal/i, '1'.repeat(21), /le code postal est trop long/i],
  ] as const)('une erreur de %s dans la section repliée la déplie', async (_nom, libelle, valeur, message) => {
    const user = userEvent.setup();
    monter();

    await user.click(typeBien(/^villa$/i));
    await user.click(screen.getByRole('radio', { name: /^vendre$/i }));
    await user.click(suivant());
    await user.type(screen.getByLabelText(/ville/i), 'Dakar');
    await user.click(screen.getByRole('button', { name: /ajouter la rue/i }));
    fireEvent.change(screen.getByLabelText(libelle), { target: { value: valeur } });
    await user.click(screen.getByRole('button', { name: /masquer la rue/i }));
    expect(screen.getByTestId('details-adresse')).toHaveAttribute('aria-hidden', 'true');

    await user.click(suivant());

    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.getByTestId('details-adresse')).toHaveAttribute('aria-hidden', 'false');
  });

  it('« Reprendre plus tard » vide la file d’écriture AVANT de quitter la page', async () => {
    const user = userEvent.setup();
    monter();

    await user.click(screen.getByRole('button', { name: /enregistrer et quitter/i }));

    await waitFor(() => expect(brouillon.etat.flush).toHaveBeenCalledTimes(1));
    expect(routeur.push).toHaveBeenCalledWith('/app/properties');
    // L'ordre compte : pousser avant d'avoir vidé la file, c'est démonter le composant avec un
    // `setTimeout` de sauvegarde encore en vol — et perdre la dernière frappe.
    expect(brouillon.etat.flush.mock.invocationCallOrder[0]).toBeLessThan(
      routeur.push.mock.invocationCallOrder[0],
    );
  });

  /* ──────────────────────────────────────────────────────────────────────────────────────────
   * TCK-465 — « Reprendre plus tard » n'affirme jamais un enregistrement qui n'a pas eu lieu
   * ──────────────────────────────────────────────────────────────────────────────────────────
   *
   * ⚠ Le test juste au-dessus est la MOITIÉ de la preuve, et il faut le dire : un parcours qui
   * n'enregistrerait plus jamais rien et ne quitterait plus jamais la page cocherait « l'échec
   * remonte » sans rien valoir. C'est lui qui tient le cas nominal — `ok: true` → on navigue —
   * et les deux ci-dessous qui tiennent l'échec.
   */

  it('AC2 — une écriture refusée retient l’utilisateur sur la page et le lui dit', async () => {
    const user = userEvent.setup();
    brouillon.etat.flush.mockResolvedValue({
      ok: false,
      ecrit: true,
      // La forme que `useWizardDraft` lève depuis TCK-3009 : l'`ApiError` d'`appelBff`.
      error: new ApiError(503, null),
    });
    monter();

    await user.click(screen.getByRole('button', { name: /enregistrer et quitter/i }));

    await waitFor(() => expect(brouillon.etat.flush).toHaveBeenCalledTimes(1));
    expect(routeur.push).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/n’a pas pu être enregistré/i);
  });

  it('AC2 — « Réessayer » rejoue l’écriture, et une réussite libère la navigation', async () => {
    const user = userEvent.setup();
    brouillon.etat.flush.mockResolvedValueOnce({
      ok: false,
      ecrit: true,
      error: new Error('boom'),
    });
    monter();

    await user.click(screen.getByRole('button', { name: /enregistrer et quitter/i }));
    await screen.findByRole('alert');
    expect(routeur.push).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /réessayer/i }));

    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties'));
    expect(brouillon.etat.flush).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('AC1 — un autosave silencieux qui échoue est annoncé sans qu’on ait rien cliqué', async () => {
    // Le défaut d'origine dans sa forme la plus pure : la frappe part toute seule, le PUT meurt,
    // et l'écran continue de ressembler à un écran où tout va bien.
    brouillon.etat.error = new ApiError(500, null);
    monter();

    expect(
      await screen.findByText(/l’enregistrement automatique ne répond plus/i),
    ).toBeInTheDocument();
  });
});

/** Le chemin complet jusqu'au bouton de publication, photos comprises si on en passe une. */
async function allerJusquAuBout(
  user: ReturnType<typeof userEvent.setup>,
  options: { readonly photo?: boolean; readonly photos?: readonly string[]; readonly equipement?: boolean } = {},
) {
  await allerAuxCaracteristiques(user, /^villa$/i);
  if (options.equipement) {
    // TCK-633 — les équipements se cherchent dans une liste à puces ; Échap la referme.
    await user.type(screen.getByLabelText(/équipements/i), 'wif');
    await user.click(await screen.findByRole('option', { name: 'WiFi' }));
    await user.keyboard('{Escape}');
  }
  await user.click(suivant()); //                                → prix
  await user.type(screen.getByLabelText(/^prix/i), '25000000');
  await user.click(suivant()); //                                → photos
  const noms = options.photos ?? (options.photo ? ['salon.jpg'] : []);
  if (noms.length > 0) {
    await user.upload(
      screen.getByTestId('media-dropzone-input'),
      noms.map((nom) => new File(['x'], nom, { type: 'image/jpeg' })),
    );
  }
  await user.click(suivant()); //                                → finition
}

describe('PropertyWizard — TCK-564, retour testeur du 2026-09-23', () => {
  it('W9 — « Terrain » puis « Vendre » cliqués sont VISIBLEMENT retenus, et « Bail » à l’étape 3', async () => {
    const user = userEvent.setup();
    monter();

    await user.click(typeBien(/^terrain$/i));
    await user.click(screen.getByRole('radio', { name: /^vendre$/i }));
    expect(typeBien(/^terrain$/i)).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /^vendre$/i })).toHaveAttribute('aria-checked', 'true');
    // L'état visible, pas seulement l'ARIA : c'est ce que le testeur ne voyait pas.
    // TCK-2819 (lot 2) — la tuile retenue de la maquette : bord et anneau `primary`.
    expect(typeBien(/^terrain$/i).className).toContain('ring-primary');
    expect(typeBien(/^maison$/i).className).not.toContain('ring-primary');

    await user.click(suivant()); //                          → étape 2
    await user.type(screen.getByLabelText(/ville/i), 'Dakar');
    await user.click(suivant()); //                          → étape 3 (terrain)

    const bail = screen.getByRole('button', { name: /^bail$/i });
    await user.click(bail);
    expect(bail).toHaveAttribute('aria-pressed', 'true');
    // TCK-2819 (lot 2) — la pastille retenue de la maquette, en encre pleine.
    expect(bail.className).toContain('bg-foreground');
    expect(screen.getByRole('button', { name: /^titre foncier$/i }).className).not.toContain('bg-foreground');
  });

  it('W10 — le prix se lit groupé pendant la frappe, et part à l’API en NOMBRE sans séparateur', async () => {
    const user = userEvent.setup();
    monter();
    await allerAuxCaracteristiques(user, /^terrain$/i);
    await user.click(suivant()); //                          → prix

    const prix = screen.getByLabelText(/^prix/i) as HTMLInputElement;
    await user.type(prix, '49000000');
    expect(prix.value).toBe('49\u00a0000\u00a0000');

    await user.click(suivant()); //                          → photos
    await user.click(suivant()); //                          → finition
    await user.click(screen.getByRole('button', { name: /publier/i }));

    await waitFor(() => expect(createPropertyAction).toHaveBeenCalledTimes(1));
    expect(vi.mocked(createPropertyAction).mock.calls[0][0]).toMatchObject({ price: 49_000_000 });
  });

  it('W10 — un prix EFFACÉ dit « Le prix est requis. », pas « doit être supérieur à 0 »', async () => {
    // Revue adverse (repair-2) : le champ remet le vide en `null`, que `z.coerce.number` lisait 0.
    const user = userEvent.setup();
    monter();
    await allerAuxCaracteristiques(user, /^terrain$/i);
    await user.click(suivant()); //                          → prix

    const prix = screen.getByLabelText(/^prix/i) as HTMLInputElement;
    await user.type(prix, '49000000');
    await user.clear(prix);
    await user.click(suivant());

    expect(await screen.findByText(/le prix est requis/i)).toBeInTheDocument();
    expect(screen.queryByText(/supérieur à 0/i)).not.toBeInTheDocument();
  });

  it('W10 — la devise ne se choisit plus (TCK-633) : un brouillon en euros repart en francs CFA', async () => {
    // Un brouillon d'avant ADR-0061 peut porter l'euro. Repris tel quel, le prix se lirait avec
    // deux décimales, et le corps partirait en EUR — que le serveur ramènerait à XOF sans le dire.
    brouillon.etat.draft = {
      step: 3,
      data: {
        title: null, type: 'land', contract_type: 'sale', currency: 'EUR', city: 'Dakar',
        furnished: false, tag_ids: [],
      },
    };
    const user = userEvent.setup();
    monter();
    await screen.findByRole('progressbar', { value: { text: 'Étape 4 sur 6' } });

    expect(screen.queryByRole('combobox', { name: /devise/i })).not.toBeInTheDocument();
    const prix = screen.getByLabelText(/^prix/i) as HTMLInputElement;
    expect(prix).toHaveAttribute('inputmode', 'numeric');
    await user.type(prix, '1500');

    await user.click(suivant()); //                          → photos
    await user.click(suivant()); //                          → finition
    await user.click(screen.getByRole('button', { name: /publier/i }));

    await waitFor(() => expect(createPropertyAction).toHaveBeenCalledTimes(1));
    expect(vi.mocked(createPropertyAction).mock.calls[0][0]).toMatchObject({ price: 1500, currency: 'XOF' });
  });

  it('TCK-633 — un indépendant ne voit pas les frais d’agence, et un brouillon qui en portait ne les envoie pas', async () => {
    brouillon.etat.draft = {
      step: 3,
      data: {
        title: null, type: 'apartment', contract_type: 'rent', rent_period: 'monthly', currency: 'XOF',
        city: 'Dakar', furnished: false, tag_ids: [], price: 350_000, agency_fee_months: 1,
      },
    };
    const user = userEvent.setup();
    monter([], { fraisDAgence: false });
    await screen.findByRole('progressbar', { value: { text: 'Étape 4 sur 6' } });

    expect(screen.getByLabelText(/caution/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/frais d.agence/i)).not.toBeInTheDocument();

    await user.click(suivant()); //                          → photos
    await user.click(suivant()); //                          → finition
    await user.click(screen.getByRole('button', { name: /publier/i }));

    await waitFor(() => expect(createPropertyAction).toHaveBeenCalledTimes(1));
    const corps = vi.mocked(createPropertyAction).mock.calls[0][0] as Record<string, unknown>;
    expect(corps.agency_fee_months ?? null).toBeNull();
  });

  it('TCK-3964 (P344.04) — repris après l’étape du prix, le brouillon perd aussi ses frais d’agence', async () => {
    // Commencé dans une agence, repris dans l'espace particulier : l'API refuserait ce champ, qu'aucune étape n'affiche.
    brouillon.etat.draft = {
      step: 5,
      data: {
        title: 'Studio à Mermoz', type: 'studio', contract_type: 'rent', rent_period: 'monthly', currency: 'XOF',
        city: 'Dakar', furnished: false, tag_ids: [], price: 350_000, deposit_months: 2, agency_fee_months: 1,
      },
    };
    const { container } = monter([], { fraisDAgence: false });
    await screen.findByRole('progressbar', { value: { text: 'Étape 6 sur 6' } });
    fireEvent.submit(container.querySelector('form')!);

    await waitFor(() => expect(createPropertyAction).toHaveBeenCalledTimes(1));
    const corps = vi.mocked(createPropertyAction).mock.calls[0][0] as Record<string, unknown>;
    expect(corps.deposit_months).toBe(2);
    expect(corps.agency_fee_months ?? null).toBeNull();
  });

  it('TCK-3964 — dans une agence, les mêmes frais repris partent', async () => {
    brouillon.etat.draft = {
      step: 5,
      data: {
        title: 'Studio à Mermoz', type: 'studio', contract_type: 'rent', rent_period: 'monthly', currency: 'XOF',
        city: 'Dakar', furnished: false, tag_ids: [], price: 350_000, agency_fee_months: 1,
      },
    };
    const { container } = monter();
    await screen.findByRole('progressbar', { value: { text: 'Étape 6 sur 6' } });
    fireEvent.submit(container.querySelector('form')!);

    await waitFor(() => expect(createPropertyAction).toHaveBeenCalledTimes(1));
    expect(vi.mocked(createPropertyAction).mock.calls[0][0]).toMatchObject({ agency_fee_months: 1 });
  });
});

describe('PropertyWizard — la soumission', () => {
  it('TCK-633 — un équipement PROPOSÉ part avec les autres, en nom, par le même appel', async () => {
    const user = userEvent.setup();
    monter();
    await allerAuxCaracteristiques(user, /^villa$/i);
    await user.type(screen.getByLabelText(/équipements/i), 'Forage{Enter}');
    await user.keyboard('{Escape}');
    await user.click(suivant()); //                          → prix
    await user.type(screen.getByLabelText(/^prix/i), '25000000');
    await user.click(suivant()); //                          → photos
    await user.click(suivant()); //                          → finition
    await user.click(screen.getByRole('button', { name: /publier/i }));

    await waitFor(() => expect(setPropertyTagsAction).toHaveBeenCalledTimes(1));
    expect(setPropertyTagsAction).toHaveBeenCalledWith(42, [], ['Forage'], null);
  });

  it('TCK-542 AC1 — les photos partent RÉDUITES dans le navigateur, pas telles que choisies', async () => {
    reduction.reduirePhotos.mockImplementationOnce(async (fs) => fs.map(reduite));
    const user = userEvent.setup();
    monter();
    await allerJusquAuBout(user, { photo: true });
    await user.click(screen.getByRole('button', { name: /publier/i }));

    await waitFor(() => expect(uploadPropertyPhotosAction).toHaveBeenCalledTimes(1));
    const envoi = vi.mocked(uploadPropertyPhotosAction).mock.calls[0][1] as FormData;
    expect((envoi.getAll('photos') as File[]).map((f) => f.name)).toEqual(['reduite-salon.jpg']);
  });

  it('TCK-673 — une server action PAR PHOTO, jamais le lot entier dans un seul corps', async () => {
    // Le lot partait dans UN FormData, vers une action plafonnée à 1 Mo par Next : une seule
    // photo réduite pèse déjà 1,4 Mo (TCK-542).
    const user = userEvent.setup();
    monter();
    await allerJusquAuBout(user, { photos: ['salon.jpg', 'cuisine.jpg', 'jardin.jpg'] });
    await user.click(screen.getByRole('button', { name: /publier/i }));

    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties/42'));
    // TCK-2615 — l'arrivée est marquée : la coque n'ouvrira aucune fenêtre de bienvenue.
    expect(sessionStorage.getItem('takussan:arrivee-de-parcours')).toContain('"publication"');
    const envois = vi.mocked(uploadPropertyPhotosAction).mock.calls.map(([, fd]) =>
      ((fd as FormData).getAll('photos') as File[]).map((f) => f.name),
    );
    expect(envois).toEqual([['salon.jpg'], ['cuisine.jpg'], ['jardin.jpg']]);
  });

  it('TCK-673 — la progression se dit photo par photo', async () => {
    let terminer: (r: unknown) => void = () => {};
    vi.mocked(uploadPropertyPhotosAction).mockImplementationOnce(
      () => new Promise((r) => (terminer = r)) as never,
    );
    const user = userEvent.setup();
    monter();
    await allerJusquAuBout(user, { photos: ['salon.jpg', 'cuisine.jpg'] });
    await user.click(screen.getByRole('button', { name: /publier/i }));

    expect(await screen.findByText('Envoi des photos : 1 sur 2')).toBeInTheDocument();
    await act(async () => terminer({ ok: true }));
    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties/42'));
    expect(uploadPropertyPhotosAction).toHaveBeenCalledTimes(2);
  });

  it('TCK-673 — réessayer ne renvoie QUE les photos qui ont échoué', async () => {
    // Rejouer une photo passée DUPLIQUE le média ; ne pas rejouer celle qui a échoué la perd.
    vi.mocked(uploadPropertyPhotosAction)
      .mockResolvedValueOnce({ ok: true } as never)
      .mockResolvedValueOnce({ ok: false, message: 'Fichier trop lourd' } as never)
      .mockResolvedValueOnce({ ok: true } as never);
    const user = userEvent.setup();
    monter();
    await allerJusquAuBout(user, { photos: ['salon.jpg', 'cuisine.jpg', 'jardin.jpg'] });
    await user.click(screen.getByRole('button', { name: /publier/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/photos/i);
    expect(uploadPropertyPhotosAction).toHaveBeenCalledTimes(3);

    vi.mocked(uploadPropertyPhotosAction).mockResolvedValue({ ok: true } as never);
    await user.click(screen.getByRole('button', { name: /publier/i }));

    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties/42'));
    const envois = vi.mocked(uploadPropertyPhotosAction).mock.calls.map(([, fd]) =>
      ((fd as FormData).getAll('photos') as File[]).map((f) => f.name),
    );
    expect(envois).toEqual([['salon.jpg'], ['cuisine.jpg'], ['jardin.jpg'], ['cuisine.jpg']]);
    expect(createPropertyAction).toHaveBeenCalledTimes(1);
  });

  it('P350.07 — la création rejouée après une réponse perdue repart sous la même clé, puis sous une neuve si l’API la dit déjà servie', async () => {
    vi.mocked(createPropertyAction)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ok: false, status: 422, code: 'idempotency.key_reused', message: 'Déjà envoyé' } as never);
    const user = userEvent.setup();
    monter();
    await allerJusquAuBout(user);
    const publier = () => user.click(screen.getByRole('button', { name: /publier/i }));

    await publier();
    expect(await screen.findByRole('alert')).toHaveTextContent(/injoignable/);
    await publier();
    expect(await screen.findByText('Déjà envoyé')).toBeInTheDocument();
    await publier();
    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties/42'));

    const cles = vi.mocked(createPropertyAction).mock.calls.map(([, , cle]) => cle);
    expect(cles[0]).toEqual(expect.stringMatching(/^[A-Za-z0-9._:-]{8,255}$/));
    expect(cles[1]).toBe(cles[0]);
    expect(cles[2]).not.toBe(cles[0]);
  });

  it('P350.02 — une photo coupée par le réseau n’arrête pas les suivantes, et réessayer ne renvoie qu’elle', async () => {
    // Une coupure fait LEVER la server action, au lieu de lui faire rendre un refus.
    vi.mocked(uploadPropertyPhotosAction)
      .mockResolvedValueOnce({ ok: true } as never)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ok: true } as never);
    const user = userEvent.setup();
    monter();
    await allerJusquAuBout(user, { photos: ['salon.jpg', 'cuisine.jpg', 'jardin.jpg'] });
    await user.click(screen.getByRole('button', { name: /publier/i }));

    const avertissement = await screen.findByRole('alert');
    expect(avertissement).toHaveTextContent(/bien.*créé/i);
    expect(avertissement).toHaveTextContent(/photos/i);
    expect(screen.queryByText(/Envoi des photos : /)).toBeNull();

    await user.click(screen.getByRole('button', { name: /publier/i }));

    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties/42'));
    const envois = vi.mocked(uploadPropertyPhotosAction).mock.calls.map(([, fd]) =>
      ((fd as FormData).getAll('photos') as File[]).map((f) => f.name),
    );
    expect(envois).toEqual([['salon.jpg'], ['cuisine.jpg'], ['jardin.jpg'], ['cuisine.jpg']]);
    expect(createPropertyAction).toHaveBeenCalledTimes(1);
  });

  it('envoie l’adresse IMBRIQUÉE dans un brouillon (publié ensuite, TCK-627), puis ouvre le bien', async () => {
    const user = userEvent.setup();
    monter();
    await allerJusquAuBout(user);

    await user.click(screen.getByRole('button', { name: /publier/i }));

    await waitFor(() => expect(createPropertyAction).toHaveBeenCalledTimes(1));
    expect(vi.mocked(createPropertyAction).mock.calls[0][0]).toMatchObject({
      status: 'draft',
      visibility: 'private',
      address: { city: 'Dakar' },
    });
    // La ville ne part PAS au premier niveau : c'est le correctif central du ticket.
    expect(vi.mocked(createPropertyAction).mock.calls[0][0]).not.toHaveProperty('city');

    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties/42'));
    expect(brouillon.etat.clear).toHaveBeenCalledTimes(1);
  });

  it('AC7 — un échec des photos dit que le bien EST créé, et n’en crée pas un second', async () => {
    vi.mocked(uploadPropertyPhotosAction).mockResolvedValue({
      ok: false,
      message: 'Envoi impossible',
    } as never);

    const user = userEvent.setup();
    brouillon.etat.draft = { step: 0, data: {} };
    monter();
    await allerJusquAuBout(user, { photo: true });
    expect(screen.getByRole('button', { name: 'Effacer ce brouillon' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: /publier/i }));

    const avertissement = await screen.findByRole('alert');
    expect(avertissement).toHaveTextContent(/bien.*créé/i);
    expect(avertissement).toHaveTextContent(/photos/i);

    // Ni redirection ni brouillon effacé : le travail reste là où l'utilisateur peut le reprendre.
    expect(routeur.push).not.toHaveBeenCalled();
    expect(brouillon.etat.clear).not.toHaveBeenCalled();
    // TCK-3976 — le brouillon est devenu ce bien : l'effacer inviterait à le recréer.
    expect(screen.queryByRole('button', { name: 'Effacer ce brouillon' })).toBeNull();

    // Réessayer REJOUE l'envoi manquant — et ne recrée PAS le bien. C'est tout l'AC7 : un
    // parcours qui perd le travail à la dernière étape est pire qu'un formulaire.
    vi.mocked(uploadPropertyPhotosAction).mockResolvedValue({ ok: true } as never);
    await user.click(screen.getByRole('button', { name: /publier/i }));

    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties/42'));
    expect(createPropertyAction).toHaveBeenCalledTimes(1);
    expect(uploadPropertyPhotosAction).toHaveBeenCalledTimes(2);
  });

  it('AC7 — une seconde tentative NE RENVOIE PAS les photos déjà passées', async () => {
    // Le cas dangereux n'est pas celui qui échoue deux fois : c'est celui où une écriture réussit
    // et l'autre non. Rejouer un envoi de photos qui a abouti DUPLIQUE les médias du bien, sans
    // rien afficher qui le laisse deviner.
    vi.mocked(setPropertyTagsAction).mockResolvedValueOnce({ ok: false, message: 'refusé' } as never);

    const user = userEvent.setup();
    monter([WIFI]);
    await allerJusquAuBout(user, { photo: true, equipement: true });
    await user.click(screen.getByRole('button', { name: /publier/i }));

    const avertissement = await screen.findByRole('alert');
    expect(avertissement).toHaveTextContent(/équipements/i);
    expect(avertissement).not.toHaveTextContent(/photos/i);
    expect(uploadPropertyPhotosAction).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /publier/i }));

    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties/42'));
    expect(setPropertyTagsAction).toHaveBeenCalledTimes(2);
    expect(uploadPropertyPhotosAction).toHaveBeenCalledTimes(1);
    expect(createPropertyAction).toHaveBeenCalledTimes(1);
  });

  it('AC7 — l’échec suit l’utilisateur JUSQU’À l’étape des photos, là où il peut le corriger', async () => {
    vi.mocked(uploadPropertyPhotosAction).mockResolvedValue({
      ok: false,
      message: 'Fichier trop lourd',
    } as never);

    const user = userEvent.setup();
    monter();
    await allerJusquAuBout(user, { photo: true });
    await user.click(screen.getByRole('button', { name: /publier/i }));
    await screen.findByRole('alert');

    // Retour d'une étape : l'avertissement global reste en haut, mais le message du serveur doit
    // aussi être là où se trouve le fichier fautif.
    await user.click(screen.getByRole('button', { name: /précédent/i }));

    expect(screen.getByText('Fichier trop lourd')).toBeInTheDocument();
  });

  /**
   * Un brouillon COMPLET : tout ce que le schéma exige est déjà là. C'est la condition qui rend la
   * soumission implicite dangereuse plutôt que simplement inutile.
   */
  const BROUILLON_COMPLET = {
    title: 'Villa à Mbour', type: 'villa', contract_type: 'sale', price: 25000000,
    currency: 'XOF', city: 'Mbour', furnished: false, tag_ids: [],
  };

  it('n’honore PAS un évènement `submit` reçu depuis le MILIEU du parcours', async () => {
    // À l'étape du prix, `price` est le seul champ qui bloque la soumission implicite au sens
    // HTML : un navigateur y soumet donc le formulaire sur Entrée, alors qu'aucun bouton de
    // soumission n'existe. Sans garde, le bien partirait publié depuis le milieu du parcours,
    // sans ses photos.
    //
    // ⚠ L'évènement est dispatché DIRECTEMENT, et c'est délibéré : ni jsdom ni `user-event` ne
    // reproduisent la soumission implicite du HTML (mesuré — une frappe sur Entrée dans ce champ
    // ne produit aucun `submit` sous jsdom, et le test passerait alors sans rien éprouver). Ce
    // qu'on vérifie ici est le contrat du gestionnaire : un `submit` qui arrive hors dernière
    // étape ne publie pas.
    brouillon.etat.draft = { step: 3, data: BROUILLON_COMPLET };
    const { container } = monter();

    await screen.findByRole('progressbar', { value: { text: 'Étape 4 sur 6' } });
    fireEvent.submit(container.querySelector('form')!);

    await waitFor(() => expect(screen.getByRole('progressbar', { value: { text: 'Étape 4 sur 6' } })).toBeInTheDocument());
    expect(createPropertyAction).not.toHaveBeenCalled();
  });

  it('honore EN REVANCHE un `submit` reçu sur la dernière étape', async () => {
    brouillon.etat.draft = { step: 5, data: BROUILLON_COMPLET };
    const { container } = monter();

    await screen.findByRole('progressbar', { value: { text: 'Étape 6 sur 6' } });
    fireEvent.submit(container.querySelector('form')!);

    await waitFor(() => expect(createPropertyAction).toHaveBeenCalledTimes(1));
  });

  it('AC7 — l’utilisateur peut aussi continuer SANS les photos, plutôt que de réessayer sans fin', async () => {
    vi.mocked(uploadPropertyPhotosAction).mockResolvedValue({
      ok: false,
      message: 'Envoi impossible',
    } as never);

    const user = userEvent.setup();
    monter();
    await allerJusquAuBout(user, { photo: true });
    await user.click(screen.getByRole('button', { name: /publier/i }));
    await screen.findByRole('alert');

    await user.click(screen.getByRole('button', { name: /continuer sans/i }));

    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties/42'));
    expect(brouillon.etat.clear).toHaveBeenCalledTimes(1);
    expect(createPropertyAction).toHaveBeenCalledTimes(1);
  });
});

/**
 * TCK-627 — « Publier l'annonce » PUBLIE. Le bien naît brouillon, puis `PUT …/visibility` le
 * publie ; le message de fin dit le statut que l'API a rendu, pas celui qu'on espérait.
 */
describe('PropertyWizard — la publication (TCK-627)', () => {
  const COMPLET = {
    title: 'Villa à Mbour', type: 'villa', contract_type: 'sale', price: 25000000,
    currency: 'XOF', city: 'Mbour', furnished: false, tag_ids: [],
  };

  async function publier(proposition = false) {
    brouillon.etat.draft = { step: 5, data: COMPLET };
    const user = userEvent.setup();
    render(avecRequetes(withIntl(<PropertyWizard proposition={proposition} />)));
    await screen.findByRole('progressbar', { value: { text: 'Étape 6 sur 6' } });
    await user.click(
      screen.getByRole('button', { name: proposition ? 'Proposer à mon agence' : /publier/i }),
    );
    return user;
  }

  it('crée un brouillon, PUIS le publie, et annonce « en ligne »', async () => {
    await publier();

    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties/42'));
    expect(vi.mocked(createPropertyAction).mock.calls[0][0]).toMatchObject({ status: 'draft' });
    expect(publishPropertyAction).toHaveBeenCalledWith(42, { acceptTerms: true }, null);
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Votre annonce est en ligne.' }),
    );
  });

  it('une agence qui modère : le message dit « en vérification »', async () => {
    vi.mocked(publishPropertyAction).mockResolvedValue({
      ok: true,
      data: { id: 42, status: 'pending_review' },
    } as never);
    await publier();

    await waitFor(() => expect(toast.add).toHaveBeenCalled());
    expect(vi.mocked(toast.add).mock.calls[0][0].title).toMatch(/vérification/);
  });

  it('un refus (quota) garde le brouillon, le dit, et réessaie SANS recréer le bien', async () => {
    vi.mocked(publishPropertyAction).mockResolvedValueOnce({
      ok: false,
      status: 422,
      message: 'Limite d’annonces atteinte.',
      missing: null,
      contactIsSelf: true,
    } as never);
    const user = await publier();

    const alerte = await screen.findByRole('alert');
    expect(alerte).toHaveTextContent(/brouillon/);
    expect(alerte).toHaveTextContent('Limite d’annonces atteinte.');
    expect(routeur.push).not.toHaveBeenCalled();
    expect(toast.add).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Ouvrir le brouillon' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /publier/i }));
    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties/42'));
    expect(createPropertyAction).toHaveBeenCalledTimes(1);
    expect(publishPropertyAction).toHaveBeenCalledTimes(2);
  });

  it('la proposition du bailleur ne publie pas : « proposition envoyée »', async () => {
    await publier(true);

    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties/42'));
    expect(publishPropertyAction).not.toHaveBeenCalled();
    expect(vi.mocked(toast.add).mock.calls[0][0].title).toBe('Proposition envoyée à votre agence.');
  });
});

/**
 * TCK-587 (ADR-0031 §3, AC14 volet formulaire) — le bailleur hors personnel PROPOSE un bien à son
 * agence. L'écran le dit, le bouton final n'annonce plus une publication qui n'aura pas lieu, et
 * le parcours ne porte aucun contrôle de publication ni de visibilité publique : le corps part en
 * `visibility: 'private'`, que le serveur impose de toute façon.
 */
describe('PropertyWizard — la proposition du bailleur (TCK-587)', () => {
  // Même brouillon complet que « la soumission » : il amène le parcours à sa dernière étape.
  const PROPOSITION_COMPLETE = {
    title: 'Villa à Mbour', type: 'villa', contract_type: 'sale', price: 25000000,
    currency: 'XOF', city: 'Mbour', furnished: false, tag_ids: [],
  };

  it('annonce la relecture par l’agence et propose au lieu de publier', async () => {
    brouillon.etat.draft = { step: 5, data: PROPOSITION_COMPLETE };
    render(avecRequetes(withIntl(<PropertyWizard proposition />)));

    await screen.findByRole('progressbar', { value: { text: 'Étape 6 sur 6' } });
    expect(screen.getByTestId('property-proposal-notice')).toHaveTextContent(
      'Votre agence relira ce bien avant de le publier',
    );
    expect(screen.getByRole('button', { name: 'Proposer à mon agence' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /publier/i })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('radio', { name: /public/i })).toHaveLength(0);
    expect(screen.queryByLabelText(/visibilit/i)).not.toBeInTheDocument();
  });

  // TCK-3974 (P344.06) — la proposition n'a pas de contacts sur place : la reprise ne parle que des photos.
  it('à la reprise, ne parle que des photos', async () => {
    brouillon.etat.draft = { step: 5, data: PROPOSITION_COMPLETE };
    render(avecRequetes(withIntl(<PropertyWizard proposition />)));
    const phrase = await screen.findByTestId('reprise-incomplete');
    expect(phrase).toHaveTextContent('Les photos ne sont pas gardées avec le brouillon');
    expect(phrase).not.toHaveTextContent('contacts');
  });

  it('à la première saisie, le bandeau de la proposition ne parle pas d’une reprise', () => {
    render(avecRequetes(withIntl(<PropertyWizard proposition />)));
    expect(screen.getByTestId('property-proposal-notice')).toBeInTheDocument();
    expect(screen.queryByTestId('reprise-incomplete')).toBeNull();
  });

  it('envoie un bien privé', async () => {
    brouillon.etat.draft = { step: 5, data: PROPOSITION_COMPLETE };
    const user = userEvent.setup();
    render(avecRequetes(withIntl(<PropertyWizard proposition />)));

    await screen.findByRole('progressbar', { value: { text: 'Étape 6 sur 6' } });
    await user.click(screen.getByRole('button', { name: 'Proposer à mon agence' }));

    await waitFor(() => expect(createPropertyAction).toHaveBeenCalledTimes(1));
    expect(vi.mocked(createPropertyAction).mock.calls[0][0]).toMatchObject({ visibility: 'private' });
  });

  it('le personnel garde « Publier », sans la mention', async () => {
    brouillon.etat.draft = { step: 5, data: PROPOSITION_COMPLETE };
    monter();

    await screen.findByRole('progressbar', { value: { text: 'Étape 6 sur 6' } });
    expect(screen.queryByTestId('property-proposal-notice')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /publier/i })).toBeInTheDocument();
  });
});
