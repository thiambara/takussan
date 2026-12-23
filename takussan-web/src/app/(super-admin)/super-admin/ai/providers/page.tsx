import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { PageDeConsole } from '@/components/admin/super/briques/PageDeConsole';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';
import { BandeauDuJourAuTelephone, DessousDeLIa } from '@/components/admin/super/ai/EnTeteDeLIa';
import { OngletDesFournisseurs } from '@/components/admin/super/ai/OngletDesFournisseurs';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.ia.titres');
  return { title: t('providers') };
}

/**
 * TCK-3078 — l’onglet « Fournisseurs et modèles » de l'IA : H1 « Intelligence artificielle », le bandeau du jour et les quatre onglets
 * (`DessousDeLIa`), puis la lecture de l'onglet. Sans `platform.ai.view`, « Réservé » et rien de lu — ni onglet, ni bandeau.
 */
export default async function PageDeLIa() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/ai/providers');
  if (reservee) return reservee;
  const t = await getTranslations('superAdmin.pages.ai');

  return (
    <PageDeConsole title={t('title')} description={t('subtitle')} sousNavigation={<DessousDeLIa />}>
      <BandeauDuJourAuTelephone />
      <OngletDesFournisseurs />
    </PageDeConsole>
  );
}
