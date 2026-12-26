/**
 * TCK-2638 (lot B2) — le bureau de la liste des biens (maquette `app-biens`) :
 *
 *  - Gestion : une carte qui porte la bande d'occupation, la barre (recherche, tri, « N biens »), la liste et la
 *    pagination ;
 *  - TCK-3851 : dans les deux modes, le panneau de filtres est replié au départ et se déplie AU-DESSUS de la liste ;
 *    repliés, les filtres posés se lisent sur le bouton et sur les puces ;
 *  - « Retards d'abord » est le tri par défaut de la Gestion, et l'URL reste nue tant qu'on le garde ;
 *  - Annonces : la barre porte recherche, type, visibilité, agent et tri ; le reste dans le même panneau,
 *    replié ;
 *  - rien ne se perd : chaque critère d'avant est atteignable depuis le panneau ou la barre.
 *
 * jsdom ne charge aucune CSS : les classes de largeur (`lg:`, `xl:`) se lisent sur les éléments.
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PropertyListFilters } from '@/components/property-dashboard/PropertyListFilters';
import { withIntl } from '@/test/intl';

const nav = vi.hoisted(() => ({ params: new URLSearchParams(), replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: nav.replace, refresh: vi.fn() }),
  useSearchParams: () => nav.params,
}));

const AGENTS = [
  { id: 1, name: 'Moi Même' },
  { id: 8, name: 'Awa Diop' },
];

function rendre(
  mode: 'gestion' | 'annonces',
  extra: Partial<React.ComponentProps<typeof PropertyListFilters>> = {},
) {
  return render(
    withIntl(
      <PropertyListFilters
        currentUserId={1}
        agentOptions={AGENTS}
        mode={mode}
        total={84}
        {...extra}
      />,
    ),
  );
}

const classes = (el: Element) => el.className.split(/\s+/);
/** Le bouton du bureau ; au téléphone il se nomme « Filtres et tri ». */
const bouton = () => screen.getByRole('button', { name: /^Filtres — / });
const boutonDuTelephone = () => screen.getByRole('button', { name: /^Filtres et tri/ });
const panneau = () => screen.queryByTestId('panneau-de-filtres');
const barre = () => screen.getByTestId('filtres-ordinateur');

/** Le dernier `?…` passé à `router.replace`, puis remise à zéro. */
function derniereUrl(): string {
  const url = nav.replace.mock.calls.at(-1)?.[0] as string | undefined;
  nav.replace.mockClear();
  return url ?? '(aucun appel)';
}

async function choisir(user: ReturnType<typeof userEvent.setup>, portee: HTMLElement, combobox: string, option: string) {
  await user.click(within(portee).getByRole('combobox', { name: combobox }));
  await user.click(await screen.findByRole('option', { name: option }));
}

/** Le bureau (`lg`) pour `matchMedia` : le bouton « Filtres » y déplie le panneau. */
function auBureau(oui: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) => ({ matches: oui, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList,
  );
}

/** Au bureau, panneau déplié. */
async function deplier(mode: 'gestion' | 'annonces', extra: Parameters<typeof rendre>[1] = {}) {
  auBureau(true);
  rendre(mode, extra);
  await userEvent.click(bouton());
}

