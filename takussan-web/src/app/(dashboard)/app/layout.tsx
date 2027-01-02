import { headers } from 'next/headers';
import { getMeAction } from '@/app/actions/auth';
import { AppShell } from '@/components/layout/AppShell';
import { EspaceAccessible } from '@/components/layout/EspaceAccessible';
import { estEnImpersonation, getActiveProfileId, getModeIconesDuMenu, getToken } from '@/lib/session';
import { profilLieDeLaCoque, typeDuProfilActif } from '@/lib/navigation/personas';
import { instantDuRendu } from '@/lib/instant-du-rendu';
import { espacesAChoisir, espacesAmorces } from '@/lib/espaces-serveur';
import { ChoixDEspace } from '@/components/profile/ChoixDEspace';
import { CODES_DE_MODULE, modulesMasquesDe, type CodeDeModule } from '@/lib/navigation/modules';
import { resolveAgencyOrNull } from '@/lib/access/server-guards';
import { fetchAgencyUpgradeRequests } from '@/lib/queries/agency-upgrade';
import { IntlProvider } from '@/i18n/IntlProvider';
import { messagesPour } from '@/i18n/messages';
import { isAgent, isOwner } from '@/lib/roles';
import { accesAdmin, capacitesAmorcees } from '@/lib/access/pages-admin-server';
import { AmorceCapacites } from '@/components/providers/AmorceCapacites';
import { EcranPresume } from '@/components/providers/EcranPresume';
import { largeurSelonLAgent } from '@/lib/largeur-selon-l-agent';
import { AmorceLectures } from '@/components/providers/AmorceLectures';
import { AccesAdminProvider } from '@/lib/access/acces-admin-contexte';
import { espaceDesRecents } from '@/lib/navigation/pages-recentes';
import { accesALaConsole } from '@/lib/navigation/acces-console';
import { LecturesDuServeur } from '@/lib/lectures-du-serveur';
import { TempsReelProvider } from '@/lib/temps-reel/TempsReelProvider';


