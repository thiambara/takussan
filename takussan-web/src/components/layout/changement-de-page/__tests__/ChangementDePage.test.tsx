/**
 * ADR-0156 (P337.02, P337.03, P337.05) — l'annonce, que monte le layout racine, et la brique des deux coques : le focus, la position. Son
 * branchement dans `AppShell` et `SuperAdminShell` : `coques.test.tsx`.
 *
 * Next est joué par ce qu'il fait au DOM : une balise `<title>` par page, insérée devant les autres, et sa région d'annonce.
 */
import { act, fireEvent, render } from '@testing-library/react';
import Link from 'next/link';
import { useLayoutEffect, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouteSkeleton } from '@/components/console/RouteSkeleton';
import { AnnonceDeLaPage } from '../AnnonceDeLaPage';
import { ChangementDePage } from '../ChangementDePage';
import { annonceurDeNext } from '../useAnnonceDeLaPage';
import { useChoixDUnePage } from '../useFocusDeLaPage';

const nav = vi.hoisted(() => {
  const n = { chemin: '/app/customers', auRetour: null as (() => void) | null };
  // L'écouteur de Next : posé avant ceux de la coque, et React rend la page dans l'événement même.
  window.addEventListener('popstate', () => n.auRetour?.());
  return n;
});
vi.mock('next/navigation', () => ({ usePathname: () => nav.chemin }));

/** Le titre d'une page, monté et retiré dans le rendu même qui change la page, comme les métadonnées de Next. */
function Titre({ texte }: { readonly texte?: string }) {
  useLayoutEffect(() => {
    retirerLeTitre();
    if (texte !== undefined) poserLeTitre(texte);
  }, [texte]);
  return null;
}

function Coque({ page }: { readonly page: ReactNode }) {
  const choix = useChoixDUnePage();
  return (
    <>
      <Link href="/app/tasks" onClick={(e) => { e.preventDefault(); choix.choisir(e); }}>Tâches</Link>
      <button type="button">cloche</button>
      <main id="contenu" tabIndex={-1}>{page}</main>
      <ChangementDePage contenu="contenu" choix={choix} />
      <AnnonceDeLaPage />
    </>
  );
}

const monter = (page: ReactNode = <p>la liste</p>) => {
  const vue = render(<Coque page={page} />);
  return {
    /** Next rend la page suivante : l'adresse et le contenu changent dans le même rendu. */
    aller: async (chemin: string, suivante: ReactNode = <p>la page</p>, titre?: string) => {
      await act(async () => {
        if (window.location.pathname !== chemin.split('?')[0]) window.history.pushState({}, '', chemin);
        nav.chemin = chemin.split('?')[0];
        vue.rerender(<Coque page={<div key={chemin}><Titre texte={titre} />{suivante}</div>} />);
      });
    },
    /** Au prochain « Précédent », la page se rend dans l'événement, comme avec Next. */
    rendreAuRetour: (suivante: ReactNode) => {
      nav.auRetour = () => {
        nav.auRetour = null;
        nav.chemin = window.location.pathname;
        flushSync(() => vue.rerender(<Coque page={suivante} />));
      };
    },
    /** La même page, dont le contenu arrive ; son titre ne bouge pas. */
    rendrePage: (suivante: ReactNode) => act(async () => vue.rerender(<Coque page={suivante} />)),
  };
};

const retirerLeTitre = () => document.head.querySelectorAll('title').forEach((t) => t.remove());
const poserLeTitre = (texte: string) => {
  const balise = document.createElement('title');
  balise.textContent = texte;
  document.head.prepend(balise);
};
const titreArrive = (texte: string) => act(async () => poserLeTitre(texte));
/** La région de Next, montée comme par `app-router-announcer.js`. */
const nextDit = (texte: string) =>
  act(async () => {
    let hote = document.getElementsByTagName('next-route-announcer')[0];
    if (!hote) {
      hote = document.createElement('next-route-announcer');
      hote.attachShadow({ mode: 'open' }).append(document.createElement('div'));
      document.body.append(hote);
    }
    hote.shadowRoot!.childNodes[0].textContent = texte;
  });
const passer = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const annonce = () => document.querySelector('[data-slot="annonce-de-la-page"]')!.textContent;
const main = () => document.getElementById('contenu')!;

beforeEach(async () => {
  vi.useFakeTimers();
  window.history.replaceState({}, '', '/app/customers');
  window.sessionStorage.clear();
  nav.chemin = '/app/customers';
  retirerLeTitre();
  poserLeTitre('Clients — Takussan');
});
afterEach(() => {
  vi.useRealTimers();
  document.querySelectorAll('next-route-announcer').forEach((n) => n.remove());
});

