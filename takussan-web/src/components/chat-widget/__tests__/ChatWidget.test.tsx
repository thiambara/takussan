/**
 * TCK-274 — Floating chat widget visibility rules:
 *   - hidden when the visitor is anonymous (no `user`)
 *   - hidden on `/auth/*` and `/onboarding/*` routes
 *   - hidden on the maintenance page
 *   - hidden on `/app/messages` (the dedicated inbox is already showing)
 *   - visible everywhere else when authenticated
 */
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import frMessages from '@/messages/fr.json';
import { FloatingDockProvider, useFloatingDockSlot } from '@/components/floating-dock';
import { simulerLaFenetre } from '@/test/fenetre-simulee';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
// TCK-743 — le corps du widget porte toutes ses règles ; `ChatWidget` n'en est plus que la garde
// « connecté », éprouvée par `ChatWidget.garde.test.tsx`.
import { CorpsDuWidget as ChatWidget } from '../CorpsDuWidget';

const usePathnameMock = vi.fn<() => string>();
const useAuthMock = vi.fn<() => { user: { id: number } | null }>();

vi.mock('next/navigation', () => ({
  usePathname: () => usePathnameMock(),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => useAuthMock(),
}));

const nonLus = vi.hoisted(() => ({ compte: 0 }));
vi.mock('../useUnreadCount', () => ({
  useUnreadCount: () => nonLus.compte,
}));

vi.mock('@/components/messages/ConversationList', () => ({
  ConversationList: () => <div data-testid="conv-list" />,
}));

vi.mock('@/components/messages/ChatView', () => ({
  ChatView: ({ onBack }: { onBack?: () => void }) => (
    <div data-testid="chat-view">
      <button type="button" onClick={onBack}>
        retour-chat
      </button>
    </div>
  ),
}));

vi.mock('@/components/messages/PropertyDraftChatView', async () => {
  const { useState } = await import('react');
  return {
    // Le vrai composant tient son texte depuis le montage : la doublure aussi (P368.01).
    PropertyDraftChatView: ({ onBack, property }: { onBack?: () => void; property: { slug: string } }) => {
      const [texte, setTexte] = useState(property.slug);
      return (
        <div data-testid="chat-draft">
          <input aria-label="texte-du-brouillon" value={texte} onChange={(e) => setTexte(e.target.value)} />
          <button type="button" onClick={onBack}>
            retour-brouillon
          </button>
        </div>
      );
    },
  };
});

const cibleMock = vi.fn<() => unknown>(() => null);
const consommerCible = vi.fn();
vi.mock('@/context/ChatDraftContext', () => ({
  useChatDraft: () => ({
    cible: cibleMock(),
    ouvrirChatBien: vi.fn(),
    consommerCible: () => {
      consommerCible();
      cibleMock.mockReturnValue(null);
    },
  }),
}));

function wrap(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <NextIntlClientProvider locale="fr" messages={frMessages}>
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </NextIntlClientProvider>
  );
}

