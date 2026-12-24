import { describe, expect, it } from 'vitest';

import {
  INDICATIF_PAR_DEFAUT,
  composerTelephone,
  decomposerTelephone,
  formaterTelephone,
  normaliserIndicatif,
  normalizePhoneInput,
  numeroComposable,
  recomposerTelephone,
  relireTelephoneBrouillon,
} from '../phone';

/**
 * TCK-566 — la saisie du téléphone sépare l'INDICATIF (affiché, jamais édité)
 * des CHIFFRES que la personne tape.
 *
 * Le défaut d'origine : l'assistant « Publier votre premier bien » amorçait le
 * champ avec la VALEUR `+221`. Un clic posé en tête du champ, et les chiffres
 * s'inséraient AVANT l'indicatif — `78|+221` à l'écran, `780143710+221` au
 * récapitulatif, et c'est cette chaîne-là qui partait au serveur.
 */
describe('lib/phone — TCK-566', () => {
  it('normalise un indicatif géo, et retombe sur +221 quand il est absent ou illisible', () => {
    expect(normaliserIndicatif('+221')).toBe('+221');
    expect(normaliserIndicatif('221')).toBe('+221');
    expect(normaliserIndicatif(' +33 ')).toBe('+33');
    expect(normaliserIndicatif('')).toBe(INDICATIF_PAR_DEFAUT);
    expect(normaliserIndicatif(undefined)).toBe(INDICATIF_PAR_DEFAUT);
    expect(normaliserIndicatif('abc')).toBe(INDICATIF_PAR_DEFAUT);
  });

  it('compose l’indicatif DEVANT les chiffres tapés, quels qu’ils soient', () => {
    expect(composerTelephone('78', '+221')).toBe('+22178');
    expect(composerTelephone('78 014 37 10', '+221')).toBe('+221780143710');
    // Rien de tapé : rien d'enregistré — pas un indicatif seul.
    expect(composerTelephone('', '+221')).toBe('');
    expect(composerTelephone('  ', '+221')).toBe('');
  });

  it('un « + » ou un « 00 » en tête bascule en numéro international complet', () => {
    expect(composerTelephone('+33 6 12 34 56 78', '+221')).toBe('+33612345678');
    expect(composerTelephone('00221 78 014 37 10', '+221')).toBe('+221780143710');
    expect(composerTelephone('+', '+221')).toBe('+');
  });

  it('+221 : l’indicatif tapé sans « + » (12 chiffres commençant par 221) n’est pas doublé', () => {
    expect(composerTelephone('221780143710', '+221')).toBe('+221780143710');
  });

  it('décompose une valeur en indicatif + saisie, sans jamais laisser l’indicatif dans la saisie', () => {
    expect(decomposerTelephone('+221780143710', '+221')).toEqual({
      international: false,
      saisie: '780143710',
    });
    expect(decomposerTelephone('', '+221')).toEqual({ international: false, saisie: '' });
    expect(decomposerTelephone('+33612345678', '+221')).toEqual({
      international: true,
      saisie: '+33612345678',
    });
    // La forme corrompue que le défaut a produite et enregistrée.
    expect(decomposerTelephone('780143710+221', '+221')).toEqual({
      international: false,
      saisie: '780143710',
    });
  });

  it('recompose une valeur enregistrée — y compris la forme corrompue — en E.164', () => {
    expect(recomposerTelephone('780143710+221', '+221')).toBe('+221780143710');
    expect(recomposerTelephone('770000000', '+221')).toBe('+221770000000');
    expect(recomposerTelephone('+221 77 000 00 00', '+221')).toBe('+221770000000');
    expect(recomposerTelephone('+33612345678', '+221')).toBe('+33612345678');
    expect(recomposerTelephone('', '+221')).toBe('');
  });

  it('un numéro n’est « composable » qu’en E.164 complet, et à 9 chiffres pour +221', () => {
    expect(numeroComposable('+221780143710')).toBe(true);
    expect(numeroComposable('+33612345678')).toBe(true);
    expect(numeroComposable('+22178')).toBe(false);
    expect(numeroComposable('+2217801437100')).toBe(false);
    expect(numeroComposable('780143710+221')).toBe(false);
    expect(numeroComposable('')).toBe(false);
  });

  // Relevé par le vérificateur : seules 2 et 10 chiffres étaient essayés. Une
  // borne relâchée à « 8 ou 9 » passait tous les tests — et `+22178014371`
  // (11 chiffres, E.164 valide en apparence) ouvrait « Envoyer le code » pour
  // un 422 de l'API. Les deux voisins immédiats de la borne, des deux côtés.
  it('la borne +221 est EXACTEMENT 9 chiffres : 8 et 10 sont refusés, 9 accepté', () => {
    expect(numeroComposable('+22178014371')).toBe(false);
    expect(numeroComposable('+221780143710')).toBe(true);
    expect(numeroComposable('+2217801437100')).toBe(false);
  });

  it('relit le téléphone d’un brouillon hérité dans la forme d’aujourd’hui', () => {
    // L'indicatif seul, amorcé comme valeur par l'ancien assistant hôte : pas un numéro.
    expect(relireTelephoneBrouillon('+221', '+221')).toBe('');
    // Forme nationale de l'ancien champ libre, et forme corrompue de TCK-566.
    expect(relireTelephoneBrouillon('771234567', '+221')).toBe('+221771234567');
    expect(relireTelephoneBrouillon('780143710+221', '+221')).toBe('+221780143710');
    // `''` enregistré `null` par le serveur, ou valeur d'un autre type.
    expect(relireTelephoneBrouillon(null, '+221')).toBe('');
    expect(relireTelephoneBrouillon(771234567, '+221')).toBe('');
    // Idempotente : une valeur déjà en E.164, sénégalaise ou non, reste telle quelle.
    expect(relireTelephoneBrouillon('+221771234567', '+221')).toBe('+221771234567');
    expect(relireTelephoneBrouillon('+33612345678', '+221')).toBe('+33612345678');
  });

  // Relevé par le vérificateur (passe 3) : l'ancien autosave amorçait le
  // téléphone avec l'indicatif géo DU JOUR de l'écriture. Relu sous un autre
  // indicatif, ce fantôme passait pour un numéro international (« +221 » tel
  // quel), donc pour une saisie. Un indicatif seul n'est jamais un numéro,
  // quel que soit l'indicatif courant.
  it('un indicatif seul, quel qu’il soit, est relu comme vide', () => {
    expect(relireTelephoneBrouillon('+221', '+33')).toBe('');
    expect(relireTelephoneBrouillon('+33', '+221')).toBe('');
    expect(relireTelephoneBrouillon(' +1268 ', '+221')).toBe('');
    expect(relireTelephoneBrouillon('+', '+221')).toBe('');
    // Au-delà, c'est une saisie : elle est gardée, même incomplète.
    expect(relireTelephoneBrouillon('+33612', '+221')).toBe('+33612');
    expect(relireTelephoneBrouillon('+221', '+221')).toBe('');
  });

  it('formate un numéro sénégalais par groupes pour la lecture, et laisse les autres tels quels', () => {
    expect(formaterTelephone('+221780143710')).toBe('+221 78 014 37 10');
    expect(formaterTelephone('+33612345678')).toBe('+33612345678');
    expect(formaterTelephone('')).toBe('');
  });
});