/**
 * App dashboard layout — for end-users (customer, agent, owner,
 * service_provider). Auth gate is enforced at the `(dashboard)` group level,
 * so we only need to hydrate the current user and render the shell here.
 *
 * TCK-267 — when the active user is an `agency_admin`, we resolve two flags
 * server-side so the sidebar's "Passer en pro" card can render in the right
 * state (visible / pending / hidden) without a client-side fetch on every
 * navigation. Other roles skip these calls entirely.
 *
 * i18n (TCK-337) : frontière de dictionnaire. C'est la plus large du produit — le tableau de bord
 * end-user adresse à lui seul 38 espaces de noms — et c'est aussi la seule que le découpage par
 * groupe de routes n'allège que d'un tiers. Descendre plus bas (par page) n'a PAS été fait : la
 * mesure de TCK-337 donne 92 % du gain au grain du groupe pour 5 éditions au lieu de 113.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getMeAction();

  // TCK-633 (lot B) — les pages d'administration accessibles, pour la section d'agence de la barre
  // (TCK-649), le menu utilisateur, les raccourcis et les états vides. L'agence est lue par la promesse mise
  // en cache du rendu ; les capacités coûtent une requête, pour tout compte rattaché à une agence
  // depuis TCK-1412 (une délégation ou un rôle personnalisé ouvre des pages sans rôle d'admin).
  // TCK-1278 (P136.02) — la même lecture des capacités (promesse `cache()`ée), passée au navigateur.
  // TCK-610 (AC6) — l'entrée de la console sur le geste `platform.console.access` (opérateurs `viewer`
  // et `support` compris) : une requête de plus pour tout compte qui n'a pas le rôle `super_admin`,
  // menée en même temps que les deux lectures d'accès (promesses `cache()`ées, sans ordre entre elles).
  // Sous impersonation, aucune lecture : l'API refuse `/api/admin/*` à ce jeton (`impersonation.read_only`).
  // TCK-2954 — lu une fois : la console (ci-dessous) et le temps réel, coupé sous impersonation (ADR-0129 § 4).
  const enImpersonation = await estEnImpersonation();
  // TCK-4105 — lancées ICI, avant le choix d'espace et la lecture de l'agence, attendues plus bas : aucune ne
  // dépend de leur réponse, et l'attente bout à bout coûtait une centaine de millisecondes à chaque écran.
  const lectureDesDroits = Promise.all([
    accesAdmin(user),
    capacitesAmorcees(user),
    getToken().then((token) => accesALaConsole(user, enImpersonation ? undefined : token)),
    espacesAmorces(),
  ]);
  // Un rendu qui s'arrête avant de l'attendre (choix d'espace) ne laisse pas de rejet sans écouteur.
  lectureDesDroits.catch(() => undefined);

  // TCK-2621 — un compte de plusieurs agences que l'API n'a lié à aucun profil choisit son espace AVANT
  // la coque : l'écran la remplace (pas de modale d'accueil dessous, pas de menu d'un persona deviné).
  const espaces = await espacesAChoisir(user);
  if (espaces) {
    return (
      <IntlProvider messages={await messagesPour('(dashboard)/app')}>
        <ChoixDEspace espaces={espaces} prenom={user.first_name ?? ''} userId={user.id} />
      </IntlProvider>
    );
  }

  let agencyIsStandard: boolean | undefined;
  let hasPendingUpgrade: boolean | undefined;
  let agencySuspended: boolean | undefined = false;
  // TCK-1766 (P136.03) — le marqueur d'accueil de l'agence, pris sur la lecture déjà faite.
  let agencyStandardWelcome: { agencyId: number; unlockedAt: string | null } | undefined;
  // TCK-2483 (ADR-0089, amendement « modules par agence ») — les modules que l'agence du profil actif
  // retire du menu de son personnel, lus sur l'agence que ce layout lit déjà : aucune requête de plus.
  // `composerMenu` décide à quel persona ils s'appliquent ; `[]` quand aucune agence n'est à lire.
  // TCK-3510 (P286.12) — agence ILLISIBLE : on ne sait pas lesquels elle retire, donc aucun module masquable ne
  // s'affiche (la page reste ouverte par son adresse) ; et la coque ne la dit ni suspendue ni active (`undefined`).
  let modulesMasques: CodeDeModule[] = [];

  if (user.roles.includes('agency_admin') && typeof user.agency_id === 'number') {
    const token = await getToken();
    if (token) {
      const [agency, listing] = await Promise.all([
        resolveAgencyOrNull(token, user.agency_id, 'app/layout (cadenas)'),
        fetchAgencyUpgradeRequests(token, user.agency_id).catch(() => null),
      ]);
      // `undefined` quand on N'A PAS PU savoir — et non `false`.
      //
      // `agency?.kind === 'standard'` écrasait `null` en `false`, c'est-à-dire « inconnu » en
      // « agence individuelle ». Le cadenas est identique dans les deux cas (`isProRouteLocked`
      // rend `agencyIsStandard !== true`, donc fail-closed), mais la CARTE « passez au plan
      // supérieur » ne s'affiche que sur `=== false`. Résultat, sur
      // `/verification-indisponible` — la page qui dit « ce n'est pas un changement de votre
      // formule » — la barre latérale affirmait exactement le contraire.
      //
      // *Écraser « je ne sais pas » en « non » ne change pas la décision ; cela change ce qu'on
      // raconte à l'utilisateur, et c'est là que ça se voit.*
      agencyIsStandard = agency ? agency.kind === 'standard' : undefined;
      // TCK-3510 — même règle : liste illisible, `undefined`, et la barre ne propose ni n'annonce rien.
      hasPendingUpgrade = listing?.data.some((request) => request.status === 'pending');
      agencySuspended = agency ? agency.status === 'suspended' : undefined;
      modulesMasques = agency ? modulesMasquesDe(agency.settings) : [...CODES_DE_MODULE];
      agencyStandardWelcome = agency
        ? {
            agencyId: user.agency_id,
            unlockedAt:
              agency.kind === 'standard' ? (agency.metadata?.welcome?.standard_unlocked_at ?? null) : null,
          }
        : undefined;
    }
  } else if ((isAgent(user.roles) || isOwner(user.roles)) && typeof user.agency_id === 'number') {
    // TCK-600 (ADR-0048) — l'agent d'une agence suspendue voit le même bandeau que son admin.
    // `resolveAgencyOrNull` est mis en cache pour le rendu : la page qui relit l'agence ne paie
    // pas un second appel.
    //
    // Revue de TCK-2478 (I3) — le BAILLEUR aussi : `EnsureAgencyWritable` refuse toute écriture
    // (423 `agency.suspended`) sous un profil actif d'une agence suspendue, quel que soit son type.
    // Sans cette lecture, sa barre gardait « Proposer un bien » et l'envoi échouait. `agency_id`
    // est l'agence du profil ACTIF (`User::getAgencyIdAttribute`) : un compte sans agence ne paie
    // aucune requête.
    const token = await getToken();
    if (token) {
      const agency = await resolveAgencyOrNull(token, user.agency_id, 'app/layout (suspension)');
      agencySuspended = agency ? agency.status === 'suspended' : undefined;
      modulesMasques = agency ? modulesMasquesDe(agency.settings) : [...CODES_DE_MODULE];
    }
  }

  const [acces, capacites, accesConsole, espacesLus] = await lectureDesDroits;
  // TCK-2477 (ADR-0089 §2) — le persona du menu se juge sur le profil ACTIF : le cookie, sinon (TCK-2621)
  // le profil que l'API a lié à la requête — dernier espace retenu, auto-bascule, ou celui de la cible
  // pendant une impersonation (`getActiveProfileId` n'y rend rien, TCK-600).
  // TCK-2846 — l'identifiant lié lui-même range les récents par espace ; un compte sans profil (client,
  // locataire) en a un seul, le sien (`espaceDesRecents`).
  const espaceActif = profilLieDeLaCoque(await getActiveProfileId(), user);
  const typeProfilActif = typeDuProfilActif(espaceActif);
  // TCK-2480 (AC5) — la barre réduite aux icônes, réglage de l'appareil : lue ici pour que la largeur
  // soit dans le HTML serveur.
  const modeIcones = await getModeIconesDuMenu();

  const instant = instantDuRendu();
  const largeur = largeurSelonLAgent((await headers()).get('user-agent'));

  return (
    <IntlProvider messages={await messagesPour('(dashboard)/app')}>
      <EcranPresume largeur={largeur}>
        <AccesAdminProvider acces={acces}>
          <AmorceCapacites lecture={capacites}>
            {/* TCK-2954 (ADR-0129 § 4) — la seule connexion temps réel de l'onglet : la coque de `/app`. */}
            <AmorceLectures lectures={espacesLus}>
              <LecturesDuServeur actif={!enImpersonation} instant={instant}>
                <TempsReelProvider impersonation={enImpersonation}>
                  {/* TCK-3210 — l'espace perdu en cours de route remplace la coque entière. */}
                  <EspaceAccessible>
                    <AppShell
                      user={user}
                      agencyIsStandard={agencyIsStandard}
                      hasPendingUpgrade={hasPendingUpgrade}
                      agencySuspended={agencySuspended}
                      agencyStandardWelcome={agencyStandardWelcome}
                      typeProfilActif={typeProfilActif}
                      modeIcones={modeIcones}
                      modulesMasques={modulesMasques}
                      espaceActif={espaceDesRecents(espaceActif)}
                      accesConsole={accesConsole}
                    >
                      {children}
                    </AppShell>
                  </EspaceAccessible>
                </TempsReelProvider>
              </LecturesDuServeur>
            </AmorceLectures>
          </AmorceCapacites>
        </AccesAdminProvider>
      </EcranPresume>
    </IntlProvider>
  );
}
