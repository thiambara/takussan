'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Rocket, Search } from 'lucide-react';

import { EtatDeLecture, Geste, RecapitulatifDuGeste } from '@/components/admin/super/briques';
import { cancelBoost, fetchAdminBoosts, type BoostDeLaConsole, type FiltreDeStatut } from '@/components/boost/admin/api';
import type { BoostKind, BoostStatus } from '@/components/boost/types';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Pagination } from '@/components/console/Pagination';
import { StatusBadge } from '@/components/console/StatusBadge';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { LigneDeListe, MontantDeLigne } from '@/components/ui/ligne-de-liste';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { pageDeLUrl, useVueDansLUrl, valeurBornee } from '@/hooks/useVueDansLUrl';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';
import { cn } from '@/lib/utils';

import { OffrirUneVedette } from './OffrirUneVedette';
import { CadreDeLaMiseEnAvant, Chiffre, CLASSES_DE_TABLE, useNomDeLOffre } from './pieces';

/** Le filtre de statut de la console ; `live` (actives et en pause) par défaut. `tous` : aucun filtre. */
const STATUTS = ['live', 'active', 'paused', 'ended', 'cancelled', 'refunded', 'tous'] as const;
type Statut = (typeof STATUTS)[number];
const OFFRES = ['toutes', 'featured', 'badge', 'bump'] as const;
type Offre = (typeof OFFRES)[number];
const VIVANTS: ReadonlySet<BoostStatus> = new Set(['active', 'paused']);
const JOUR = 86_400;
const TON: Record<BoostStatus, 'success' | 'neutral' | 'danger' | 'info'> = {
  active: 'success',
  paused: 'neutral',
  ended: 'neutral',
  cancelled: 'danger',
  refunded: 'info',
};

/** Les secondes qui restent : la fin pour une mise en avant active, le reste figé pour une en pause. */
export function secondesRestantes(b: BoostDeLaConsole, maintenant: number): number | null {
  if (b.status === 'active') return b.ends_at ? Math.max(0, Math.floor((new Date(b.ends_at).getTime() - maintenant) / 1000)) : null;
  if (b.status === 'paused') return b.remaining_seconds ?? null;
  return null;
}

/**
 * TCK-3048 (audit 10, chantier F) — « Annonces » : les mises en avant d'annonces du parc. Chiffres en tête (Actives ·
 * En pause · Crédits dépensés ce mois, lus sur `meta`), « Offrir une Vedette… » en geste de tête, recherche d'un bien
 * ou d'une agence (côté serveur), filtres Statut et Offre ; la table dit quand (reste en jours) et combien (crédits ou
 * « offerte »), « En pause » avec sa seule cause (`BoostLifecycle::pause` : le bien n'est plus publié). 25 par page.
 * Au téléphone, une liste en lecture, aucun geste.
 */
