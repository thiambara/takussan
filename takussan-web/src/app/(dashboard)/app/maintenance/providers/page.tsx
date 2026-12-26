import type { Metadata } from 'next';

import { getMeAction } from '@/app/actions/auth';
import { lectureHorodatee } from '@/lib/lecture-horodatee';
import { getToken } from '@/lib/session';
import { resolveAgencyOrNull } from '@/lib/access/server-guards';
import { fetchServiceProviders } from '@/lib/queries/service-providers';
import { PAR_PAGE, ServiceProvidersList } from '@/components/service-providers/ServiceProvidersList';
import { isAdmin } from '@/lib/roles';
import { capacitesDuProfilActif } from '@/lib/access/pages-admin-server';
import { getTranslations } from 'next-intl/server';
import { ShieldOff } from 'lucide-react';

import { ApiError } from '@/lib/api';
import { EmptyState } from '@/components/feedback';
import { PageHeader } from '@/components/console';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dashboard.pages.providers');
  return { title: t('metaTitle') };
}
export const dynamic = 'force-dynamic';

/**
 * TCK-260 — page carnet prestataires.
 *
 * Le CTA "Ajouter un prestataire" est visible quand :
 *  - l'agence est `standard` OU `individual` (le carnet est ouvert aux
 *    deux typologies — un host individual a aussi besoin de ses
 *    prestataires) ;
 *  - et l'acteur est admin de l'agence (`agency_admin`), ou
 *    tient la capacité `team.invite` dans l'agence du profil actif (P152.01,
 *    lue par `capacitesDuProfilActif`).
 */
export default async function Page() {
  const user = await getMeAction();

  // TCK-426 — les TROIS refus de cette page (jeton absent, rôle hors agence, absence de contexte
  // d'agence) ont remonté dans `maintenance/providers/layout.tsx`. Sous le `loading.tsx` de ce
  // segment, aucun ne rendait son statut. Ne reste ici que du narrowing de type.
  const token = await getToken();
  const agencyId = user.agency_id;
  if (!token || !agencyId) return null;

  // Le layout laisse entrer tout agent de l'agence, mais l'API ne liste le carnet qu'à qui peut
  // y inviter (`ServiceProviderProfilePolicy::viewAny` avec agence). Un agent sans cette
  // délégation recevait un 403 NON rattrapé : la page tombait dans la frontière d'erreur
  // (« Une erreur est survenue »), c'est-à-dire qu'un refus attendu se lisait comme une panne.
  const [agency, { donnees: providers, lueA }, capacites] = await Promise.all([
    resolveAgencyOrNull(token, agencyId, 'maintenance/providers'),
    // TCK-2653 — le carnet d'un bloc : les comptes du sous-titre et les métiers des filtres en viennent.
    lectureHorodatee(() =>
      fetchServiceProviders(token, { agencyId, perPage: PAR_PAGE }).catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 403) return null;
        throw error;
      }),
    ),
    isAdmin(user.roles) ? Promise.resolve(null) : capacitesDuProfilActif(),
  ]);

  if (providers === null) {
    const t = await getTranslations('serviceProviders.page');
    return (
      <div className="space-y-6">
        <PageHeader title={t('title')} description={t('subtitle')} />
        <EmptyState
          icon={<ShieldOff className="size-8" aria-hidden="true" />}
          title={t('forbidden_title')}
          description={t('forbidden_description')}
        />
      </div>
    );
  }

  // `affichage`, et AUCUNE redirection sur `null` — parce qu'ici `kind` ne garde rien.
  //
  // La ligne d'à côté le dit : `individual` est explicitement autorisée. L'agence ne sert qu'à
  // calculer `canInvite`, un détail d'interface que le backend re-vérifie de toute façon. En
  // `decision`, un 429 envoyait l'utilisateur sur « Vos accès n'ont pas pu être vérifiés » pour
  // une page à laquelle il a droit, et un 404 le renvoyait sur `/app`. On lui annonçait un échec
  // d'autorisation quand c'est un appel d'affichage qui avait échoué.
  //
  // Ne pas savoir dégrade donc `canInvite` à `false` — fail-closed sur le bouton, pas sur la page.

  // TCK-260 — UI visibility gate. Le backend re-vérifie les deux conditions.
  // `individual` est explicitement autorisé (cf. ticket).
  const canInvite =
    (agency?.kind === 'standard' || agency?.kind === 'individual') &&
    // P152.01 — la règle de `ServiceProviderProfilePolicy::canInviteIn` : l'admin de l'agence, ou
    // qui tient `team.invite` dans l'agence du profil actif. Une lecture en panne ne montre rien.
    (isAdmin(user.roles) || (capacites ?? []).includes('team.invite'));

  return (
    <ServiceProvidersList
      agencyId={agencyId}
      canInvite={canInvite}
      initialData={providers}
      lueA={lueA}
    />
  );
}