/**
 * TCK-574 — le « 0 » de PRÉFIXE NATIONAL (trunk prefix) se compose en France,
 * en Belgique, au Royaume-Uni… mais ne s'écrit JAMAIS après l'indicatif :
 * `06 12 34 56 78` se dit `+33 6 12 34 56 78`. Tapé sous `+33`, il donnait
 * `+330612345678` — accepté par le champ comme par l'API (E.164 de 12 chiffres),
 * et un SMS aurait été envoyé vers un numéro qui n'existe pas.
 *
 * Dans quelques pays, le 0 qui suit l'indicatif FAIT PARTIE du numéro et se
 * garde : l'Italie (`+39 06 …`, les fixes), Saint-Marin (`+378 0549 …`), la
 * Côte d'Ivoire (`+225 07 …`, plan à 10 chiffres de 2021), le Bénin
 * (`+229 01 …`, plan à 10 chiffres de 2024), le Gabon (`+241 06 …`) et le
 * Congo (`+242 06 …`).
 */
describe('lib/phone — TCK-574 : préfixe national', () => {
  it('retire le 0 de préfixe national tapé sous un indicatif étranger', () => {
    expect(composerTelephone('0612345678', '+33')).toBe('+33612345678');
    expect(composerTelephone('06 12 34 56 78', '+33')).toBe('+33612345678');
    expect(composerTelephone('0470 12 34 56', '+32')).toBe('+32470123456');
    expect(composerTelephone('07911 123456', '+44')).toBe('+447911123456');
  });

  it('retire aussi le 0 d’un numéro international complet tapé avec lui', () => {
    expect(composerTelephone('+33 06 12 34 56 78', '+221')).toBe('+33612345678');
    expect(composerTelephone('0033 0612345678', '+221')).toBe('+33612345678');
    expect(composerTelephone('+1 0212 555 0100', '+221')).toBe('+12125550100');
  });

  it('garde le 0 là où il est SIGNIFICATIF', () => {
    expect(composerTelephone('06 1234 5678', '+39')).toBe('+390612345678');
    expect(composerTelephone('+39 06 1234 5678', '+221')).toBe('+390612345678');
    expect(composerTelephone('0549 123456', '+378')).toBe('+3780549123456');
    expect(composerTelephone('07 07 12 34 56', '+225')).toBe('+2250707123456');
    expect(composerTelephone('01 97 00 00 00', '+229')).toBe('+2290197000000');
    expect(composerTelephone('06 12 34 56', '+241')).toBe('+24106123456');
    expect(composerTelephone('06 123 4567', '+242')).toBe('+242061234567');
  });

  it('ne retire qu’UN zéro, et jamais un chiffre qui n’est pas en tête', () => {
    expect(composerTelephone('612345678', '+33')).toBe('+33612345678');
    expect(composerTelephone('601234507', '+33')).toBe('+33601234507');
    // Un « 0 » seul n'est pas encore un numéro : rien à enregistrer.
    expect(composerTelephone('0', '+33')).toBe('');
  });

  it('reconnaît la longueur de l’indicatif (1, 2 ou 3 chiffres) pour situer le 0', () => {
    // +2250… : l'indicatif est 225 (3 chiffres), le 0 qui suit est ivoirien.
    expect(composerTelephone('+2250707123456', '+221')).toBe('+2250707123456');
    // +20 (Égypte, 2 chiffres) : `+20 010…` perd son 0 de préfixe.
    expect(composerTelephone('+20 0100 123 4567', '+221')).toBe('+201001234567');
    // +7 (1 chiffre).
    expect(composerTelephone('+7 0912 345 67 89', '+221')).toBe('+79123456789');
  });

  it('le numéro relu d’un brouillon ou d’un profil perd son 0 résiduel', () => {
    expect(recomposerTelephone('+330612345678', '+33')).toBe('+33612345678');
    expect(recomposerTelephone('+330612345678', '+221')).toBe('+33612345678');
    expect(relireTelephoneBrouillon('+330612345678', '+221')).toBe('+33612345678');
    expect(recomposerTelephone('+390612345678', '+221')).toBe('+390612345678');
  });

  it('un 0 résiduel après l’indicatif n’est pas composable ; un 0 significatif l’est', () => {
    expect(numeroComposable('+330612345678')).toBe(false);
    expect(numeroComposable('+2210771234567')).toBe(false);
    expect(numeroComposable('+33612345678')).toBe(true);
    expect(numeroComposable('+390612345678')).toBe(true);
    expect(numeroComposable('+2250707123456')).toBe(true);
  });
});

