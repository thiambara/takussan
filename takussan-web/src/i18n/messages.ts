import { createHash } from 'node:crypto';

import { getLocale, getMessages } from 'next-intl/server';

import {
  enregistrerLeDictionnaire,
  referenceVers,
  type Messages,
  type ReferenceDeDictionnaire,
} from './dictionnaire-reference';
import table from './namespaces.json';

/**
 * Le sous-ensemble du dictionnaire servi à une FRONTIÈRE de rendu (TCK-337).
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * CE QUE CE MODULE CORRIGE
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * `src/app/layout.tsx` passait `await getMessages()` — le dictionnaire ENTIER, 60 espaces de noms —
 * au provider client. Ce n'est pas du JS de bundle : c'est de la donnée sérialisée dans la charge
 * RSC du DOCUMENT, servie `no-store`, donc **repayée à chaque chargement de page**. Mesuré le
 * 2026-08-21 sur `/properties` : 76 182 o gzip servis, dont 63 039 o pour le seul dictionnaire —
 * **83,1 %**. Sur l'accueil, 87,8 %. Une page qui affiche une liste de biens faisait télécharger
 * la traduction du back-office super-admin.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * POURQUOI LA TABLE EST DÉRIVÉE ET NON ÉCRITE
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * `namespaces.json` est **généré** par `scripts/check-i18n-namespaces.mjs`, qui marche le graphe
 * d'imports depuis les fichiers du routeur. Il ne s'édite pas à la main, pour la raison que ce
 * dépôt a déjà payée trois fois (`INDEX.md`, `models-spec.md`, les gardes de `CLAUDE.md`) :
 * *une liste écrite à la main est juste le jour où on l'écrit*. Ici la sanction d'une table périmée
 * n'est pas un document faux — c'est un chemin de clé peint à l'écran d'un utilisateur.
 *
 * Chaque entrée porte le **DIFFÉRENTIEL** de sa frontière : les espaces que son sous-arbre lit et
 * qu'aucun de ses parents ne sert (amendement d'ADR-0022 du 2026-10-25, P105.02). `IntlProvider`
 * fusionne dans le navigateur le dictionnaire du parent et ce différentiel. Jusque-là, chaque entrée
 * portait l'ensemble CUMULÉ, parce qu'un provider next-intl imbriqué REMPLACE celui du parent : une
 * navigation vers `/app/agency` renvoyait alors 50 espaces que le navigateur avait déjà.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * CE QUI EMPÊCHE CE CUMUL DE DOUBLER LE DOCUMENT : L'IDENTITÉ DES OBJETS (TCK-1489, P105.03)
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Quand la table était cumulée, deux frontières imbriquées portaient chacune les mêmes espaces, et
 * le document servi n'en portait pourtant qu'UNE copie : Flight remplace un objet déjà émis par
 * une référence (`$2:props:…:messages:<espace>`, mesuré sur `/app/overview/tenant` et
 * `/app/agency`). Il ne le reconnaît qu'à son identité. Les différentiels ne se recouvrent plus,
 * mais `messagesPour` recopie toujours la RÉFÉRENCE de chaque espace depuis `getMessages()`,
 * jamais une copie : un clonage, une fusion profonde ou un repli de locale fait par frontière
 * rendrait des objets neufs, et un espace servi deux fois le serait en double, sans erreur.
 * `decoupage-du-dictionnaire.test.tsx` le garde par `toBe`.
 */
export type Frontiere = keyof typeof table.frontieres;

/** Le sous-ensemble de `complet` que sert `frontiere` : les références d'origine, jamais des copies. */
function sousEnsembleDe(complet: Messages, frontiere: Frontiere): Messages {
  const sousEnsemble: Messages = {};
  for (const nom of table.frontieres[frontiere] as readonly string[]) {
    if (nom in complet) sousEnsemble[nom] = complet[nom];
  }
  return sousEnsemble;
}

export interface DictionnaireServi {
  readonly url: string;
  readonly messages: Messages;
}

/** Calculés une fois par processus : les messages sont figés dans l'image. */
const servis = new Map<string, DictionnaireServi>();

/** `[locale]/(public)/places` → `locale-public-places` ; unicité gardée par `dictionnaire-servi.test.ts`. */
export const nomDeFichier = (frontiere: Frontiere): string =>
  frontiere.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'racine';

/** Le dictionnaire de `frontiere` dans `langue`, et l'URL qui le sert : l'empreinte y suit le contenu. */
export function dictionnaireServi(langue: string, frontiere: Frontiere, complet: Messages): DictionnaireServi {
  const cle = `${langue}:${frontiere}`;
  let servi = servis.get(cle);
  if (!servi) {
    const messages = sousEnsembleDe(complet, frontiere);
    const empreinte = createHash('sha256').update(JSON.stringify(messages)).digest('hex').slice(0, 12);
    servi = { url: `/api/dictionnaire/${langue}/${nomDeFichier(frontiere)}.${empreinte}.js`, messages };
    servis.set(cle, servi);
  }
  return servi;
}

/**
 * Ce que `IntlProvider` reçoit pour `frontiere`.
 *
 * TCK-4105 — en production, une RÉFÉRENCE : le document en portait la valeur, `no-store`, donc repayée
 * à chaque chargement (mesuré le 2027-01-02 : 98 Ko gzip sur les 126 de `/app`, 40 sur les 77 de
 * l'accueil public). Sous `next dev` et dans les tests, les messages eux-mêmes : une traduction
 * modifiée s'y voit sans empreinte à recalculer.
 */
export async function messagesPour(frontiere: Frontiere): Promise<Messages | ReferenceDeDictionnaire> {
  const complet = (await getMessages()) as Messages;
  if (process.env.NODE_ENV !== 'production') return sousEnsembleDe(complet, frontiere);
  const { url, messages } = dictionnaireServi(await getLocale(), frontiere, complet);
  enregistrerLeDictionnaire(url, messages);
  return referenceVers(url);
}

/**
 * Les espaces de noms qu'AUCUN scan de site d'appel ne peut voir, et qui sont donc servis par la
 * frontière racine — d'où toutes les autres les héritent. Ils sont deux, et chacun a une raison mesurée :
 *
 * · `validation` — les schémas zod portent une CLÉ, jamais un libellé
 *   (`src/lib/schemas/messages.ts`), fabriquée par concaténation depuis
 *   `PREFIXE_VALIDATION = 'validation.'`. Aucun `t('validation.…')` littéral n'existe au point de
 *   rendu : la clé est une DONNÉE qui traverse react-hook-form.
 * · `errors` — même forme pour les erreurs réseau, dont les clés viennent de la table
 *   `CLE_I18N_ERREUR_API` de `src/lib/api.ts` et sont résolues par un traducteur à la racine.
 *
 * Codé en dur ici et vérifié par la garde : c'est le seul angle mort du dérivateur, et il vaut
 * mieux qu'il soit court, nommé et commenté qu'implicite.
 */
export const PLANCHER: readonly string[] = table.plancher;
