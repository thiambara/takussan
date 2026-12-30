'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Mail, MailWarning, MoreHorizontal, UserPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { ConfirmActionDialog } from '@/components/admin/super/ConfirmActionDialog';
import { PageDeConsole, PastilleDeNiveau, useAutorisation } from '@/components/admin/super/briques';
import { initialesDe, nomDeLaPersonne } from '@/components/admin/super/utilisateurs/personne';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { StatusBadge } from '@/components/console/StatusBadge';
import { HREF_DOUBLE_AUTHENTIFICATION } from '@/components/layout/console/CompteDeConsole';
import { RefusDansLaSurface } from '@/components/feedback/RefusDansLaSurface';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useToast } from '@/components/ui/toast';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import type { PlatformLevel } from '@/lib/platform-abilities';
import {
  fetchSuperAdminListing,
  resendSuperAdminInvitation,
  revokePlatformOperator,
  revokeSuperAdminInvitation,
  type SuperAdminCooptationListing,
  type SuperAdminEntry,
  type SuperAdminPendingInvitation,
} from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';

import { ChangerLeNiveau } from './ChangerLeNiveau';
import { InviterUnOperateur } from './InviterUnOperateur';

/**
 * TCK-3088 (audit 09 § 7, chantier H ; décision 5a) — **les opérateurs** : qui a les clés de la console, à quel niveau,
 * avec quelle protection et qui les lui a données. Les invitations en file au-dessus, une table de 40 px, l'encart des
 * trois niveaux dessous.
 *
 * Les gestes, chacun jugé par celui de SA route d'API (TCK-3037) :
 *  · inviter, relancer, annuler une invitation, **changer le niveau** — routes sans geste déclaré : `super_admin` seul ;
 *  · retirer — `platform.operators.manage` (`RevokePlatformOperatorRequest`).
 *
 * Sur **sa propre ligne** (`is_self`), ni retrait ni changement de niveau : les deux gestes ne sont pas rendus (l'API
 * les refuse aussi, `platform.operator_self_revoke` et `platform.operator_self_level`). Au téléphone, la page se LIT :
 * aucune action d'écriture n'est rendue.
 *
 * La page est réservée au `super_admin` (inventaire, sentinelle) : `page.tsx` la garde côté serveur avant tout appel.
 */

export const CLE_DES_OPERATEURS = ['super-admins', 'cooptation'] as const;

/** Du moins au plus étendu : l'ordre des colonnes de l'encart, et celui du choix de niveau. */
export const NIVEAUX: readonly PlatformLevel[] = ['viewer', 'support', 'super_admin'];

const nomDe = (o: SuperAdminEntry) => nomDeLaPersonne(o);

/** « À configurer » : pas de double authentification, ou exigée à la première connexion et pas encore posée. */
export const deuxFAConfigurer = (o: Pick<SuperAdminEntry, 'two_factor_enabled' | 'force_2fa_at_first_login'>) =>
  !o.two_factor_enabled || o.force_2fa_at_first_login;

function Initiales({ nom, taille }: { readonly nom: string; readonly taille: 'table' | 'telephone' }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex flex-none items-center justify-center rounded-full bg-secondary font-semibold text-encre-douce',
        taille === 'table' ? 'size-[1.625rem] text-[0.5625rem]' : 'size-9 text-[0.8125rem]',
      )}
    >
      {initialesDe(nom)}
    </span>
  );
}

