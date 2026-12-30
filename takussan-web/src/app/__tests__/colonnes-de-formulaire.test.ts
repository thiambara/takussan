import { readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

import { RACINE_SRC, sourcesDe } from '@/test/analyse-statique';

/**
 * TCK-3934 (P338.05, ADR-0107 § 4) — dans un fichier qui porte des champs, une colonne de grille ne se fixe pas en pixels.
 *
 * Le texte et les marges d'un champ suivent la police du navigateur ; une colonne en `px` non : à 24 px de police, un prix
 * de sept chiffres se lisait avec un chiffre de moins.
 */
const CHAMP = /<(?:form|Form[A-Z]\w*|Input|Textarea)\b/;
const COLONNE_EN_PIXELS = /grid-cols-\[[^\]\s]*\d+px[^\]\s]*\]/g;

/** Des colonnes de PAGE (un aside à côté du contenu), pas de ligne de champs. Un nom périmé rougit. */
const COLONNES_DE_PAGE: Readonly<Record<string, string>> = {
  'app/(dashboard)/app/CorpsDeLIntrouvable.tsx': 'la recherche à côté des raccourcis, dès `xl`',
  'components/bookings/BookingTunnel.tsx': 'le récapitulatif à droite, dès `lg`',
  'components/profile/ProfileAgentDirectorySection.tsx': 'l’aperçu de la fiche à droite, dès `xl`',
  'components/radar-claim/RadarClaimReception.tsx': 'l’annonce à droite, dès `lg`',
};

function colonnesEnPixels(source: string): string[] {
  return CHAMP.test(source) ? (source.match(COLONNE_EN_PIXELS) ?? []) : [];
}

describe('ADR-0107 — les colonnes d’un formulaire suivent la police', () => {
  it('le motif voit une colonne en pixels, et seulement près d’un champ', () => {
    expect(colonnesEnPixels('<FormInput /> sm:grid-cols-[minmax(0,1fr)_110px_40px]')).toHaveLength(1);
    expect(colonnesEnPixels('<FormInput /> sm:grid-cols-[minmax(0,1fr)_6.875rem]')).toEqual([]);
    expect(colonnesEnPixels('<section /> lg:grid-cols-[1fr_380px]')).toEqual([]);
  });

  it('aucun fichier hors des colonnes de page nommées, et aucun nom périmé', () => {
    const trouves = sourcesDe(RACINE_SRC, /(?<!\.test)\.tsx$/)
      .filter((chemin) => colonnesEnPixels(readFileSync(chemin, 'utf8')).length > 0)
      .map((chemin) => relative(RACINE_SRC, chemin).split(sep).join('/'));
    expect(trouves.sort()).toEqual(Object.keys(COLONNES_DE_PAGE).sort());
  });
});
