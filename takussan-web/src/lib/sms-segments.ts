/**
 * TCK-3058 — le compte d'un SMS, en segments facturés : **une seule fonction pure**, partagée par le compteur de l'aperçu
 * et par l'alerte de l'éditeur des modèles de notification.
 *
 * Alphabet GSM 03.38 (7 bits) : 160 caractères pour un segment, **153** par segment au-delà (l'en-tête de
 * concaténation en prend 7). Les caractères de l'extension (`€ [ ] { } ^ ~ \ |` et le saut de page) passent par un
 * échappement et comptent **double**. Un seul caractère hors de l'alphabet fait passer le message entier en UCS-2 :
 * **70** pour un segment, **67** au-delà — « deux segments, c'est 134 caractères » (l'en-tête de `NotificationRenderer`).
 * En UCS-2 l'unité est le mot de 16 bits : un émoji en vaut deux.
 */

/** Les caractères de `de` à `a` inclus. */
function plage(de: string, a: string): string[] {
  return Array.from({ length: a.charCodeAt(0) - de.charCodeAt(0) + 1 }, (_, i) => String.fromCharCode(de.charCodeAt(0) + i));
}

/** L'alphabet de base GSM 03.38 (sans l'échappement 0x1B) : les trois plages, puis les 43 autres, un par un (127 en tout). */
const GSM_BASE = new Set([
  ...plage('A', 'Z'),
  ...plage('a', 'z'),
  ...plage('0', '9'),
  ...plage(' ', '/'), // espace ! " # $ % & ' ( ) * + , - . /
  ...plage(':', '?'), // : ; < = > ?
  // @ £ ¥ è é ù ì ò Ç ↵ Ø ø ⏎ Å å Δ _ Φ Γ Λ Ω Π Ψ Σ Θ Ξ Æ æ ß É ¤ ¡ Ä Ö Ñ Ü § ¿ ä ö ñ ü à, par leur point de code.
  ...[
    0x40, 0xa3, 0xa5, 0xe8, 0xe9, 0xf9, 0xec, 0xf2, 0xc7, 0xa, 0xd8, 0xf8, 0xd, 0xc5, 0xe5,
    0x394, 0x5f, 0x3a6, 0x393, 0x39b, 0x3a9, 0x3a0, 0x3a8, 0x3a3, 0x398, 0x39e, 0xc6, 0xe6, 0xdf, 0xc9,
    0xa4, 0xa1, 0xc4, 0xd6, 0xd1, 0xdc, 0xa7, 0xbf, 0xe4, 0xf6, 0xf1, 0xfc, 0xe0,
  ].map((c) => String.fromCharCode(c)),
]);

/** L'extension GSM : un caractère d'échappement plus le caractère, soit deux unités. */
const GSM_EXTENSION = new Set(Array.from('\f^{}\\[~]|€'));

/** Les caractères typographiques courants qu'un équivalent de l'alphabet GSM remplace sans changer le sens. */
const EQUIVALENTS_GSM: Readonly<Record<string, string>> = {
  '’': "'",
  '‘': "'",
  '‚': "'",
  'ʼ': "'",
  '′': "'",
  '“': '"',
  '”': '"',
  '„': '"',
  '«': '"',
  '»': '"',
  '″': '"',
  '–': '-',
  '—': '-',
  '−': '-',
  '…': '...',
  ' ': ' ',
  ' ': ' ',
};

export type EncodageSms = 'gsm' | 'ucs2';

export interface MesureSms {
  /** Le nombre de caractères tel qu'on le lit (points de code). */
  readonly caracteres: number;
  readonly encodage: EncodageSms;
  /** Les unités facturées : septets GSM (l'extension compte 2) ou mots UCS-2. */
  readonly unites: number;
  readonly segments: number;
  /** La capacité d'un segment au-delà du premier : 153 (GSM) ou 67 (UCS-2) ; 160 ou 70 pour un message d'un segment. */
  readonly parSegment: number;
  /** Les caractères hors de l'alphabet GSM, sans doublon, dans l'ordre d'apparition. Vide en GSM. */
  readonly horsAlphabet: readonly string[];
}

function segmentsDe(unites: number, seul: number, concatene: number): number {
  if (unites === 0) return 0;
  return unites <= seul ? 1 : Math.ceil(unites / concatene);
}

export function mesurerSms(texte: string): MesureSms {
  const caracteres = Array.from(texte);
  const horsAlphabet: string[] = [];
  let septets = 0;
  for (const c of caracteres) {
    if (GSM_BASE.has(c)) septets += 1;
    else if (GSM_EXTENSION.has(c)) septets += 2;
    else if (!horsAlphabet.includes(c)) horsAlphabet.push(c);
  }
  if (horsAlphabet.length === 0) {
    const segments = segmentsDe(septets, 160, 153);
    return { caracteres: caracteres.length, encodage: 'gsm', unites: septets, segments, parSegment: segments > 1 ? 153 : 160, horsAlphabet };
  }
  const unites = texte.length;
  const segments = segmentsDe(unites, 70, 67);
  return { caracteres: caracteres.length, encodage: 'ucs2', unites, segments, parSegment: segments > 1 ? 67 : 70, horsAlphabet };
}

/** L'équivalent GSM d'un caractère hors alphabet, s'il en a un. */
export function equivalentGsm(caractere: string): string | null {
  return EQUIVALENTS_GSM[caractere] ?? null;
}

/**
 * Le texte où chaque caractère hors alphabet est remplacé par son équivalent GSM — `null` si l'un d'eux n'en a pas (le
 * remplacement ne ramènerait pas le message en GSM, il n'est donc pas proposé).
 */
export function versAlphabetGsm(texte: string): string | null {
  const { horsAlphabet } = mesurerSms(texte);
  if (horsAlphabet.length === 0 || horsAlphabet.some((c) => equivalentGsm(c) === null)) return null;
  return Array.from(texte, (c) => equivalentGsm(c) ?? c).join('');
}
