import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { FileDesConversations } from '@/components/admin/super/moderation/conversations/FileDesConversations';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.moderation');
  return { title: t('metaTitleConversations') };
}

/**
 * TCK-3059 (ADR-0142 § 5) — « Modération », onglet Conversations : les fils signalés et leur issue, au `super_admin`
 * seul. Jamais le contenu des messages.
 */
export default async function SuperAdminModerationConversationsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/moderation/conversations');
  if (reservee) return reservee;
  return <FileDesConversations />;
}
