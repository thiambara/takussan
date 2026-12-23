import { IntlProvider } from '@/i18n/IntlProvider';
import { messagesPour } from '@/i18n/messages';

/**
 * Frontière de dictionnaire des pages de lieu (TCK-3028 ; ADR-0022, amendement du 2026-10-25, P69.05).
 *
 * La page d'un lieu lit l'espace `guides` (les guides du lieu, « Tous les guides »), que la coque de
 * `(public)` ne sert pas : `IntlProvider` l'ajoute au dictionnaire du parent pour cette section seulement.
 * La règle E de `scripts/check-i18n-namespaces.mjs` l'exige ; sans elle, `guides` entrerait dans le
 * document de toutes les pages publiques.
 */
export default async function Layout({ children }: { readonly children: React.ReactNode }) {
  return <IntlProvider messages={await messagesPour('[locale]/(public)/places')}>{children}</IntlProvider>;
}
