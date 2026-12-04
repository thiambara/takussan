import { describe, expect, it } from 'vitest';
import { createTranslator } from 'next-intl';
import en from '@/messages/en.json';
import fr from '@/messages/fr.json';
import wo from '@/messages/wo.json';
import { formatteursPour } from '@/lib/format/useFormatteurs';
import type { RadarTargetCriteria } from '@/types/radar';
import { ERREURS_CIBLES_RADAR } from '../../codes-radar';
import { BROUILLON_VIDE, CLES_DE_CRITERE, critereDuChamp, criteresDe, memesCriteres, morceauxDuResume, nombreSaisi, nomDerive } from '../criteres';

const VIDES: RadarTargetCriteria = criteresDe(BROUILLON_VIDE);

/** Un traducteur qui lit le dictionnaire français, interpolation simple comprise. */
function traducteur(espace: Record<string, unknown>) {
  return (cle: string, valeurs: Record<string, string | number> = {}) => {
    const brut = cle.split('.').reduce<unknown>((noeud, segment) => (noeud as Record<string, unknown>)?.[segment], espace);
    if (typeof brut !== 'string') throw new Error(`clé absente : ${cle}`);
    return brut.replace(/\{(\w+)\}/g, (_tout, nom: string) => String(valeurs[nom] ?? ''));
  };
}

const outils = {
  t: traducteur(fr.superAdmin.pages.radar.targets),
  tTypes: traducteur(fr.property.types),
  tSites: traducteur(fr.superAdmin.pages.radar.sites),
  fmt: formatteursPour('fr'),
};

describe('Les critères d\'une cible (TCK-2469)', () => {
  it('le résumé se lit comme on décrit un bien : type, transaction, lieux, prix, chambres', () => {
    const criteres: RadarTargetCriteria = {
      ...VIDES,
      types: ['apartment'],
      contract: 'rent',
      neighborhoods: [{ name: 'Almadies', city: 'Dakar' }, { name: 'Ngor', city: 'Dakar' }],
      price_min: 300000,
      price_max: 700000,
      bedrooms_min: 2,
      bedrooms_max: 3,
    };
    const morceaux = morceauxDuResume(criteres, outils);
    expect(morceaux[0]).toBe('Appartement');
    expect(morceaux[1]).toBe('location');
    expect(morceaux[2]).toBe('Almadies, Ngor');
    expect(morceaux[3]).toMatch(/^300\s000\sF\sCFA – 700\s000\sF\sCFA$/u);
    expect(morceaux[4]).toBe('2-3 ch.');
  });

  it('une borne seule, le meublé, les sites et la fraîcheur se disent aussi', () => {
    const morceaux = morceauxDuResume(
      { ...VIDES, price_max: 500000, bedrooms_min: 2, furnished: false, sites: ['expat_dakar'], max_age_days: 30 },
      outils,
    );
    expect(morceaux).toEqual([
      expect.stringMatching(/^jusqu’à 500\s000\sF\sCFA$/u),
      '2 ch. et plus',
      'non meublé',
      'Expat-Dakar',
      'moins de 30 j',
    ]);
  });

  it('aucun critère : aucun morceau', () => {
    expect(morceauxDuResume(VIDES, outils)).toEqual([]);
  });

  it('le brouillon part avec toutes les clés ; un champ vide vaut null, une saisie non entière part telle quelle', () => {
    const criteres = criteresDe({ ...BROUILLON_VIDE, priceMin: '300 000', bedroomsMax: '', maxAgeDays: '1,5' });
    expect(Object.keys(criteres)).toEqual([...CLES_DE_CRITERE]);
    expect(criteres.price_min).toBe(300000);
    expect(criteres.bedrooms_max).toBeNull();
    expect(nombreSaisi('1,5')).toBe('1,5');
  });

  it('deux jeux égaux à l\'ordre des listes près sont les mêmes critères', () => {
    expect(memesCriteres({ ...VIDES, types: ['villa', 'house'] }, { ...VIDES, types: ['house', 'villa'] })).toBe(true);
    expect(memesCriteres({ ...VIDES, types: ['villa'] }, { ...VIDES, types: ['house'] })).toBe(false);
  });

  it('le chemin d\'un refus nomme son critère', () => {
    expect(critereDuChamp('criteria.neighborhoods.1.name')).toBe('neighborhoods');
    expect(critereDuChamp('criteria.price_min')).toBe('price_min');
    expect(critereDuChamp('criteria.inconnu')).toBeNull();
    expect(critereDuChamp(undefined)).toBeNull();
  });

  it.each([['fr', fr], ['en', en], ['wo', wo]])('chaque code `radar.targets.*` et chaque critère a son libellé en %s', (_langue, messages) => {
    const cibles = messages.superAdmin.pages.radar.targets;
    for (const cle of Object.values(ERREURS_CIBLES_RADAR)) expect((cibles.errors as Record<string, string>)[cle], cle).toBeTruthy();
    for (const cle of CLES_DE_CRITERE) expect((cibles.fields as Record<string, string>)[cle], cle).toBeTruthy();
  });
});

