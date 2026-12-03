import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { ScheduledTaskTable } from '@/components/admin/super/scheduler';
import { PageDeConsole } from '@/components/admin/super/briques/PageDeConsole';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';
// TCK-3072 — l'en-tête de Santé : l'heure de lecture, « Relancer les sondes », les onglets et leurs pastilles.
import { ActionsDeLaSante, OngletsDeLaSante, SousTitreDeLaSante } from '@/components/admin/super/sante/EnTeteDeLaSante';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.scheduler');
  return { title: t('metaTitle') };
}

/**
 * TCK-3073 — H1 « Santé » sur les trois onglets (État · Tâches en échec · Planificateur) : la `SousNavigation`
 * (TCK-3037) dit l'onglet, le `<title>` aussi (« Planificateur · Console Takussan »). La lecture vit dans le composant, qui rend lui-même
 * « Réservé » ou l'état gris (`EtatDeLecture`).
 */
export default async function SuperAdminSchedulerPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/system/scheduler');
  if (reservee) return reservee;
  const t = await getTranslations('superAdmin.pages.scheduler');
  const tSante = await getTranslations('superAdmin.sante');

  return (
    <PageDeConsole title={t('title')} description={<SousTitreDeLaSante texte={tSante('sousTitre')} />} actions={<ActionsDeLaSante />} sousNavigation={<OngletsDeLaSante />}>
      <ScheduledTaskTable />
    </PageDeConsole>
  );
}
