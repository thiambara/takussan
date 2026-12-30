/**
 * Harnais i18n des tests — à utiliser dès qu'un composant sous test appelle `useTranslations`.
 *
 * `vitest.setup.ts` ne monte AUCUN `NextIntlClientProvider` : il ne polyfille que `ResizeObserver`
 * et `matchMedia`. Les tests qui en montaient un passaient souvent `messages={{}}`, ce qui fait
 * rendre la CLÉ à la place du libellé — donc tout `getByText('Mes visites')` casse à la seconde où
 * l'écran est traduit. Ce n'est pas un défaut du test : c'est de la plomberie que chaque lot de
 * TCK-286 paierait à nouveau s'il n'y avait pas ce fichier.
 *
 * Ici, le provider est alimenté par le VRAI `src/messages/fr.json`. Un test converti garde donc
 * ses assertions mot pour mot — et s'il rougit, c'est que le libellé a réellement changé à
 * l'écran, ce qui est exactement le signal qu'on veut.
 */
import { Toast } from '@base-ui/react/toast';
import { NextIntlClientProvider } from 'next-intl';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ReactNode } from 'react';
import { TIMEZONE } from '@/i18n/config';

export type LocaleDeTest = 'fr' | 'en' | 'wo';

type Arbre = Record<string, unknown>;

const lus = new Map<LocaleDeTest, Arbre>();

/**
 * Le vrai dictionnaire, lu au premier usage. Un `import` des trois (1,3 Mo chacun) coûtait ~180 ms à
 * chaque fichier de test, dont presque aucun ne rend l'anglais ni le wolof (TCK-3096).
 */
function dictionnaire(locale: LocaleDeTest): Arbre {
  let arbre = lus.get(locale);
  if (!arbre) {
    arbre = JSON.parse(readFileSync(path.join(process.cwd(), 'src/messages', `${locale}.json`), 'utf8')) as Arbre;
    lus.set(locale, arbre);
  }
  return arbre;
}

/** Même deep-merge qu'en production (`src/i18n/request.ts`) : `fr` sert de repli sous les autres. */
function fusionne(base: Arbre, surcharge: Arbre): Arbre {
  const sortie: Arbre = { ...base };
  for (const [cle, valeur] of Object.entries(surcharge)) {
    const existant = sortie[cle];
    if (
      valeur && typeof valeur === 'object' && !Array.isArray(valeur)
      && existant && typeof existant === 'object' && !Array.isArray(existant)
    ) {
      sortie[cle] = fusionne(existant as Arbre, valeur as Arbre);
    } else {
      sortie[cle] = valeur;
    }
  }
  return sortie;
}

/**
 * Enveloppe `ui` dans un `NextIntlClientProvider` chargé des vrais dictionnaires.
 *
 * ```tsx
 * render(withIntl(<AppSidebar user={user} />));
 * render(withIntl(<AppSidebar user={user} />, 'en'));   // pour vérifier une traduction anglaise
 * ```
 *
 * TCK-3678 — et sous un fournisseur de toasts, comme toute coque qui sert un formulaire : la fin d'un envoi en lève un
 * (`useFinDEnvoi`). Celui de base-ui, sans passer par `ui/toast`, que des tests doublent ; un `ToastProvider` monté par le
 * test l'emporte. Sans `<Toaster />`, rien ne s'affiche.
 */
export function withIntl(ui: ReactNode, locale: LocaleDeTest = 'fr') {
  const fr = dictionnaire('fr');
  const messages = locale === 'fr' ? fr : fusionne(fr, dictionnaire(locale));
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone={TIMEZONE} now={new Date()}>
      <Toast.Provider>{ui}</Toast.Provider>
    </NextIntlClientProvider>
  );
}

/**
 * Équivalent de {@link withIntl} pour les composants SERVEUR, qui appellent `getTranslations` de
 * `next-intl/server` au lieu d'un hook.
 *
 * Aucun provider ne peut les couvrir : `getTranslations` résout la locale par `next/headers`, qui
 * n'existe pas sous jsdom. Le test doit donc remplacer le module :
 *
 * ```ts
 * vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
 * ```
 *
 * Le mock lit le VRAI `fr.json` — un libellé absent rend sa clé, ce qui fait rougir l'assertion
 * au lieu de rendre une chaîne vide qui passerait inaperçue.
 */
export function mockTraductionsServeur() {
  const resous = (chemin: string): string => {
    const valeur = chemin.split('.').reduce<unknown>(
      (noeud, cle) => (noeud && typeof noeud === 'object'
        ? (noeud as Record<string, unknown>)[cle]
        : undefined),
      dictionnaire('fr'),
    );
    return typeof valeur === 'string' ? valeur : chemin;
  };
  return {
    getTranslations: async (namespace?: string) =>
      (cle: string) => resous(namespace ? `${namespace}.${cle}` : cle),
    getLocale: async () => 'fr',
    getMessages: async () => dictionnaire('fr'),
  };
}
