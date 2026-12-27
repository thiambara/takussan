import { resoudrePersona, typeDuProfilActif, type Persona } from '@/lib/navigation/personas';
import type { Profile } from '@/types/profile';
import type { User } from '@/types/user';

interface FaitsDeLaPersona {
  readonly user: Pick<User, 'roles'> & { readonly active_profile_id?: string | null };
  readonly profils: readonly Profile[] | null;
  readonly profilActif: string | null;
}

/**
 * TCK-2864 — la persona de la coque, jugée sur les faits du sommaire : le profil actif (celui de
 * `/api/me/profiles`, sinon celui que `/api/auth/me` a lié), jamais l'union des rôles ; l'hôte se
 * reconnaît à l'agence `individual` de ce profil.
 */
export function personaDuProfil({ user, profils, profilActif }: FaitsDeLaPersona): Persona {
  const actif = profilActif ?? user.active_profile_id ?? null;
  const profil = actif ? profils?.find((p) => p.id === actif) : undefined;
  return resoudrePersona({
    roles: user.roles,
    typeProfilActif: typeDuProfilActif(actif),
    agenceIndividuelle: profil?.agency?.kind === 'individual',
  });
}

/** Les rôles dérivés d'un état du compte, sans profil : aucun espace à choisir ne les montrerait seuls. */
const PERSONA_DU_ROLE_DERIVE = [
  ['tenant', 'locataire'],
  ['customer', 'client'],
] as const;

/**
 * TCK-3875 (P335.03) — les personas dont le compte reçoit les notifications : celle du profil actif, puis
 * celles de ses rôles dérivés, comme le menu les garde (ADR-0089 § 2). Un prestataire qui loue un logement
 * règle ainsi ses avis de loyer. Les autres PROFILS du compte n'y sont pas : ils ont leur espace.
 */
export function personasDuCompte(faits: FaitsDeLaPersona): readonly Persona[] {
  const derivees = PERSONA_DU_ROLE_DERIVE.filter(([role]) => faits.user.roles.includes(role)).map(([, persona]) => persona);
  return [...new Set<Persona>([personaDuProfil(faits), ...derivees])];
}
