import type { Metadata } from 'next';


import Link from 'next/link';

import { fetchTagsAction } from '@/app/actions/admin-tags';
import { fetchListingQuotaAction } from '@/app/actions/dashboard-properties';
import { buttonVariants } from '@/components/ui/button';
import { AssistantOuRefus } from '@/components/property-form/AssistantOuRefus';
import { PropertyWizard } from '@/components/property-form/PropertyWizard';
import { EnTetePublication } from '@/components/property-form/wizard/EnTetePublication';
import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/console';
import { getMeAction } from '@/app/actions/auth';
import { resolveAgencyOrNull } from '@/lib/access/server-guards';
import { isAdmin, isOwner } from '@/lib/roles';
import { modeDeCreationDeBien } from '@/lib/access/creation-de-bien';
import { capacitesDuProfilActif } from '@/lib/access/pages-admin-server';
import { getToken } from '@/lib/session';
import { PARAMETRE_DE_REPRISE } from '@/lib/publication/brouillon-de-publication';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dashboard.pages.propertyNew');
  return { title: t('metaTitle') };
}

export const dynamic = 'force-dynamic';

/**
 * TCK-464 — la publication d'un bien passe du formulaire long au parcours guidé, et cette page
 * ne fait plus qu'une chose de plus que rendre le composant : **elle lui fournit une boîte de
 * hauteur BORNÉE**.
 *
 * ## Pourquoi c'est ici et pas dans le parcours
 *
 * L'AC9 exige que le moyen d'avancer ne quitte jamais l'écran. `WizardShell` place donc son pied
 * HORS de la zone défilante et se dimensionne en `h-full min-h-0`. Mais `h-full` ne borne rien si
 * son parent n'est pas borné, et il ne l'est pas : `AppShell` rend
 *
 *     <main className="relative min-h-0 flex-1 overflow-y-auto">
 *       <div className="px-4 py-6 md:px-6 md:py-8">{children}</div>
 *     </main>
 *
 * Le `<main>` est bien borné par la colonne `h-screen` de la coquille — mais le `<div>` qui
 * enveloppe `children` a une hauteur AUTO, et un `height: 100%` résolu contre un parent en
 * hauteur auto se comporte comme `height: auto`. Monté tel quel, le parcours prendrait la hauteur
 * de son contenu, sa zone défilante ne défilerait jamais, et c'est la page entière qui
 * défilerait — **en emportant le pied**, exactement le cas que l'AC existe pour couvrir.
 *
 * ## La solution retenue : sortir de l'enveloppe rembourrée, sans y toucher
 *
 * `position: absolute; inset: 0` prend pour bloc conteneur la **boîte de rembourrage du plus
 * proche ancêtre positionné** — c'est-à-dire le `<main>`, qui est déjà `relative` et déjà borné.
 * La page occupe donc exactement le rectangle visible, et reprend à son compte le rembourrage que
 * le `<div>` intermédiaire ne lui applique plus (celui-ci se réduit à une hauteur nulle, n'ayant
 * plus que des enfants hors flux : le `<main>` n'a alors plus rien à faire défiler).
 *
 * L'autre voie possible — borner le `<div>` d'`AppShell` (`min-h-full flex flex-col`) — aurait
 * changé le contexte de mise en page des ~110 autres pages du tableau de bord pour le seul besoin
 * de celle-ci. *Une correction dont la portée dépasse le défaut qu'elle corrige se paie ailleurs,
 * et plus tard.* Celle-ci ne touche qu'une route.
 *
 * ⚠ **Rien de tout cela n'est vérifiable sous jsdom**, qui ne calcule aucune mise en page : un
 * test vert ne dit rien ici, et aucun n'a été écrit pour le prétendre. La vérification se fait
 * au navigateur — cf. le rapport de la tâche.
 *
 * TCK-631 — la route est PLEIN ÉCRAN (`components/layout/plein-ecran.ts`) : `AppShell` n'y rend
 * ni sa barre du haut ni sa barre latérale, et `<main>` n'a plus de rembourrage à reprendre ici.
 * La page ne porte plus de `PageHeader` non plus : il disait « Publier un bien » une troisième
 * fois (menu, titre de page, titre d'étape). Le titre de l'étape devient le `<h1>` de la route,
 * l'en-tête du parcours dit ce qu'on fait, et le quota passe dans la colonne d'aperçu.
 *
 * Le refus de quota, lui, n'a pas de parcours : il reçoit le même en-tête, pour que la route
 * garde une marque et une sortie maintenant que la console s'est retirée.
 */