export function PageDesOperateurs() {
  const t = useTranslations('superAdmin.operateurs');
  const peut = useAutorisation();
  const telephone = useMatchesMedia('(width < 48rem)');
  const queryClient = useQueryClient();
  const [inviter, setInviter] = useState(false);

  const lecture = useQuery<SuperAdminCooptationListing>({ queryKey: CLE_DES_OPERATEURS, queryFn: fetchSuperAdminListing });
  const rafraichir = () => void queryClient.invalidateQueries({ queryKey: CLE_DES_OPERATEURS });
  // Au téléphone, la page se lit : aucune écriture n'y est rendue.
  const peutEcrire = !telephone && peut(GESTE_SUPER_ADMIN);

  return (
    <PageDeConsole
      title={t('titre')}
      description={t('sousTitre')}
      actions={
        peutEcrire ? (
          <Button type="button" className="rounded-md px-3" onClick={() => setInviter(true)} data-testid="inviter-un-operateur">
            <UserPlus className="size-3.5" strokeWidth={2} aria-hidden="true" />
            {t('boutonInviter')}
          </Button>
        ) : undefined
      }
      lecture={{
        chargement: lecture.isPending,
        erreur: lecture.error,
        donnee: lecture.data,
        onRetry: () => void lecture.refetch(),
        quoi: 'liste',
        lignesDeSquelette: 5,
        classeDeLigne: 'h-10',
      }}
    >
      {lecture.data ? (
        telephone ? (
          <VueTelephone donnees={lecture.data} />
        ) : (
          <div className="space-y-4" data-testid="page-des-operateurs">
            <FileDesInvitations invitations={lecture.data.pending_invitations} operateurs={lecture.data.super_admins} peutEcrire={peutEcrire} onChange={rafraichir} />
            <TableDesOperateurs operateurs={lecture.data.super_admins} onChange={rafraichir} />
            <Pied operateurs={lecture.data.super_admins} />
            <CeQueChaqueNiveau />
          </div>
        )
      ) : null}
      {peutEcrire ? (
        <InviterUnOperateur
          open={inviter}
          onOpenChange={setInviter}
          onInvited={() => {
            setInviter(false);
            rafraichir();
          }}
        />
      ) : null}
    </PageDeConsole>
  );
}

/* ─────────────────────────────── Les invitations, en file ─────────────────────────────── */

function FileDesInvitations({
  invitations,
  operateurs,
  peutEcrire,
  onChange,
}: {
  readonly invitations: readonly SuperAdminPendingInvitation[];
  readonly operateurs: readonly SuperAdminEntry[];
  readonly peutEcrire: boolean;
  readonly onChange: () => void;
}) {
  const t = useTranslations('superAdmin.operateurs.invitations');
  if (invitations.length === 0) {
    return (
      <p className="text-ui text-muted-foreground" data-testid="aucune-invitation">
        {t('vide')}
      </p>
    );
  }
  return (
    <section className="rounded-xl border border-border bg-card" data-testid="file-des-invitations">
      <div className="flex h-[3rem] items-center border-b border-border px-4">
        <h2 className="min-w-0 flex-1 truncate text-[0.9375rem] font-semibold">{t('titre', { count: invitations.length })}</h2>
      </div>
      <ul className="divide-y divide-border">
        {invitations.map((inv) => (
          <LigneDInvitation key={inv.id} invitation={inv} operateurs={operateurs} peutEcrire={peutEcrire} onChange={onChange} />
        ))}
      </ul>
    </section>
  );
}

/**
 * Une invitation et ses deux gestes.
 *
 * ⚠ Relancer n'est PAS « réinviter » : `resendSuperAdminInvitation` réémet la ligne existante (TCK-367) ; rappeler
 * l'invitation se heurterait au garde-fou de dédup du backend (409). Relancer est additif et se passe de
 * confirmation ; annuler invalide un lien déjà parti, et se confirme.
 */
