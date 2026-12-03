import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { JournalDAudit } from '@/components/admin/super/journal/JournalDAudit';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.audit');
  return { title: t('metaTitle') };
}

/**
 * TCK-3077 — le journal d'audit en phrases (`JournalDAudit`), réservé au `super_admin` : sans le geste de la page,
 * « Réservé », ni préréglage, ni export, ni filtre, et aucune lecture de `admin/audit`.
 */
export default async function SuperAdminAuditPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/audit');
  if (reservee) return reservee;
  return <JournalDAudit />;
}
