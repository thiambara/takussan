'use client';

import Link from 'next/link';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, ChevronRight, Info, KeyRound, LogOut, MoreHorizontal, Send, Unlock, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { EtatDeLecture, useAutorisation } from '@/components/admin/super/briques';
import { lienPermis } from '@/components/admin/super/accueil/liens';
import { StatusBadge } from '@/components/console/StatusBadge';
import {
  deleteAdminUserSession,
  postUserSupportAction,
  requestAdminUserDataExport,
  type UserLifecycleAction,
  type UserSupportAction,
} from '@/lib/queries/super-admin';
import type { AdminUserSession, AdminUserSessionsResponse } from '@/types/super-admin';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { appelBff } from '@/lib/bff';
import { cheminApi } from '@/lib/chemin-api';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useDemarrerImpersonation } from '@/hooks/useImpersonation';
import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { useFocusFinal } from '@/hooks/useFocusFinal';
import { cibleDeLigne, repliDeLaListe } from '@/lib/focus-de-ligne';
import { retirerDuCache } from '@/lib/retirer-du-cache';
import { cn } from '@/lib/utils';
import { ImpersonationStartDialog } from './ImpersonationStartDialog';
import { UserLifecycleActions, gestesDuCycleDeVie } from './UserLifecycleActions';
import { EtatDeLaPersonne } from './utilisateurs/ListeDesUtilisateurs';
import {
  initialesDe,
  nomDeLaPersonne,
  quiDeLaFiche,
  type ActiviteDeLaPersonne,
  type FicheDePersonne,
} from './utilisateurs/personne';
import { useQui } from './utilisateurs/useQui';

/**
 * TCK-3087 (audit 09, chantier D ; décisions 4a et 7a) — **la fiche de dépannage d'une personne**. Le diagnostic tient
 * dans le premier écran (en-tête d'état : qui, contact et sa vérification, double authentification, verrou), les
 * gestes réversibles sont à la main (« Dépannage »), les gestes graves derrière « ⋯ » (bloquer, exporter, effacer,
 * « Consulter en tant que … » — ce dernier SEULEMENT quand l'API dit `can_impersonate`, jamais recalculé ici).
 *
 * Le geste avant le lien (TCK-3037) : chaque action passe par `useAutorisation`, chaque lien par l'inventaire
 * (`lienPermis`) — le support ne voit ni geste du `super_admin`, ni lien vers le journal ou le registre.
 *
 * Ce que l'API ne sert pas n'est pas inventé : ni l'heure à laquelle le verrou s'est posé (seule sa fin est servie,
 * `LoginLock::lockedUntil`), ni le lieu d'une session (`ip` servi `null`).
 */

type SideDActivite = 'self' | 'team';

interface ReponseDActivite {
  readonly data: ActiviteDeLaPersonne[];
}

function lireLaFiche(userId: number) {
  // P60.03 — ni `fields[users]` ni `include` : un `show` rend la ressource de détail entière.
  return appelBff<{ data: FicheDePersonne }>(cheminApi`/api/super-admin/users/${userId}`);
}

function lireLesSessions(userId: number) {
  const qs = new URLSearchParams();
  // P100.05 (TCK-1186) — `fields` inerte : `Admin\UserDetailController::sessions` est une liste écrite à la main.
  qs.set('fields[personal_access_tokens]', 'id,name,last_used_at,created_at,expires_at');
  qs.set('per_page', '20');
  return appelBff<AdminUserSessionsResponse>(cheminApi`/api/super-admin/users/${userId}/sessions?${qs.toString()}`);
}

function lireLActivite(userId: number, side: SideDActivite) {
  const qs = new URLSearchParams();
  qs.set('filter[side]', side);
  qs.set('sort', '-created_at');
  qs.set('per_page', '20');
  return appelBff<ReponseDActivite>(cheminApi`/api/super-admin/users/${userId}/activity?${qs.toString()}`);
}

const cleDeLaFiche = (userId: number) => ['super-admin', 'user', userId] as const;

export function UserDetailPage({ userId }: { userId: number }) {
  const [ficheQuery, sessionsQuery, selfQuery, teamQuery] = useQueries({
    queries: [
      { queryKey: cleDeLaFiche(userId), queryFn: () => lireLaFiche(userId) },
      { queryKey: [...cleDeLaFiche(userId), 'sessions'], queryFn: () => lireLesSessions(userId) },
      { queryKey: [...cleDeLaFiche(userId), 'activity', 'self'], queryFn: () => lireLActivite(userId, 'self') },
      { queryKey: [...cleDeLaFiche(userId), 'activity', 'team'], queryFn: () => lireLActivite(userId, 'team') },
    ],
  });
  const fiche = ficheQuery.data?.data;

  return (
    <EtatDeLecture
      chargement={ficheQuery.isPending}
      erreur={ficheQuery.error}
      donnee={ficheQuery.data}
      onRetry={() => void ficheQuery.refetch()}
      lignesDeSquelette={3}
      classeDeLigne="h-32 rounded-xl"
    >
      {fiche ? (
        <FicheDeLaPersonne
          fiche={fiche}
          sessions={sessionsQuery.data?.data ?? []}
          sessionsEnCours={sessionsQuery.isPending}
          activiteSelf={selfQuery.data?.data ?? []}
          activiteTeam={teamQuery.data?.data ?? []}
          activiteEnCours={selfQuery.isPending || teamQuery.isPending}
        />
      ) : null}
    </EtatDeLecture>
  );
}

