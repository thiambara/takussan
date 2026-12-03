/**
 * TCK-3058 (AC3, AC4) — le compte d'un SMS en segments : GSM 160 / 153, UCS-2 70 / 67, l'extension GSM compte double.
 */
import { describe, expect, it } from 'vitest';

import { mesurerSms, versAlphabetGsm } from '../sms-segments';

const gsm = (n: number) => 'a'.repeat(n);
const ucs2 = (n: number) => `ê${'a'.repeat(n - 1)}`;

describe('mesurerSms — AC3', () => {
  it.each([
    [160, 1],
    [161, 2],
    [306, 2],
    [307, 3],
  ])('%i caractères GSM → %i segment(s)', (n, segments) => {
    const mesure = mesurerSms(gsm(n));
    expect(mesure.encodage).toBe('gsm');
    expect(mesure.segments).toBe(segments);
  });

  it.each([
    [70, 1],
    [71, 2],
    [134, 2],
    [135, 3],
  ])('%i caractères dont un « ê » → UCS-2, %i segment(s)', (n, segments) => {
    const mesure = mesurerSms(ucs2(n));
    expect(mesure.encodage).toBe('ucs2');
    expect(mesure.caracteres).toBe(n);
    expect(mesure.segments).toBe(segments);
    expect(mesure.horsAlphabet).toEqual(['ê']);
  });

  it('« € » compte deux unités en GSM, et reste en GSM', () => {
    expect(mesurerSms('€').unites).toBe(2);
    expect(mesurerSms('€').encodage).toBe('gsm');
    expect(mesurerSms(`${gsm(159)}€`).segments).toBe(2);
    expect(mesurerSms(`${gsm(158)}€`).segments).toBe(1);
  });

  it('les lettres accentuées de l’alphabet GSM (é, è, à) ne font pas basculer ; « ç » oui', () => {
    expect(mesurerSms('Réservation confirmée, à très vite').encodage).toBe('gsm');
    expect(mesurerSms('Paiement reçu').horsAlphabet).toEqual(['ç']);
  });

  it('un texte vide ne coûte rien', () => {
    expect(mesurerSms('').segments).toBe(0);
  });
});

describe('versAlphabetGsm — AC4', () => {
  // Le SMS rendu de la maquette (107 caractères, la maquette en annonce 101) : l'apostrophe typographique le fait passer
  // en UCS-2, deux segments ; remplacée par « ' », un seul.
  const SMS = 'Takussan : votre réservation BK-2026-001 est confirmée. L’arrivée se fait à partir de 14 h, Villa Almadies.';

  it('nomme l’apostrophe, et son remplacement ramène le SMS à un segment', () => {
    expect(mesurerSms(SMS)).toMatchObject({ encodage: 'ucs2', segments: 2, horsAlphabet: ['’'] });
    const remplace = versAlphabetGsm(SMS);
    expect(remplace).toContain("L'arrivée");
    expect(mesurerSms(remplace ?? '')).toMatchObject({ encodage: 'gsm', segments: 1 });
  });

  it('ne propose rien quand un caractère n’a pas d’équivalent GSM', () => {
    expect(versAlphabetGsm('L’être')).toBeNull();
    expect(versAlphabetGsm('Bonjour')).toBeNull();
  });
});
