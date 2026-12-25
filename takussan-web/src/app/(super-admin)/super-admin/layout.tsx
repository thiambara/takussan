import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getMeOperateurAction } from '@/app/actions/auth';
import { getOperatorToken } from '@/lib/session';
import { habilitationsDuRendu } from '@/lib/navigation/garde-de-page-de-console-server';
import { SuperAdminShell } from '@/components/layout/SuperAdminShell';
import { ToastProvider, Toaster } from '@/components/ui/toast';
import { IntlProvider } from '@/i18n/IntlProvider';
import { messagesPour } from '@/i18n/messages';
import { configurationDoubleFacteurExigee } from '@/lib/double-facteur';
import { SessionOuverte } from '@/components/auth/SessionOuverte';
import { GardeDoubleFacteur } from '@/components/auth/GardeDoubleFacteur';
import { EntreeConsoleDoubleFacteur } from '@/components/auth/EntreeConsoleDoubleFacteur';
import { nomAffichable } from '@/lib/identite';


/**
 * TCK-926 (P34.05) — interdit aux robots (`CHEMINS_INTERDITS_AUX_ROBOTS`), et `noindex` en plus :
 * `Disallow` empêche l'exploration, pas l'indexation d'une URL liée de l'extérieur.
 */
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Super-admin layout (TCK-145). Server-side guard, before children render — no client flash of
 * admin-only UI: operator token, two-factor detour, then `platform.console.access` (TCK-600,
 * ADR-0047 — `viewer` and `support` operators get in, not only `super_admin`); anyone else is
 * redirected to `/app`. A page reserved to `super_admin` guards itself (e.g. `super-admins`).
 *
 * URL note: the super-admin area lives under `/super-admin/*` (TCK-131 had
 * given the shorter prefix to the agency console, which lives under
 * `/app/agency/*` since TCK-649); the intent (dedicated namespace, distinct
 * shell, server-side gate) is preserved.
 *
 * i18n (TCK-337) : frontière de dictionnaire — son différentiel seul, que `IntlProvider` ajoute à
 * celui du parent (amendement d'ADR-0022 du 2026-10-25). ⚠ `property` y entre par une voie
 * que le relevé littéral ne voit pas : `SuperAdminPropertiesFilters` passe
 * `PROPERTY_ENUM_NAMESPACES.status` à `useTranslations`. C'est le repli de constantes de la garde
 * qui l'a trouvé ; écrite à la main, la table aurait cassé cet écran-là.
 */
export default async function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // TCK-166 — preserve the originally-requested URL when an anonymous
  // visitor lands on /super-admin so they bounce back here after sign-in.
  // `getMeAction` would also redirect when the token is missing, but it
  // strips the path; intercept here while we still have the context.
  // TCK-600 (ADR-0055 §6) — la console lit TOUJOURS avec le jeton de l'opérateur, même pendant une
  // session d'impersonation : l'espace applicatif, lui, lit en tant que la cible.
  const token = await getOperatorToken();
  if (!token) {
    redirect('/auth/login?redirect=%2Fsuper-admin');
  }

  const user = await getMeOperateurAction();

  // TCK-264 — A coopted super-admin who hasn't yet finished mandatory
  // 2FA enrollment must NOT see the console: their spatie role is
  // intentionally not attached until /confirm flips it on. Detour to
  // the onboarding wizard rather than bouncing to /app (which would
  // round-trip through another redirect for the same reason).
  //
  // TCK-589 — et plus largement : un super-admin sans second facteur, ou dont le support l'a
  // réinitialisé, ne voit pas la console. Le juge est partagé avec `(dashboard)`.
  const configuration = configurationDoubleFacteurExigee(user);
  if (configuration) {
    redirect(configuration);
  }
  // TCK-600 (ADR-0047) — la console s'ouvre à tout opérateur (`viewer`, `support`, `super_admin`),
  // pas au seul rôle `super_admin` : c'est le geste `platform.console.access`, lu à l'API, qui
  // juge. Ses gestes filtrent ensuite la console entière, sans que le front recopie la matrice.
  // TCK-3037 — par la promesse du rendu (`cache()`) : la garde de page serveur relit les mêmes gestes sans requête.
  const habilitations = await habilitationsDuRendu(token);
  // TCK-1203 — refusée faute de second facteur, l'entrée le DEMANDE : un opérateur `viewer` ou
  // `support` sans 2FA, ou un jeton qui ne l'a pas vue, repartait vers `/app` sans un mot.
  if (habilitations && 'doubleFacteur' in habilitations) {
    return (
      <IntlProvider messages={await messagesPour('(super-admin)/super-admin')}>
        {/* TCK-3720 — dix codes refusés ici ferment aussi la session. */}
        <SessionOuverte>
          <EntreeConsoleDoubleFacteur
            code={habilitations.doubleFacteur}
            niveau={habilitations.niveau}
            compte={{ nom: nomAffichable(user), email: user.email }}
          />
        </SessionOuverte>
      </IntlProvider>
    );
  }
  if (!habilitations?.abilities.includes('platform.console.access')) {
    redirect('/app');
  }

  return (
    <IntlProvider messages={await messagesPour('(super-admin)/super-admin')}>
      <ToastProvider>
        <GardeDoubleFacteur>
          <SessionOuverte>
            <SuperAdminShell user={user} abilities={habilitations}>{children}</SuperAdminShell>
          </SessionOuverte>
          <Toaster />
        </GardeDoubleFacteur>
      </ToastProvider>
    </IntlProvider>
  );
}
