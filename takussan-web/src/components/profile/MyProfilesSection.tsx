'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useMyProfiles } from '@/hooks/useProfiles';
import { erreurRemplaceLEcran } from '@/lib/nature-de-l-erreur';
import { HREF_DES_PIECES } from '@/lib/profil/sommaire';
import type { Profile, ProfileType } from '@/types/profile';
import { AgencesDuPrestataire } from './AgencesDuPrestataire';
import { ProfileBadge, profileTypeLabel } from './ProfileBadge';

/**
 * Les types affichés dans « Mes profils » — délibérément SANS `agency_admin`.
 *
 * ⚠ Cette liste n'est pas dérivée de `PROFILE_TYPES` : c'est un choix éditorial
 * de cette section, pas un inventaire du fil. La contrepartie est qu'elle ne
 * signalera pas un nouveau type — assumé, parce qu'un type non listé y est
 * simplement absent d'une carte, jamais rendu comme `undefined`.
 */
const DISPLAY_TYPES: ReadonlySet<ProfileType> = new Set([
  'owner',
  'agent',
  'service_provider',
]);

function profileTitle(profile: Profile, tTypes: (cle: string) => string): string {
  if (profile.agency?.name) return profile.agency.name;
  return profileTypeLabel(profile.type, tTypes);
}

/** Les statuts des profils (`*ProfileStatus` de l'API), tels que `profile.myProfiles.statuts` les dit. */
const STATUTS_CONNUS: ReadonlySet<string> = new Set(['active', 'archived', 'blocked', 'draft', 'inactive', 'suspended']);

/**
 * « Mes profils » — une carte par profil : l'agence, le rôle, le statut, la ville.
 *
 * TCK-3879 (P335.06) — la carte ne décrit plus les pièces à fournir : elle demandait des certifications
 * qu'aucun écran ne reçoit et taisait la pièce d'identité attendue. Elle mène à « Vos pièces », la seule
 * liste tirée de l'API ; cet écran lit les pièces du profil ACTIF, donc le lien n'est que sur sa carte.
 */
export function MyProfilesSection() {
  const t = useTranslations('profile.myProfiles');
  const tTypes = useTranslations('profile.types');
  const tCommon = useTranslations('common.status');
  const lecture = useMyProfiles();
  const { data, isLoading } = lecture;

  if (isLoading) {
    return (
      <section className="space-y-3 rounded-2xl bg-card p-6">
        <header>
          <h2 className="text-lg font-bold text-foreground">{t('title')}</h2>
          <p className="text-sm text-muted-foreground">{tCommon('loading')}</p>
        </header>
        <div className="h-24 animate-pulse rounded-xl bg-muted" aria-hidden="true" />
      </section>
    );
  }

  // TCK-3975 — la section porte la confirmation de « Quitter » : une relecture en panne ne la ferme pas.
  if (erreurRemplaceLEcran(lecture) || !data) {
    return (
      <section className="space-y-3 rounded-2xl bg-card p-6">
        <header>
          <h2 className="text-lg font-bold text-foreground">{t('title')}</h2>
          <p className="text-sm text-muted-foreground">{t('error')}</p>
        </header>
      </section>
    );
  }

  // Backend `/api/me/profiles` ships `agency_admin` profiles alongside the
  // four métier profiles (used by ActiveProfileResolver for team scoping),
  // but they share an agency with the user's owner/agent row and would
  // surface as a second "ghost" card. Keep only métier
  // profiles here.
  //
  // ⚠ Ce commentaire disait « Mirror the ProfileSwitcher's filter ». Ce n'est
  // PLUS vrai depuis TCK-329 : le sélecteur (`EspacesDuMenu` depuis TCK-2491) groupe `agency_admin`
  // (AC3), parce qu'il sert à CHANGER de profil actif et qu'un `agency_admin`
  // en est un de plein droit. Le filtre de cette section-ci ne concerne que
  // l'affichage des cartes — les deux listes ont divergé volontairement.
  const profiles = data.data.filter((p) => DISPLAY_TYPES.has(p.type));

  if (profiles.length === 0) {
    return (
      <section className="space-y-3 rounded-2xl bg-card p-6">
        <header>
          <h2 className="text-lg font-bold text-foreground">{t('title')}</h2>
          <p className="text-sm text-muted-foreground">
            {t('empty')}
          </p>
        </header>
      </section>
    );
  }

  return (
    <section className="space-y-4 rounded-2xl bg-card p-6" data-testid="my-profiles-section">
      <header>
        <h2 className="text-lg font-bold text-foreground">{t('title')}</h2>
        <p className="text-sm text-muted-foreground">
          {t('intro')}
        </p>
      </header>
      <ul className="space-y-3">
        {profiles.map((profile) => {
          const isActive = data.meta.active_profile_id === profile.id;
          return (
            <li
              key={profile.id}
              data-testid={`my-profile-card-${profile.id}`}
              className="space-y-3 rounded-xl bg-card p-4 ring-1 ring-muted"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-1">
                  <p className="text-base font-semibold text-foreground">{profileTitle(profile, tTypes)}</p>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <ProfileBadge profile={profile} />
                    {/* TCK-2635 — le statut se DIT (« Actif »), il ne s'affiche plus en code (« · active »).
                        Un statut que le front ne connaît pas encore ne s'affiche pas plutôt qu'en code. */}
                    {profile.status && STATUTS_CONNUS.has(profile.status) ? (
                      <span>· {t(`statuts.${profile.status}`)}</span>
                    ) : null}
                    {/* TCK-2635 — la ville de l'agence, comme sur la vue d'ensemble du bureau (MesEspacesEnBref). */}
                    {profile.agency?.city ? <span>· {profile.agency.city}</span> : null}
                    {isActive ? (
                      <span className="font-medium text-success">{t('activeProfile')}</span>
                    ) : null}
                  </div>
                </div>
              </div>
              {isActive ? (
                <Link href={HREF_DES_PIECES} className="inline-block text-sm font-medium text-primary hover:underline">
                  {t('vosPieces')}
                </Link>
              ) : null}
              {/* TCK-3975 — en brouillon, une collaboration `paused` est une invitation en attente, pas une pause. */}
              {profile.type === 'service_provider' && profile.status !== 'draft' ? <AgencesDuPrestataire /> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
