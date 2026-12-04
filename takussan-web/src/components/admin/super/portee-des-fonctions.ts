/**
 * TCK-3075 (audit 13 § 8, décision 10a) — **à qui une fonction activable est ouverte**, dit comme l'API le fait.
 *
 * `FeatureFlagEvaluator::evaluate()` cumule les segments en « OU » : un compte est servi s'il a un profil actif d'un
 * des rôles, OU un profil actif dans une des agences, OU s'il tombe dans la part (seau par compte, sur TOUS les
 * comptes). Des segments vides valent « tout le monde » (TCK-1125). Une fonction lue sans compte (`global_only`) n'a
 * pas d'utilisateur à cibler : un segment la ferme pour tous.
 *
 * La phrase de la table, le résumé du dialogue « Régler » et le récapitulatif partent TOUS de {@link porteeDeLaFonction}
 * ; {@link estServi} est la lecture de cette portée, confrontée à `evaluate()` sur le fichier partagé
 * `takussan-api/tests/fixtures/portee-des-fonctions.json`. Une phrase qui écrirait l'intersection (« 30 % des agents
 * de Dakar Immo ») ferait croire la fonction plus fermée qu'elle n'est.
 */

export interface SegmentsDeFonction {
  readonly roles?: readonly string[];
  readonly agency_ids?: readonly number[];
  readonly rollout_percentage?: number;
  readonly agencies?: readonly { readonly id: number; readonly name: string }[];
}

export interface AgenceCiblee {
  readonly id: number;
  /** `null` : une agence disparue, ou pas encore nommée. */
  readonly nom: string | null;
}

export type Portee =
  | { readonly genre: 'personne' }
  | { readonly genre: 'tous' }
  | {
      readonly genre: 'segments';
      readonly roles: readonly string[];
      readonly agences: readonly AgenceCiblee[];
      /** La part des comptes, 0 à 100 ; 0 = aucune. */
      readonly part: number;
    };

/** Les segments ramenés à ce qu'ils ciblent : listes sans doublon, part bornée. */
function normaliser(segments: SegmentsDeFonction | null | undefined) {
  const roles = [...new Set((segments?.roles ?? []).filter((r) => r !== ''))];
  const ids = [...new Set((segments?.agency_ids ?? []).map(Number).filter((id) => Number.isFinite(id)))];
  const noms = new Map((segments?.agencies ?? []).map((a) => [a.id, a.name]));
  const part = Math.min(100, Math.max(0, Math.round(Number(segments?.rollout_percentage ?? 0)) || 0));
  return { roles, agences: ids.map((id) => ({ id, nom: noms.get(id) ?? null })), part };
}

export function porteeDeLaFonction({
  enabled,
  globalOnly = false,
  segments,
}: {
  readonly enabled: boolean;
  readonly globalOnly?: boolean;
  readonly segments?: SegmentsDeFonction | null;
}): Portee {
  if (!enabled) return { genre: 'personne' };
  const { roles, agences, part } = normaliser(segments);
  if (roles.length === 0 && agences.length === 0 && part === 0) return { genre: 'tous' };
  // Lue sans compte, une fonction ciblée n'atteint personne (`evaluate()` sans utilisateur).
  if (globalOnly) return { genre: 'personne' };
  return { genre: 'segments', roles, agences, part };
}

/** Un compte, tel que la portée le juge : ses rôles actifs, ses agences actives, son seau (0 à 99). */
export interface CompteJuge {
  readonly roles: readonly string[];
  readonly agences: readonly number[];
  readonly seau: number;
}

/** La portée LUE : chaque segment ouvre seul (« ou »). */
export function estServi(portee: Portee, compte: CompteJuge): boolean {
  if (portee.genre === 'personne') return false;
  if (portee.genre === 'tous') return true;
  return (
    portee.roles.some((r) => compte.roles.includes(r)) ||
    portee.agences.some((a) => compte.agences.includes(a.id)) ||
    (portee.part > 0 && compte.seau < portee.part)
  );
}

/** Ce que la phrase emprunte à la traduction. */
export interface MotsDeLaPortee {
  readonly personne: string;
  readonly tous: string;
  /** « les agents », « les administrateurs d'agence ». */
  readonly groupeDuRole: (role: string) => string;
  /** « les comptes de {agences} ». */
  readonly comptesDe: (agences: string) => string;
  /** « l'agence n° 12 » : une agence ciblée sans nom. */
  readonly agenceSansNom: (id: number) => string;
  /** « {part} % des comptes » (seule) ou « {part} % des autres comptes » (après d'autres segments). */
  readonly part: (part: number, seule: boolean) => string;
  readonly locale: string;
}

function liste(elements: readonly string[], locale: string): string {
  return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(elements);
}

function capitale(texte: string, locale: string): string {
  return texte === '' ? texte : texte.charAt(0).toLocaleUpperCase(locale) + texte.slice(1);
}

/**
 * Les segments, un par morceau, dans l'ordre rôles · agences · part. Jamais fondus : le lecteur lit « ou » entre eux,
 * et la phrase de table les joint par « · ».
 */
export function morceauxDeLaPortee(portee: Portee, mots: MotsDeLaPortee): string[] {
  if (portee.genre === 'personne') return [mots.personne];
  if (portee.genre === 'tous') return [mots.tous];
  const morceaux: string[] = [];
  if (portee.roles.length > 0) morceaux.push(liste(portee.roles.map(mots.groupeDuRole), mots.locale));
  if (portee.agences.length > 0) {
    morceaux.push(mots.comptesDe(liste(portee.agences.map((a) => a.nom ?? mots.agenceSansNom(a.id)), mots.locale)));
  }
  if (portee.part > 0) morceaux.push(mots.part(portee.part, morceaux.length === 0));
  return morceaux.map((m) => capitale(m, mots.locale));
}

/** La phrase « Ouverte à » : « Les agents · Les comptes de Dakar Immo · 30 % des autres comptes ». */
export function phraseDeLaPortee(portee: Portee, mots: MotsDeLaPortee): string {
  return morceauxDeLaPortee(portee, mots).join(' · ');
}