describe('l’annonce (P337.02)', () => {
  it('rien au premier affichage, ni pour un filtre', async () => {
    const { aller } = monter();
    await passer(1000);
    expect(annonce()).toBe('');
    await aller('/app/customers?etape=lead', <p>filtrée</p>, 'Clients — Takussan');
    await passer(1000);
    expect(annonce()).toBe('');
  });

  it('titre arrivé après le squelette : dit une fois, le bon', async () => {
    const { aller } = monter();
    await aller('/app/customers/3', <RouteSkeleton variant="detail" />);
    await nextDit('');
    await passer(480);
    expect(annonce()).toBe('');
    await titreArrive('Fiche client — Takussan');
    await passer(1000);
    expect(annonce()).toBe('Fiche client — Takussan');
    // Le titre qui bouge ensuite (un nom lu plus tard) ne se redit pas.
    await titreArrive('Awa Ndiaye — Takussan');
    await passer(1000);
    expect(annonce()).toBe('Fiche client — Takussan');
  });

  it('titre déjà dit par Next : rien de plus', async () => {
    const { aller } = monter();
    await nextDit('');
    await aller('/app/tasks', <p>tâches</p>, 'Tâches — Takussan');
    await nextDit('Tâches — Takussan');
    await passer(1000);
    expect(annonce()).toBe('');
  });

  it('la page quittée n’est jamais dite, même par Next', async () => {
    const vue = monter();
    await act(async () => {
      // La balise de la page quittée est encore là quand le chemin change.
      nav.chemin = '/app/tasks';
    });
    await vue.rendrePage(<RouteSkeleton variant="list" />);
    await nextDit('Clients — Takussan');
    await passer(1000);
    expect(annonce()).toBe('');
    await titreArrive('Tâches — Takussan');
    await passer(1000);
    expect(annonce()).toBe('Tâches — Takussan');
  });

  it('deux pages de même titre s’annoncent, et la région se vide entre les deux', async () => {
    const { aller } = monter();
    await nextDit('');
    await aller('/app/customers/3', <p>Awa</p>, 'Fiche client — Takussan');
    await nextDit('Fiche client — Takussan');
    await passer(1000);
    expect(annonce()).toBe('');
    // Next se tait : son texte est resté, le titre n'a pas changé.
    await aller('/app/customers/4', <p>Moussa</p>, 'Fiche client — Takussan');
    await passer(1000);
    expect(annonce()).toBe('Fiche client — Takussan');
    await aller('/app/customers/5');
    expect(annonce()).toBe('');
  });

  it.each([
    ['la liste publique des biens', '/fr/agencies', '/fr/properties'],
    ['un changement de langue', '/fr/agencies', '/en/agencies'],
    ['de la connexion à l’espace', '/auth/login', '/app'],
  ])('TCK-4079 — hors des coques aussi : %s', async (_nom, depart, arrivee) => {
    nav.chemin = depart;
    const { aller } = monter();
    await aller(arrivee, <p>squelette</p>);
    await nextDit('');
    await titreArrive('La page neuve — Takussan');
    await passer(1000);
    expect(annonce()).toBe('La page neuve — Takussan');
  });

  it('la région de Next est celle que lit la brique', async () => {
    // Le vrai composant : à relire à chaque montée de version de Next.
    const { AppRouterAnnouncer } = await import('next/dist/client/components/app-router-announcer');
    const { rerender } = render(<AppRouterAnnouncer tree={['a', {}]} />);
    retirerLeTitre();
    poserLeTitre('Biens — Takussan');
    await act(async () => rerender(<AppRouterAnnouncer tree={['b', {}]} />));
    expect(annonceurDeNext()?.textContent).toBe('Biens — Takussan');
  });
});

describe('le focus (P337.05)', () => {
  const lien = () => document.querySelector('a')!;
  const choisir = (init?: MouseEventInit) => {
    lien().focus();
    fireEvent.click(lien(), init);
  };

  it('page choisie : le focus va au <main> une fois le squelette parti, sans défilement', async () => {
    const { aller, rendrePage } = monter();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    choisir();
    await aller('/app/tasks', <RouteSkeleton variant="list" />);
    expect(lien()).toHaveFocus();
    await rendrePage(<p>tâches</p>);
    expect(main()).toHaveFocus();
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
    focus.mockRestore();
  });

  it('sans choix dans le menu (onglet, lien de la page), le focus ne bouge pas', async () => {
    const { aller } = monter();
    lien().focus();
    await aller('/app/tasks');
    expect(lien()).toHaveFocus();
  });

  it.each([['⌘ clic', { metaKey: true }], ['Ctrl clic', { ctrlKey: true }], ['Maj clic', { shiftKey: true }]])(
    '%s ouvre ailleurs : la navigation suivante ne prend pas le focus',
    async (_nom, init) => {
      const { aller } = monter();
      choisir(init);
      await aller('/app/tasks');
      expect(lien()).toHaveFocus();
    },
  );

  it('la page qui a placé son focus le garde', async () => {
    const { aller } = monter();
    choisir();
    // eslint-disable-next-line jsx-a11y/no-autofocus
    await aller('/app/tasks', <input aria-label="recherche" autoFocus />);
    expect(document.querySelector('input')).toHaveFocus();
  });

  it('la personne qui a bougé entre-temps garde son focus', async () => {
    const { aller } = monter();
    choisir();
    document.querySelector<HTMLElement>('button')!.focus();
    await aller('/app/tasks');
    expect(document.querySelector('button')).toHaveFocus();
  });

  it('un choix resté sans suite est oublié au geste suivant', async () => {
    const { aller } = monter();
    choisir();
    fireEvent.pointerDown(document.body);
    await aller('/app/tasks');
    expect(lien()).toHaveFocus();
  });
});

