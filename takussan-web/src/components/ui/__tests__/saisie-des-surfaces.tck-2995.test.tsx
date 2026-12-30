/**
 * ADR-0133, amendement du 2026-11-22 (TCK-2995, TCK-2996, TCK-2997) — les surfaces superposées en saisie.
 *
 * Le clavier ouvert, seul un téléphone le juge (ADR-0133, « Conséquences ») ; ici, ce qui le commande :
 * - une surface ouverte s'abonne à LA mesure (`<html>` porte `--vue-h`), et s'en désabonne fermée ;
 * - ses classes `saisie:` la calent sur la fenêtre visible, et rien d'autre ne change hors saisie ;
 * - le champ focalisé est ramené en vue quand la saisie s'ouvre ;
 * - la conversation ouverte au téléphone se cale par `globals.css`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { PanneauDroit } from '@/components/ui/panneau-droit';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { withIntl } from '@/test/intl';

const racine = document.documentElement;
const avantVue = Object.getOwnPropertyDescriptor(window, 'visualViewport');
const avantMedia = window.matchMedia;
const avantVers = HTMLElement.prototype.scrollIntoView;

function pointeurGrossier() {
  window.matchMedia = ((requete: string) => ({
    matches: requete.includes('coarse'),
    media: requete,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

beforeEach(() => {
  Object.defineProperty(window, 'visualViewport', {
    configurable: true,
    value: Object.assign(new EventTarget(), { height: 844, offsetTop: 0 }),
  });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });
});
afterEach(() => {
  if (avantVue) Object.defineProperty(window, 'visualViewport', avantVue);
  else delete (window as { visualViewport?: unknown }).visualViewport;
  window.matchMedia = avantMedia;
  HTMLElement.prototype.scrollIntoView = avantVers;
});

function Feuille({ ouverte }: { readonly ouverte: boolean }) {
  return withIntl(
    <FeuilleDuBas open={ouverte} titre="Demander au fil" pied={<button type="button">Envoyer</button>}>
      <input aria-label="Question" placeholder="Ex. : quand visiter ?" />
    </FeuilleDuBas>,
  );
}

describe('TCK-2995 — la feuille du bas suit le clavier', () => {
  it('ouverte, elle s’abonne à la mesure ; fermée, `<html>` est rendu propre', () => {
    const { rerender } = render(<Feuille ouverte />);
    expect(racine.style.getPropertyValue('--vue-h')).toBe('844px');
    rerender(<Feuille ouverte={false} />);
    expect(racine.style.getPropertyValue('--vue-h')).toBe('');
  });

  it('en saisie : posée sur le clavier, bornée par la fenêtre visible, sans zone sûre au pied', () => {
    render(<Feuille ouverte />);
    const feuille = document.querySelector('[data-slot="feuille-du-bas"]') as HTMLElement;
    expect(feuille).toHaveClass(
      'saisie:bottom-[var(--clavier,0px)]',
      'saisie:max-h-[min(90dvh,calc(var(--vue-h,90dvh)-var(--spacing)*2))]',
    );
    // Hors saisie, la géométrie d'avant : 90 % de la hauteur, collée en bas.
    expect(feuille).toHaveClass('bottom-0', 'max-h-[90dvh]');
    expect(document.querySelector('[data-slot="feuille-du-bas-pied"]')).toHaveClass('max-md:saisie:pb-3');
  });

  // TCK-3252 (P270.06, ADR-0133 § 15) — un téléphone couché et une tablette dépassent `md` : la feuille y est un panneau
  // latéral ou un dialogue, qui se cale sur la fenêtre visible sans changer de côté ni de largeur.
  it.each([
    ['panneau', ['md:saisie:top-[var(--vue-top,0px)]', 'md:saisie:bottom-auto', 'md:saisie:h-[var(--vue-h,100dvh)]', 'md:saisie:max-h-none'], 'md:w-panneau'],
    ['dialogue', ['md:saisie:top-[calc(var(--vue-top,0px)+var(--vue-h,100dvh)/2)]', 'md:saisie:bottom-auto', 'md:saisie:max-h-[var(--vue-h,100dvh)]'], 'md:w-130'],
  ] as const)('dès `md`, en saisie, la forme « %s » tient dans la fenêtre visible', (bureau, enSaisie, largeur) => {
    render(withIntl(<FeuilleDuBas open titre="Réviser le loyer" bureau={bureau}><input aria-label="Loyer" placeholder="Ex. : 150 000" /></FeuilleDuBas>));
    expect(document.querySelector('[data-slot="feuille-du-bas"]')).toHaveClass(...enSaisie, largeur);
  });

  it('le champ focalisé est ramené en vue quand la saisie s’ouvre', () => {
    pointeurGrossier();
    const vers = vi.fn();
    HTMLElement.prototype.scrollIntoView = vers;
    render(<Feuille ouverte />);
    act(() => screen.getByLabelText('Question').focus());
    expect(racine.dataset.saisie).toBe('ouvert');
    expect(vers).toHaveBeenCalledWith({ block: 'nearest' });
  });
});

describe('TCK-2995 — le panneau plein écran (sous `xl`) se cale sur la fenêtre visible', () => {
  function Panneau() {
    return withIntl(
      <PanneauDroit open titre="Nouveau client" sousTitre="1 sur 2 · qui" formulaire pied={<button type="button">Continuer</button>}>
        <input aria-label="Prénom" placeholder="Ex. : Awa" />
      </PanneauDroit>,
    );
  }

  it('s’abonne à la mesure, et porte les classes du cadre en saisie', () => {
    render(<Panneau />);
    expect(racine.style.getPropertyValue('--vue-h')).toBe('844px');
    const panneau = document.querySelector('[data-slot="panneau-droit"]') as HTMLElement;
    expect(panneau).toHaveClass(
      'max-xl:saisie:top-[var(--vue-top,0px)]',
      'max-xl:saisie:bottom-auto',
      'max-xl:saisie:h-[var(--vue-h,100dvh)]',
    );
    expect(panneau).toHaveClass('inset-y-0');
  });

  it('l’en-tête du formulaire passe à 44 px sans sa ligne d’étape ; le pied garde son action', () => {
    render(<Panneau />);
    expect(document.querySelector('[data-slot="panneau-droit-en-tete"]')).toHaveClass('h-14', 'saisie:h-11');
    expect(screen.getByText('1 sur 2 · qui')).toHaveClass('saisie:hidden');
    const pied = document.querySelector('[data-slot="panneau-droit-pied"]') as HTMLElement;
    expect(pied).toHaveClass('saisie:pb-3');
    expect(pied).not.toHaveClass('saisie:hidden');
  });
});

describe('TCK-2996 — la conversation ouverte au téléphone (`globals.css`)', () => {
  const css = readFileSync(join(process.cwd(), 'src', 'app', 'globals.css'), 'utf8').replace(/\s+/g, ' ');

  it('en saisie, le cadre se cale sur la fenêtre visible', () => {
    expect(css).toContain(
      'html[data-saisie="ouvert"] [data-cadre-de-conversation] { position: fixed; inset-inline: 0; top: var(--vue-top, 0px); height: var(--vue-h, 100dvh); min-height: 0; margin: 0; z-index: 30; }',
    );
  });

  it('l’en-tête du fil passe à 44 px ; les puces du pont et le bandeau de l’objet se replient', () => {
    expect(css).toContain('html[data-saisie="ouvert"] [data-cadre-de-conversation] [data-slot="en-tete-du-fil"] { height: 2.75rem; }');
    expect(css).toContain(
      'html[data-saisie="ouvert"] [data-cadre-de-conversation] :is([data-testid="puces-du-pont"], [data-slot="bandeau-de-la-salle"]) { display: none; }',
    );
  });

  it('les règles vivent sous `md` seulement', () => {
    const debut = css.indexOf('[data-cadre-de-conversation] {');
    const media = css.lastIndexOf('@media', debut);
    expect(css.slice(media, media + 30)).toContain('@media (width < 48rem)');
  });
});

/**
 * TCK-3149 (P259.02, ADR-0133 § 11-12) — `DialogContent` et `SheetContent` : la surface tient dans la fenêtre visible,
 * en saisie seulement, à toute largeur (§ 15, TCK-3252).
 */