function FicheDeLaPersonne({
  fiche,
  sessions,
  sessionsEnCours,
  activiteSelf,
  activiteTeam,
  activiteEnCours,
}: {
  readonly fiche: FicheDePersonne;
  readonly sessions: AdminUserSession[];
  readonly sessionsEnCours: boolean;
  readonly activiteSelf: ActiviteDeLaPersonne[];
  readonly activiteTeam: ActiviteDeLaPersonne[];
  readonly activiteEnCours: boolean;
}) {
  const t = useTranslations('superAdmin.personnes.fiche');
  const nom = nomDeLaPersonne(fiche);
  const titre = t('metaTitle', { nom });
  // Le `<title>` des métadonnées (statique, « Utilisateur · Console Takussan ») et celui-ci coexistent dans `<head>` ;
  // le navigateur lit le premier, dans un ordre qui varie au rendu (relevé à 1024 et 1280) : le nom s'impose ici.
  useEffect(() => {
    document.title = titre;
  }, [titre]);
  const telephone = useMatchesMedia('(width < 48rem)');
  if (telephone) {
    return (
      <div className="space-y-4" data-testid="fiche-de-la-personne">
        <title>{titre}</title>
        <FicheDuTelephone fiche={fiche} activiteSelf={activiteSelf} activiteTeam={activiteTeam} activiteEnCours={activiteEnCours} />
        <UserSessionsTable fiche={fiche} sessions={sessions} loading={sessionsEnCours} />
        <UserProfilesSection user={fiche} />
      </div>
    );
  }
  return (
    <div className="space-y-5" data-testid="fiche-de-la-personne">
      <title>{titre}</title>
      <EnTeteDEtat fiche={fiche} />
      {/* À 1280 et plus : deux colonnes (dépannage et activité · sessions et rattachements) ; une seule en dessous. */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_21.25rem]">
        <div className="min-w-0 space-y-4">
          <Depannage fiche={fiche} />
          <ActiviteEnDeuxOnglets userId={fiche.id} self={activiteSelf} team={activiteTeam} chargement={activiteEnCours} />
        </div>
        <div className="min-w-0 space-y-4">
          <UserSessionsTable fiche={fiche} sessions={sessions} loading={sessionsEnCours} />
          <UserProfilesSection user={fiche} />
        </div>
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────── Téléphone ──────────────────────────────────────────── */

/** Un libellé de section du téléphone : 12/600 en capitales, espacé (maquette `console-f09-utilisateur`, `TelFiche`). */
function LibelleDeSection({ children, id, className }: { readonly children: ReactNode; readonly id?: string; readonly className?: string }) {
  return (
    <h2 id={id} className={cn('mb-1.5 text-detail leading-normal font-semibold uppercase tracking-[0.06em] text-muted-foreground', className)}>
      {children}
    </h2>
  );
}

/**
 * Fidélité TCK-3087 (téléphone, maquette `TelFiche`) — le nom et la flèche de retour sont DÉCLARÉS à la barre de la
 * coque (`DeclarerEnTete forme="detail"`) ; la page pose « qui » et les pastilles, une carte clé/valeur (téléphone,
 * e-mail, sécurité, vue), « Dépannage » en boutons pleine largeur (« Débloquer » en tête quand le compte est
 * verrouillé), puis l'activité en cartes listes sous des libellés en capitales. Mêmes gardes que le bureau : les gestes
 * de dépannage au niveau qui les porte, ceux de « ⋯ » filtrés par `gestesDuMenu`.
 */
function FicheDuTelephone({
  fiche,
  activiteSelf,
  activiteTeam,
  activiteEnCours,
}: {
  readonly fiche: FicheDePersonne;
  readonly activiteSelf: ActiviteDeLaPersonne[];
  readonly activiteTeam: ActiviteDeLaPersonne[];
  readonly activiteEnCours: boolean;
}) {
  const t = useTranslations('superAdmin.personnes.fiche');
  const tActivite = useTranslations('superAdmin.personnes.fiche.activite');
  const fmt = useFormatteurs();
  const qui = useQui();
  const peut = useAutorisation();
  const nom = nomDeLaPersonne(fiche);
  const [action, setAction] = useState<UserSupportAction | null>(null);
  const gestes = gestesDeDepannage(fiche, peut);
  const debloquer = Boolean(fiche.locked_until) && peutDepanner(fiche, peut);
  const telephoneNonVerifie = Boolean(fiche.phone) && fiche.phone_verified_at === null;
  const operateurs = lienPermis('/super-admin/super-admins', peut);
  const lignes: [string, ReactNode][] = [
    ...(fiche.phone
      ? ([[t('carte.telephone'), (
          <Verifie key="tel" ok={fiche.phone_verified_at !== null} libelleOk={t('telVerifie')} libelleKo={t('telNonVerifie')}>
            <span className="tabular-nums">{fiche.phone}</span>
          </Verifie>
        )]] as [string, ReactNode][])
      : []),
    ...(fiche.email
      ? ([[t('carte.email'), (
          <Verifie key="email" ok={fiche.email_verified_at !== null} libelleOk={t('emailVerifie')} libelleKo={t('emailNonVerifie')}>
            <span className="truncate">{fiche.email}</span>
          </Verifie>
        )]] as [string, ReactNode][])
      : []),
    [t('carte.securite'), (
      <Verifie key="2fa" ok={fiche.two_factor_enabled} libelleOk={t('deuxFActive')} libelleKo={t('deuxFInactive')}>
        {t('deuxF')}
      </Verifie>
    )],
    [t('carte.vue'), fiche.last_login_at ? fmt.dateTime(fiche.last_login_at) : t('jamaisVue')],
  ];
  const bouton = 'h-11 w-full rounded-md px-4 text-corps font-medium';
  return (
    <>
      <DeclarerEnTete forme="detail" titre={nom} repli="/super-admin/users" />
      {/* Coque gelée (2026-12-04, ADR-0142) — la barre porte le nom dans un `span` : le `<h1>` de la page est ici, lu et non
          vu (un seul `<h1>` par page, à toute largeur). */}
      <h1 className="sr-only">{nom}</h1>
      <header className="space-y-2" data-testid="identite-telephone">
        <div className="flex items-start gap-3">
          <p className="min-w-0 flex-1 text-corps text-foreground" data-testid="qui-de-la-personne">{qui(quiDeLaFiche(fiche), 'fiche')}</p>
          {/* « ⋯ » reste dans la page, avec sa propre feuille (aucun geste perdu au téléphone ; vérifié par la coque gelée
              du 2026-12-04) : sans grandir la ligne (marges négatives : le bouton de 44 px déborde sur l'interligne). */}
          <div className="-my-3 flex-none">
            <MenuDesGestes fiche={fiche} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <EtatDeLaPersonne personne={fiche} />
          {fiche.operator ? <StatusBadge tone="neutral" label={t('operateur')} /> : null}
          {fiche.force_2fa_reconfigure ? <StatusBadge tone="attention" label={t('reconfigurer2fa')} /> : null}
        </div>
      </header>
      {fiche.operator ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/50 px-3.5 py-2.5 text-ui leading-snug" data-testid="avis-operateur">
          <Info className="mt-0.5 size-4 flex-none text-muted-foreground stroke-2" aria-hidden="true" />
          <p className="min-w-0 flex-1 text-encre-douce">
            {t('avisOperateur', { niveau: qui([{ kind: 'operator', level: fiche.operator.level }], 'fiche') })}{' '}
            {operateurs ? (
              <Link href={operateurs} className="font-medium text-primary hover:underline">
                {t('avisOperateurLien')}
              </Link>
            ) : null}
          </p>
        </div>
      ) : null}
      <dl className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-onglet" data-testid="carte-de-la-personne">
        {lignes.map(([libelle, valeur]) => (
          <div key={libelle} className="flex min-h-11 items-center gap-3 px-3.5 py-2.5">
            <dt className="w-[6.25rem] flex-none text-muted-foreground">{libelle}</dt>
            <dd className="min-w-0 flex-1">{valeur}</dd>
          </div>
        ))}
      </dl>
      {debloquer || gestes.length ? (
        <section aria-labelledby="depannage-titre" data-testid="depannage">
          <LibelleDeSection id="depannage-titre" className="mb-2">{t('depannage.titre')}</LibelleDeSection>
          <div className="space-y-2">
            {debloquer ? (
              <Button type="button" className={bouton} onClick={() => setAction('unlock')}>
                {t('depannage.unlock.label')}
              </Button>
            ) : null}
            {gestes.map((g) => (
              <Button key={g} type="button" variant="outline" className={bouton} onClick={() => setAction(g)}>
                {t(`depannage.${CLE_DU_GESTE[g]}.label`)}
              </Button>
            ))}
          </div>
          {telephoneNonVerifie ? <p className="mt-2 text-ui text-muted-foreground">{t('depannage.telephone')}</p> : null}
          {action ? <DialogueDeDepannage userId={fiche.id} action={action} onClose={() => setAction(null)} /> : null}
        </section>
      ) : null}
      <section data-testid="activite">
        <LibelleDeSection>{tActivite('self')}</LibelleDeSection>
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <ListeDActivite entrees={activiteSelf} cote="self" chargement={activiteEnCours} empilee />
        </div>
      </section>
      <section>
        <LibelleDeSection>{tActivite('team')}</LibelleDeSection>
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <ListeDActivite entrees={activiteTeam} cote="team" chargement={activiteEnCours} empilee />
        </div>
      </section>
    </>
  );
}

/* ──────────────────────────────────────────── En-tête d'état ──────────────────────────────────────────── */

function Verifie({ ok, children, libelleOk, libelleKo }: { readonly ok: boolean; readonly children: ReactNode; readonly libelleOk: string; readonly libelleKo: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      {children}
      {ok ? (
        <Check className="size-3.5 flex-none text-success" strokeWidth={2.25} aria-label={libelleOk} role="img" />
      ) : (
        <X className="size-3.5 flex-none text-warning" strokeWidth={2.25} aria-label={libelleKo} role="img" />
      )}
    </span>
  );
}

function Point() {
  return <span aria-hidden="true">·</span>;
}

function EnTeteDEtat({ fiche }: { readonly fiche: FicheDePersonne }) {
  const t = useTranslations('superAdmin.personnes.fiche');
  const fmt = useFormatteurs();
  const qui = useQui();
  const peut = useAutorisation();
  const nom = nomDeLaPersonne(fiche);
  const [debloquer, setDebloquer] = useState(false);
  const operateurs = lienPermis('/super-admin/super-admins', peut);
  return (
    <header className="space-y-3">
      <Link
        href="/super-admin/users"
        className="-my-2 inline-flex min-h-10 items-center gap-1 rounded-md text-ui font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft className="size-3.5 stroke-2" aria-hidden="true" />
        {t('retour')}
      </Link>
      <div className="flex flex-wrap items-start gap-4">
        <span aria-hidden="true" className="inline-flex size-[3.25rem] flex-none items-center justify-center rounded-full bg-secondary text-[1.125rem] font-semibold text-encre-douce max-md:hidden">
          {initialesDe(nom)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-semibold tracking-[-0.02em] break-words text-foreground">{nom}</h1>
            <EtatDeLaPersonne personne={fiche} />
            {fiche.operator ? <StatusBadge tone="neutral" label={t('operateur')} /> : null}
            {fiche.force_2fa_reconfigure ? <StatusBadge tone="attention" label={t('reconfigurer2fa')} /> : null}
          </div>
          <p className="mt-1 text-[0.875rem] text-foreground" data-testid="qui-de-la-personne">{qui(quiDeLaFiche(fiche), 'fiche')}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted-foreground">
            {fiche.phone ? (
              <>
                <Verifie ok={fiche.phone_verified_at !== null} libelleOk={t('telVerifie')} libelleKo={t('telNonVerifie')}>
                  <span className="text-foreground tabular-nums">{fiche.phone}</span>
                </Verifie>
                <Point />
              </>
            ) : null}
            {fiche.email ? (
              <>
                <Verifie ok={fiche.email_verified_at !== null} libelleOk={t('emailVerifie')} libelleKo={t('emailNonVerifie')}>
                  <span className="text-foreground">{fiche.email}</span>
                </Verifie>
                <Point />
              </>
            ) : null}
            <Verifie ok={fiche.two_factor_enabled} libelleOk={t('deuxFActive')} libelleKo={t('deuxFInactive')}>
              {t('deuxF')}
            </Verifie>
            {fiche.created_at ? (
              <>
                <Point />
                <span>{t('inscrite', { date: fmt.date(fiche.created_at) })}</span>
              </>
            ) : null}
            <Point />
            <span>{fiche.last_login_at ? t('vue', { date: fmt.dateTime(fiche.last_login_at) }) : t('jamaisVue')}</span>
          </p>
        </div>
        <div className="flex flex-none items-center gap-2 max-md:w-full">
          {fiche.locked_until && peutDepanner(fiche, peut) ? (
            <Button type="button" size="sm" className="max-md:h-11 max-md:flex-1" onClick={() => setDebloquer(true)}>
              <Unlock className="size-3.5 stroke-2" aria-hidden="true" />
              {t('depannage.unlock.label')}
            </Button>
          ) : null}
          <MenuDesGestes fiche={fiche} />
        </div>
      </div>
      {fiche.operator ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/50 px-3.5 py-2.5 text-[0.8125rem] leading-snug" data-testid="avis-operateur">
          <Info className="mt-0.5 size-4 flex-none text-muted-foreground" strokeWidth={1.9} aria-hidden="true" />
          <p className="min-w-0 flex-1 text-encre-douce">
            {t('avisOperateur', { niveau: qui([{ kind: 'operator', level: fiche.operator.level }], 'fiche') })}{' '}
            {operateurs ? (
              <Link href={operateurs} className="font-medium text-primary hover:underline">
                {t('avisOperateurLien')}
              </Link>
            ) : null}
          </p>
        </div>
      ) : null}
      {debloquer ? <DialogueDeDepannage userId={fiche.id} action="unlock" onClose={() => setDebloquer(false)} /> : null}
    </header>
  );
}

/* ──────────────────────────────────────────── Menu « ⋯ » ──────────────────────────────────────────── */

type GesteDuMenu = 'impersonate' | 'export' | UserLifecycleAction;

/**
 * Les gestes graves, filtrés par niveau ET par l'objet : `support` → « Bloquer… » ; `super_admin` → en plus
 * « Consulter en tant que … » (si `can_impersonate`), « Exporter ses données… », « Effacer le compte… » ; sur un
 * opérateur, « Exporter ses données… » seul (bloquer et effacer un opérateur sont refusés par l'API).
 */
export function gestesDuMenu(fiche: FicheDePersonne, peut: ReturnType<typeof useAutorisation>): GesteDuMenu[] {
  const gestes: GesteDuMenu[] = [];
  // 4a — la règle est celle de l'API (`ImpersonationService::refusal`), lue telle quelle : jamais recalculée.
  if (fiche.can_impersonate === true && peut('platform.users.impersonate')) gestes.push('impersonate');
  // `POST admin/users/{id}/data-exports` ne déclare aucun geste : le `super_admin` seul.
  if (peut('super_admin')) gestes.push('export');
  gestes.push(...gestesDuCycleDeVie(fiche.status, peut, Boolean(fiche.operator)));
  return gestes;
}

function MenuDesGestes({ fiche }: { readonly fiche: FicheDePersonne }) {
  const t = useTranslations('superAdmin.personnes.fiche.menu');
  const tQui = useQui();
  const peut = useAutorisation();
  const telephone = useMatchesMedia('(width < 48rem)');
  const [feuille, setFeuille] = useState(false);
  const [ouvert, setOuvert] = useState<GesteDuMenu | null>(null);
  const impersonate = useDemarrerImpersonation();
  const nom = nomDeLaPersonne(fiche);
  const gestes = gestesDuMenu(fiche, peut);
  if (gestes.length === 0) return null;

  const libelle = (g: GesteDuMenu) =>
    g === 'impersonate'
      ? t('impersonate', { nom: fiche.first_name || nom, elision: /^[aeiouyhàâäéèêëîïôöùûü]/i.test((fiche.first_name || nom).trim()) ? 'oui' : 'non' })
      : t(g);
  const choisir = (g: GesteDuMenu) => {
    setFeuille(false);
    setOuvert(g);
  };
  const graves = new Set<GesteDuMenu>(['block', 'erase']);

  const declencheur = (
    <Button type="button" size="icon-sm" variant="outline" aria-label={t('aria', { nom })} data-testid="menu-des-gestes" className="max-md:size-11" />
  );

  return (
    <>
      {telephone ? (
        <>
          <Button type="button" size="icon-sm" variant="outline" aria-label={t('aria', { nom })} data-testid="menu-des-gestes" className="size-11" onClick={() => setFeuille(true)}>
            <MoreHorizontal className="size-4 stroke-2" aria-hidden="true" />
          </Button>
          <FeuilleDuBas open={feuille} onOpenChange={setFeuille} titre={t('titre')}>
            <ul className="space-y-1">
              {gestes.map((g, i) => (
                <li key={g} className={cn(graves.has(g) && i > 0 && !graves.has(gestes[i - 1]) && 'mt-2 border-t border-border pt-2')}>
                  <button type="button" onClick={() => choisir(g)} className="flex min-h-11 w-full flex-col items-start rounded-md px-3 py-2 text-left hover:bg-muted">
                    <span className={cn('text-[0.9375rem] font-medium', graves.has(g) && 'text-destructive')}>{libelle(g)}</span>
                    <span className="text-[0.8125rem] text-muted-foreground">{t(`aide.${g}`)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </FeuilleDuBas>
        </>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger render={declencheur}>
            <MoreHorizontal className="size-4 stroke-2" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[18.75rem] py-1.5">
            {gestes.map((g, i) => (
              <div key={g}>
                {graves.has(g) && i > 0 && !graves.has(gestes[i - 1]) ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem onClick={() => choisir(g)} className="flex-col items-start gap-0.5">
                  <span className={cn('text-[0.8125rem] font-medium', graves.has(g) && 'text-destructive')}>{libelle(g)}</span>
                  <span className="text-detail leading-snug text-muted-foreground">{t(`aide.${g}`)}</span>
                </DropdownMenuItem>
              </div>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <UserLifecycleActions
        userId={fiche.id}
        action={ouvert === 'block' || ouvert === 'reactivate' || ouvert === 'erase' ? ouvert : null}
        onClose={() => setOuvert(null)}
      />
      <DataExportReasonDialog userId={fiche.id} open={ouvert === 'export'} onOpenChange={(o) => !o && setOuvert(null)} />
      {ouvert === 'impersonate' ? (
        <ImpersonationStartDialog
          open
          onOpenChange={(o) => {
            if (!o) {
              setOuvert(null);
              impersonate.reset();
            }
          }}
          targetName={nom}
          sousTitre={tQui(quiDeLaFiche(fiche), 'fiche')}
          pending={impersonate.isPending}
          error={impersonate.error}
          onConfirm={(reason) => {
            impersonate.mutate(
              { userId: fiche.id, reason },
              {
                onSuccess: () => {
                  setOuvert(null);
                  // Navigation COMPLÈTE, délibérément : un `router.push` garde le layout racine — donc le jeton de
                  // l'opérateur dans `AuthContext`. « Quitter » la session ramène à cette fiche.
                  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                  window.location.assign('/app');
                },
              },
            );
          }}
        />
      ) : null}
    </>
  );
}

/* ──────────────────────────────────────────── Dépannage ──────────────────────────────────────────── */

/**
 * La règle de TOUS les gestes de dépannage, « Débloquer » et la fermeture d'une session compris : celle de l'API, qui les
 * refuse sur un `super_admin` quel que soit le lecteur (`support.target_super_admin`), et sur tout opérateur au-dessous du
 * `super_admin` (`platform.target_is_operator`). Rien d'affiché ne mène à un refus (ADR-0142 § 2, TCK-3134).
 */
function peutDepanner(fiche: Pick<FicheDePersonne, 'operator'>, peut: ReturnType<typeof useAutorisation>): boolean {
  if (!peut('platform.users.support') || fiche.operator?.level === 'super_admin') return false;
  return !fiche.operator || peut('super_admin');
}

/** Les gestes réversibles du quotidien (7a), dans l'ordre de la fiche ; « Débloquer » est dans l'en-tête. */
export function gestesDeDepannage(fiche: FicheDePersonne, peut: ReturnType<typeof useAutorisation>): UserSupportAction[] {
  if (!peutDepanner(fiche, peut)) return [];
  const gestes: UserSupportAction[] = [];
  // « Renvoyer l'accès » (= `force-password-reset`) : refusé sans e-mail (`support.no_email`) ; un opérateur se gère
  // dans Opérateurs.
  if (!fiche.operator && fiche.email) gestes.push('force-password-reset');
  // Refusé sans double authentification active (`support.two_factor_already_disabled`).
  if (!fiche.operator && fiche.two_factor_enabled) gestes.push('reset-2fa');
  gestes.push('revoke-sessions');
  return gestes;
}

const ICONES: Record<UserSupportAction, typeof Send> = {
  'force-password-reset': Send,
  unlock: Unlock,
  'reset-2fa': KeyRound,
  'revoke-sessions': LogOut,
};

const CLE_DU_GESTE: Record<UserSupportAction, string> = {
  'force-password-reset': 'forcePasswordReset',
  unlock: 'unlock',
  'reset-2fa': 'reset2fa',
  'revoke-sessions': 'revokeSessions',
};

function Depannage({ fiche }: { readonly fiche: FicheDePersonne }) {
  const t = useTranslations('superAdmin.personnes.fiche');
  const fmt = useFormatteurs();
  const peut = useAutorisation();
  const [action, setAction] = useState<UserSupportAction | null>(null);
  if (!peut('platform.users.support')) return null;
  const gestes = gestesDeDepannage(fiche, peut);
  const telephoneNonVerifie = Boolean(fiche.phone) && fiche.phone_verified_at === null;
  if (gestes.length === 0 && !fiche.locked_until) return null;
  return (
    <section className="rounded-xl border border-border bg-card" aria-labelledby="depannage-titre" data-testid="depannage">
      <div className="flex h-[3rem] items-center border-b border-border px-4">
        <h2 id="depannage-titre" className="text-corps leading-normal font-semibold">{t('depannage.titre')}</h2>
      </div>
      <div className="space-y-3 px-4 py-3.5">
        {fiche.locked_until ? (
          <p className="text-[0.8125rem] text-encre-douce">{t('depannage.verrou', { heure: fmt.heure(fiche.locked_until) })}</p>
        ) : null}
        {telephoneNonVerifie ? <p className="text-[0.8125rem] text-encre-douce">{t('depannage.telephone')}</p> : null}
        {gestes.length ? (
          <div className="flex flex-wrap gap-2 max-md:flex-col">
            {gestes.map((g) => {
              const Icone = ICONES[g];
              return (
                <Button key={g} type="button" variant="outline" size="sm" className="max-md:h-11 max-md:w-full" onClick={() => setAction(g)}>
                  <Icone className="size-3.5 stroke-2" aria-hidden="true" />
                  {t(`depannage.${CLE_DU_GESTE[g]}.label`)}
                </Button>
              );
            })}
          </div>
        ) : null}
        {gestes.length ? <p className="text-detail text-muted-foreground">{t('depannage.pied')}</p> : null}
      </div>
      {action ? <DialogueDeDepannage userId={fiche.id} action={action} onClose={() => setAction(null)} /> : null}
    </section>
  );
}

function DialogueDeDepannage({ userId, action, onClose }: { readonly userId: number; readonly action: UserSupportAction; readonly onClose: () => void }) {
  const t = useTranslations('superAdmin.personnes.fiche.depannage');
  const queryClient = useQueryClient();
  const toast = useToast();
  const garde = useGardeDoubleFacteur();
  const mutation = useMutation({
    // TCK-1203 — déverrouiller, réinitialiser la double authentification, fermer les sessions exigent un step-up :
    // la garde, puis le rejeu.
    mutationFn: (reason: string) => avecGardeDoubleFacteur(() => postUserSupportAction(userId, action, reason), garde),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: cleDeLaFiche(userId) });
      toast.add({ title: t('toast'), type: 'success' });
      onClose();
    },
  });
  const cle = CLE_DU_GESTE[action];
  return (
    <SupportReasonDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t(`${cle}.label`)}
      description={t(`${cle}.description`)}
      confirmLabel={t(`${cle}.label`)}
      pending={mutation.isPending}
      error={mutation.error}
      onConfirm={(reason) => mutation.mutate(reason)}
    />
  );
}

/** Le motif court d'un geste de dépannage : 3 caractères au moins (`SupportActionRequest`), un numéro de ticket suffit. */
export const MOTIF_DE_DEPANNAGE_MINIMUM = 3;

function SupportReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  pending,
  error,
  finalFocus,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  pending: boolean;
  error: Error | null;
  finalFocus?: ComponentProps<typeof DialogContent>['finalFocus'];
  onConfirm: (reason: string) => void;
}) {
  const t = useTranslations('superAdmin.personnes.fiche.motif');
  const tCommon = useTranslations('common');
  const messageErreur = useMessageErreurApi();
  const [reason, setReason] = useState('');
  const message = messageErreur(error);
  const pret = reason.trim().length >= MOTIF_DE_DEPANNAGE_MINIMUM;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent finalFocus={finalFocus}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="text-pretty">{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="motif-de-depannage">{t('libelle')}</Label>
          <Input
            profil="phrase"
            id="motif-de-depannage"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t('exemple')}
            maxLength={500}
            data-testid="motif-de-depannage"
          />
          <p className="text-detail text-muted-foreground">{t('aide', { min: MOTIF_DE_DEPANNAGE_MINIMUM })}</p>
        </div>
        {message ? <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{message}</p> : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            {tCommon('actions.cancel')}
          </Button>
          <Button type="button" disabled={!pret || pending} onClick={() => onConfirm(reason.trim())} data-testid="confirmer-le-depannage">
            {pending ? t('envoi') : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ──────────────────────────────────────────── Export de données ──────────────────────────────────────────── */

type MotifDExport = 'support' | 'legal_request' | 'user_inquiry' | 'other';

function DataExportReasonDialog({ userId, open, onOpenChange }: { readonly userId: number; readonly open: boolean; readonly onOpenChange: (open: boolean) => void }) {
  const t = useTranslations('superAdmin.personnes.fiche.export');
  const tCommon = useTranslations('common');
  const messageErreur = useMessageErreurApi();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [reason, setReason] = useState<MotifDExport>('support');
  const mutation = useMutation({
    mutationFn: (motif: MotifDExport) => requestAdminUserDataExport(userId, motif),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: cleDeLaFiche(userId) });
      toast.add({ title: t('toast'), type: 'success' });
      onOpenChange(false);
    },
  });
  const message = messageErreur(mutation.error);
  const motifs: MotifDExport[] = ['support', 'legal_request', 'user_inquiry', 'other'];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('titre')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('motifAria')}>
          {motifs.map((m) => (
            <Button key={m} type="button" role="radio" aria-checked={reason === m} variant={reason === m ? 'default' : 'outline'} onClick={() => setReason(m)}>
              {t(`motifs.${m}`)}
            </Button>
          ))}
        </div>
        {message ? <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{message}</p> : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
            {tCommon('actions.cancel')}
          </Button>
          <Button type="button" onClick={() => mutation.mutate(reason)} disabled={mutation.isPending}>
            {mutation.isPending ? t('envoi') : t('envoyer')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ──────────────────────────────────────────── Sessions ──────────────────────────────────────────── */

/** Le nom de la liste, pour le focus (P306.02). */
const LISTE_DES_SESSIONS = 'sessions-de-la-personne';

export function UserSessionsTable({ fiche, sessions, loading }: { readonly fiche: FicheDePersonne; readonly sessions: AdminUserSession[]; readonly loading: boolean }) {
  const t = useTranslations('superAdmin.personnes.fiche.sessions');
  const fmt = useFormatteurs();
  const fermable = peutDepanner(fiche, useAutorisation());
  const queryClient = useQueryClient();
  const toast = useToast();
  const [aFermer, setAFermer] = useState<AdminUserSession | null>(null);
  const focus = useFocusFinal(LISTE_DES_SESSIONS, 'declencheur');
  const appareil = (s: AdminUserSession) => (t.has(`appareils.${s.name}`) ? t(`appareils.${s.name}`) : s.name);

  return (
    <section className="rounded-xl border border-border bg-card" aria-labelledby="sessions-titre" data-testid="sessions">
      <div className="flex h-[3rem] items-center border-b border-border px-4">
        <h2 {...repliDeLaListe(LISTE_DES_SESSIONS)} id="sessions-titre" className="text-corps leading-normal font-semibold">{loading ? t('titreSansCompte') : t('titre', { count: sessions.length })}</h2>
      </div>
      {loading ? (
        <div className="p-4">
          <Skeleton className="h-16" />
        </div>
      ) : sessions.length === 0 ? (
        <p className="px-4 py-4 text-[0.8125rem] text-muted-foreground">{t('aucune')}</p>
      ) : (
        <ul className="divide-y divide-border">
          {sessions.map((s, i) => (
            <li key={s.id} className="flex min-h-12 items-center gap-3 px-4 py-1.5 text-[0.8125rem]">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{appareil(s)}</span>
                <span className="block truncate text-muted-foreground">
                  {s.last_used_at ? t('utilisee', { date: fmt.dateTime(s.last_used_at) }) : t('jamaisUtilisee')}
                  {i === 0 ? ` · ${t('plusRecente')}` : ''}
                </span>
              </span>
              {fermable ? (
                <Button type="button" variant="ghost" size="sm" className="flex-none text-primary max-md:h-11" {...cibleDeLigne(LISTE_DES_SESSIONS, s.id)} onClick={() => { focus.retenir(s.id); setAFermer(s); }} aria-label={t('fermerAria', { appareil: appareil(s) })}>
                  {t('fermer')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {aFermer ? (
        <SessionRevokeDialog
          session={aFermer}
          appareil={appareil(aFermer)}
          userId={fiche.id}
          onOpenChange={(open) => !open && setAFermer(null)}
          finalFocus={focus.finalFocus}
          onSuccess={() => {
            retirerDuCache(queryClient, { cle: [...cleDeLaFiche(fiche.id), 'sessions'], estElle: (s: AdminUserSession) => s.id === aFermer.id });
            focus.marquerPartie();
            void queryClient.invalidateQueries({ queryKey: cleDeLaFiche(fiche.id) });
            toast.add({ title: t('toast'), type: 'success' });
            setAFermer(null);
          }}
        />
      ) : null}
    </section>
  );
}

function SessionRevokeDialog({
  session,
  appareil,
  userId,
  finalFocus,
  onOpenChange,
  onSuccess,
}: {
  session: AdminUserSession;
  appareil: string;
  userId: number;
  onOpenChange: (open: boolean) => void;
  finalFocus: ComponentProps<typeof DialogContent>['finalFocus'];
  onSuccess: () => void;
}) {
  const t = useTranslations('superAdmin.personnes.fiche.sessions');
  const garde = useGardeDoubleFacteur();
  const mutation = useMutation({
    mutationFn: (reason: string) => avecGardeDoubleFacteur(() => deleteAdminUserSession(userId, session.id, reason), garde),
    onSuccess,
  });

  return (
    <SupportReasonDialog
      open
      finalFocus={finalFocus}
      onOpenChange={onOpenChange}
      title={t('fermerTitre', { appareil })}
      description={t('fermerDescription')}
      confirmLabel={t('fermer')}
      pending={mutation.isPending}
      error={mutation.error}
      onConfirm={(reason) => mutation.mutate(reason)}
    />
  );
}

/* ──────────────────────────────────────────── Activité ──────────────────────────────────────────── */

function ActiviteEnDeuxOnglets({
  userId,
  self,
  team,
  chargement,
}: {
  readonly userId: number;
  readonly self: ActiviteDeLaPersonne[];
  readonly team: ActiviteDeLaPersonne[];
  readonly chargement: boolean;
}) {
  const t = useTranslations('superAdmin.personnes.fiche.activite');
  const peut = useAutorisation();
  const audit = lienPermis(`/super-admin/audit?filter[causer_id]=${userId}`, peut);
  return (
    <section className="rounded-xl border border-border bg-card" data-testid="activite">
      <Tabs defaultValue="self">
        <div className="flex items-center gap-3 px-4 pt-2">
          <TabsList variant="line" className="min-w-0 flex-1 justify-start">
            <TabsTrigger value="self" className="text-onglet">{t('self')}</TabsTrigger>
            <TabsTrigger value="team" className="text-onglet">{t('team')}</TabsTrigger>
          </TabsList>
          {audit ? (
            <Link href={audit} className="flex-none text-[0.8125rem] font-medium text-primary hover:underline">
              {t('voirDansLAudit')}
            </Link>
          ) : null}
        </div>
        <TabsContent value="self">
          <ListeDActivite entrees={self} cote="self" chargement={chargement} />
        </TabsContent>
        <TabsContent value="team">
          <ListeDActivite entrees={team} cote="team" chargement={chargement} />
        </TabsContent>
      </Tabs>
    </section>
  );
}

function ListeDActivite({
  entrees,
  cote,
  chargement,
  empilee = false,
}: {
  readonly entrees: ActiviteDeLaPersonne[];
  readonly cote: SideDActivite;
  readonly chargement: boolean;
  /** Téléphone (`TelFiche`) : l'événement à 14/500, puis l'heure et le détail à 13, sans filet de tête. */
  readonly empilee?: boolean;
}) {
  const t = useTranslations('superAdmin.personnes.fiche.activite');
  const tEvenements = useTranslations('admin.audit.events');
  const fmt = useFormatteurs();
  if (chargement) {
    return (
      <div className="p-4">
        <Skeleton className="h-20" />
      </div>
    );
  }
  if (entrees.length === 0) return <p className="px-4 py-4 text-[0.8125rem] text-muted-foreground">{t(cote === 'self' ? 'videSelf' : 'videTeam')}</p>;
  const evenement = (e: ActiviteDeLaPersonne) => (e.event && tEvenements.has(e.event) ? tEvenements(e.event) : t('evenementInconnu'));
  const quand = (instant: string | null) => {
    if (!instant) return '';
    return fmt.date(instant) === fmt.date(new Date()) ? fmt.heure(instant) : `${fmt.jourMois(instant)} ${fmt.heure(instant)}`;
  };
  const phrase = (e: ActiviteDeLaPersonne) => {
    if (cote === 'self') return evenement(e);
    const auteur = e.causer?.name ?? t('equipe');
    return e.event && t.has(`verbes.${e.event}`) ? t(`verbes.${e.event}`, { auteur }) : `${auteur} · ${evenement(e)}`;
  };
  const detail = (e: ActiviteDeLaPersonne): string | null => {
    const morceaux: string[] = [];
    const motif = e.properties?.reason;
    if (typeof motif === 'string' && motif.trim() !== '') morceaux.push(motif.trim());
    if (e.impersonator) morceaux.push(t('viaImpersonation', { nom: e.impersonator.name || t('operateurInconnu') }));
    return morceaux.length ? morceaux.join(' · ') : null;
  };
  if (empilee) {
    return (
      <ul className="divide-y divide-border" data-testid={`activite-${cote}`}>
        {entrees.map((e) => (
          <li key={e.id} className="px-3.5 py-2.5" data-testid="entree-d-activite">
            <p className="text-onglet font-medium leading-snug">{phrase(e)}</p>
            <p className="text-ui text-muted-foreground tabular-nums">{[quand(e.at), detail(e)].filter(Boolean).join(' · ')}</p>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="divide-y divide-border border-t border-border" data-testid={`activite-${cote}`}>
      {entrees.map((e) => {
        const d = detail(e);
        return (
          <li key={e.id} className="flex gap-4 px-4 py-2.5 text-[0.8125rem]" data-testid="entree-d-activite">
            <span className="w-[4.5rem] flex-none text-muted-foreground tabular-nums">{quand(e.at)}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{phrase(e)}</span>
              {d ? <span className="block text-muted-foreground">{d}</span> : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* ──────────────────────────────────────────── Rattachements ──────────────────────────────────────────── */

interface Rattachement {
  readonly cle: string;
  readonly titre: string;
  readonly sous: string | null;
  readonly href: string | null;
}

/**
 * Baux, agences (admin, agent, bailleur → fiche d'agence, onglet Équipe), prestataire, et — au `super_admin`, le seul
 * à qui l'API les sert — demandes de droits, exports, effacement planifié (→ registre). Un lien n'est rendu que si le
 * niveau peut le suivre.
 */
export function UserProfilesSection({ user }: { user: FicheDePersonne }) {
  const t = useTranslations('superAdmin.personnes.fiche.rattachements');
  const tStatut = useTranslations('superAdmin.personnes.etat');
  const tTypes = useTranslations('superAdmin.privacyRequests.type');
  const fmt = useFormatteurs();
  const peut = useAutorisation();
  const agence = (nom: string | null) => nom ?? t('agenceSansNom');
  // Un profil d'agence suspendu ou inactif se dit à côté de son agence.
  const statut = (s: string | null) => (!s || s === 'active' ? '' : ` · ${tStatut(s === 'blocked' ? 'bloquee' : 'inactive')}`);
  const ficheDAgence = (id: number) => lienPermis(`/super-admin/agencies/${id}?tab=team`, peut);
  const registre = lienPermis('/super-admin/privacy-requests', peut);
  const items: Rattachement[] = [
    ...(user.profiles.agency_admin ?? []).map((p) => ({
      cle: `admin-${p.agency_id}`,
      titre: t('admin', { agence: agence(p.agency_name) }),
      sous: p.since ? t('depuis', { date: fmt.date(p.since) }) : null,
      href: ficheDAgence(p.agency_id),
    })),
    ...user.profiles.agent.map((p) => ({
      cle: `agent-${p.id}`,
      titre: t('agent', { agence: agence(p.agency_name) }) + statut(p.status),
      sous: p.license_number ? t('licence', { numero: p.license_number }) : null,
      href: ficheDAgence(p.agency_id),
    })),
    ...user.profiles.owner.map((p) => ({
      cle: `owner-${p.id}`,
      titre: t('owner', { agence: agence(p.agency_name) }) + statut(p.status),
      sous: null,
      href: ficheDAgence(p.agency_id),
    })),
    ...(user.attachments?.leases ?? []).map((b) => ({
      cle: `bail-${b.id}`,
      titre: t('locataire', { agence: agence(b.agency?.name ?? null) }),
      sous: [b.reference_number ? t('bail', { reference: b.reference_number }) : null, b.property_label].filter(Boolean).join(' · ') || null,
      href: b.agency ? lienPermis(`/super-admin/agencies/${b.agency.id}`, peut) : null,
    })),
    ...(user.profiles.service_provider ? [{ cle: 'prestataire', titre: t('prestataire'), sous: null, href: null }] : []),
    ...(user.attachments?.privacy_requests ?? []).map((d) => ({
      cle: `demande-${d.id}`,
      titre: t('demande', { type: d.type && tTypes.has(d.type) ? tTypes(d.type) : t('demandeSansType') }),
      sous: d.due_at ? t('echeance', { date: fmt.date(d.due_at) }) : null,
      href: registre,
    })),
    ...(user.attachments?.data_exports ?? []).map((x) => ({
      cle: `export-${x.id}`,
      titre: t('export'),
      sous: x.created_at ? t('demandeLe', { date: fmt.date(x.created_at) }) : null,
      href: registre,
    })),
    ...(user.attachments?.erasure?.scheduled_for
      ? [{ cle: 'effacement', titre: t('effacement', { date: fmt.date(user.attachments.erasure.scheduled_for) }), sous: null, href: null }]
      : []),
  ];

  return (
    <section className="rounded-xl border border-border bg-card" aria-labelledby="rattachements-titre" data-testid="rattachements">
      <div className="flex h-[3rem] items-center border-b border-border px-4">
        <h2 id="rattachements-titre" className="text-corps leading-normal font-semibold">{t('titre')}</h2>
      </div>
      {items.length === 0 ? (
        <div className="px-4 py-3 text-[0.8125rem]">
          <p className="font-medium">{t('aucun')}</p>
          <p className="text-muted-foreground">{t('aucunTexte')}</p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((r) => {
            const contenu = (
              <>
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate font-medium', r.href && 'text-primary')}>{r.titre}</span>
                  {r.sous ? <span className="block text-muted-foreground">{r.sous}</span> : null}
                </span>
                {r.href ? <ChevronRight className="size-4 flex-none stroke-2 text-muted-foreground" aria-hidden="true" /> : null}
              </>
            );
            return (
              <li key={r.cle} className="text-[0.8125rem]">
                {r.href ? (
                  <Link href={r.href} className="flex min-h-11 items-center gap-3 px-4 py-2.5 outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring">
                    {contenu}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 px-4 py-2.5">{contenu}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