function LigneDInvitation({
  invitation,
  operateurs,
  peutEcrire,
  onChange,
}: {
  readonly invitation: SuperAdminPendingInvitation;
  readonly operateurs: readonly SuperAdminEntry[];
  readonly peutEcrire: boolean;
  readonly onChange: () => void;
}) {
  const t = useTranslations('superAdmin.operateurs.invitations');
  const fmt = useFormatteurs();
  const messageErreur = useMessageErreurApi();
  const toast = useToast();
  const garde = useGardeDoubleFacteur();
  const [confirmer, setConfirmer] = useState(false);

  const relancer = useMutation({
    mutationFn: () => avecGardeDoubleFacteur(() => resendSuperAdminInvitation(invitation.id), garde),
    onSuccess: () => {
      toast.add({ title: t('relanceOk', { email: invitation.email }), type: 'success' });
      onChange();
    },
    onError: (e) => toast.add({ title: t('relanceEchec'), description: messageErreur(e), type: 'error' }),
  });
  const annuler = useMutation({
    mutationFn: () => avecGardeDoubleFacteur(() => revokeSuperAdminInvitation(invitation.id), garde),
    onSuccess: () => {
      setConfirmer(false);
      toast.add({ title: t('annuleeOk', { email: invitation.email }), type: 'success' });
      onChange();
    },
  });

  // P287.06 — l'échec se dit dans le dialogue, qui ne se ferme qu'au succès ou sur « Conserver », jamais pendant l'envoi.
  const changerLaConfirmation = (ouverte: boolean) => {
    if (annuler.isPending) return;
    annuler.reset();
    setConfirmer(ouverte);
  };

  const coopteur = operateurs.find((o) => o.id === invitation.invited_by);
  const date = fmt.jourMois(invitation.created_at);
  const invitee = coopteur ? t('inviteeParLe', { nom: nomDe(coopteur), date }) : t('inviteeLe', { date });
  const expiration = invitation.expires_at
    ? invitation.is_expired
      ? t('expireeLe', { date: fmt.jourMois(invitation.expires_at) })
      : t('expireLe', { date: fmt.jourMois(invitation.expires_at) })
    : null;
  const occupe = relancer.isPending || annuler.isPending;

  return (
    <li className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-ui" data-testid={`invitation-${invitation.id}`}>
      {invitation.is_expired ? (
        <MailWarning className="size-4 flex-none text-destructive" strokeWidth={1.6} aria-hidden="true" />
      ) : (
        <Mail className="size-4 flex-none text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />
      )}
      <span className="font-medium">{invitation.email}</span>
      {invitation.is_expired ? <StatusBadge tone="danger" label={t('expiree')} data-testid="invitation-expiree" /> : null}
      <span className="text-muted-foreground">
        {invitee}
        {expiration ? (
          <>
            {' · '}
            <span className={cn(invitation.is_expired && 'text-destructive')}>{expiration}</span>
          </>
        ) : null}
      </span>
      {peutEcrire ? (
        <span className="ml-auto flex items-center gap-1" role="group" aria-label={t('actions', { email: invitation.email })}>
          <Button type="button" variant="ghost" size="sm" className="text-primary" disabled={occupe} onClick={() => relancer.mutate()}>
            {relancer.isPending ? <Loader2 className="size-4 animate-spin stroke-2" aria-hidden="true" /> : null}
            {relancer.isPending ? t('relance') : t('relancer')}
          </Button>
          <Button type="button" variant="ghost" size="sm" className="text-encre-douce" disabled={occupe} onClick={() => setConfirmer(true)}>
            {t('annuler')}
          </Button>
        </span>
      ) : null}
      {peutEcrire ? (
        <Dialog open={confirmer} onOpenChange={changerLaConfirmation}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('confirmer.titre')}</DialogTitle>
              <DialogDescription>{t('confirmer.texte', { email: invitation.email })}</DialogDescription>
            </DialogHeader>
            <RefusDansLaSurface titre={t('annulationEchec')} raisons={annuler.error ? [messageErreur(annuler.error)] : []} />
            <DialogFooter>
              <Button type="button" variant="ghost" disabled={annuler.isPending} onClick={() => changerLaConfirmation(false)}>
                {t('confirmer.garder')}
              </Button>
              <Button type="button" variant="destructive" disabled={annuler.isPending} onClick={() => annuler.mutate()}>
                {annuler.isPending ? t('confirmer.enCours') : t('confirmer.annuler')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </li>
  );
}

/* ─────────────────────────────── La table ─────────────────────────────── */

type GesteDeLigne = 'niveau' | 'retirer';

function TableDesOperateurs({ operateurs, onChange }: { readonly operateurs: readonly SuperAdminEntry[]; readonly onChange: () => void }) {
  const t = useTranslations('superAdmin.operateurs.table');
  const fmt = useFormatteurs();
  const [ouvert, setOuvert] = useState<{ geste: GesteDeLigne; operateur: SuperAdminEntry } | null>(null);

  const colonnes: DataTableColumn<SuperAdminEntry>[] = [
    {
      id: 'operateur',
      header: t('colonnes.operateur'),
      className: 'w-[30%] truncate',
      cell: (o) => (
        <span className="inline-flex min-w-0 items-center gap-2.5">
          <Initiales nom={nomDe(o)} taille="table" />
          <span className="font-semibold">{nomDe(o)}</span>
          <span className="truncate text-muted-foreground">{o.is_self ? t('vous') : o.email}</span>
        </span>
      ),
    },
    { id: 'niveau', header: t('colonnes.niveau'), className: 'w-[15%]', cell: (o) => (o.level ? <PastilleDeNiveau niveau={o.level} /> : null) },
    {
      id: 'deuxF',
      header: t('colonnes.deuxF'),
      className: 'w-[20%]',
      cell: (o) => <DeuxF aConfigurer={deuxFAConfigurer(o)} />,
    },
    {
      id: 'coopte',
      header: t('colonnes.coopte'),
      className: 'w-[16%] truncate text-muted-foreground',
      cell: (o) => (o.granted_by?.name ? t('coopte', { nom: o.granted_by.name, date: fmt.jourMois(o.granted_at) }) : '—'),
    },
    {
      id: 'connexion',
      header: t('colonnes.connexion'),
      className: 'w-[13%] truncate text-muted-foreground tabular-nums',
      cell: (o) => (o.last_login_at ? fmt.jourMois(o.last_login_at) : t('jamais')),
    },
    {
      id: 'gestes',
      header: t('colonnes.gestes'),
      headerSrOnly: true,
      align: 'end',
      className: 'w-[6%]',
      cell: (o) => <MenuDeLaLigne operateur={o} onChoisir={(geste) => setOuvert({ geste, operateur: o })} />,
    },
  ];

  return (
    <>
      <DataTable
        caption={t('caption')}
        columns={colonnes}
        rows={[...operateurs]}
        rowKey={(o) => o.id}
        rowProps={(o) => ({ 'data-testid': `operateur-${o.id}`, className: 'h-[2.5rem] [&>td]:align-middle [&>td]:whitespace-nowrap' })}
        density="compact"
        // Maquette : lignes de 40 px, en-tête de 36 px, six colonnes à largeur fixe (tiennent à 1280).
        // En-têtes de la maquette : 11 px, capitales espacées ; cellules de 13 px (rem calculés sur 16 px : la racine ne change pas).
        className="[&_table]:min-w-[58rem] [&_table]:table-fixed [&_thead_tr]:h-[2.25rem] [&_th]:text-[0.6875rem] [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-[0.05em] [&_td]:text-[0.8125rem]"
        data-testid="table-des-operateurs"
      />
      {ouvert?.geste === 'niveau' ? (
        <ChangerLeNiveau operateur={ouvert.operateur} onClose={() => setOuvert(null)} onChange={onChange} />
      ) : null}
      {ouvert?.geste === 'retirer' ? <RetirerUnOperateur operateur={ouvert.operateur} onClose={() => setOuvert(null)} onChange={onChange} /> : null}
    </>
  );
}

/**
 * Le menu « ⋯ » d'une ligne. Sur sa propre ligne : « Ma double authentification » et la phrase qui dit pourquoi ni
 * retrait ni changement de niveau — les deux gestes ne sont PAS rendus. Ailleurs : les gestes que le niveau porte.
 */
function MenuDeLaLigne({ operateur, onChoisir }: { readonly operateur: SuperAdminEntry; readonly onChoisir: (g: GesteDeLigne) => void }) {
  const t = useTranslations('superAdmin.operateurs.menu');
  const peut = useAutorisation();
  const nom = nomDe(operateur);
  const soi = operateur.is_self === true;
  const gestes: GesteDeLigne[] = soi
    ? []
    : [
        ...(peut(GESTE_SUPER_ADMIN) ? (['niveau'] as const) : []),
        ...(peut('platform.operators.manage') ? (['retirer'] as const) : []),
      ];
  if (!soi && gestes.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button type="button" size="icon-sm" variant="ghost" aria-label={t('aria', { nom })} data-testid={`menu-operateur-${operateur.id}`} />}
      >
        <MoreHorizontal className="size-4 text-muted-foreground" strokeWidth={2} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[18.75rem] py-1.5">
        {soi ? (
          <>
            <DropdownMenuLabel className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-muted-foreground">{t('titreSoi')}</DropdownMenuLabel>
            <DropdownMenuItem render={<Link href={HREF_DOUBLE_AUTHENTIFICATION} />} className="flex-col items-start gap-0.5">
              <span className="text-[0.8125rem] font-medium">{t('maDeuxF')}</span>
              <span className="text-detail leading-snug text-muted-foreground">{t('maDeuxFAide')}</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <div className="px-2 py-1.5" data-testid="ni-retrait-ni-changement">
              <p className="text-[0.8125rem] font-medium">{t('soiNi')}</p>
              <p className="mt-0.5 text-detail leading-snug text-muted-foreground">{t('soiNiAide')}</p>
            </div>
          </>
        ) : (
          gestes.map((g, i) => (
            <div key={g}>
              {g === 'retirer' && i > 0 ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem onClick={() => onChoisir(g)} className="flex-col items-start gap-0.5">
                <span className={cn('text-[0.8125rem] font-medium', g === 'retirer' && 'text-destructive')}>{g === 'niveau' ? t('changer') : t('retirer')}</span>
                <span className="text-detail leading-snug text-muted-foreground">{g === 'niveau' ? t('changerAide') : t('retirerAide')}</span>
              </DropdownMenuItem>
            </div>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * TCK-600 (ADR-0047) — retirer un opérateur : motif et phrase « RETIRER » exigés, effet dit en clair, preuve de double
 * facteur (TCK-1203). L'API refuse le dernier `super_admin` et le retrait de soi ; le refus se lit dans la modale.
 */
function RetirerUnOperateur({ operateur, onClose, onChange }: { readonly operateur: SuperAdminEntry; readonly onClose: () => void; readonly onChange: () => void }) {
  const t = useTranslations('superAdmin.operateurs.retirer');
  const toast = useToast();
  const garde = useGardeDoubleFacteur();
  const nom = nomDe(operateur);
  const retrait = useMutation({
    mutationFn: (motif: string) => avecGardeDoubleFacteur(() => revokePlatformOperator(operateur.id, motif), garde),
    onSuccess: () => {
      toast.add({ title: t('succes', { nom }), type: 'success' });
      onClose();
      onChange();
    },
  });
  return (
    <ConfirmActionDialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('titre', { nom })}
      description={t('texte')}
      confirmPhrase="RETIRER"
      confirmLabel={t('verbe')}
      destructive
      pending={retrait.isPending}
      reason={{ label: t('motif') }}
      recapitulatif={<SeulSuperAdmin operateur={operateur} />}
      error={retrait.error}
      onConfirm={(motif) => retrait.mutate(motif)}
    />
  );
}

/** TCK-3455 (P293.08) — ce départ laisse l'appelant seul super-admin : ses clôtures n'auront plus d'approbateur. */
function SeulSuperAdmin({ operateur }: { readonly operateur: SuperAdminEntry }) {
  const t = useTranslations('superAdmin.operateurs');
  if (!operateur.leaves_you_sole_super_admin) return null;
  return (
    <p className="rounded-lg bg-warning/10 p-3 text-sm" data-testid="seul-super-admin">
      {t('seulSuperAdmin', { count: operateur.leaves_you_sole_super_admin.payouts_to_approve })}
    </p>
  );
}

/** La pastille de la double authentification : « Active » (succès), « À configurer » (ocre, à point). */
function DeuxF({ aConfigurer }: { readonly aConfigurer: boolean }) {
  const t = useTranslations('superAdmin.operateurs.table');
  return (
    <span
      data-testid="deux-f"
      className={cn(
        'inline-flex h-[1.375rem] items-center gap-1.5 rounded-full px-2 text-detail font-medium whitespace-nowrap',
        aConfigurer ? 'bg-warning/12 text-warning' : 'bg-success/12 text-success',
      )}
    >
      {aConfigurer ? <span className="size-1.5 rounded-full bg-current" aria-hidden="true" /> : null}
      {aConfigurer ? t('deuxFAConfigurer') : t('deuxFActive')}
    </span>
  );
}

/* ─────────────────────────────── Pied, niveaux, téléphone ─────────────────────────────── */

function Pied({ operateurs }: { readonly operateurs: readonly SuperAdminEntry[] }) {
  const t = useTranslations('superAdmin.operateurs.pied');
  const sansDeuxF = operateurs.filter(deuxFAConfigurer).map(nomDe);
  const supers = operateurs.filter((o) => o.level === 'super_admin').length;
  return (
    <p className="text-detail text-muted-foreground" data-testid="pied-des-operateurs">
      {t('compte', { count: operateurs.length, supers })}
      {sansDeuxF.length > 0 ? ` ${t('sansDeuxF', { count: sansDeuxF.length, noms: sansDeuxF.join(', ') })}` : null}
    </p>
  );
}

function CeQueChaqueNiveau() {
  const t = useTranslations('superAdmin.operateurs.niveaux');
  const tNiveaux = useTranslations('superAdmin.operatorLevels');
  return (
    <section className="rounded-xl border border-border bg-card" data-testid="ce-que-chaque-niveau">
      <div className="flex h-[3rem] items-center border-b border-border px-4">
        <h2 className="text-[0.9375rem] font-semibold">{t('titre')}</h2>
      </div>
      <div className="grid grid-cols-3 divide-x divide-border">
        {[...NIVEAUX].reverse().map((n) => (
          <div key={n} className="px-4 py-3">
            <PastilleDeNiveau niveau={n} />
            <p className="mt-2 text-ui leading-snug text-encre-douce">{tNiveaux(`${n}.hint`)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Le téléphone se lit : invitations puis opérateurs, en lignes (nom, niveau, double authentification), sans geste. */
function VueTelephone({ donnees }: { readonly donnees: SuperAdminCooptationListing }) {
  const t = useTranslations('superAdmin.operateurs');
  const fmt = useFormatteurs();
  return (
    <div className="-mx-4 space-y-3" data-testid="operateurs-telephone">
      {donnees.pending_invitations.length > 0 ? (
        <div className="px-4">
          <p className="text-detail font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            {t('invitations.titre', { count: donnees.pending_invitations.length })}
          </p>
          <ul className="mt-1.5 space-y-2">
            {donnees.pending_invitations.map((inv) => (
              <li key={inv.id} className="rounded-xl border border-border bg-card px-3.5 py-2.5" data-testid={`invitation-${inv.id}`}>
                <p className="truncate text-[0.9375rem] font-medium">{inv.email}</p>
                <p className={cn('text-[0.8125rem] text-muted-foreground', inv.is_expired && 'text-destructive')}>
                  {inv.expires_at
                    ? inv.is_expired
                      ? t('invitations.expireeLe', { date: fmt.jourMois(inv.expires_at) })
                      : t('invitations.expireLe', { date: fmt.jourMois(inv.expires_at) })
                    : null}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="px-4 text-ui text-muted-foreground">{t('invitations.vide')}</p>
      )}
      <p className="px-4 pt-1 text-detail font-semibold uppercase tracking-[0.06em] text-muted-foreground">
        {t('telephone.compte', { count: donnees.super_admins.length })}
      </p>
      <ul className="border-t border-border bg-card" aria-label={t('table.caption')}>
        {donnees.super_admins.map((o) => (
          <li key={o.id} className="flex min-h-16 items-center gap-3 border-b border-border px-4 py-2" data-testid={`operateur-${o.id}`}>
            <Initiales nom={nomDe(o)} taille="telephone" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.9375rem] font-semibold">
                {nomDe(o)}
                {o.is_self ? <span className="font-normal text-muted-foreground"> {t('table.vous')}</span> : null}
              </span>
              <span className="mt-1 flex items-center gap-2">
                {o.level ? <PastilleDeNiveau niveau={o.level} /> : null}
                {deuxFAConfigurer(o) ? (
                  <span className="text-[0.8125rem] font-medium text-warning">{t('telephone.deuxFAConfigurer')}</span>
                ) : (
                  <span className="text-[0.8125rem] text-muted-foreground">{t('telephone.deuxFActive')}</span>
                )}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