describe('TCK-3149 — les dialogues et les `Sheet` suivent le clavier', () => {
  const champ = <input aria-label="Montant" placeholder="Ex. : 150 000" />;
  function Dialogue({ ouvert = true, ...props }: { readonly ouvert?: boolean; readonly className?: string; readonly 'data-slot'?: string }) {
    return withIntl(
      <Dialog open={ouvert}>
        <DialogContent {...props}>
          <DialogTitle>Créer la facture</DialogTitle>
          {champ}
        </DialogContent>
      </Dialog>,
    );
  }
  function Panneau({ cote }: { readonly cote: 'left' | 'right' | 'top' | 'bottom' }) {
    return withIntl(
      <Sheet open>
        <SheetContent side={cote}>
          <SheetTitle>Inviter un bailleur</SheetTitle>
          {champ}
        </SheetContent>
      </Sheet>,
    );
  }
  const surface = (slot: string) => document.querySelector(`[data-slot="${slot}"]`) as HTMLElement;

  it('le dialogue ouvert s’abonne à la mesure ; fermé, `<html>` est rendu propre', () => {
    const { rerender } = render(<Dialogue />);
    expect(racine.style.getPropertyValue('--vue-h')).toBe('844px');
    rerender(<Dialogue ouvert={false} />);
    expect(racine.style.getPropertyValue('--vue-h')).toBe('');
  });

  it('le dialogue : centré dans la fenêtre visible et borné par elle ; hors saisie, la place d’avant', () => {
    render(<Dialogue />);
    expect(surface('dialog-content')).toHaveClass(
      'saisie:top-[calc(var(--vue-top,0px)+var(--vue-h,100dvh)/2)]',
      'saisie:-translate-y-1/2',
      'saisie:max-h-[var(--vue-h,100dvh)]',
    );
    expect(surface('dialog-content')).toHaveClass('top-haut-dialogue', 'translate-y-decalage-dialogue', 'max-h-hauteur-max-dialogue', 'overflow-y-auto');
  });

  it.each([
    ['right', ['saisie:top-[var(--vue-top,0px)]', 'saisie:bottom-auto', 'saisie:h-[var(--vue-h,100dvh)]'], 'inset-y-0'],
    ['left', ['saisie:top-[var(--vue-top,0px)]', 'saisie:bottom-auto', 'saisie:h-[var(--vue-h,100dvh)]'], 'inset-y-0'],
    ['bottom', ['saisie:bottom-[var(--clavier,0px)]', 'saisie:max-h-[min(90dvh,calc(var(--vue-h,90dvh)-var(--spacing)*2))]'], 'bottom-0'],
    ['top', ['saisie:top-[var(--vue-top,0px)]', 'saisie:max-h-[var(--vue-h,90dvh)]'], 'top-0'],
  ] as const)('la `Sheet` de côté %s : dans la fenêtre visible, son contenu défile', (cote, enSaisie, avant) => {
    render(<Panneau cote={cote} />);
    expect(racine.style.getPropertyValue('--vue-h')).toBe('844px');
    expect(surface('sheet-content')).toHaveClass(...enSaisie, 'saisie:overflow-y-auto', avant);
  });

  it.each([
    ['un dialogue', <Dialogue key="d" />],
    ['un dialogue qui renomme son `data-slot`', <Dialogue key="n" data-slot="autre-heure" />],
    ['une `Sheet`', <Panneau key="s" cote="right" />],
  ])('le champ focalisé est ramené en vue : %s', (_cas, ui) => {
    pointeurGrossier();
    const vers = vi.fn();
    HTMLElement.prototype.scrollIntoView = vers;
    render(ui);
    act(() => screen.getByLabelText('Montant').blur());
    vers.mockClear();
    act(() => screen.getByLabelText('Montant').focus());
    expect(racine.dataset.saisie).toBe('ouvert');
    expect(vers).toHaveBeenCalledWith({ block: 'nearest' });
  });

  // TCK-3252 — la borne à `md` laissait sans réglage un téléphone couché et une tablette, `FeuilleDeLien` comprise.
  it('aucune primitive ne borne à `md` la place d’une surface en saisie', () => {
    for (const fichier of ['ui/dialog.tsx', 'ui/sheet.tsx', 'ui/feuille-du-bas.tsx', 'lien-public/FeuilleDeLien.tsx']) {
      const source = readFileSync(join(process.cwd(), 'src', 'components', fichier), 'utf8');
      expect(source, fichier).not.toMatch(/max-(sm|md|lg):saisie:-?(top|bottom|h|max-h|translate|inset|overflow)-/);
    }
  });

  // Relevé dans Chrome : `translate-none` défait par le `-translate-y-1/2` de la saisie rendait aussi le décalage
  // horizontal, et « Nouvelle conversation » sortait à moitié de l'écran.
  it('les écrans pleins gardent leur place en saisie : le centrage se défait par axe', () => {
    const lire = (fichier: string) => readFileSync(join(process.cwd(), 'src', 'components', fichier), 'utf8');
    const nouvelle = lire('messages/NouvelleConversation.tsx');
    expect(nouvelle).toContain('max-lg:translate-x-0 max-lg:translate-y-0');
    expect(nouvelle).not.toContain('translate-none');
    expect(nouvelle).toContain('max-lg:saisie:bottom-auto max-lg:saisie:translate-y-0');
    for (const palette of ['layout/PaletteDeCommandes.tsx', 'layout/console/PaletteDeConsole.tsx']) {
      expect(lire(palette)).toContain('max-md:saisie:top-[var(--vue-top,0px)] max-md:saisie:bottom-auto max-md:saisie:translate-y-0');
    }
  });
});