describe('la position (P337.03)', () => {
  let hauteur = 2000;
  beforeEach(() => {
    hauteur = 2000;
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => hauteur);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
  });
  afterEach(() => vi.restoreAllMocks());

  const defiler = (y: number) => {
    main().scrollTop = y;
    fireEvent.scroll(main());
  };
  const revenir = () =>
    act(async () => {
      const fini = new Promise((r) => window.addEventListener('popstate', r, { once: true }));
      window.history.back();
      await vi.advanceTimersByTimeAsync(50);
      await fini;
    });
  /** Une liste défilée à 899, une fiche ouverte par un lien et lue à 120, puis « Précédent ». */
  const listePuisFichePuisRetour = async () => {
    const vue = monter();
    defiler(899);
    await vue.aller('/app/customers/3', <p>Awa</p>);
    defiler(120);
    await revenir();
    expect(window.location.pathname).toBe('/app/customers');
    return vue;
  };

  it('au retour, rendue quand la hauteur revient', async () => {
    const { aller, rendrePage } = await listePuisFichePuisRetour();
    hauteur = 900;
    await aller('/app/customers', <RouteSkeleton variant="list" />);
    expect(main().scrollTop).toBe(0);
    hauteur = 2000;
    await rendrePage(<ul><li>Awa</li></ul>);
    expect(main().scrollTop).toBe(899);
  });

  it('la page rendue par Next dans l’événement même la reçoit aussi', async () => {
    const vue = monter();
    defiler(899);
    await vue.aller('/app/customers/3', <p>Awa</p>);
    defiler(0);
    vue.rendreAuRetour(<p>la liste</p>);
    await revenir();
    expect(main().scrollTop).toBe(899);
  });

  it('une relecture qui raccourcit la page un instant ne la perd pas', async () => {
    const { aller, rendrePage } = await listePuisFichePuisRetour();
    await aller('/app/customers', <p>la liste</p>);
    expect(main().scrollTop).toBe(899);
    hauteur = 900;
    defiler(100);
    await rendrePage(<div>relecture</div>);
    hauteur = 2000;
    await rendrePage(<ul><li>relue</li></ul>);
    expect(main().scrollTop).toBe(899);
  });

  it('la personne qui défile garde la main', async () => {
    const { aller, rendrePage } = await listePuisFichePuisRetour();
    hauteur = 900;
    await aller('/app/customers', <RouteSkeleton variant="list" />);
    fireEvent.wheel(main());
    defiler(40);
    hauteur = 2000;
    await rendrePage(<ul><li>Awa</li></ul>);
    expect(main().scrollTop).toBe(40);
  });

  it('la hauteur ne revient pas : elle y renonce', async () => {
    const { aller, rendrePage } = await listePuisFichePuisRetour();
    hauteur = 900;
    await aller('/app/customers', <p>vide</p>);
    await passer(5000);
    hauteur = 2000;
    await rendrePage(<ul><li>Awa</li></ul>);
    expect(main().scrollTop).toBe(0);
  });

  it('par un lien, la position que la page s’est donnée au montage tient', async () => {
    function ALaMiLecture() {
      useLayoutEffect(() => {
        document.getElementById('contenu')!.scrollTop = 300;
      }, []);
      return <p>la conversation</p>;
    }
    await monter().aller('/app/messages', <ALaMiLecture />);
    expect(main().scrollTop).toBe(300);
  });

  it('par un lien vers la même liste, aucune position ne revient', async () => {
    const vue = monter();
    defiler(899);
    await vue.aller('/app/customers/3', <p>Awa</p>);
    // Ce que fait Next au rendu d'une page ouverte par un lien.
    defiler(0);
    await vue.aller('/app/customers', <p>la liste</p>);
    expect(main().scrollTop).toBe(0);
  });

  it('une page jamais défilée se retrouve en haut, pas à la position de la page quittée', async () => {
    const vue = monter();
    await vue.aller('/app/customers/3', <p>Awa</p>);
    defiler(500);
    await revenir();
    await vue.aller('/app/customers', <p>la liste</p>);
    expect(main().scrollTop).toBe(0);
  });

  it('une feuille fermée en arrière, à la même adresse, laisse la page en place', async () => {
    monter();
    defiler(300);
    await act(async () => window.history.pushState({}, '', '/app/customers?feuille=1'));
    defiler(640);
    await revenir();
    await passer(100);
    expect(main().scrollTop).toBe(640);
  });
});
