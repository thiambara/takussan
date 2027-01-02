import { PERSONAS, type Persona } from './personas';
import {
  EPINGLES_MAX,
  NAVIGATION_VIDE,
  REPLIS_MAX,
  type PreferencesDeNavigation,
  type PreferencesDuPersona,
} from './preferences';

/**
 * TCK-2480 (ADR-0089 §6) — la lecture de `preferences.navigation`, À PART des fonctions pures de
 * `preferences.ts`. Seul le fournisseur de `/app` (`PreferencesDuMenu.tsx`) lit la valeur rendue par l'API.
 *
 * TCK-4105 — écrite à la main et non par zod : elle était sa seule raison d'être dans le JavaScript de
 * départ de tous les écrans de `/app` (`zod-hors-de-la-coque.test.ts`). Aussi stricte que le schéma qu'elle
 * remplace — une clé inconnue fait tout refuser —, et `preferences.parite.test.ts` le garde sur la fixture
 * partagée avec l'API.
 */
const IDENTIFIANT = /^[a-z0-9-]{1,64}$/;

const CHAMPS = { epingles: EPINGLES_MAX, replies: REPLIS_MAX, ouverts: REPLIS_MAX } as const;

/**
 * TCK-3091 (ADR-0144 § 4) — le persona `plateforme` a quitté le front, mais des préférences enregistrées
 * le portent encore, et l'API l'accepte (`UpdateMeRequest::PERSONAS_DU_MENU`). Le refuser ferait échouer
 * TOUTE la lecture d'un super-admin, qui perdrait aussi ses réglages de client : on l'accepte, et on le retire.
 */
export const PERSONA_RETIREE = 'plateforme';

const estUnPersona = (cle: string): cle is Persona => (PERSONAS as readonly string[]).includes(cle);

/** Un objet simple, ou `{}` pour `[]` : PHP encode un tableau associatif vide en `[]`. Sinon `null`. */
function objet(brut: unknown): Record<string, unknown> | null {
  if (Array.isArray(brut)) return brut.length === 0 ? {} : null;
  return typeof brut === 'object' && brut !== null ? (brut as Record<string, unknown>) : null;
}

function lireLePersona(brut: unknown): PreferencesDuPersona | null {
  const lu = objet(brut);
  if (!lu) return null;
  for (const [cle, valeur] of Object.entries(lu)) {
    if (valeur === undefined) continue;
    if (cle === 'demarrer_masque') {
      if (typeof valeur !== 'boolean') return null;
    } else if (cle === 'epingles' || cle === 'replies' || cle === 'ouverts') {
      if (!Array.isArray(valeur) || valeur.length > CHAMPS[cle]) return null;
      if (!valeur.every((id) => typeof id === 'string' && IDENTIFIANT.test(id))) return null;
    } else {
      return null;
    }
  }
  return lu as PreferencesDuPersona;
}

/** La navigation lue, ou `null` quand sa forme n'est pas celle que l'API accepte. */
export function lireLaNavigation(brut: unknown): PreferencesDeNavigation | null {
  if (Array.isArray(brut)) return null;
  const navigation = objet(brut);
  if (navigation?.v !== 1 || Object.keys(navigation).some((cle) => cle !== 'v' && cle !== 'personas')) return null;
  const ranges = objet(navigation.personas);
  if (!ranges) return null;
  const personas: Partial<Record<Persona, PreferencesDuPersona>> = {};
  for (const [cle, valeur] of Object.entries(ranges)) {
    const prefs = lireLePersona(valeur);
    if (!prefs) return null;
    if (estUnPersona(cle)) personas[cle] = prefs;
    else if (cle !== PERSONA_RETIREE) return null;
  }
  return { v: 1, personas };
}

/** `user.preferences?.navigation`, tel que l'API le rend : lu, jamais cru. */
export function lirePreferencesDeNavigation(brut: unknown): PreferencesDeNavigation {
  return lireLaNavigation(brut) ?? NAVIGATION_VIDE;
}
