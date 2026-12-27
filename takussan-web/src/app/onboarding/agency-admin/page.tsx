import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { getMeAction } from '@/app/actions/auth';
import { fetchAgencyAction } from '@/app/actions/admin-agency';
import { AgencyAdminOnboardingWizard } from '@/components/onboarding/AgencyAdminOnboardingWizard';
import { OnboardingShell } from '@/components/onboarding/OnboardingShell';
import { isAgencyAdmin } from '@/lib/roles';

/**
 * TCK-270 — Post-activation landing page for a freshly-invited agency_admin.
 *
 * Reachable from the activation email (TCK-781): its link opens the
 * reset-password page with `activation=1`, which then sends the manager to the
 * login page with `redirect=/onboarding/agency-admin`. Non-blocking: the user
 * can leave at any time without breaking anything downstream.
 *
 * Auth/role gating mirrors the dashboard: anyone who isn't an agency_admin
 * is bounced to /app where the role-aware shell takes over.
 */
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta.onboarding');
  return { title: t('agencyAdmin') };
}

export default async function AgencyAdminOnboardingPage() {
  const user = await getMeAction();

  if (!isAgencyAdmin(user.roles) || !user.agency_id) {
    redirect('/app');
  }

  const agencyResult = await fetchAgencyAction(user.agency_id);
  // TCK-3510 (P286.12) — `null` : agence illisible, l'accueil s'écrit sans nom.
  const agencyName = agencyResult.ok && agencyResult.data ? agencyResult.data.name : null;

  // La coque commune donne à cet écran ce qu'il n'avait pas : la marque et une issue vers le
  // site. Sans titre (l'assistant porte le sien, qui change d'étape en étape) et sans pied —
  // rien n'y est enregistré au fil de la saisie, la mention d'autosauvegarde serait fausse.
  return (
    <OnboardingShell>
      <AgencyAdminOnboardingWizard
        firstName={user.first_name}
        agencyName={agencyName}
      />
    </OnboardingShell>
  );
}
