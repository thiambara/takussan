import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { getMeAction } from '@/app/actions/auth';
import { getAccountDeletionRequestAction } from '@/app/actions/account-deletion';
import { AccountDeletionBanner } from '@/components/profile/security/AccountDeletionBanner';
import { BandeauDeSuppressionRelu } from '@/components/profile/security/BandeauDeSuppressionRelu';
import { ToastProvider, Toaster } from '@/components/ui/toast';
import { IntlProvider } from '@/i18n/IntlProvider';
import { messagesPour } from '@/i18n/messages';
import { configurationDoubleFacteurExigee } from '@/lib/double-facteur';
import { GardeDoubleFacteur } from '@/components/auth/GardeDoubleFacteur';
import { SessionOuverte } from '@/components/auth/SessionOuverte';
import { CompteDeLaCoque } from '@/components/auth/CompteDeLaCoque';
import { estEnImpersonation } from '@/lib/session';


/**
 * Dashboard route group layout.
 *
 * Protects every route under `(dashboard)` — i.e. `/app/*` —
 * by calling `getMeAction()`, which reads the auth cookie and actually hits
 * `/api/auth/me` (`getMe`, `lib/auth.ts`). A stale or revoked token redirects to
 * `/api/auth/session-expired` (handled inside `getMeAction`), which clears the
 * cookies and lands on `/auth/login`, so children never render with an invalid
 * session. Result is cached per-request so
 * nested layouts can call `getMeAction()` again without a duplicate fetch.
 *
 * TCK-080 — also fetches the user's pending RGPD deletion request and
 * surfaces a global red banner with the day-precise countdown when one
 * is active. Cancel button on the banner revokes the request inline.
 * P286.09 (TCK-3396) — lecture en échec : le navigateur la refait (`BandeauDeSuppressionRelu`).
 *
 * i18n (TCK-337) : frontière de dictionnaire. `(dashboard)` ne porte que sa propre chrome — le
 * sous-arbre `/app` a sa frontière, plus riche, et la section d'agence `/app/agency` la sienne
 * (TCK-649). Chaque entrée de la table ne porte que son différentiel : `IntlProvider` fusionne
 * celui du parent (amendement d'ADR-0022 du 2026-10-25).
 *
 * SEO: noindex for every dashboard page — these are authenticated, private.
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta.dashboard');
  return {
    title: {
      template: '%s — Takussan',
      default: t('title'),
    },
    robots: { index: false, follow: false },
  };
}

export default async function DashboardGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // TCK-4105 — la demande de suppression part en même temps que le compte ; l'action ne rejette jamais.
  const lectureDeLaSuppression = getAccountDeletionRequestAction();
  const user = await getMeAction();

  // TCK-264 — A freshly-coopted super-admin lands here without their
  // spatie role yet (it's deferred until 2FA enrollment) but with
  // `force_2fa_at_first_login = true`. The dashboard isn't a valid
  // destination in that state — bounce them straight to the mandatory
  // onboarding wizard.
  // TCK-589 — même juge pour le second facteur réinitialisé par le support et pour le super-admin
  // qui n'en a pas : `configurationDoubleFacteurExigee`.
  const configuration = configurationDoubleFacteurExigee(user);
  if (configuration) {
    redirect(configuration);
  }

  const deletion = await lectureDeLaSuppression;

  return (
    <IntlProvider messages={await messagesPour('(dashboard)')}>
      {/* TCK-2765 — le layout racine borne sa lecture de `/me` ; au-delà, `AuthContext` naît sans
          compte alors que cette coque l'a lu. Il le reçoit d'ici, une fois, avant le contenu.
          TCK-2802 — sous impersonation, `AuthContext` n'a jamais de jeton (TCK-600) : le serveur
          dit l'impersonation par un booléen, jamais par le jeton ni la valeur du cookie. */}
      <CompteDeLaCoque utilisateur={user} impersonation={await estEnImpersonation()} />
      <ToastProvider>
        {/* TCK-589 — un refus « second facteur requis / à confirmer » se résout sur place. */}
        <GardeDoubleFacteur>
          <SessionOuverte>
            {!deletion.ok ? (
              <BandeauDeSuppressionRelu />
            ) : deletion.data && !deletion.data.executed_at ? (
              <AccountDeletionBanner demande={deletion.data} />
            ) : null}
            {children}
          </SessionOuverte>
          <Toaster />
        </GardeDoubleFacteur>
      </ToastProvider>
    </IntlProvider>
  );
}