beforeEach(() => {
  nav.params = new URLSearchParams();
  nav.replace.mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe('Le panneau et le bouton « Filtres » (TCK-3851)', () => {
  it.each(['gestion', 'annonces'] as const)('%s : replié au départ, même avec des filtres dans l’adresse — le bouton et les puces les disent', (mode) => {
    auBureau(true);
    nav.params = new URLSearchParams('type=villa&only_mine=1&include_archived=1&city=Dakar');
    rendre(mode);
    expect(panneau()).toBeNull();
    const b = screen.getByRole('button', { name: 'Filtres — 4 filtres actifs' });
    expect(b).toHaveAttribute('aria-expanded', 'false');
    expect(b).not.toHaveAttribute('aria-haspopup');
    const puces = within(screen.getByTestId('filtres-poses')).getAllByRole('button');
    expect(puces.map((puce) => puce.querySelector('.font-medium')?.textContent).filter(Boolean)).toEqual(['Villa', 'Dakar', 'Mes biens', 'Archivés']);
  });

  it('au bureau, « Filtres » le déplie EN PLACE, avant la liste, et le replie ; ses attributs le disent', async () => {
    auBureau(true);
    const user = userEvent.setup();
    rendre('gestion', { children: <p>liste</p> });
    await user.click(bouton());
    expect(classes(panneau()!)).toEqual(expect.arrayContaining(['hidden', 'lg:block']));
    expect(bouton()).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(bouton().getAttribute('aria-controls')!)).toBe(panneau());
    expect(panneau()!.compareDocumentPosition(screen.getByText('liste')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(bouton());
    expect(panneau()).toBeNull();
  });

  it('au téléphone, le même bouton ouvre la feuille, et dit un dialogue', async () => {
    auBureau(false);
    const user = userEvent.setup();
    rendre('gestion');
    expect(boutonDuTelephone()).toHaveAttribute('aria-haspopup', 'dialog');
    expect(boutonDuTelephone()).not.toHaveAttribute('aria-expanded');
    await user.click(boutonDuTelephone());
    expect(await screen.findByRole('dialog', { name: 'Filtres et tri' })).toBeInTheDocument();
    expect(panneau()).toBeNull();
  });

  it('l’ordre du DOM suit la lecture : « Filtres » avant la recherche au bureau, après elle au téléphone', () => {
    const avantLaRecherche = (el: HTMLElement) =>
      Boolean(el.compareDocumentPosition(screen.getByRole('searchbox')) & Node.DOCUMENT_POSITION_FOLLOWING);
    auBureau(true);
    const { unmount } = rendre('gestion');
    expect(avantLaRecherche(bouton())).toBe(true);
    unmount();
    auBureau(false);
    rendre('gestion');
    expect(avantLaRecherche(boutonDuTelephone())).toBe(false);
  });

  it('les puces des deux bascules les retirent ; l’onglet « Archivés » des Annonces n’a que la puce de son statut', async () => {
    const user = userEvent.setup();
    nav.params = new URLSearchParams('only_mine=1');
    const { unmount } = rendre('gestion');
    await user.click(screen.getByRole('button', { name: /Mes biens/ }));
    expect(derniereUrl()).toBe('?');
    unmount();
    nav.params = new URLSearchParams('mode=annonces&status=archived&include_archived=1');
    rendre('annonces');
    // La puce du statut, et « Tout réinitialiser ».
    expect(within(screen.getByTestId('filtres-poses')).getAllByRole('button')).toHaveLength(2);
  });

  it('l’occupation n’est plus dans le panneau : la bande la porte', async () => {
    await deplier('gestion');
    expect(within(panneau()!).queryAllByRole('radio')).toEqual([]);
  });
});

describe('Gestion — « Retards d’abord » par défaut, URL nue', () => {
  it('sans `sort`, le tri affiché est « Retards d’abord »', () => {
    rendre('gestion');
    expect(within(barre()).getByRole('combobox', { name: 'Tri' })).toHaveTextContent('Retards d’abord');
  });

  it('revenir au défaut retire `sort` de l’URL ; un autre tri l’écrit', async () => {
    const user = userEvent.setup();
    nav.params = new URLSearchParams('mode=gestion&sort=price');
    rendre('gestion');
    await choisir(user, barre(), 'Tri', 'Retards d’abord');
    expect(derniereUrl()).toBe('?mode=gestion');
    await choisir(user, barre(), 'Tri', 'Plus récents');
    expect(derniereUrl()).toBe('?mode=gestion&sort=-created_at');
  });

  it('en Annonces, le défaut reste « Plus récents », et il n’écrit rien non plus', async () => {
    const user = userEvent.setup();
    nav.params = new URLSearchParams('mode=annonces&sort=price');
    rendre('annonces');
    await choisir(user, barre(), 'Tri', 'Plus récents');
    expect(derniereUrl()).toBe('?mode=annonces');
  });
});

describe('Pendant une recherche — le sélecteur dit l’ordre appliqué (vérification adverse)', () => {
  it('Gestion : sans `sort`, l’API classe par pertinence, et c’est ce que le sélecteur affiche', () => {
    nav.params = new URLSearchParams('mode=gestion&search=almadies');
    rendre('gestion');
    expect(within(barre()).getByRole('combobox', { name: 'Tri' })).toHaveTextContent('Pertinence');
  });

  it('Annonces : de même, plus « Plus récents » pendant une recherche', () => {
    nav.params = new URLSearchParams('mode=annonces&search=almadies');
    rendre('annonces');
    expect(within(barre()).getByRole('combobox', { name: 'Tri' })).toHaveTextContent('Pertinence');
  });

  it('Gestion : « Retards d’abord » s’écrit alors dans l’URL, et « Pertinence » l’efface', async () => {
    const user = userEvent.setup();
    nav.params = new URLSearchParams('mode=gestion&search=almadies');
    const { unmount } = rendre('gestion');
    await choisir(user, barre(), 'Tri', 'Retards d’abord');
    expect(derniereUrl()).toBe('?mode=gestion&search=almadies&sort=retard');
    unmount();

    nav.params = new URLSearchParams('mode=gestion&search=almadies&sort=retard');
    rendre('gestion');
    await choisir(user, barre(), 'Tri', 'Pertinence');
    expect(derniereUrl()).toBe('?mode=gestion&search=almadies');
  });

  it('Annonces : « Plus récents » s’écrit alors dans l’URL', async () => {
    const user = userEvent.setup();
    nav.params = new URLSearchParams('mode=annonces&search=almadies');
    rendre('annonces');
    await choisir(user, barre(), 'Tri', 'Plus récents');
    expect(derniereUrl()).toBe('?mode=annonces&search=almadies&sort=-created_at');
  });

  it('la feuille du téléphone coche « Pertinence », et « Retards d’abord » y écrit `sort` aussi', async () => {
    auBureau(false);
    const user = userEvent.setup();
    nav.params = new URLSearchParams('mode=gestion&search=almadies');
    rendre('gestion');
    await user.click(boutonDuTelephone());
    const feuille = await screen.findByRole('dialog', { name: 'Filtres et tri' });
    expect(within(feuille).getByRole('radio', { name: 'Pertinence' })).toBeChecked();
    await user.click(within(feuille).getByRole('radio', { name: 'Retards d’abord' }));
    expect(derniereUrl()).toBe('?mode=gestion&search=almadies&sort=retard');
  });

  it('sans recherche, « Pertinence » n’est pas proposé', async () => {
    const user = userEvent.setup();
    rendre('gestion');
    await user.click(within(barre()).getByRole('combobox', { name: 'Tri' }));
    expect(await screen.findByRole('option', { name: 'Retards d’abord' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Pertinence' })).toBeNull();
  });
});

describe('Gestion — la carte de la liste', () => {
  it('« N biens » au bout de la barre ; la liste et la pagination dans la carte', () => {
    rendre('gestion', {
      enTete: <p>bande</p>,
      sousLaBarre: <p>pastilles</p>,
      pied: <p>pagination</p>,
      children: <p>liste</p>,
    });
    expect(screen.getByTestId('total-de-la-liste')).toHaveTextContent('84 biens');
    const carte = screen.getByText('liste').closest('.lg\\:rounded-xl')!;
    expect(classes(carte)).toEqual(expect.arrayContaining(['lg:rounded-xl', 'lg:border', 'lg:bg-card']));
    expect(carte.textContent).toMatch(/^bande.*84 bienspastilleslistepagination$/);
  });

  it('« Réinitialiser » n’apparaît qu’avec un filtre', async () => {
    nav.params = new URLSearchParams('mode=gestion&per_page=50');
    await deplier('gestion');
    expect(within(panneau()!).queryByRole('button', { name: 'Réinitialiser' })).toBeNull();
  });

  it('« Réinitialiser » efface les filtres, l’occupation comprise, et garde le mode', async () => {
    const user = userEvent.setup();
    nav.params = new URLSearchParams('mode=gestion&occupancy=vacant&type=villa');
    await deplier('gestion');
    await user.click(within(panneau()!).getByRole('button', { name: 'Réinitialiser' }));
    expect(derniereUrl()).toBe('?mode=gestion');
  });
});

describe('Rien ne se perd — chaque critère d’avant est atteignable au bureau', () => {
  it('Gestion : tout est dans le panneau, le tri dans la barre', async () => {
    await deplier('gestion');
    const p = panneau()!;
    for (const nom of ['Type', 'Agent assigné', 'Statut', 'Contrat', 'Visibilité']) {
      expect(within(p).getByRole('combobox', { name: nom })).toBeInTheDocument();
    }
    for (const nom of ['Ville', 'Prix minimum', 'Prix maximum']) {
      expect(within(p).getByRole('textbox', { name: nom })).toBeInTheDocument();
    }
    expect(within(p).getAllByLabelText('Créé après').length).toBeGreaterThan(0);
    expect(within(p).getAllByLabelText('Créé avant').length).toBeGreaterThan(0);
    expect(within(p).getByRole('switch', { name: 'Mes biens' })).toBeInTheDocument();
    expect(within(p).getByRole('switch', { name: 'Archivés' })).toBeInTheDocument();
    expect(within(barre()).getByRole('combobox', { name: 'Tri' })).toBeInTheDocument();
  });

  it('la saisie libre se valide par « Appliquer », comme avant', async () => {
    const user = userEvent.setup();
    await deplier('gestion');
    const p = panneau()!;
    await user.type(within(p).getByRole('textbox', { name: 'Ville' }), 'Dakar');
    await user.type(within(p).getByRole('textbox', { name: 'Prix maximum' }), '400000');
    await user.click(within(p).getByRole('button', { name: 'Appliquer' }));
    expect(derniereUrl()).toBe('?city=Dakar&price_max=400000');
  });

  it('Annonces : type, visibilité, agent et tri dans la barre ; le reste dans le panneau, replié au départ', async () => {
    auBureau(true);
    const user = userEvent.setup();
    rendre('annonces');
    expect(panneau()).toBeNull();
    for (const nom of ['Type', 'Visibilité', 'Agent assigné', 'Tri']) {
      expect(within(barre()).getByRole('combobox', { name: nom })).toBeInTheDocument();
    }
    expect(screen.queryByTestId('total-de-la-liste')).toBeNull();

    await user.click(bouton());
    const p = panneau()!;
    // TCK-3851 — entre `lg` et `xl`, la barre n'a pas la place de ces trois listes : le panneau les porte, et
    // jamais les deux à la fois.
    for (const nom of ['Type', 'Visibilité', 'Agent assigné']) {
      expect(classes(within(barre()).getByRole('combobox', { name: nom }).closest('.contents, .xl\\:contents')!)).toEqual(expect.arrayContaining(['hidden', 'xl:contents']));
      expect(classes(within(p).getByRole('combobox', { name: nom }).closest('[data-testid=criteres-de-la-barre]')!)).toContain('xl:hidden');
    }
    for (const nom of ['Statut', 'Contrat']) {
      expect(within(p).getByRole('combobox', { name: nom })).toBeInTheDocument();
    }
    expect(within(p).getByRole('textbox', { name: 'Ville' })).toBeInTheDocument();
    expect(within(p).getByRole('switch', { name: 'Mes biens' })).toBeInTheDocument();
    expect(within(p).getByRole('switch', { name: 'Archivés' })).toBeInTheDocument();
  });

  it('la barre des Annonces produit la même URL que le critère d’avant', async () => {
    const user = userEvent.setup();
    rendre('annonces');
    await choisir(user, barre(), 'Visibilité', 'Privé');
    expect(derniereUrl()).toBe('?visibility=private');
    await choisir(user, barre(), 'Agent assigné', 'Awa Diop');
    expect(derniereUrl()).toBe('?user_id=8');
  });

  it('le bailleur n’a pas « Mes biens » dans le panneau', async () => {
    await deplier('gestion', { basculeMesBiens: false });
    expect(within(panneau()!).queryByRole('switch', { name: 'Mes biens' })).toBeNull();
    expect(within(panneau()!).getByRole('switch', { name: 'Archivés' })).toBeInTheDocument();
  });

  it('les interrupteurs écrivent la même URL que les cases de la feuille', async () => {
    const user = userEvent.setup();
    await deplier('gestion');
    await user.click(within(panneau()!).getByRole('switch', { name: 'Mes biens' }));
    expect(derniereUrl()).toBe('?only_mine=1');
    await user.click(within(panneau()!).getByRole('switch', { name: 'Archivés' }));
    expect(derniereUrl()).toBe('?include_archived=1');
  });
});
