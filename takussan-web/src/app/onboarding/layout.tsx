import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { IntlProvider } from '@/i18n/IntlProvider';
import { messagesPour } from '@/i18n/messages';
import { ToastProvider, Toaster } from '@/components/ui/toast';

/**
 * TCK-926 (P34.05) — interdit aux robots (`CHEMINS_INTERDITS_AUX_ROBOTS`), et `noindex` en plus :
 * `Disallow` empêche l'exploration, pas l'indexation d'une URL liée de l'extérieur.
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta.home');
  // TCK-4079 (P379.02) — le modèle de titre des autres groupes : l'onglet d'un parcours ne disait pas « — Takussan ».
  return { title: { template: '%s — Takussan', default: t('title') }, robots: { index: false, follow: false } };
}

/**
 * i18n (TCK-337) : frontière de dictionnaire du sous-arbre `/onboarding`. Sert les espaces des six
 * assistants que le socle racine ne sert pas ; `IntlProvider` les ajoute au dictionnaire du parent
 * (amendement d'ADR-0022 du 2026-10-25) — cf. `src/i18n/IntlProvider.tsx`.
 */
export default async function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <IntlProvider messages={await messagesPour('onboarding')}>
      <ToastProvider>
        {children}
        <Toaster />
      </ToastProvider>
    </IntlProvider>
  );
}
