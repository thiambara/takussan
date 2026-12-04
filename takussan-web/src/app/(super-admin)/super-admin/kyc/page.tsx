import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { FileKyc } from '@/components/admin/super/kyc/FileKyc';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.kyc');
  return { title: t('metaTitle') };
}

/**
 * TCK-3085 (audit 09 § 4) — « KYC » : la file et la décision côte à côte, les pièces dans le panneau, le téléphone
 * conçu (liste → dossier → barre de décision). Réservée au `super_admin` (`admin/kyc` ne déclare aucun geste).
 */
export default async function SuperAdminKycPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/kyc');
  if (reservee) return reservee;
  return <FileKyc />;
}
