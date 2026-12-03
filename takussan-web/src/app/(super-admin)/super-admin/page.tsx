import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccueilDeConsole } from '@/components/admin/super/accueil/AccueilDeConsole';
import { AmorceLectures } from '@/components/providers/AmorceLectures';
import { lireAccueilConsole } from '@/lib/queries/accueil-console';
import { getOperatorToken } from '@/lib/session';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.home');
  return { title: t('metaTitle') };
}

/**
 * TCK-3038 (ADR-0142 § 6) — l'accueil de la console, par niveau : bandeau santé et alertes, « À traiter » trié par
 * urgence et filtré par geste, « Ce mois », actions de l'équipe nommées.
 *
 * L'ORDRE EST LE CONTENU (TCK-360) : ce qui attend une action avant les chiffres. TCK-1828 : la page serveur lit
 * l'accueil avec le jeton de l'opérateur et l'amorce dans TanStack — UNE lecture (`GET /api/admin/console/home`) au
 * lieu de six ; en échec, le navigateur la reprend.
 */
export default async function SuperAdminDashboardPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin');
  if (reservee) return reservee;
  const token = await getOperatorToken();
  const lectures = token ? await lireAccueilConsole(token) : [];

  return (
    <AmorceLectures lectures={lectures}>
      <AccueilDeConsole />
    </AmorceLectures>
  );
}
