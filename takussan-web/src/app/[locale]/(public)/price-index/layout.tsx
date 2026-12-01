import { IntlProvider } from '@/i18n/IntlProvider';
import { messagesPour } from '@/i18n/messages';

/**
 * Frontière de dictionnaire de l'indice des prix (TCK-3032 ; ADR-0022, amendement du 2026-10-25, P69.05) —
 * sur le patron des guides. Elle sert les espaces que ses écrans lisent et que la coque de `(public)` ne sert
 * pas : sans elle, `priceIndex` entrerait dans le document de toutes les pages publiques.
 */
export default async function Layout({ children }: { readonly children: React.ReactNode }) {
  return <IntlProvider messages={await messagesPour('[locale]/(public)/price-index')}>{children}</IntlProvider>;
}
