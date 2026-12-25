import { redirect } from 'next/navigation';

import { EchecDuRendu } from '@/components/feedback';
import { OnboardingShell } from '@/components/onboarding/OnboardingShell';

/**
 * TCK-3380 (P286.01, P286.03) — ce que rend une page d'entrée dont les profils ne se lisent pas.
 *
 * Une panne ne dit rien du compte : ni « rien à compléter », ni « compte neuf ». La page reste donc sur son URL — le
 * lien de l'invitation compris — et propose de réessayer. Une session refusée (401) sort par
 * `/api/auth/session-expired`, comme `getMeAction` : aucun nouvel essai n'y changerait rien.
 *
 * P305.03 — `sortie` : cette sortie de session, avec la page où revenir une fois reconnecté.
 *
 * Une fonction, pas un composant : la redirection part de la page, avant tout rendu.
 */
export function profilsIllisibles(titre: string, refus: { readonly status?: number }, sortie = '/api/auth/session-expired') {
  if (refus.status === 401) redirect(sortie);
  return (
    <OnboardingShell title={titre}>
      <EchecDuRendu />
    </OnboardingShell>
  );
}
