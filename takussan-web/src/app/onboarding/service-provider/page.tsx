import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { getMyProfilesAction } from '@/app/actions/profiles';
import { getSpAgenciesAction } from '@/app/actions/service-provider-onboarding';
import { ServiceProviderMultiAgencyWelcome } from '@/components/onboarding/ServiceProviderMultiAgencyWelcome';
import { ServiceProviderOnboardingWizard } from '@/components/onboarding/ServiceProviderOnboardingWizard';
import { OnboardingShell } from '@/components/onboarding/OnboardingShell';
import { profilsIllisibles } from '@/components/onboarding/profils-illisibles';
import { apiRequest } from '@/lib/api';
import { getToken } from '@/lib/session';
import { connexionPuisReprise, profilAReprendre } from '@/lib/onboarding-reprise';
import type { MesPiecesResponse } from '@/lib/pieces/pieces';
import { fetchResumeDInvite } from '@/lib/resume-d-invite';
import { fetchInterventionDOrigine, fetchReglagesDuPrestataire, fetchSpAgencies } from '@/lib/service-provider-onboarding';
import { MAINTENANCE_CATEGORIES } from '@/types/maintenance';

/**
 * TCK-261 / TCK-262 — Post-acceptance landing page for an invited Service
 * Provider.
 *
 * Two flows:
 *  1. **Nouveau SP** (déjà `active` : l'acceptation l'active, cf. plus bas) → assistant à deux écrans (TCK-261, refait par TCK-2613 : le numéro,
 *     puis l'intervention jointe à l'invitation et le profil à compléter).
 *  2. **SP existant rattaché à une nouvelle agence** (TCK-262) : profile
 *     déjà `active` avec ≥1 collab active → on saute le wizard et on
 *     affiche un panneau "Bienvenue chez {agence}" avec CTA vers la
 *     maintenance request d'origine si présente.
 *
 * Le flag `existing_sp_other_agency` stocké sur l'invitation par
 * ServiceProviderInvitationService::invite signale ce cas en amont — la
 * page le double-vérifie ici en lisant le statut du SP profile (le seul
 * indicateur fiable côté front sans round-trip supplémentaire).
 */
export const dynamic = 'force-dynamic';

const PAGE = '/onboarding/service-provider';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('serviceProviders.onboarding');
  return { title: t('metaTitle') };
}

export default async function ServiceProviderOnboardingPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ sp?: string | string[] }>;
}) {
  const t = await getTranslations('serviceProviders.onboarding');
  const { sp: nomme } = await searchParams;
  const token = await getToken();
  if (!token) {
    redirect(connexionPuisReprise('/auth/login', PAGE, 'sp', nomme));
  }

  const profilesRes = await getMyProfilesAction();
  if (!profilesRes.ok) {
    // TCK-3380 — `/app` y perdait le lien de l'invitation, et l'intervention jointe avec lui.
    return profilsIllisibles(t('pageTitle'), profilesRes, connexionPuisReprise('/api/auth/session-expired', PAGE, 'sp', nomme));
  }

  // TCK-589 — `?sp=` (lien de reprise), sinon le premier profil à compléter. À défaut, le profil
  // actif reste candidat pour le seul panneau multi-agences de TCK-262 ci-dessous.
  const profils = profilesRes.data.data;
  const aReprendre = profilAReprendre(profils, 'service_provider', nomme);
  const sp =
    aReprendre ??
    profils.find((profile) => profile.type === 'service_provider' && profile.status === 'active');
  if (!sp) {
    redirect('/app');
  }

  // TCK-262 — detect "SP existant qui ajoute une agence" : profile
  // status active + collabs déjà existantes. Pas de wizard à refaire.
  const isExistingSp = sp.status === 'active';
  const agenciesRes = isExistingSp ? await getSpAgenciesAction() : null;
  const collabs = agenciesRes?.ok ? agenciesRes.data.data : [];
  // TCK-2613 — ⚠ l'acceptation de l'invitation passe DÉJÀ le profil à `active` et sa collaboration aussi
  // (`InvitationService`, P208.02) : un invité tout neuf arrive ici, par `?sp=` (`destinationDInvitation`), actif
  // avec la seule collaboration de son invitation. Il voyait le panneau multi-agences, jamais l'assistant — ni son
  // numéro, ni la fin d'onboarding qui lui assigne la demande jointe. Le panneau reste au prestataire qui
  // travaillait DÉJÀ avec une autre agence (plus d'une collaboration), ou qui arrive sans lien de reprise.
  const dejaPrestataireAilleurs = collabs.length > 1;

  // TCK-2946 (AC4) — avec le lien de l'invitation (`?sp=`), le prestataire déjà en poste ailleurs passe lui AUSSI
  // par l'écran 2 (maquette `app-entree-assistants` a, e2, variante « déjà prestataire d'une autre agence ») :
  // l'intervention jointe, et la note « Vous travaillez déjà avec… ». Le panneau le privait de la carte et de la fin
  // d'onboarding qui lui assigne la demande (`complete()` se rejoue sans dommage sur un profil actif). Sans lien de
  // reprise, le panneau de TCK-262 reste.
  if (isExistingSp && collabs.length > 0 && !aReprendre) {
    return (
      <OnboardingShell title={t('pageTitle')} subtitle={t('pageSubtitle')}>
        <ServiceProviderMultiAgencyWelcome
          collaborations={collabs}
          spProfileId={sp.numeric_id}
        />
      </OnboardingShell>
    );
  }

  // Un profil actif qui n'a été retenu que pour ce panneau ne remonte pas l'assistant : c'est le
  // défaut même de TCK-589, le profil déjà finalisé rouvert.
  if (!aReprendre) {
    redirect('/app');
  }

  // TCK-2613 — ce que l'écran 2 montre, lu ici : l'intervention jointe (projection minimale, titulaire seul), les
  // réglages du profil et ses pièces (`X-Profile-Id`) pour « Complétez votre profil », l'agence qui invite. Une
  // lecture en échec n'empêche pas d'entrer : l'écran montre ce qu'il a.
  // TCK-2949 — le résumé chiffré du panneau de l'étape du numéro ; 404 ou échec → `null`, le panneau sans chiffres.
  const [intervention, reglages, pieces, agences, resume] = await Promise.all([
    fetchInterventionDOrigine(token, sp.numeric_id).catch(() => null),
    fetchReglagesDuPrestataire(token, sp.numeric_id).catch(() => null),
    apiRequest<MesPiecesResponse>('/api/me/pieces', {
      token,
      headers: { 'X-Profile-Id': `service_provider:${sp.numeric_id}` },
    }).catch(() => null),
    agenciesRes?.ok ? Promise.resolve(agenciesRes.data) : fetchSpAgencies(token).catch(() => null),
    fetchResumeDInvite(token, 'service_provider', sp.numeric_id),
  ]);
  // L'agence qui invite : celle de l'intervention montrée (P305.08), sinon la collaboration la plus récente encore ouverte de CE profil (la liste est celle du
  // premier profil prestataire du compte : un autre profil n'y prête pas son agence).
  const collaborations =
    agences && agences.meta?.service_provider_profile_id === sp.numeric_id
      ? agences.data.filter((c) => c.status !== 'ended').sort((a, b) => b.collaboration_id - a.collaboration_id)
      : [];
  const agence = intervention?.data?.agency?.name ?? collaborations[0]?.agency.name ?? null;
  // TCK-2946 — les AUTRES agences ouvertes du prestataire (la note multi-agences de l'écran 2).
  const autresAgences = dejaPrestataireAilleurs
    ? [...new Set(collaborations.map((c) => c.agency.name).filter((nom) => nom !== agence))]
    : [];
  // Le libellé de la catégorie se traduit ICI : l'espace `maintenance` entier n'a pas à suivre l'onboarding
  // (`src/i18n/namespaces.json`) pour un seul mot. Un code inconnu ne s'affiche pas.
  const code = intervention?.data?.category ?? null;
  const tCategorie = await getTranslations('maintenance.category');
  const categorie = code !== null && (MAINTENANCE_CATEGORIES as readonly string[]).includes(code) ? tCategorie(code) : null;

  // TCK-2613 — deux écrans dans la coque d'entrée : chaque écran porte son titre, la barre dit l'agence et l'étape.
  return (
    <OnboardingShell sortie="quitter" largeur="assistant">
      <ServiceProviderOnboardingWizard
        spProfileId={sp.numeric_id}
        agence={agence}
        intervention={intervention?.data ?? null}
        categorie={categorie}
        reglages={reglages?.data ?? null}
        pieces={pieces?.data ?? null}
        resume={resume}
        {...(autresAgences.length > 0 ? { autresAgences } : {})}
      />
    </OnboardingShell>
  );
}