/**
 * TCK-574 repair-1 — le champ LIBRE de la page de profil (`ProfileContactSection`)
 * passe par `normalizePhoneInput`, pas par `<PhoneInput>` : « +33 06 12 34 56 78 »
 * y restait `+330612345678`, que `UpdateProfileRequest` enregistrait et que
 * « Vérifier » envoyait ensuite au SMS. Mesuré par le vérificateur au navigateur
 * (360 et 1280 px) avant ce correctif.
 */
describe('lib/phone — TCK-574 : normalizePhoneInput retire le préfixe national', () => {
  it.each([
    ['+33 06 12 34 56 78', '+33612345678'],
    ['+33 (0)6 12 34 56 78', '+33612345678'],
    ['+44 07911 123456', '+447911123456'],
    ['+212 06-12-34-56-78', '+212612345678'],
  ])('%s → %s', (tape, attendu) => {
    expect(normalizePhoneInput(tape)).toBe(attendu);
  });

  it.each([
    ['+39 06 1234 5678', '+390612345678'],
    ['+225 07 12 34 56 78', '+2250712345678'],
    ['+221 77 123 45 67', '+221771234567'],
    ['771234567', '771234567'],
    ['', ''],
  ])('garde %s tel quel (→ %s)', (tape, attendu) => {
    expect(normalizePhoneInput(tape)).toBe(attendu);
  });
});

/**
 * TCK-3547 (P301.01) — un numéro COPIÉ d'une fiche de contact peut arriver entouré de marques de sens
 * d'écriture, ou coupé de tirets non ASCII. Le « + » caché derrière la marque n'était pas vu : un numéro
 * français devenait `+22133612345678`, que `isE164` accepte.
 */
describe('lib/phone — TCK-3547 : marques invisibles et tirets d’un numéro collé', () => {
  it.each([
    ['\u202A+33 6 12 34 56 78\u202C', '+33612345678'],
    ['\u2066+33 6 12 34 56 78\u2069', '+33612345678'],
    ['\u202A0033 6 12 34 56 78\u202C', '+33612345678'],
    ['\u202D77 123 45 67\u202C', '+221771234567'],
    ['77\u2011123\u201145\u201167', '+221771234567'],
    ['77123\u200B4567', '+221771234567'],
    ['\u202A\u202C', ''],
  ])('composerTelephone : %j sous +221 rend %s', (saisie, attendu) => {
    expect(composerTelephone(saisie, '+221')).toBe(attendu);
  });

  it.each([
    ['\u202A+221 77 123 45 67\u202C', '+221771234567'],
    ['+221\u201177\u2011123\u201145\u201167', '+221771234567'],
    ['+221 77\u2013123\u201345\u201367', '+221771234567'],
    ['\u2066+33 06 12 34 56 78\u2069', '+33612345678'],
    ['\u202A\u202C', ''],
  ])('normalizePhoneInput : %j rend %s', (saisie, attendu) => {
    expect(normalizePhoneInput(saisie)).toBe(attendu);
  });
});