describe('<ChatWidget> visibility', () => {
  beforeEach(() => {
    usePathnameMock.mockReturnValue('/');
    useAuthMock.mockReturnValue({ user: { id: 1 } });
  });

  it('renders nothing when the user is anonymous', () => {
    useAuthMock.mockReturnValue({ user: null });
    const { container } = render(wrap(<ChatWidget />));
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing on /auth/* routes', () => {
    usePathnameMock.mockReturnValue('/auth/login');
    const { container } = render(wrap(<ChatWidget />));
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing on /onboarding/* routes', () => {
    usePathnameMock.mockReturnValue('/onboarding/agent');
    const { container } = render(wrap(<ChatWidget />));
    expect(container).toBeEmptyDOMElement();
  });

  it('TCK-2611 — ne rend rien sur la page d’invitation, page d’entrée', () => {
    usePathnameMock.mockReturnValue('/invitations/accept');
    const { container } = render(wrap(<ChatWidget />));
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing on /maintenance', () => {
    usePathnameMock.mockReturnValue('/maintenance');
    const { container } = render(wrap(<ChatWidget />));
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing on /app/messages itself (avoid duplicate UI)', () => {
    usePathnameMock.mockReturnValue('/app/messages');
    const { container } = render(wrap(<ChatWidget />));
    expect(container).toBeEmptyDOMElement();
  });

  it('TCK-631 — ne rend rien sur le parcours de publication, plein écran', () => {
    usePathnameMock.mockReturnValue('/app/properties/new');
    const { container } = render(wrap(<ChatWidget />));
    expect(container).toBeEmptyDOMElement();
  });

  it('renders the launcher on the home page when authenticated', () => {
    usePathnameMock.mockReturnValue('/');
    render(wrap(<ChatWidget />));
    expect(screen.getByTestId('chat-widget-launcher')).toBeInTheDocument();
  });

  it('renders the launcher on a property page when authenticated', () => {
    usePathnameMock.mockReturnValue('/properties/villa-saly');
    render(wrap(<ChatWidget />));
    expect(screen.getByTestId('chat-widget-launcher')).toBeInTheDocument();
  });

  it.each(['/app', '/app/properties', '/app/leases', '/app/overview/agency', '/app/agency/finances'])(
    'TCK-2619 — %s : rien ne se monte, à aucune largeur — la console porte la messagerie',
    (chemin) => {
      usePathnameMock.mockReturnValue(chemin);
      nonLus.compte = 4;
      try {
        const { container } = render(wrap(<ChatWidget />));
        expect(container).toBeEmptyDOMElement();
        expect(screen.queryByTestId('chat-widget-launcher')).toBeNull();
        expect(screen.queryByTestId('chat-widget-mobile-fab')).toBeNull();
      } finally {
        nonLus.compte = 0;
      }
    },
  );

  it('TCK-2619 — un chemin qui COMMENCE par « /app » sans en être (`/apply`) garde le lanceur', () => {
    usePathnameMock.mockReturnValue('/apply');
    render(wrap(<ChatWidget />));
    expect(screen.getByTestId('chat-widget-launcher')).toBeInTheDocument();
  });

  it('TCK-2481 — hors de /app et du site public, le bouton flottant mobile reste', () => {
    usePathnameMock.mockReturnValue('/properties/villa-saly');
    render(wrap(<ChatWidget />));
    expect(screen.getByTestId('chat-widget-mobile-fab')).toBeInTheDocument();
  });

  it.each(['/fr', '/fr/properties', '/fr/properties/villa-saly', '/wo/agencies'])(
    'TCK-2493 — %s : pas de bouton flottant mobile, et le lanceur de bureau attend `lg`',
    (chemin) => {
      // ADR-0091 §4 — une seule couche d'action en bas : la barre d'onglets publique porte « Messages »
      // sous `lg`, et la fiche y a sa barre d'actions.
      usePathnameMock.mockReturnValue(chemin);
      render(wrap(<ChatWidget />));
      expect(screen.queryByTestId('chat-widget-mobile-fab')).toBeNull();
      const lanceur = screen.getByTestId('chat-widget-launcher');
      const bouton = lanceur.querySelector('button') ?? lanceur;
      expect(bouton.className.split(/\s+/)).toEqual(expect.arrayContaining(['hidden', 'lg:inline-flex']));
    },
  );
});

/**
 * TCK-500 — le panneau ouvert par une fiche de bien.
 *
 * Le cas qui a été cassé une fois : `open` reste `false` quand c'est la CIBLE qui tient le
 * panneau ouvert. Un « retour » qui se contentait de consommer la cible faisait donc disparaître
 * le panneau entier, sur un bouton qui promet de reculer d'un cran.
 */
describe('<ChatWidget> ouvert depuis une fiche de bien', () => {
  const BIEN = {
    id: 1,
    slug: 'villa-almadies',
    title: 'Villa 4 pièces aux Almadies',
    reference_number: 'TK-2451',
    main_photo_url: null,
  };

  beforeEach(() => {
    usePathnameMock.mockReturnValue('/properties/villa-almadies');
    useAuthMock.mockReturnValue({ user: { id: 1 } });
    consommerCible.mockReset();
    cibleMock.mockReturnValue(null);
  });

  it('ouvre le panneau sur le brouillon sans que le lanceur ait été cliqué', () => {
    cibleMock.mockReturnValue({
      conversation_id: null,
      can_message: true,
      property: BIEN,
      recipient: null,
    });
    render(wrap(<ChatWidget />));

    expect(screen.getByTestId('chat-widget-panel')).toBeInTheDocument();
    expect(screen.getByTestId('chat-draft')).toBeInTheDocument();
  });

  it('P368.01 — contacter pour un second bien repart du brouillon de CE bien, pas du texte tapé pour le premier', () => {
    const pour = (slug: string) => ({ conversation_id: null, can_message: true, property: { ...BIEN, slug }, recipient: null });
    cibleMock.mockReturnValue(pour('villa-almadies'));
    const { rerender } = render(wrap(<ChatWidget />));
    fireEvent.change(screen.getByLabelText('texte-du-brouillon'), { target: { value: 'La villa est-elle libre ?' } });

    cibleMock.mockReturnValue(pour('studio-ngor'));
    rerender(wrap(<ChatWidget />));

    expect(screen.getByLabelText('texte-du-brouillon')).toHaveValue('studio-ngor');
  });

  it('ouvre le fil EXISTANT plutôt que le brouillon quand il y en a un', () => {
    cibleMock.mockReturnValue({
      conversation_id: 55,
      can_message: true,
      property: BIEN,
      recipient: null,
    });
    render(wrap(<ChatWidget />));

    expect(screen.getByTestId('chat-view')).toBeInTheDocument();
    expect(screen.queryByTestId('chat-draft')).not.toBeInTheDocument();
  });

  it('« retour » revient à la liste et NE referme PAS le panneau', () => {
    cibleMock.mockReturnValue({
      conversation_id: null,
      can_message: true,
      property: BIEN,
      recipient: null,
    });
    render(wrap(<ChatWidget />));

    fireEvent.click(screen.getByRole('button', { name: 'retour-brouillon' }));

    expect(screen.getByTestId('chat-widget-panel')).toBeInTheDocument();
    expect(screen.getByTestId('conv-list')).toBeInTheDocument();
    expect(screen.queryByTestId('chat-draft')).not.toBeInTheDocument();
  });
});

/**
 * TCK-565 — retour testeur du 2026-09-23 (M15) : « Il me fait penser à un assistant de service
 * clientèle. » Le rond à bulle unique n'avait AUCUN texte visible : son nom n'existait que dans
 * l'`aria-label`, donc pour les seuls lecteurs d'écran. Il ouvre la messagerie de l'utilisateur,
 * et doit le dire à l'écran.
 */
/**
 * Une classe Tailwind qui rend un élément invisible ou sans largeur, préfixes de point de rupture
 * compris (`max-sm:hidden`) — `null` s'il n'y en a pas.
 */
function classeQuiCache(element: HTMLElement): string | null {
  const QUI_CACHE =
    /^(?:hidden|sr-only|invisible|collapse|opacity-0|text-transparent|scale-0|w-0|max-w-0|size-0|h-0|max-h-0|text-\[0(?:px)?\])$/;
  return (
    element.className
      .split(/\s+/)
      .filter(Boolean)
      .find((jeton) => QUI_CACHE.test(jeton.split(':').at(-1) ?? jeton)) ?? null
  );
}

/**
 * Réparation 2 (réserve du vérificateur) : `classeQuiCache` est une liste NOIRE, et deux
 * contournements la laissaient verte — un `style={{ display: 'none' }}` en ligne, et un libellé en
 * `text-[1px] text-primary`, c'est-à-dire illisible et de la couleur du fond de la pilule. Entre
 * le libellé et le lanceur, on n'admet donc plus que des jetons TYPOGRAPHIQUES nommés (taille de
 * l'échelle, graisse, interlignage, troncature) : ni couleur — le libellé HÉRITE celle du lanceur,
 * que le test fixe à la paire `bg-primary` / `text-primary-foreground` —, ni taille arbitraire,
 * ni style en ligne. Tout autre jeton est refusé et devra être ajouté ici en connaissance de cause.
 */
const JETONS_DE_LIBELLE: RegExp[] = [
  /^text-(?:xs|sm|base|lg)$/,
  /^font-(?:medium|semibold|bold)$/,
  /^leading-(?:none|tight|snug|normal)$/,
  /^(?:truncate|whitespace-nowrap)$/,
];

function jetonHorsLibelle(element: HTMLElement): string | null {
  const style = element.getAttribute('style');
  if (style && style.trim() !== '') return `style="${style}"`;
  return (
    element.className
      .split(/\s+/)
      .filter(Boolean)
      .find((jeton) => !JETONS_DE_LIBELLE.some((motif) => motif.test(jeton))) ?? null
  );
}

/**
 * Passe finale (vérificateur, passe 3, réserve D3) : les deux contrôles ci-dessus ne regardent que
 * les nœuds situés ENTRE le libellé et le lanceur. Or le libellé HÉRITE sa taille, sa couleur, son
 * interlignage et son opacité du lanceur : une taille de police nulle posée sur le lanceur lui-même
 * éteignait le libellé et rendait la pastille à icône seule de la capture du testeur — le test
 * restait vert (8 mutations de cette famille, toutes vertes, rejouées le 2026-09-23).
 *
 * Le lanceur porte légitimement des dizaines de jetons de mise en page ; on ne les liste pas. On
 * contrôle les seules FAMILLES qui se transmettent au texte ou l'effacent, et chacune n'admet
 * qu'une liste blanche. Les variantes (`hover:`, `active:`, `md:`…) sont retirées avant l'examen :
 * un effacement conditionnel reste un effacement, sauf `md:hidden`, par lequel le bouton mobile
 * cède la place au lanceur de bureau.
 */
const FAMILLES_HERITEES: Array<[RegExp, RegExp]> = [
  // taille et couleur du texte : l'échelle nommée, et la seule couleur prévue pour ce fond
  [/^text-/, /^text-(?:xs|sm|base|lg|primary-foreground)$/],
  [/^font-/, /^font-(?:medium|semibold|bold)$/],
  [/^leading-/, /^leading-(?:none|tight|snug|normal)$/],
  // aucune de ces familles n'a d'usage sur un lanceur qui doit se lire
  [/^(?:opacity|indent|tracking|blur|brightness)-/, /$^/],
  [/^(?:invisible|sr-only|collapse|contents)$/, /$^/],
  // une réduction à l'appui ou à l'ouverture, jamais un écrasement
  [/^scale-/, /^scale-(?:9[5-9]|100|\[(?:0\.9\d+|1(?:\.\d+)?)\])$/],
];

function jetonDuLanceurQuiEteintLeLibelle(lanceur: HTMLElement): string | null {
  const style = lanceur.getAttribute('style') ?? '';
  // Le bouton mobile se place par `bottom` en ligne (créneau du FloatingDock) : rien d'autre.
  const proprietes = style.split(';').map((d) => d.split(':')[0].trim()).filter(Boolean);
  const intruse = proprietes.find((p) => p !== 'bottom');
  if (intruse) return `style: ${intruse}`;

  for (const jeton of lanceur.className.split(/\s+/).filter(Boolean)) {
    // Une propriété CSS arbitraire (crochets contenant « nom: valeur ») échappe à toute famille.
    if (/\[[a-z-]+:/.test(jeton)) return jeton;
    const variantes = jeton.split(':');
    const base = variantes.pop() ?? jeton;
    if (base === 'hidden') {
      if (variantes.join(':') !== 'md') return jeton;
      continue;
    }
    const famille = FAMILLES_HERITEES.find(([motif]) => motif.test(base));
    if (famille && !famille[1].test(base)) return jeton;
  }
  return null;
}

describe('<ChatWidget> dit ce qu’il ouvre (M15)', () => {
  beforeEach(() => {
    usePathnameMock.mockReturnValue('/properties');
    useAuthMock.mockReturnValue({ user: { id: 1 } });
    cibleMock.mockReturnValue(null);
  });

  it.each([
    ['le bouton flottant mobile', 'chat-widget-mobile-fab'],
    ['le lanceur de bureau', 'chat-widget-launcher'],
  ])('%s porte le libellé VISIBLE « Messagerie »', (_nom, testId) => {
    render(wrap(<ChatWidget />));
    const lanceur = screen.getByTestId(testId);

    const libelle = within(lanceur).getByText('Messagerie');
    // Visible : ni retiré de l'arbre d'accessibilité…
    expect(libelle.closest('[aria-hidden="true"]')).toBeNull();
    // …ni masqué par une classe, sur le libellé ou entre lui et le lanceur. jsdom ne charge
    // aucune CSS : on ne peut pas y mesurer une largeur, on refuse donc les classes qui cachent.
    // La première version ne refusait que `sr-only` — le libellé passé en `hidden`, ou écrasé
    // par `max-w-0 overflow-hidden`, la laissait verte (relevé du vérificateur, 2026-09-23).
    for (let noeud: HTMLElement | null = libelle; noeud && noeud !== lanceur; noeud = noeud.parentElement) {
      expect(classeQuiCache(noeud), noeud.outerHTML).toBeNull();
      expect(jetonHorsLibelle(noeud), noeud.outerHTML).toBeNull();
    }
    // `toBeVisible` attrape ce que les classes ne disent pas : `display: none` ou `visibility`
    // posés en ligne, l'attribut `hidden`, un ancêtre transparent.
    expect(libelle).toBeVisible();
    // Et le libellé se lit : il hérite la couleur de premier plan PRÉVUE pour ce fond.
    expect(lanceur).toHaveClass('bg-primary', 'text-primary-foreground');
    // …et rien, sur le lanceur lui-même, ne l'éteint par héritage (taille, couleur concurrente,
    // interlignage, opacité, propriété arbitraire).
    expect(jetonDuLanceurQuiEteintLeLibelle(lanceur), lanceur.className).toBeNull();
    // Le lanceur lui-même ne rogne pas son contenu : c'est ainsi qu'un libellé disparaîtrait
    // derrière une pastille de largeur fixe.
    expect(lanceur).not.toHaveClass('overflow-hidden');
    expect(lanceur.className).not.toMatch(/(?:^|\s)(?:size|w|max-w)-(?:\d|\[)/);
  });

  it('le nom accessible CONTIENT le libellé visible (WCAG 2.5.3)', () => {
    render(wrap(<ChatWidget />));

    for (const testId of ['chat-widget-mobile-fab', 'chat-widget-launcher']) {
      const nom = screen.getByTestId(testId).getAttribute('aria-label') ?? '';
      expect(nom.toLowerCase()).toContain('messagerie');
    }
  });

  it('le bouton mobile mène à la messagerie pleine page', () => {
    render(wrap(<ChatWidget />));
    expect(screen.getByTestId('chat-widget-mobile-fab')).toHaveAttribute('href', '/app/messages');
  });
});

/**
 * TCK-2485 — le panneau ouvert ne passe plus au-dessus d'un dialogue modal.
 *
 * Il valait `z-[1000]` (TCK-275, 2026-05-16) pour passer au-dessus des calques de Leaflet (200-1000),
 * qui se comparaient alors à ceux de la page. Depuis le 2026-10-05, `.leaflet-container` les enferme
 * (`isolation: isolate`, `globals.css`, gardé par `carte-isolee.test.ts`) : le 1000 ne servait plus
 * qu'à passer au-dessus de la palette ⌘K et de tout `Dialog` (`z-50`) — 121,6 × 274 px de la palette
 * recouverts à 1024 px (relevé de TCK-2482, M4).
 *
 * Le panneau ouvert vaut désormais le z des dialogues, ni plus ni moins, et l'ÉGALITÉ se tranche par
 * l'ordre du document : un dialogue est porté au bout de `<body>` à son ouverture (il passe dessus) ;
 * la barre publique fixe (`Navbar`, `z-50`, 127 px de haut) est dans `{children}`, que le widget suit
 * dans le layout racine (il passe dessus). En dessous de 50, la barre couvrait la croix du panneau
 * à 1366 × 657 (relevé au navigateur, notes du ticket).
 */
describe('<ChatWidget> — empilement du panneau ouvert (TCK-2485)', () => {
  const RACINE = process.cwd();
  /** Le z sans variante d'un élément : `z-40` → 40, `z-[1000]` → 1000 ; `null` s'il n'en pose pas. */
  const zDe = (el: Element | null): number | null => {
    for (const c of Array.from(el?.classList ?? [])) {
      const m = /^z-(?:(\d+)|\[(\d+)\])$/.exec(c);
      if (m) return Number(m[1] ?? m[2]);
    }
    return null;
  };
  const conteneur = () => screen.getByTestId('chat-widget-launcher').parentElement;

  beforeEach(() => {
    // TCK-2619 — plus sous `/app`, où le widget ne se monte plus : une page hors du site public.
    usePathnameMock.mockReturnValue('/properties/villa-saly');
    useAuthMock.mockReturnValue({ user: { id: 1 } });
    cibleMock.mockReturnValue(null);
  });

  it('ouvert, il ne dépasse pas un dialogue modal du design system — et le dialogue le suit dans le document', () => {
    render(
      wrap(
        <>
          <ChatWidget />
          <Dialog open>
            <DialogContent>
              <DialogTitle>Palette</DialogTitle>
            </DialogContent>
          </Dialog>
        </>,
      ),
    );
    fireEvent.click(screen.getByTestId('chat-widget-launcher'));
    expect(screen.getByTestId('chat-widget-panel')).toBeInTheDocument();

    const voile = document.querySelector('[data-slot="dialog-overlay"]');
    const popup = document.querySelector('[data-slot="dialog-content"]');
    const zPanneau = zDe(conteneur());
    expect(zPanneau, 'le conteneur du panneau ouvert ne pose aucun z').not.toBeNull();
    for (const couche of [voile, popup]) {
      expect(couche).not.toBeNull();
      expect(zPanneau!, `panneau z-${zPanneau} contre ${couche!.getAttribute('data-slot')} z-${zDe(couche)}`)
        .toBeLessThanOrEqual(zDe(couche)!);
    }
    // À égalité, le dernier dans le document est dessus : le dialogue est porté APRÈS le widget.
    expect(conteneur()!.compareDocumentPosition(popup!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('ouvert, il reste au-dessus de ce qui flotte sur la page (z du lanceur fermé : pastille du comparateur, barres flottantes)', () => {
    render(wrap(<ChatWidget />));
    const zFerme = zDe(conteneur());
    expect(zFerme).toBe(40);
    fireEvent.click(screen.getByTestId('chat-widget-launcher'));
    expect(zDe(conteneur())!).toBeGreaterThan(zFerme!);
  });

  it('ouvert, il est au z de la barre publique fixe, et le layout racine rend le widget APRÈS `{children}`', () => {
    render(wrap(<ChatWidget />));
    fireEvent.click(screen.getByTestId('chat-widget-launcher'));
    const navbar = readFileSync(join(RACINE, 'src/components/home/Navbar.tsx'), 'utf8');
    const zBarre = /<nav\s+className=\{`fixed top-0 w-full z-(\d+)\b/.exec(navbar);
    expect(zBarre, 'la barre publique fixe n’a plus son z lisible ici : relire ce test').not.toBeNull();
    expect(zDe(conteneur())).toBe(Number(zBarre![1]));

    const layout = readFileSync(join(RACINE, 'src/app/layout.tsx'), 'utf8');
    const widget = layout.indexOf('<ChatWidget />');
    const enfants = layout.lastIndexOf('{children}');
    expect(widget).toBeGreaterThan(-1);
    expect(enfants).toBeGreaterThan(-1);
    expect(widget, 'le widget doit suivre `{children}` : à z égal, c’est l’ordre qui le pose sur la barre').toBeGreaterThan(enfants);
  });
});

/**
 * TCK-3428 (P288.09) — sous `lg`, le lanceur est masqué sur le site public et ne tient plus de place dans le dock ; le
 * panneau ouvert par une fiche se posait donc sur sa barre basse, sur « Réserver ».
 */
describe('<ChatWidget> — le panneau ouvert et la barre basse de la fiche (TCK-3428)', () => {
  const BASE = 'var(--floating-dock-base, 16px)';
  const AU_DESSUS = `calc(${BASE} + 4.5625rem + 3mm)`;
  let retablir: () => void = () => {};

  function BarreDeLaFiche() {
    const { bottom } = useFloatingDockSlot({
      id: 'barre-de-la-fiche',
      corner: 'bottom-full',
      height: 73,
      safeAreaInset: 'env(safe-area-inset-bottom)',
    });
    return <div style={{ bottom }} />;
  }
  /** Un voisin de l'angle (la pastille du comparateur) : le panneau ouvert ne doit pas le pousser. */
  function Voisin() {
    const { bottom } = useFloatingDockSlot({ id: 'voisin', corner: 'bottom-right', priority: 1, height: 48 });
    return <div data-testid="voisin" data-bottom={bottom} />;
  }

  function ouvrir(largeur: number, hauteur: number, { barre = true, chemin = '/fr/properties/villa-almadies', police = 16 } = {}) {
    retablir = simulerLaFenetre(largeur, { hauteur, police });
    usePathnameMock.mockReturnValue(chemin);
    useAuthMock.mockReturnValue({ user: { id: 1 } });
    cibleMock.mockReturnValue({ conversation_id: 55, can_message: true, property: { id: 1 }, recipient: null });
    render(
      wrap(
        <FloatingDockProvider>
          {barre ? <BarreDeLaFiche /> : null}
          <Voisin />
          <ChatWidget />
        </FloatingDockProvider>,
      ),
    );
    const panneau = screen.getByTestId('chat-widget-panel');
    return { panneau, bas: panneau.parentElement!.style.bottom };
  }

  afterEach(() => {
    retablir();
    cibleMock.mockReturnValue(null);
  });

  it.each([
    [820, 1180],
    [768, 1024],
    [960, 600],
    [1023, 481],
  ])('%i × %i : il se pose au-dessus de la barre, et sa hauteur se réduit d’autant', (largeur, hauteur) => {
    const { panneau, bas } = ouvrir(largeur, hauteur);
    expect(bas).toBe(AU_DESSUS);
    expect(panneau.style.maxHeight).toBe(`calc(100dvh - ${AU_DESSUS} - var(--spacing) * 7)`);
    // Le lanceur reste masqué, et le panneau ne réclame aucune place : la pastille voisine ne bouge pas.
    expect(screen.getByTestId('chat-widget-launcher')).toHaveClass('hidden', 'lg:inline-flex');
    expect(screen.getByTestId('voisin').dataset.bottom).toBe(AU_DESSUS);
  });

  it.each([
    [1366, 768, 24],
    [1180, 800, 24],
    [1180, 800, 20],
  ])('TCK-3637 (P307.02) — %i × %i, police de %i px : la barre de la fiche est là, le panneau se pose au-dessus', (largeur, hauteur, police) => {
    const { panneau, bas } = ouvrir(largeur, hauteur, { police });
    expect(bas).toBe(AU_DESSUS);
    expect(panneau.style.maxHeight).toBe(`calc(100dvh - ${AU_DESSUS} - var(--spacing) * 7)`);
  });

  it('TCK-3637 (P307.02) — le panneau suit la police du navigateur : aucune cote en pixels', () => {
    expect(ouvrir(1600, 900).panneau.className).not.toMatch(/\b(?:h|w|max-h|max-w)-\[[^\]]*\dpx/);
  });

  it.each([
    ['téléphone couché', 844, 390],
    ['30 rem de haut', 1023, 480],
  ])('%s : rien ne change', (_cas, largeur, hauteur) => {
    const { panneau, bas } = ouvrir(largeur, hauteur);
    expect(bas).toBe(BASE);
    expect(panneau.style.maxHeight).toBe('');
  });

  it('sans barre basse, le panneau garde sa place', () => {
    expect(ouvrir(820, 1180, { barre: false }).bas).toBe(BASE);
  });

  it('dès `lg`, le créneau du lanceur décide, comme avant', () => {
    const { panneau, bas } = ouvrir(1024, 768, { barre: false });
    expect(bas).toBe(BASE);
    expect(panneau.style.maxHeight).toBe('');
    expect(screen.getByTestId('voisin').dataset.bottom).toBe(`calc(${BASE} + 3.5rem + 3mm)`);
  });
});
