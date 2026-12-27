import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { getMeAction } from '@/app/actions/auth';
import { SuperAdminOnboardingWizard } from '@/components/super-admin/SuperAdminOnboardingWizard';
import { isSuperAdmin } from '@/lib/roles';
import { getToken } from '@/lib/session';
import { ENROLEMENT_SUPER_ADMIN_COOPTE, configurationDoubleFacteurExigee } from '@/lib/double-facteur';

/**
 * TCK-264 — Mandatory landing page for a freshly-coopted super-admin.
 *
 * The acceptance flow lands here with `force_2fa_at_first_login = true`
 * and NO spatie super_admin role yet. The wizard is the only path that
 * can flip those: once it succeeds the user is redirected to the
 * super-admin console.
 *
 * Gating order:
 *  1. No bearer cookie → /auth/login (preserve return path).
 *  2. Already a super-admin AND no pending 2FA → /super-admin (don't
 *     re-show onboarding to a confirmed account).
 *  3. Otherwise → render the wizard.
 */
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta.onboarding');
  return { title: t('superAdmin') };
}

export default async function SuperAdminOnboardingPage() {
  const token = await getToken();
  if (!token) {
    redirect('/auth/login?redirect=%2Fonboarding%2Fsuper-admin');
  }

  const user = await getMeAction();

  // Skip the wizard for an already-confirmed super-admin who somehow
  // landed back on the onboarding URL (e.g. shared link, browser
  // history). The 2FA flag is the source of truth for "still in
  // pending state" — once /confirm flips it, the wizard has no work
  // left to do.
  // TCK-589 — un super-admin confirmé sans second facteur (ou réinitialisé) n'a rien à faire dans
  // CE parcours, réservé à la cooptation : il va à l'enrôlement ordinaire. Sans ça, la console le
  // renverrait ici et ici vers la console — une boucle.
  const configuration = configurationDoubleFacteurExigee(user);
  if (isSuperAdmin(user.roles) && configuration !== ENROLEMENT_SUPER_ADMIN_COOPTE) {
    redirect(configuration ?? '/super-admin');
  }

  return <SuperAdminOnboardingWizard email={user.email} />;
}
