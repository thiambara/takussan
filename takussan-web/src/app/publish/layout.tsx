import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { getTranslations } from 'next-intl/server';

import { CoqueDEntree } from '@/components/entree/CoqueDEntree';
import { libellesDeLaCoque } from '@/components/entree/libelles-de-la-coque';
import { IntlProvider } from '@/i18n/IntlProvider';
import { messagesPour } from '@/i18n/messages';
import { ToastProvider, Toaster } from '@/components/ui/toast';

/**
 * TCK-926 (P34.05) — interdit aux robots (`CHEMINS_INTERDITS_AUX_ROBOTS`), et `noindex` en plus :
 * `Disallow` empêche l'exploration, pas l'indexation d'une URL liée de l'extérieur.
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('coqueDEntree');
  // TCK-4079 (P379.02) — la page est cliente : sans titre ici, l'onglet restait celui de l'accueil.
  return { title: `${t('publier')} — Takussan`, robots: { index: false, follow: false } };
}

/**
 * `/publish` n'avait pas de layout, et n'en avait pas besoin — jusqu'à TCK-337.
 *
 * Sans frontière propre, ses fichiers relevaient du provider RACINE : les espaces de noms que la
 * page de redirection atteint (`publishRedirect`, `profile`, `ui`) étaient donc servis à TOUTES
 * les pages du produit. Mesuré : le socle passait de 8,2 % à 13,7 % du dictionnaire gzippé,
 * c'est-à-dire ~3,3 ko payés sur chaque document du site pour une page de transit.
 *
 * Il monte aussi le fournisseur de toasts : depuis TCK-625, la page bascule le profil actif par
 * `useSwitchActiveProfile`, qui annonce la bascule par un toast. Sans fournisseur, base-ui lève
 * (« Base UI error #73 ») DÈS LE RENDU — `/publish` tombait sur la frontière d'erreur, relevé sur
 * preview le 2026-10-10. `/publish` est hors des quatre coques qui en montent un.
 *
 * TCK-2598 — la coque d'entrée commune : « Publier votre bien » en titre, « ✕ » au téléphone et
 * « Quitter » au bureau, vers l'accueil. Le fournisseur de toasts reste AU-DESSUS d'elle.
 */
export default async function PublishLayout({ children }: { children: ReactNode }) {
  const libelles = await libellesDeLaCoque();
  const t = await getTranslations('coqueDEntree');
  return (
    <IntlProvider messages={await messagesPour('publish')}>
      <ToastProvider>
        <CoqueDEntree libelles={libelles} titre={t('publier')} sortie={{ href: '/', forme: 'quitter' }}>
          {children}
        </CoqueDEntree>
        <Toaster />
      </ToastProvider>
    </IntlProvider>
  );
}
