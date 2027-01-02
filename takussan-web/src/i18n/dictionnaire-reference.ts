/**
 * La RÉFÉRENCE d'un dictionnaire de frontière : ce qui traverse le document à sa place (TCK-4105,
 * amendement d'ADR-0022 du 2027-01-02).
 *
 * En production, `messagesPour` ne rend plus les messages mais l'URL du script qui les porte
 * (`/api/dictionnaire/<langue>/<fichier>.js`, servie `immutable`). Ce module ne dépend de rien :
 * le serveur (`messages.ts`, la route) et le navigateur (`IntlProvider.tsx`) l'importent tous deux.
 */
export type Messages = Record<string, unknown>;

const MARQUE = '__dictionnaire';

export type ReferenceDeDictionnaire = { readonly [MARQUE]: string };

export const referenceVers = (url: string): ReferenceDeDictionnaire => ({ [MARQUE]: url });

/** L'URL portée par `messages`, ou `null` quand ce sont les messages eux-mêmes (`next dev`, tests). */
export function urlDuDictionnaire(messages: Messages | ReferenceDeDictionnaire): string | null {
  const url = (messages as Messages)[MARQUE];
  return typeof url === 'string' ? url : null;
}

/**
 * Le registre des dictionnaires, clé = URL (donc langue, frontière ET empreinte du contenu).
 *
 * · Dans le navigateur, chaque script y range le sien en s'exécutant.
 * · Sur le serveur, `messagesPour` (couche RSC) y range ce que le rendu HTML des composants client
 *   (couche SSR, autre graphe de modules, MÊME processus) relit : un module partagé existerait en
 *   deux exemplaires, `globalThis` non.
 */
export const REGISTRE = '__TAKUSSAN_DICTIONNAIRES__';

type PorteurDuRegistre = { [REGISTRE]?: Record<string, Messages> };

export function dictionnaireEnregistre(url: string): Messages | undefined {
  return (globalThis as PorteurDuRegistre)[REGISTRE]?.[url];
}

export function enregistrerLeDictionnaire(url: string, messages: Messages): void {
  ((globalThis as PorteurDuRegistre)[REGISTRE] ??= {})[url] = messages;
}

/** Le script servi : `JSON.parse` d'une chaîne s'analyse plus vite qu'un littéral d'objet de même taille. */
export function scriptDuDictionnaire(url: string, messages: Messages): string {
  return `(self.${REGISTRE}??={})[${JSON.stringify(url)}]=JSON.parse(${JSON.stringify(JSON.stringify(messages))});`;
}
