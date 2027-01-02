'use client';

import { NextIntlClientProvider } from 'next-intl';
import { useLocale, useMessages } from 'next-intl';
import { use, type ReactNode } from 'react';
import { preinit } from 'react-dom';

import { TIMEZONE } from './config';
import { dictionnaireALire } from './dictionnaire-client';
import {
  dictionnaireEnregistre,
  urlDuDictionnaire,
  type Messages,
  type ReferenceDeDictionnaire,
} from './dictionnaire-reference';
import { surErreurIntl } from './erreurs';

/**
 * Les messages d'une frontière, qu'ils soient passés en clair (`next dev`, tests) ou par référence
 * (production, TCK-4105).
 *
 * Par référence, le document ne porte que l'URL d'un script `immutable`, annoncé en tête de page et
 * gardé par le navigateur : la page s'affiche sans l'attendre, et seule l'hydratation en dépend, comme
 * elle dépend déjà des morceaux de JavaScript.
 *
 * ⚠ Aucune `<Suspense>` ici, et il ne doit pas y en avoir : le serveur ne suspend jamais (il lit le
 * registre), et une frontière au-dessus des pages publiques ferait partir la coque en 200 avant un
 * `notFound()` (garde : `pas-de-frontiere-de-suspension.test.ts`). Dans le navigateur, la racine en
 * attente garde le HTML du serveur, et une navigation douce est une transition.
 */
function useMessagesDeLaFrontiere(messages: Messages | ReferenceDeDictionnaire): Messages {
  const url = urlDuDictionnaire(messages);
  if (url === null) return messages as Messages;
  if (typeof window === 'undefined') preinit(url, { as: 'script' });
  const pret = dictionnaireEnregistre(url);
  if (pret) return pret;
  if (typeof window === 'undefined') {
    throw new Error(`Dictionnaire absent du registre du serveur : ${url}`);
  }
  // `use` se lit sous condition : c'est le seul hook que React l'autorise à faire.
  return use(dictionnaireALire(url));
}

/**
 * Les deux providers de traduction du produit — et la raison pour laquelle il y en a DEUX.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * LE PIÈGE QUI GOUVERNE CE FICHIER : `use-intl` **REMPLACE** LE DICTIONNAIRE DU PARENT
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Mesuré au code, `use-intl` (`dist/esm/production/react.js`) :
 *
 * ```js
 * messages: void 0 === i ? w?.messages : i        // i = la prop, w = le contexte parent
 * ```
 *
 * Un `NextIntlClientProvider` imbriqué qui reçoit `messages` **écrase** l'ensemble du parent — il
 * ne le complète pas. Jusqu'au 2026-10-25, la parade était une table CUMULÉE : chaque frontière
 * portait le sien plus celui de tous ses parents. Elle avait un coût mesuré (P105.02) : une
 * navigation vers `/app/agency` renvoyait les 55 espaces de la section, dont 50 étaient déjà dans
 * le navigateur — 86,4 Ko gzip pour une réponse qui en méritait 15.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * LA PARADE DEPUIS L'AMENDEMENT D'ADR-0022 DU 2026-10-25 : `IntlProvider` FUSIONNE
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Le provider de frontière imbriquée lit le dictionnaire de son parent (`useMessages()`) et lui
 * ajoute le sien. La fusion se fait DANS LE NAVIGATEUR : ce qui traverse le fil, c'est la prop
 * `messages`, et `namespaces.json` n'y met plus que le DIFFÉRENTIEL de la frontière — les espaces
 * que son sous-arbre lit et qu'aucun parent ne sert. Rien n'est à réunir au point d'appel.
 *
 * Le corollaire s'inverse. Un provider imbriqué sans prop `messages` n'est plus un piège : il
 * hériterait, comme tout le reste. Le piège est désormais un `NextIntlClientProvider` monté
 * AILLEURS qu'ici, qui remplacerait le dictionnaire de son parent par le seul différentiel. C'est
 * pourquoi `scripts/check-i18n-namespaces.mjs` refuse ce composant hors de ce fichier, et
 * `IntlProviderRacine` hors de `src/app/layout.tsx`.
 *
 * ⚠️ `locale`, `timeZone` et `onError`, EUX, s'héritent (même ligne de `use-intl` : `f||w?.onError`).
 * `IntlProvider` n'a donc pas besoin d'être `async` pour aller chercher la locale — il la lit dans
 * le contexte parent. Ça compte : `(auth)/layout.tsx` appelle `useTranslations`, ce qui interdit
 * d'en faire un composant `async`.
 */
export function IntlProviderRacine({
  locale,
  messages,
  children,
}: {
  readonly locale: string;
  readonly messages: Messages | ReferenceDeDictionnaire;
  readonly children: ReactNode;
}) {
  const lus = useMessagesDeLaFrontiere(messages);
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={lus}
      timeZone={TIMEZONE}
      onError={surErreurIntl}
    >
      {children}
    </NextIntlClientProvider>
  );
}

/**
 * Provider d'une frontière IMBRIQUÉE : `messages` est le DIFFÉRENTIEL de la frontière, fusionné
 * ici au dictionnaire du parent. La locale vient du contexte parent — cf. l'en-tête.
 */
export function IntlProvider({
  messages,
  children,
}: {
  readonly messages: Messages | ReferenceDeDictionnaire;
  readonly children: ReactNode;
}) {
  const locale = useLocale();
  const duParent = useMessages() as Messages;
  const lus = useMessagesDeLaFrontiere(messages);
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{ ...duParent, ...lus }}
      timeZone={TIMEZONE}
      onError={surErreurIntl}
    >
      {children}
    </NextIntlClientProvider>
  );
}
