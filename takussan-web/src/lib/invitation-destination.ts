/**
 * TCK-626 — où mène une invitation acceptée : l'assistant du profil qu'elle vient d'activer.
 *
 * ⚠ Le paramètre (`?owner=`, `?agent=`, `?sp=`) n'est pas un confort : l'acceptation a déjà passé
 * le profil à `active`, et sans lui les assistants cherchent un profil encore en `draft` ou
 * `pending` (`lib/onboarding-reprise.ts`), n'en trouvent pas, et renvoient à `/app` — l'invité
 * n'aurait jamais vu son assistant.
 */
export function destinationDInvitation(role: string, invitableId: number | null): string {
  const avec = (chemin: string, cle: string) =>
    invitableId === null ? chemin : `${chemin}?${cle}=${invitableId}`;
  switch (role) {
    case 'owner':
      return avec('/onboarding/owner', 'owner');
    case 'agent':
    case 'agent_senior':
    case 'agent_manager':
    // TCK-2365 (P242.01) — l'administrateur invité est aussi agent : l'invitation cible son profil
    // d'agent, que l'assistant d'agent complète.
    case 'agency_admin':
      return avec('/onboarding/agent', 'agent');
    case 'service_provider':
      return avec('/onboarding/service-provider', 'sp');
    case 'super_admin':
      return '/onboarding/super-admin';
    default:
      return '/app';
  }
}

/**
 * P305.07 (TCK-3597) — le profil que l'invitation acceptée vient d'activer, sous la forme du cookie de l'espace actif
 * (`owner:7`) : celui que la fin de l'assistant pose. `null` : rien à activer (cooptation d'un super-administrateur,
 * rôle inconnu).
 */
export function profilDInvitation(role: string, invitableId: number | null): string | null {
  if (invitableId === null) return null;
  switch (role) {
    case 'owner':
    case 'service_provider':
      return `${role}:${invitableId}`;
    case 'agent':
    case 'agent_senior':
    case 'agent_manager':
    // L'administrateur invité : l'invitation cible son profil d'agent, comme `destinationDInvitation`.
    case 'agency_admin':
      return `agent:${invitableId}`;
    default:
      return null;
  }
}
