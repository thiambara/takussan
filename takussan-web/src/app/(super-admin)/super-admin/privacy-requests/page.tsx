import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PrivacyRequestsConsole } from '@/components/admin/super/PrivacyRequestsConsole';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.privacyRequests');
  return { title: t('metaTitle') };
}

/**
 * TCK-601 (G) — « Demandes de droits » : le registre des demandes d'accès, de rectification,
 * d'opposition, d'effacement et de portabilité. Super-admin seul — le layout de la console le
 * garde, et l'API rend 403 à tout autre lecteur (`PrivacyRequestPolicy`).
 */
export default async function SuperAdminPrivacyRequestsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/privacy-requests');
  if (reservee) return reservee;

  // TCK-3089 — l'en-tête vit dans `PageDeConsole` (client) : son sous-titre dit le délai légal lu à l'API.
  return <PrivacyRequestsConsole />;
}
