'use client';

import Link from 'next/link';
import { ChevronRight, Lock, Mail, Phone, SearchX, ShieldCheck, SlidersHorizontal, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';

import { EtatDeLecture, PageDeConsole } from '@/components/admin/super/briques';
import { AgencyCombobox } from '@/components/admin/super/AgencyCombobox';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { DebouncedSearchInput } from '@/components/console/DebouncedSearchInput';
import { Pagination } from '@/components/console/Pagination';
import { StatusBadge } from '@/components/console/StatusBadge';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { LigneDeListe } from '@/components/ui/ligne-de-liste';
import { PuceDeFiltre, RangeeDePuces } from '@/components/ui/puce-de-filtre';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { pageDeLUrl, useVueDansLUrl, valeurBornee } from '@/hooks/useVueDansLUrl';
import { appelBff } from '@/lib/bff';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { cn } from '@/lib/utils';

import {
  ETATS_DE_LA_LISTE,
  initialesDe,
  nomDeLaPersonne,
  type EtatDeLaListe,
  type PersonneDeLaListe,
  type ReponseDeLaListe,
} from './personne';
import { useQui } from './useQui';

/**
 * TCK-3087 (audit 09, chantier D ; décision 4a) — **la liste des personnes : la recherche d'abord**. Un grand champ
 * (nom, téléphone, e-mail ou référence de bail), des jetons d'état avec leur compte (verrouillées, bloquées, sans
 * double authentification, téléphone non vérifié), les filtres d'avant derrière « Filtres », et une table d'état de
 * 40 px : qui, dans quel état, avec quelle sécurité. **Aucun geste dans la liste** : consulter « en tant que »,
 * débloquer, réinitialiser vivent sur la fiche (4a).
 *
 * Arrivée sans recherche ni filtre : les personnes **récemment consultées** par l'opérateur (`filter[viewed_by_me]`),
 * et les comptes des jetons d'une seconde lecture (une ligne) — ceux de la première ne compteraient que les
 * consultées. Tout l'état est dans l'URL (TCK-363) : recherche, état, rôle, agence, statut, e-mail, double
 * authentification, page.
 */

const PAR_PAGE = 20;
const ALL = '__all__';

const ROLES = ['super_admin', 'agency_admin', 'agent', 'owner', 'tenant', 'service_provider'] as const;
const STATUTS = ['active', 'blocked', 'inactive'] as const;
const OUI_NON = ['1', '0'] as const;

/** Les paramètres d'URL de la liste : c'est ce que « Réinitialiser » vide. */
const PARAMETRES = ['search', 'etat', 'role', 'agency', 'status', 'email', 'twoFactor', 'page'] as const;

type Lecture = Pick<URLSearchParams, 'get' | 'toString'>;

interface VueDeLaListe {
  readonly search: string;
  readonly etat: EtatDeLaListe | null;
  readonly role: (typeof ROLES)[number] | null;
  readonly agency: string;
  readonly status: (typeof STATUTS)[number] | null;
  readonly email: (typeof OUI_NON)[number] | null;
  readonly twoFactor: (typeof OUI_NON)[number] | null;
  readonly page: number;
}

/**
 * Un jeton d'URL hors de son vocabulaire ne pose pas de filtre inexistant (TCK-360, TCK-363) : il retombe sur
 * « tous ». `agency` (un identifiant) et `search` (du texte libre) sont jugés par l'API.
 */
export function vueDeLUrl(p: Lecture): VueDeLaListe {
  return {
    search: (p.get('search') ?? '').trim(),
    etat: valeurBornee(p, 'etat', ETATS_DE_LA_LISTE),
    role: valeurBornee(p, 'role', ROLES),
    agency: p.get('agency') ?? '',
    status: valeurBornee(p, 'status', STATUTS),
    email: valeurBornee(p, 'email', OUI_NON),
    twoFactor: valeurBornee(p, 'twoFactor', OUI_NON),
    page: pageDeLUrl(p),
  };
}

const filtresPoses = (v: VueDeLaListe) => v.role !== null || v.agency !== '' || v.status !== null || v.email !== null || v.twoFactor !== null;

/** L'arrivée : ni recherche, ni état, ni filtre, première page. */
const estLArrivee = (v: VueDeLaListe) => v.search === '' && v.etat === null && !filtresPoses(v) && v.page === 1;

function lireLaListe(v: VueDeLaListe, options: { recentes?: boolean; une?: boolean } = {}): Promise<ReponseDeLaListe> {
  return appelBff<ReponseDeLaListe>('/api/super-admin-users', {
    params: {
      // P100.05 (TCK-1186) — `fields` inerte : `Admin\UserDetailController::index` est une liste écrite à la main.
      fields: { users: 'id,first_name,last_name,email,phone,status,email_verified_at,two_factor_enabled,last_login_at,created_at' },
      filter: {
        search: v.search,
        state: v.etat ?? '',
        role: v.role ?? '',
        agency_id: v.agency,
        status: v.status ?? '',
        email_verified: v.email ?? '',
        two_factor_enabled: v.twoFactor ?? '',
        viewed_by_me: options.recentes ? '1' : '',
      },
      sort: '-created_at',
      page: v.page,
      per_page: options.une ? 1 : PAR_PAGE,
    },
  });
}

type Ton = 'neutral' | 'success' | 'attention' | 'danger';

/** L'état d'une personne : bloquée, verrouillée jusqu'à…, inactive, active. */
export function EtatDeLaPersonne({ personne }: { readonly personne: Pick<PersonneDeLaListe, 'status' | 'locked_until'> }) {
  const t = useTranslations('superAdmin.personnes.etat');
  const fmt = useFormatteurs();
  let ton: Ton = 'success';
  let texte = t('active');
  let icone = null;
  if (personne.status === 'blocked') {
    ton = 'danger';
    texte = t('bloquee');
  } else if (personne.locked_until) {
    ton = 'attention';
    texte = t('verrouillee', { heure: fmt.heure(personne.locked_until) });
    icone = <Lock className="size-3 stroke-2" aria-hidden="true" />;
  } else if (personne.status === 'deleted') {
    ton = 'neutral';
    texte = t('effacee');
  } else if (personne.status && personne.status !== 'active') {
    ton = 'neutral';
    texte = t('inactive');
  }
  return <StatusBadge tone={ton} label={texte} icon={icone ?? undefined} data-testid="etat-de-la-personne" />;
}

/** Trois pictogrammes à infobulle : e-mail, téléphone, double authentification. */
function Securite({ p }: { readonly p: PersonneDeLaListe }) {
  const t = useTranslations('superAdmin.personnes.securite');
  const items = [
    { cle: 'email', I: Mail, ok: p.email_verified_at !== null, texte: p.email_verified_at ? t('emailOk') : t('emailKo') },
    { cle: 'tel', I: Phone, ok: Boolean(p.phone_verified_at), texte: p.phone_verified_at ? t('telOk') : t('telKo') },
    { cle: '2fa', I: ShieldCheck, ok: p.two_factor_enabled, texte: p.two_factor_enabled ? t('deuxFOk') : t('deuxFKo') },
  ];
  return (
    <span className="inline-flex items-center gap-2" data-testid="securite">
      {items.map(({ cle, I, ok, texte }) => (
        <Tooltip key={cle}>
          <TooltipTrigger
            render={<button type="button" aria-label={texte} />}
            className={cn(
              'inline-flex size-[1.375rem] items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring',
              ok ? 'bg-success/12 text-success' : 'bg-warning/15 text-warning',
            )}
          >
            <I className="size-3 stroke-2" aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent>{texte}</TooltipContent>
        </Tooltip>
      ))}
    </span>
  );
}

export function ListeDesUtilisateurs() {
  const t = useTranslations('superAdmin.personnes.liste');
  const tPage = useTranslations('superAdmin.pages.users');
  const fmt = useFormatteurs();
  const qui = useQui();
  const { params, remplacer } = useVueDansLUrl();
  const vue = vueDeLUrl(params);
  const arrivee = estLArrivee(vue);
  const [filtresOuverts, setFiltresOuverts] = useState(() => filtresPoses(vue));

  const lecture = useQuery({
    queryKey: ['super-admin', 'users', vue, arrivee],
    queryFn: () => lireLaListe(vue, { recentes: arrivee }),
    staleTime: 15_000,
  });
  // Les comptes des jetons à l'arrivée : ceux de la liste « récemment consultées » ne compteraient qu'elles.
  const comptesALArrivee = useQuery({
    queryKey: ['super-admin', 'users', 'comptes'],
    queryFn: () => lireLaListe(vueDeLUrl(new URLSearchParams()), { une: true }),
    enabled: arrivee,
    staleTime: 15_000,
  });
  const data = lecture.data;
  const comptes = arrivee ? comptesALArrivee.data?.meta?.counts : data?.meta?.counts;
  const total = data?.meta?.total ?? 0;

  const reinitialiser = () => remplacer(Object.fromEntries(PARAMETRES.map((cle) => [cle, null])));

  const phraseDuCompte = (): string | null => {
    if (!data) return null;
    if (arrivee) return t('compte.recentes', { count: total, total: fmt.nombre(data.meta?.total_users ?? total) });
    if (vue.etat === 'locked') return t('compte.verrouillees', { count: total });
    if (vue.search) return t('compte.pour', { count: total, recherche: vue.search });
    return t('compte.tous', { count: total });
  };

  const colonnes: DataTableColumn<PersonneDeLaListe>[] = [
    {
      id: 'personne',
      header: t('colonnes.personne'),
      className: 'w-[30%] truncate',
      cell: (p) => {
        const nom = nomDeLaPersonne(p);
        const contact = [p.phone, p.email].filter(Boolean).join(' · ');
        return (
          <Link href={`/super-admin/users/${p.id}`} className="rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring">
            <span className="font-semibold text-foreground">{nom}</span>
            {contact ? <span className="text-muted-foreground tabular-nums"> · {contact}</span> : null}
          </Link>
        );
      },
    },
    { id: 'qui', header: t('colonnes.qui'), className: 'w-[20%] truncate', cell: (p) => qui(p.who ?? [], 'liste') },
    { id: 'etat', header: t('colonnes.etat'), className: 'w-[19%]', cell: (p) => <EtatDeLaPersonne personne={p} /> },
    { id: 'securite', header: t('colonnes.securite'), className: 'w-[10%]', cell: (p) => <Securite p={p} /> },
    {
      id: 'connexion',
      header: t('colonnes.connexion'),
      className: 'w-[13%] truncate text-muted-foreground tabular-nums',
      cell: (p) => (p.last_login_at ? fmt.jourMois(p.last_login_at) : t('jamais')),
    },
    {
      id: 'ouvrir',
      header: t('colonnes.ouvrir'),
      headerSrOnly: true,
      align: 'end',
      className: 'w-[8%]',
      cell: (p) => (
        <Link
          href={`/super-admin/users/${p.id}`}
          className="inline-flex items-center gap-1 rounded-sm font-medium whitespace-nowrap text-encre-douce outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
        >
          {t('ouvrir')}
          <ChevronRight className="size-4 stroke-2 text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">{` — ${nomDeLaPersonne(p)}`}</span>
        </Link>
      ),
    },
  ];

  const roleOptions = [ALL, ...ROLES].map((v) => ({ value: v, label: tPage(v === ALL ? 'roles.all' : `roles.${v}`) }));
  const statutOptions = [ALL, ...STATUTS].map((v) => ({ value: v, label: t(v === ALL ? 'filtres.statutTous' : `filtres.statut.${v}`) }));
  const emailOptions = [ALL, ...OUI_NON].map((v) => ({ value: v, label: t(v === ALL ? 'filtres.emailTous' : v === '1' ? 'filtres.emailOui' : 'filtres.emailNon') }));
  const deuxFOptions = [ALL, ...OUI_NON].map((v) => ({ value: v, label: t(v === ALL ? 'filtres.deuxFTous' : v === '1' ? 'filtres.deuxFOui' : 'filtres.deuxFNon') }));
  const choix = (cle: string, valeur: unknown) => remplacer({ [cle]: !valeur || valeur === ALL ? null : String(valeur), page: null });

  const etatVide = vue.search ? (
    <EmptyState
      variant="nue"
      icon={<SearchX className="size-6" strokeWidth={1.6} aria-hidden="true" />}
      title={t('vide.titreRecherche', { recherche: vue.search })}
      description={t('vide.texteRecherche')}
    />
  ) : (
    <EmptyState
      variant="nue"
      icon={<Users className="size-5" strokeWidth={1.6} aria-hidden="true" />}
      title={arrivee ? t('vide.titreRecentes') : t('vide.titre')}
      description={arrivee ? t('vide.texteRecentes') : t('vide.texte')}
      action={
        arrivee ? undefined : (
          <Button type="button" variant="link" onClick={reinitialiser}>
            {t('reinitialiser')}
          </Button>
        )
      }
    />
  );

  return (
    <PageDeConsole title={tPage('title')} description={t('sousTitre')}>
      <TitreDeLOnglet titre={t('metaTitle')} />
      <div className="space-y-4" data-testid="liste-des-utilisateurs">
        <DebouncedSearchInput
          value={vue.search}
          onCommit={(next) => remplacer({ search: next || null, page: null })}
          placeholder={t('recherche')}
          aria-label={t('rechercheAria')}
          busy={lecture.isFetching}
          className="[&_input]:h-[2.75rem] [&_input]:rounded-xl [&_input]:text-[0.9375rem] max-md:[&_input]:h-12 max-md:[&_input]:text-base"
        />

        <div className="flex flex-wrap items-center gap-2">
          <RangeeDePuces aria-label={t('jetonsAria')} className="-mx-4 min-w-0 flex-1 items-center px-4 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:py-0">
            {ETATS_DE_LA_LISTE.map((etat) => (
              <PuceDeFiltre
                key={etat}
                taille="sm"
                active={vue.etat === etat}
                compte={comptes?.[etat]}
                onClick={() => remplacer({ etat: vue.etat === etat ? null : etat, page: null })}
                data-jeton={etat}
              >
                {t(`jetons.${etat}`)}
              </PuceDeFiltre>
            ))}
            <PuceDeFiltre
              taille="sm"
              active={filtresOuverts || filtresPoses(vue)}
              aria-expanded={filtresOuverts}
              onClick={() => setFiltresOuverts((o) => !o)}
              data-testid="bouton-filtres"
            >
              <SlidersHorizontal className="size-3.5 stroke-2" aria-hidden="true" />
              {t('filtres.bouton')}
            </PuceDeFiltre>
          </RangeeDePuces>
          <span className="text-detail text-muted-foreground max-md:hidden">{t('dansLAdresse')}</span>
        </div>

        {filtresOuverts ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6" data-testid="filtres-des-utilisateurs">
            <Select value={vue.role ?? ALL} onValueChange={(v) => choix('role', v)} items={roleOptions}>
              <SelectTrigger aria-label={tPage('roleAria')} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roleOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <AgencyCombobox value={vue.agency} onChange={(next) => remplacer({ agency: next || null, page: null })} label={tPage('agencyAria')} />
            <Select value={vue.status ?? ALL} onValueChange={(v) => choix('status', v)} items={statutOptions}>
              <SelectTrigger aria-label={tPage('statusAria')} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statutOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={vue.email ?? ALL} onValueChange={(v) => choix('email', v)} items={emailOptions}>
              <SelectTrigger aria-label={t('filtres.emailAria')} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {emailOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={vue.twoFactor ?? ALL} onValueChange={(v) => choix('twoFactor', v)} items={deuxFOptions}>
              <SelectTrigger aria-label={t('filtres.deuxFAria')} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {deuxFOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="button" variant="ghost" onClick={reinitialiser} disabled={!filtresPoses(vue) && vue.page === 1 && !vue.search && !vue.etat}>
              {t('reinitialiser')}
            </Button>
          </div>
        ) : null}

        <EtatDeLecture
          chargement={lecture.isPending}
          erreur={lecture.error}
          donnee={lecture.data}
          onRetry={() => void lecture.refetch()}
          quoi="liste"
          lignesDeSquelette={6}
          classeDeLigne="h-10"
          vide={data !== undefined && data.data.length === 0}
          etatVide={<div className="rounded-xl bg-card ring-1 ring-border" data-testid="aucune-personne">{etatVide}</div>}
        >
          {data ? (
            <div className="space-y-3">
              <p className="text-ui text-muted-foreground" data-testid="compte-des-personnes" role="status">
                {phraseDuCompte()}
              </p>
              <DataTable
                caption={t('caption')}
                columns={colonnes}
                rows={data.data}
                rowKey={(p) => p.id}
                rowProps={(p) => ({
                  'data-testid': `super-admin-user-${p.id}`,
                  className: cn('h-[2.5rem] [&>td]:align-middle [&>td]:whitespace-nowrap', p.status === 'blocked' && 'text-encre-douce'),
                })}
                density="compact"
                // Maquette : lignes de 40 px, en-tête de 36 px, six colonnes à largeur fixe (tiennent à 1280).
                className="hidden md:block [&_table]:table-fixed [&_thead_tr]:h-[2.25rem]"
                data-testid="table-des-utilisateurs"
              />
              <ul aria-label={t('caption')} className="overflow-hidden rounded-xl bg-card ring-1 ring-border md:hidden" data-testid="utilisateurs-telephone">
                {data.data.map((p) => {
                  const nom = nomDeLaPersonne(p);
                  return (
                    <li key={p.id}>
                      <LigneDeListe
                        href={`/super-admin/users/${p.id}`}
                        className="min-h-[4.5rem]"
                        debut={
                          <span aria-hidden="true" className="inline-flex size-10 flex-none items-center justify-center rounded-full bg-secondary text-[0.875rem] font-semibold text-encre-douce">
                            {initialesDe(nom)}
                          </span>
                        }
                        titre={<span className="block truncate font-semibold">{nom}</span>}
                        detail={
                          <>
                            <span className="block truncate">{[qui(p.who ?? [], 'liste'), p.phone].filter(Boolean).join(' · ')}</span>
                            <span className="mt-1 block">
                              <EtatDeLaPersonne personne={p} />
                            </span>
                          </>
                        }
                      />
                    </li>
                  );
                })}
              </ul>
              <p className="text-detail text-muted-foreground" data-testid="pied-des-utilisateurs">{t('pied')}</p>
              {data.meta?.last_page && data.meta.last_page > 1 ? (
                <Pagination page={data.meta.current_page ?? vue.page} lastPage={data.meta.last_page} onChange={(next) => remplacer({ page: next })} />
              ) : null}
            </div>
          ) : null}
        </EtatDeLecture>
      </div>
    </PageDeConsole>
  );
}

/**
 * Le `<title>` d'une page cliente : la page ne peut pas exporter `generateMetadata`, et le `<title>` des métadonnées
 * (« Takussan — Immobilier au Sénégal ») passe devant celui que React hisse dans `<head>` — relevé au navigateur le
 * 2026-12-03. L'effet l'impose ; le `<title>` reste pour le premier rendu.
 */
function TitreDeLOnglet({ titre }: { readonly titre: string }) {
  useEffect(() => {
    document.title = titre;
  }, [titre]);
  return <title>{titre}</title>;
}
