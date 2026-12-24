import { readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

import { RACINE_SRC, sourcesDe } from '@/test/analyse-statique';

/**
 * TCK-3414 (P288.01, P288.02) — un seuil d'écran lu en JavaScript s'écrit en `rem`, comme ceux de Tailwind.
 *
 * Dans une requête média, `rem` suit la police par défaut du navigateur. Un seuil en `px` décroche donc du CSS dès
 * qu'elle dépasse 16 px : entre les deux, la messagerie n'avait ni liste ni retour.
 *
 * La liste est la dette restante. Elle ne s'allonge pas ; un fichier corrigé en sort (`src/lib/seuils-d-ecran.ts`).
 */
const EN_PIXELS: readonly string[] = [
  'app/[locale]/(public)/properties/[slug]/components/PropertyMobileBottomBar.tsx',
  'components/admin/super/PrivacyRequestsConsole.tsx',
  'components/admin/super/abonnements/Abonnements.tsx',
  'components/admin/super/agences/fiche/OngletsDeLaFiche.tsx',
  'components/admin/super/agency-detail.tsx',
  'components/admin/super/credits/Credits.tsx',
  'components/admin/super/credits/Portefeuille.tsx',
  'components/admin/super/kyc-queue.tsx',
  'components/admin/super/mise-en-avant/AgencesDansLAnnuaire.tsx',
  'components/admin/super/mise-en-avant/Annonces.tsx',
  'components/admin/super/mise-en-avant/Mesure.tsx',
  'components/admin/super/mise-en-avant/OffresEtPrix.tsx',
  'components/admin/super/mise-en-avant/pieces.tsx',
  'components/admin/super/payments.tsx',
  'components/admin/super/reversements/Reversements.tsx',
  'components/billing/AdminAgencySubscriptionPanel.tsx',
  'components/bookings/BookingTunnel.tsx',
  'components/chat-widget/CorpsDuWidget.tsx',
  'components/property/PropertiesDiscoveryPage.tsx',
  'components/public/fiche/RechercheDuPortefeuille.tsx',
  'components/reporting/ReportingShell.tsx',
  'components/search/FilterSidebar.tsx',
  'components/search/OutilsFlottantsDeListe.tsx',
  'context/ChatDraftContext.tsx',
  'lib/mesure-des-visiteurs/signaux-web.ts',
];

const SANS_COMMENTAIRES = /\/\*[\s\S]*?\*\/|(?<![:'"`\\])\/\/[^\n]*/g;
const APPEL_EN_PIXELS = /\buseMatchesMaxWidth\(/;
const LIT_UNE_REQUETE = /\b(?:useMatchesMedia|matchMedia)\(/;
/** Une requête ENTIÈRE entre guillemets : un `sizes` d'image (`(max-width: 767px) 100vw`) n'en est pas une. */
const REQUETE_EN_PIXELS = /\((?:(?:min|max)-width:|width\s*[<>]=?)\s*[^)'"`\n]*px\)(?=['"`]| and )/;

function litUnSeuilEnPixels(source: string): boolean {
  const code = source.replace(SANS_COMMENTAIRES, '');
  return APPEL_EN_PIXELS.test(code) || (LIT_UNE_REQUETE.test(code) && REQUETE_EN_PIXELS.test(code));
}

describe('TCK-3414 — les seuils d’écran lus en JavaScript sont en rem', () => {
  it('le détecteur voit les formes en pixels, et elles seules', () => {
    expect(litUnSeuilEnPixels('const c = useMatchesMaxWidth(1023);')).toBe(true);
    expect(litUnSeuilEnPixels("useMatchesMedia('(min-width: 1024px)')")).toBe(true);
    expect(litUnSeuilEnPixels('useMatchesMedia(`(min-width: ${LG}px)`)')).toBe(true);
    expect(litUnSeuilEnPixels("const Q = '(width < 768px) and (hover: none)'; window.matchMedia(Q)")).toBe(true);
    expect(litUnSeuilEnPixels("useMatchesMedia('(width < 64rem)')")).toBe(false);
    expect(litUnSeuilEnPixels("useMatchesMedia(Q); const sizes = '(max-width: 767px) 100vw, 30vw';")).toBe(false);
    expect(litUnSeuilEnPixels('// useMatchesMaxWidth(1023)\nuseMatchesMedia(Q);')).toBe(false);
  });

  it('aucun fichier hors de la dette nommée, et aucun nom périmé dans la dette', () => {
    const trouves = sourcesDe(RACINE_SRC)
      .map((chemin) => ({ chemin, nom: relative(RACINE_SRC, chemin).split(sep).join('/') }))
      .filter(({ nom }) => nom !== 'hooks/useMatchesMedia.ts' && !nom.startsWith('test/'))
      .filter(({ chemin }) => litUnSeuilEnPixels(readFileSync(chemin, 'utf8')))
      .map(({ nom }) => nom);
    expect(trouves.sort()).toEqual([...EN_PIXELS].sort());
  });
});