export default async function Page({
  searchParams,
}: {
  readonly searchParams?: Promise<Record<string, string | string[] | undefined>>;
} = {}) {
  const t = await getTranslations('dashboard.pages.propertyNew');
  // TCK-426 — la garde de rôle est REMONTÉE dans le `layout.tsx` de ce segment : ici, sous le
  // `loading.tsx`, son `redirect()` rendait 200 + le squelette de la route interdite.

  // TCK-2601 (AC3) — l'annonce commencée sans compte, versée au brouillon serveur sous SA clé.
  const depuisPublication = (await searchParams)?.[PARAMETRE_DE_REPRISE] === 'publication';

  const tagsResult = await fetchTagsAction({ filters: { type: 'amenity' } });
  // TCK-3382 — `null` : illisible, à ne pas confondre avec un catalogue vide (`ChampEquipements`).
  const tags = tagsResult.ok ? (tagsResult.data?.data ?? []) : null;
  // TCK-587 — même vocabulaire que la barre latérale : le bailleur propose. P152.03 — jugé comme
  // l'API (`properties.create`, sinon `createsProposal`), plus par le rôle : le layout du segment a
  // déjà écarté qui ne peut ni l'un ni l'autre.
  const { roles, agency_id: agencyId } = await getMeAction();
  const proposition = (await modeDeCreationDeBien(roles)) !== 'publication';
  // TCK-627 — une proposition reste un brouillon de l'agence : elle ne consomme aucun quota.
  const quota = proposition ? null : await fetchListingQuotaAction();

  const titre = proposition ? t('proposalTitle') : t('title');

  // TCK-633 — un indépendant (agence `individual`) ne facture pas de frais d'agence. Lecture
  // d'AFFICHAGE (cf. `overview/page.tsx`) : une agence illisible garde le champ, et l'API reste
  // juge (`StorePropertyRequest`, tâche 8) — ne pas savoir dégrade, n'interrompt pas.
  const token = agencyId ? await getToken() : undefined;
  const agence = token && agencyId
    ? await resolveAgencyOrNull(token, agencyId, 'properties/new (frais)', 'affichage')
    : null;
  const fraisDAgence = agence?.kind !== 'individual';

  // TCK-997 (P15.06, P50.01) — le choix du bailleur : personnel d'une agence `standard` tenant
  // `properties.create` (l'API en juge de même, `TitulaireALaSaisie`). Il lui faut AUSSI
  // `properties.update_any` : le bien désigné n'est plus le sien, et les écritures qui suivent la
  // création (équipements, photos, contacts) exigent `update` sur lui. Sans elle, l'agent du rôle
  // système verrait son parcours échouer après la création ; le choix ne lui est pas offert.
  // P286.08 (TCK-3394) — agence illisible : on ne sait pas si le choix s'offre. L'assistant le dit à sa place, à qui
  // tient les deux droits, sans bloquer la saisie.
  const agenceIllisible = Boolean(agencyId) && agence === null;
  const capacites =
    !proposition && (agence?.kind === 'standard' || agenceIllisible) ? await capacitesDuProfilActif() : null;
  const peutDesignerUnBailleur = Boolean(
    capacites?.includes('properties.create') && capacites.includes('properties.update_any'),
  );
  // TCK-3982 (P342.01 ; ADR-0036, amendement du 2026-12-26) — l'auteur aussi bailleur ACTIF de cette agence (`roles` :
  // ses profils actifs) dit si le bien est à lui. Sans `update_any`, il ne désigne personne d'autre : le bien reste le
  // sien ou celui de l'agence, qu'il a saisi, et la suite de la création lui est permise dans les deux cas.
  const aMoiSeulement = !peutDesignerUnBailleur && isOwner(roles) && Boolean(capacites?.includes('properties.create'));
  const offreLeChoix = peutDesignerUnBailleur || aMoiSeulement;
  const agenceDuChoixDuBailleur = agencyId && !agenceIllisible && offreLeChoix ? agencyId : null;
  // TCK-1000 (P15.06, Q2) — « Inviter un nouveau bailleur » depuis ce choix : la règle de
  // `/app/owners` (l'admin, ou `team.invite`) ; l'API rejuge à l'invitation.
  const peutInviterUnBailleur =
    agenceDuChoixDuBailleur !== null && peutDesignerUnBailleur && (isAdmin(roles) || (capacites ?? []).includes('team.invite'));

  const refus =
    quota && !quota.can_create ? (
      <div className="absolute inset-0 flex flex-col overflow-y-auto">
        {/* TCK-2638 — la route est plein écran : sans parcours, l'en-tête n'avait que le logo, et la seule
            issue était « Gérer mes annonces ». La flèche de la coque ramène à la liste. */}
        <EnTetePublication titre={titre} enregistrement="aucun" retour="/app/properties" />
        <div className="flex flex-col gap-6 px-4 py-6 sm:px-8 md:py-10">
          <PageHeader title={titre} />
          <section
            role="alert"
            className="flex max-w-xl flex-col gap-3 rounded-xl border border-border bg-card px-5 py-5"
            data-testid="quota-atteint"
          >
            <h2 className="font-display text-lg font-semibold text-foreground">{t('quotaReachedTitle')}</h2>
            {/* TCK-2638 (lot C, P1 de l'audit) — le chiffre de `GET /api/me/quota`, celui de l'AGENCE, et
                ce qu'il compte (`QuotaResolver::ACTIVE_LISTING_STATUSES`, ADR-0097 § 6) : « actif » n'est
                pas « en ligne », et la liste du même agent les compte à part. Puis ce que CE lecteur
                peut faire : l'agent ne tient ni le quota ni l'abonnement. */}
            <p className="text-sm text-foreground">
              {t('quota.usage', { used: quota.used, limit: quota.limit ?? 0 })}
            </p>
            <p className="text-sm text-muted-foreground">{t('quota.definition')}</p>
            <p className="text-sm text-muted-foreground">{t(isAdmin(roles) ? 'quota.admin' : 'quota.agent')}</p>
            <div className="flex flex-wrap gap-2">
              {isAdmin(roles) ? (
                <Link href="/app/agency/billing" className={buttonVariants({ size: 'sm' })}>
                  {t('quotaReachedUpgrade')}
                </Link>
              ) : null}
              <Link href="/app/properties" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                {t('quotaReachedManage')}
              </Link>
            </div>
          </section>
        </div>
      </div>
    ) : null;

  return (
    <AssistantOuRefus refus={refus}>
      <div className="absolute inset-0">
        <PropertyWizard
          depuisPublication={depuisPublication}
          tags={tags}
          proposition={proposition}
          // TCK-2602 — un espace particulier lu avec certitude : la publication mène à « en ligne ».
          espaceParticulier={agence?.kind === 'individual'}
          fraisDAgence={fraisDAgence}
          agenceDuChoixDuBailleur={agenceDuChoixDuBailleur}
          choixDuBailleurAMoiSeulement={aMoiSeulement}
          choixDuBailleurIllisible={agenceIllisible && offreLeChoix}
          peutInviterUnBailleur={peutInviterUnBailleur}
          quotaNote={
            quota && quota.limit !== null
              ? t('quota.note', { used: quota.used, limit: quota.limit })
              : undefined
          }
        />
      </div>
    </AssistantOuRefus>
  );
}