/**
 * TCK-3067 (lot fidélité 5, option b de la session) — le nom d'une cible créée, dérivé de ses critères dans la forme des
 * noms de la liste des cibles de la maquette (« Villas à vendre aux Almadies », « Studios meublés au Plateau »), les lieux
 * après « · ». Traducteur réel (`createTranslator`) : l'accord de « meublé » passe par un `select` ICU.
 */
describe('Le nom dérivé d’une cible (TCK-3067, lot fidélité 5)', () => {
  const outilsDe = (locale: 'fr' | 'en') => {
    const messages = locale === 'fr' ? fr : en;
    return {
      t: createTranslator({ locale, messages, namespace: 'superAdmin.pages.radar.targets' }) as unknown as (cle: string, valeurs?: Record<string, string | number>) => string,
      tTypes: createTranslator({ locale, messages, namespace: 'property.types' }) as unknown as (cle: string) => string,
      tSites: createTranslator({ locale, messages, namespace: 'superAdmin.pages.radar.sites' }) as unknown as (cle: string) => string,
      fmt: formatteursPour(locale),
      locale,
    };
  };
  const nom = (c: Partial<RadarTargetCriteria>, locale: 'fr' | 'en' = 'fr') => nomDerive({ ...VIDES, ...c }, outilsDe(locale));
  const quartier = (name: string) => ({ name, city: 'Dakar' });

  it('la forme des noms de la maquette : types au pluriel, meublé accordé, transaction, puis les lieux', () => {
    expect(nom({ types: ['villa'], contract: 'sale', neighborhoods: [quartier('Almadies')] })).toBe('Villas à vendre · Almadies');
    expect(nom({ types: ['studio'], furnished: true, contract: 'rent', neighborhoods: [quartier('Plateau')] })).toBe('Studios meublés à louer · Plateau');
    expect(nom({ types: ['house', 'villa'], furnished: false })).toBe('Maisons et villas non meublées');
    expect(nom({ types: ['apartment', 'house'], contract: 'rent', neighborhoods: [quartier('Mermoz'), quartier('Sacré-Cœur')] }))
      .toBe('Appartements et maisons à louer · Mermoz et Sacré-Cœur');
  });

  it('les villes quand il n’y a pas de quartier ; « Biens » quand il n’y a pas de type', () => {
    expect(nom({ types: ['land'], cities: ['Dakar'] })).toBe('Terrains · Dakar');
    expect(nom({ contract: 'rent', cities: ['Thiès', 'Mbour'] })).toBe('Biens à louer · Thiès et Mbour');
  });

  it('sans type, transaction, meublé ni lieu : l’aperçu, avec sa capitale ; sans critère : rien', () => {
    expect(nom({ price_max: 500_000 })).toBe(morceauxDuResume({ ...VIDES, price_max: 500_000 }, outilsDe('fr')).join(' · ').replace(/^./, (c) => c.toUpperCase()));
    expect(nom({})).toBe('');
  });

  it('120 caractères au plus, la coupe marquée', () => {
    const long = nom({ types: ['apartment'], neighborhoods: Array.from({ length: 20 }, (_, i) => quartier(`Quartier au très long nom ${i}`)) });
    // 120 au plus : la coupe tombe à 119 caractères, sans l'espace qui la précéderait, puis « … ».
    expect(long.length).toBeLessThanOrEqual(120);
    expect(long.length).toBeGreaterThanOrEqual(118);
    expect(long.endsWith('…')).toBe(true);
  });

  it('en anglais, l’ordre de la langue', () => {
    expect(nom({ types: ['villa'], furnished: true, contract: 'rent', neighborhoods: [quartier('Ngor')] }, 'en')).toBe('Furnished villas to rent · Ngor');
  });
});