export function Annonces() {
  const t = useTranslations('superAdmin.miseEnAvant.annonces');
  const fmt = useFormatteurs();
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);
  const { params, remplacer } = useVueDansLUrl();
  const statut: Statut = valeurBornee(params, 'statut', STATUTS) ?? 'live';
  const offre: Offre = valeurBornee(params, 'offre', OFFRES) ?? 'toutes';
  const recherche = params.get('recherche') ?? '';
  const page = pageDeLUrl(params);
  const [saisie, setSaisie] = useState(recherche);
  const [offrirOuvert, setOffrirOuvert] = useState(false);
  const [aAnnuler, setAAnnuler] = useState<BoostDeLaConsole | null>(null);
  const [maintenant] = useState(() => Date.now());

  useEffect(() => {
    if (saisie.trim() === recherche) return undefined;
    const minuteur = window.setTimeout(() => remplacer({ recherche: saisie.trim() || null, page: null }), 300);
    return () => window.clearTimeout(minuteur);
  }, [saisie, recherche, remplacer]);

  const filtre: FiltreDeStatut = statut === 'tous' ? '' : statut;
  const liste = useQuery({
    queryKey: ['super-admin', 'boosts', { statut, offre, recherche, page }],
    queryFn: () => fetchAdminBoosts({ status: filtre, kind: offre === 'toutes' ? '' : (offre as BoostKind), search: recherche, page }),
  });
  const meta = liste.data?.meta;
  const lignes = liste.data?.data ?? [];

  const offrir = (
    <Button type="button" onClick={() => setOffrirOuvert(true)} data-testid="mise-en-avant-offrir">
      {t('offrir')}
    </Button>
  );
  const chiffre = (n: number | undefined) => (n === undefined ? VALEUR_ABSENTE : fmt.nombre(n));
  const basculer = (s: 'active' | 'paused') => remplacer({ statut: statut === s ? null : s, page: null });

  return (
    <CadreDeLaMiseEnAvant action={offrir}>
      <div className="space-y-4" data-testid="mise-en-avant-annonces">
        <div role="group" aria-label={t('chiffres.aria')} className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-3">
          <Chiffre
            libelle={t('chiffres.actives')}
            valeur={chiffre(meta?.counts?.active)}
            detail={telephone ? null : t('chiffres.activesDetail')}
            actif={statut === 'active' || statut === 'live'}
            onClick={() => basculer('active')}
            testid="mise-en-avant-chiffre-actives"
          />
          <Chiffre
            libelle={t('chiffres.enPause')}
            valeur={chiffre(meta?.counts?.paused)}
            detail={telephone ? null : t('chiffres.enPauseDetail')}
            actif={statut === 'paused'}
            onClick={() => basculer('paused')}
            testid="mise-en-avant-chiffre-en-pause"
          />
          {telephone ? null : (
            <Chiffre
              libelle={t('chiffres.credits')}
              valeur={chiffre(meta?.credits_spent_this_month)}
              detail={
                <Link href="/super-admin/boosts/catalogue" className="rounded-sm text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring">
                  {t('chiffres.creditsDetail')}
                </Link>
              }
              testid="mise-en-avant-chiffre-credits"
            />
          )}
        </div>

        {telephone ? null : (
          <div className="flex flex-wrap items-center gap-2" data-testid="mise-en-avant-barre">
            <label className="relative w-[18.75rem]">
              <span className="sr-only">{t('recherche')}</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input profil="recherche" className="pl-9" placeholder={t('recherche')} aria-label={t('recherche')} value={saisie} onChange={(e) => setSaisie(e.target.value)} data-testid="mise-en-avant-recherche" />
            </label>
            <Select
              value={statut}
              onValueChange={(v) => remplacer({ statut: !v || v === 'live' ? null : String(v), page: null })}
              items={STATUTS.map((s) => ({ value: s, label: t(`statut.${s}`) }))}
            >
              <SelectTrigger aria-label={t('statut.libelle')} className="max-md:data-[size=default]:h-8" data-testid="mise-en-avant-statut">
                <span className="font-normal text-muted-foreground">{t('statut.libelle')} :</span>
                <SelectValue className="font-medium" />
              </SelectTrigger>
              <SelectContent>
                {STATUTS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {t(`statut.${s}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={offre}
              onValueChange={(v) => remplacer({ offre: !v || v === 'toutes' ? null : String(v), page: null })}
              items={OFFRES.map((o) => ({ value: o, label: t(`offre.${o}`) }))}
            >
              <SelectTrigger aria-label={t('offre.libelle')} className="max-md:data-[size=default]:h-8" data-testid="mise-en-avant-offre">
                <span className="font-normal text-muted-foreground">{t('offre.libelle')} :</span>
                <SelectValue className="font-medium" />
              </SelectTrigger>
              <SelectContent>
                {OFFRES.map((o) => (
                  <SelectItem key={o} value={o}>
                    {t(`offre.${o}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {meta ? (
              <span className="ml-auto text-[0.8125rem] tabular-nums text-muted-foreground">
                {t('compte', { count: meta.total, page: meta.current_page, pages: meta.last_page })}
              </span>
            ) : null}
          </div>
        )}

        <EtatDeLecture
          chargement={liste.isPending}
          erreur={liste.error}
          donnee={liste.data}
          onRetry={() => void liste.refetch()}
          quoi="liste"
          lignesDeSquelette={6}
          classeDeLigne="h-10"
          vide={liste.data !== undefined && lignes.length === 0}
          etatVide={
            <div className="rounded-xl bg-card ring-1 ring-border" data-testid="mise-en-avant-vide">
              <EmptyState
                variant="nue"
                icon={<Rocket className="size-6" aria-hidden="true" />}
                title={recherche ? t('vide.recherche', { recherche }) : statut === 'live' ? t('vide.titre') : t('vide.filtre')}
                description={!recherche && statut === 'live' ? t('vide.texte') : undefined}
                action={telephone || recherche || statut !== 'live' ? undefined : <Geste geste={GESTE_SUPER_ADMIN}>{offrir}</Geste>}
              />
            </div>
          }
        >
          {liste.data ? (
            <>
              {telephone ? (
                <ListeTelephone lignes={lignes} maintenant={maintenant} />
              ) : (
                <TableDesAnnonces lignes={lignes} maintenant={maintenant} annuler={setAAnnuler} />
              )}
              <p className="text-detail text-muted-foreground">{telephone ? t('noteTelephone') : t('note')}</p>
              <Pagination page={liste.data.meta.current_page} lastPage={liste.data.meta.last_page} onChange={(p) => remplacer({ page: p })} />
            </>
          ) : null}
        </EtatDeLecture>
      </div>

      {telephone ? null : (
        <Geste geste={GESTE_SUPER_ADMIN}>
          <OffrirUneVedette ouvert={offrirOuvert} surChangementOuvert={setOffrirOuvert} />
          <AnnulerLaMiseEnAvant boost={aAnnuler} surFermer={() => setAAnnuler(null)} />
        </Geste>
      )}
    </CadreDeLaMiseEnAvant>
  );
}

function useLibelles(maintenant: number) {
  const t = useTranslations('superAdmin.miseEnAvant.annonces');
  const nomDeLOffre = useNomDeLOffre();
  return {
    bien: (b: BoostDeLaConsole) => b.property?.title?.trim() || t('bienSansTitre'),
    agence: (b: BoostDeLaConsole) => b.agency?.name?.trim() || t('agenceSansNom'),
    offre: (b: BoostDeLaConsole) => (b.kind === 'bump' ? nomDeLOffre(b.kind, b.variant) : t('offreDuree', { offre: nomDeLOffre(b.kind, b.variant), jours: b.duration_days })),
    reste: (b: BoostDeLaConsole) => {
      const s = secondesRestantes(b, maintenant);
      if (s === null) return VALEUR_ABSENTE;
      const jours = Math.floor(s / JOUR);
      return jours > 0 ? t('reste', { jours }) : t('resteMoinsDUnJour');
    },
    joursRestants: (b: BoostDeLaConsole) => {
      const s = secondesRestantes(b, maintenant);
      return s === null ? null : Math.floor(s / JOUR);
    },
    paye: (b: BoostDeLaConsole) => (b.offered ? t('offerte') : t('credits', { count: b.price_credits })),
  };
}

function TableDesAnnonces({
  lignes,
  maintenant,
  annuler,
}: {
  readonly lignes: readonly BoostDeLaConsole[];
  readonly maintenant: number;
  readonly annuler: (b: BoostDeLaConsole) => void;
}) {
  const t = useTranslations('superAdmin.miseEnAvant.annonces');
  const l = useLibelles(maintenant);
  const colonnes: DataTableColumn<BoostDeLaConsole>[] = [
    {
      id: 'bien',
      header: t('colonnes.bien'),
      className: 'truncate font-semibold text-foreground',
      // Le bien ouvre sa fiche dans le catalogue de la console (`?bien=<id>`, TCK-3053).
      cell: (b) => (
        <Link href={`/super-admin/properties?bien=${b.property_id}`} className="underline decoration-border underline-offset-4 hover:decoration-foreground">
          {l.bien(b)}
        </Link>
      ),
    },
    { id: 'agence', header: t('colonnes.agence'), className: 'w-[10rem] truncate', cell: l.agence },
    { id: 'offre', header: t('colonnes.offre'), className: 'w-[11.875rem] truncate', cell: l.offre },
    {
      id: 'statut',
      header: t('colonnes.statut'),
      className: 'w-[11.25rem]',
      cell: (b) =>
        b.status === 'paused' ? (
          <span className="flex min-w-0 items-center gap-1.5" data-testid={`mise-en-avant-pause-${b.id}`}>
            <StatusBadge label={t('statuts.paused')} tone="neutral" />
            <span className="truncate text-detail text-muted-foreground">{t('causePause')}</span>
          </span>
        ) : (
          <StatusBadge label={t(`statuts.${b.status}`)} tone={TON[b.status]} />
        ),
    },
    {
      id: 'reste',
      header: t('colonnes.reste'),
      align: 'end',
      className: 'w-[4rem]',
      cell: (b) => {
        // Le dernier jour se lit d'un coup d'œil : c'est le reste qui décide, pas le statut (une pause ne court pas).
        const jours = l.joursRestants(b);
        const dernierJour = b.ends_at !== null && jours !== null && jours <= 1;
        return <span className={cn('tabular-nums', dernierJour && 'font-semibold text-warning')}>{l.reste(b)}</span>;
      },
    },
    {
      id: 'paye',
      header: t('colonnes.paye'),
      align: 'end',
      className: 'w-[6.25rem]',
      cell: (b) => <span className={cn('tabular-nums', b.offered && 'text-muted-foreground')}>{l.paye(b)}</span>,
    },
    {
      id: 'actions',
      header: t('colonnes.actions'),
      headerSrOnly: true,
      align: 'end',
      className: 'w-[6rem]',
      cell: (b) =>
        VIVANTS.has(b.status) ? (
          <Geste geste={GESTE_SUPER_ADMIN}>
            <Button size="sm" variant="ghost" className="h-[1.75rem] text-detail text-encre-douce" onClick={() => annuler(b)} data-testid={`mise-en-avant-annuler-${b.id}`}>
              {t('annuler')}
            </Button>
          </Geste>
        ) : null,
    },
  ];
  return (
    <DataTable
      caption={t('caption')}
      columns={colonnes}
      rows={lignes}
      rowKey={(b) => b.id}
      rowProps={(b) => ({ 'data-testid': `mise-en-avant-ligne-${b.id}`, className: 'h-[2.5rem] [&>td]:align-middle [&>td]:whitespace-nowrap' })}
      density="compact"
      colonneLibre={9}
      className={CLASSES_DE_TABLE}
      data-testid="mise-en-avant-table"
    />
  );
}

function ListeTelephone({ lignes, maintenant }: { readonly lignes: readonly BoostDeLaConsole[]; readonly maintenant: number }) {
  const t = useTranslations('superAdmin.miseEnAvant.annonces');
  const l = useLibelles(maintenant);
  return (
    <ul className="-mx-4 border-y border-border bg-card" aria-label={t('caption')} data-testid="mise-en-avant-telephone">
      {lignes.map((b) => (
        <li key={b.id}>
          <LigneDeListe
            className="min-h-16"
            // Clôture 2026-12-04 — maquette : la ligne ouvre le bien (comme le nom du bien au bureau), chevron, montant en tête.
            href={`/super-admin/properties?bien=${b.property_id}`}
            chevron
            titre={l.bien(b)}
            detail={`${l.agence(b)} · ${l.offre(b)} · ${b.status === 'paused' ? t('enPauseCourt') : b.status === 'active' ? t('resteCourt', { reste: l.reste(b) }) : t(`statuts.${b.status}`).toLocaleLowerCase('fr')}`}
            fin={<MontantDeLigne>{l.paye(b)}</MontantDeLigne>}
          />
        </li>
      ))}
    </ul>
  );
}

/**
 * Annuler une mise en avant : le remboursement des jours pleins CHIFFRÉ (lu sur l'API, `refundable_*`, par tranche),
 * motif de 5 caractères au moins, puis le second facteur.
 */
function AnnulerLaMiseEnAvant({ boost, surFermer }: { readonly boost: BoostDeLaConsole | null; readonly surFermer: () => void }) {
  const t = useTranslations('superAdmin.miseEnAvant.annuler');
  const tA = useTranslations('superAdmin.miseEnAvant.annonces');
  const queryClient = useQueryClient();
  const [maintenant] = useState(() => Date.now());
  const l = useLibelles(maintenant);
  const [rembourser, setRembourser] = useState(false);
  const [motif, setMotif] = useState('');

  const fermer = () => {
    setRembourser(false);
    setMotif('');
    surFermer();
  };
  if (boost === null) return null;
  const jours = boost.refundable_days ?? 0;
  const credits = boost.refundable_credits ?? 0;
  const sousTitre = [
    l.agence(boost),
    l.offre(boost),
    boost.offered ? tA('offerte') : t('payee', { count: boost.price_credits }),
    boost.status === 'paused' ? tA('enPauseCourt') : tA('resteCourt', { reste: l.reste(boost) }),
  ].join(' · ');

  return (
    <RecapitulatifDuGeste
      ouvert
      surChangementOuvert={(o) => (o ? null : fermer())}
      titre={t('titre', { kind: boost.kind, bien: l.bien(boost) })}
      sousTitre={sousTitre}
      effet={<p>{t('effet', { kind: boost.kind })}</p>}
      ton="destructive"
      libelleConfirmer={t('confirmer')}
      libelleRenoncer={t('renoncer', { kind: boost.kind })}
      confirmerInactif={motif.trim().length < 5}
      repliDErreur={t('echec')}
      surConfirmer={() => cancelBoost(boost.id, { refund: rembourser, reason: motif.trim() })}
      surSucces={async () => {
        fermer();
        await queryClient.invalidateQueries({ queryKey: ['super-admin', 'boosts'] });
      }}
      apres={
        <div className="space-y-3">
          <div className="rounded-lg bg-muted/60 px-3 py-2.5 text-[0.8125rem]">
            <label className="flex items-start gap-2.5 font-semibold">
              <Checkbox checked={rembourser} onCheckedChange={(v) => setRembourser(v === true)} className="mt-0.5" data-testid="annuler-rembourser" />
              {t('rembourser')}
            </label>
            <p className="ps-6.5 text-muted-foreground" data-testid="annuler-remboursement">
              {credits > 0 ? t('rendus', { jours, duree: boost.duration_days, count: credits, agence: l.agence(boost) }) : t('rienARendre', { jours })}
            </p>
          </div>
          <label className="block space-y-1.5">
            <span className="text-[0.8125rem] font-medium">{t('motif')}</span>
            <Textarea profil="texte-long" rows={2} placeholder={t('motifExemple')} value={motif} onChange={(e) => setMotif(e.target.value)} data-testid="annuler-motif" />
            <span className="block text-detail text-muted-foreground">{t('motifAide')}</span>
          </label>
        </div>
      }
    />
  );
}
