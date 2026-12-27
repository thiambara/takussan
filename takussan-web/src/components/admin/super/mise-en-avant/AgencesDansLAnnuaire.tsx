'use client';

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Building2 } from 'lucide-react';

import { EtatDeLecture, Geste, RecapitulatifDuGeste } from '@/components/admin/super/briques';
import {
  createAgencySpotlight,
  deleteAgencySpotlight,
  fetchAgencySpotlights,
  searchActiveAgencies,
  type AgencyChoice,
  type AgencySpotlight,
  type AgencySpotlightWhen,
} from '@/components/boost/admin/api';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Pagination } from '@/components/console/Pagination';
import { StatusBadge } from '@/components/console/StatusBadge';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Combobox, type OptionDeListe } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { LigneDeListe } from '@/components/ui/ligne-de-liste';
import { PuceDeFiltre } from '@/components/ui/puce-de-filtre';
import { Textarea } from '@/components/ui/textarea';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { pageDeLUrl, useVueDansLUrl, valeurBornee } from '@/hooks/useVueDansLUrl';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { useVillesDuReferentiel } from '@/lib/queries/referentiel-public';
import { fetchPortefeuilleDeCredits } from '@/lib/queries/super-admin-credits';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';
import { cn } from '@/lib/utils';

import { CadreDeLaMiseEnAvant, CLASSES_DE_TABLE } from './pieces';

const PERIODES = ['current', 'upcoming', 'past', 'toutes'] as const;
type Periode = (typeof PERIODES)[number];
/** La valeur de l'option « tout l'annuaire » : une place sans ville. */
const SANS_VILLE = 'sans-ville';
type Etat = 'current' | 'upcoming' | 'past' | 'cancelled';
const TON: Record<Etat, 'success' | 'primary' | 'neutral'> = { current: 'success', upcoming: 'primary', past: 'neutral', cancelled: 'neutral' };

/** `YYYY-MM-DD` → minuit de ce jour, à l'heure de Dakar (UTC, sans heure d'été). */
function minuit(jour: string): string {
  return `${jour}T00:00:00Z`;
}

/** Le lendemain d'un `YYYY-MM-DD` : la fin d'une période saisie « du … au … » inclus est exclue côté API. */
function lendemain(jour: string): string {
  const date = new Date(`${jour}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** La veille d'un instant ISO : le dernier jour couvert d'une fin exclue. */
function dernierJour(instant: string): string {
  const date = new Date(instant);
  date.setUTCMilliseconds(date.getUTCMilliseconds() - 1);
  return date.toISOString();
}

function etatDe(place: AgencySpotlight, maintenant: number): Etat {
  // TCK-2525 — une place libérée (suspension, retrait d'une place achetée) n'est plus en vitrine.
  if (place.cancelled_at) return 'cancelled';
  if (new Date(place.starts_at).getTime() > maintenant) return 'upcoming';
  if (new Date(place.ends_at).getTime() <= maintenant) return 'past';
  return 'current';
}

/**
 * TCK-3048 (audit 10, chantier F) — « Agences dans l'annuaire » : la place « Mise en avant » de l'annuaire (ADR-0092,
 * TCK-2520, TCK-2525). Filtres En cours · À venir · Terminées · Toutes ; la table dit la période (incluse), l'état,
 * l'origine (« Achetée — 40 crédits », « Offerte par … ») et le motif, la libération (« Libérée le …, 12 crédits
 * rendus »). « Offrir une place… » en dialogue (agence cherchée, ville ou « Tout l'annuaire », du / au inclus, motif,
 * récapitulatif) ; une par ville et par instant : le chevauchement revient en 422, message traduit de l'API. Retirer
 * une place achetée dit ce qu'elle rend (prorata de l'API).
 */
export function AgencesDansLAnnuaire() {
  const t = useTranslations('superAdmin.miseEnAvant.annuaire');
  const fmt = useFormatteurs();
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);
  const { params, remplacer } = useVueDansLUrl();
  const periode: Periode = valeurBornee(params, 'periode', PERIODES) ?? 'toutes';
  const page = pageDeLUrl(params);
  const [maintenant] = useState(() => Date.now());
  const [offrirOuvert, setOffrirOuvert] = useState(false);
  const [aRetirer, setARetirer] = useState<AgencySpotlight | null>(null);
  const quand: AgencySpotlightWhen = periode === 'toutes' ? '' : periode;

  const places = useQuery({ queryKey: ['super-admin', 'agency-spotlights', quand, page], queryFn: () => fetchAgencySpotlights({ when: quand, page }) });
  const lignes = places.data?.data ?? [];

  const periodeDe = (p: AgencySpotlight) => t('periodeDe', { du: fmt.jourMois(p.starts_at), au: fmt.jourMois(dernierJour(p.ends_at)) });
  const ville = (p: AgencySpotlight) => p.city?.name ?? t('toutLAnnuaire');
  const nom = (p: AgencySpotlight) => p.agency?.name?.trim() || t('agenceSansNom');
  const origine = (p: AgencySpotlight) =>
    p.origin === 'purchased'
      ? p.purchased_by
        ? t('origine.acheteePar', { count: p.price_credits ?? 0, nom: p.purchased_by.name })
        : t('origine.achetee', { count: p.price_credits ?? 0 })
      : p.granted_by
        ? t('origine.offertePar', { nom: p.granted_by.name })
        : t('origine.offerte');

  const colonnes: DataTableColumn<AgencySpotlight>[] = [
    { id: 'agence', header: t('colonnes.agence'), className: 'w-[10rem] truncate font-semibold text-foreground', cell: nom },
    { id: 'ville', header: t('colonnes.ville'), className: 'w-[7.5rem] truncate', cell: ville },
    { id: 'periode', header: t('colonnes.periode'), className: 'w-[11rem] truncate tabular-nums', cell: periodeDe },
    {
      id: 'etat',
      header: t('colonnes.etat'),
      className: 'w-[6.25rem]',
      cell: (p) => {
        const e = etatDe(p, maintenant);
        return <StatusBadge label={t(`etat.${e}`)} tone={TON[e]} />;
      },
    },
    {
      id: 'origine',
      header: t('colonnes.origine'),
      className: 'py-2',
      cell: (p) => (
        <span className="block min-w-0 leading-tight">
          <span className="block truncate">{origine(p)}</span>
          <span className="mt-0.5 block truncate text-detail text-muted-foreground">
            {p.cancelled_at
              ? p.origin === 'purchased'
                ? t('liberee', { date: fmt.jourMois(p.cancelled_at), count: p.refunded_credits ?? 0 })
                : t('libereeSansCredit', { date: fmt.jourMois(p.cancelled_at) })
              : (p.note ?? '')}
          </span>
        </span>
      ),
    },
    {
      id: 'actions',
      header: t('colonnes.actions'),
      headerSrOnly: true,
      align: 'end',
      className: 'w-[5.5rem]',
      cell: (p) => {
        const e = etatDe(p, maintenant);
        return e === 'past' || e === 'cancelled' ? null : (
          <Geste geste={GESTE_SUPER_ADMIN}>
            <Button size="sm" variant="ghost" className="text-encre-douce" onClick={() => setARetirer(p)} data-testid={`annuaire-retirer-${p.id}`}>
              {t('retirer')}
            </Button>
          </Geste>
        );
      },
    },
  ];

  const offrir = (
    <Button type="button" onClick={() => setOffrirOuvert(true)} data-testid="annuaire-offrir">
      {t('offrir')}
    </Button>
  );

  return (
    <CadreDeLaMiseEnAvant action={offrir}>
      <div className="space-y-4" data-testid="mise-en-avant-annuaire">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={t('filtre')} className="flex flex-wrap gap-2">
            {PERIODES.map((p) => (
              <PuceDeFiltre key={p} taille="sm" active={p === periode} onClick={() => remplacer({ periode: p === 'toutes' ? null : p, page: null })} data-testid={`annuaire-filtre-${p}`}>
                {t(`filtres.${p}`)}
              </PuceDeFiltre>
            ))}
          </div>
          {telephone ? null : <span className="ml-auto max-w-[28.75rem] text-right text-detail text-muted-foreground">{t('intro')}</span>}
        </div>

        <EtatDeLecture
          chargement={places.isPending}
          erreur={places.error}
          donnee={places.data}
          onRetry={() => void places.refetch()}
          quoi="liste"
          lignesDeSquelette={4}
          classeDeLigne="h-12"
          vide={places.data !== undefined && lignes.length === 0}
          etatVide={
            <div className="rounded-xl bg-card ring-1 ring-border" data-testid="annuaire-vide">
              <EmptyState variant="nue" icon={<Building2 className="size-6" aria-hidden="true" />} title={periode === 'toutes' ? t('vide.toutes') : t(`vide.${periode}`)} />
            </div>
          }
        >
          {places.data ? (
            <>
              {telephone ? (
                <ul className="-mx-4 border-y border-border bg-card" aria-label={t('caption')}>
                  {lignes.map((p) => (
                    <li key={p.id}>
                      <LigneDeListe className="min-h-16" titre={nom(p)} detail={`${ville(p)} · ${periodeDe(p)} · ${t(`etat.${etatDe(p, maintenant)}`).toLocaleLowerCase('fr')}`} />
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="overflow-x-auto">
                  <DataTable
                    caption={t('caption')}
                    columns={colonnes}
                    rows={lignes}
                    rowKey={(p) => p.id}
                    rowProps={(p) => ({ 'data-testid': `annuaire-place-${p.id}`, className: 'h-[3.25rem] [&>td]:align-middle [&>td]:whitespace-nowrap' })}
                    density="compact"
                    colonneLibre={11}
                    className={CLASSES_DE_TABLE}
                    data-testid="annuaire-table"
                  />
                </div>
              )}
              <Pagination page={places.data.meta.current_page} lastPage={places.data.meta.last_page} onChange={(p) => remplacer({ page: p })} />
            </>
          ) : null}
        </EtatDeLecture>
        {telephone ? <p className="text-[0.8125rem] text-muted-foreground">{t('noteTelephone')}</p> : null}
      </div>

      {telephone ? null : (
        <Geste geste={GESTE_SUPER_ADMIN}>
          <OffrirUnePlace ouvert={offrirOuvert} surChangementOuvert={setOffrirOuvert} />
          {aRetirer ? <RetirerLaPlace place={aRetirer} periode={periodeDe(aRetirer)} ville={ville(aRetirer)} nom={nom(aRetirer)} origine={origine(aRetirer)} surFermer={() => setARetirer(null)} /> : null}
        </Geste>
      )}
    </CadreDeLaMiseEnAvant>
  );
}

function OffrirUnePlace({ ouvert, surChangementOuvert }: { readonly ouvert: boolean; readonly surChangementOuvert: (o: boolean) => void }) {
  const t = useTranslations('superAdmin.miseEnAvant.annuaire.offrirPlace');
  const fmt = useFormatteurs();
  const queryClient = useQueryClient();
  const [saisie, setSaisie] = useState('');
  const [recherche, setRecherche] = useState('');
  const [agence, setAgence] = useState<AgencyChoice | null>(null);
  const [ville, setVille] = useState<string | null>(null);
  const [du, setDu] = useState('');
  const [au, setAu] = useState('');
  const [motif, setMotif] = useState('');

  useEffect(() => {
    if (saisie.trim() === recherche) return undefined;
    const minuteur = window.setTimeout(() => setRecherche(saisie.trim()), 300);
    return () => window.clearTimeout(minuteur);
  }, [saisie, recherche]);

  const agences = useQuery({
    queryKey: ['super-admin', 'agency-spotlights', 'agences', recherche],
    queryFn: () => searchActiveAgencies(recherche),
    enabled: ouvert && agence === null && recherche !== '',
  });
  const portefeuille = useQuery({
    queryKey: ['super-admin', 'credit-wallets', agence?.id],
    queryFn: () => fetchPortefeuilleDeCredits(agence?.id ?? 0),
    enabled: ouvert && agence !== null,
  });
  const villes = useVillesDuReferentiel();
  const optionsVille: OptionDeListe[] = [
    { value: SANS_VILLE, label: t('toutLAnnuaire') },
    ...(villes.data?.data ?? []).map((v) => ({ value: String(v.id), label: v.name })),
  ];
  const nomDeLaVille = ville === null ? null : (optionsVille.find((o) => o.value === ville)?.label ?? null);

  const reinitialiser = () => {
    setSaisie('');
    setRecherche('');
    setAgence(null);
    setVille(null);
    setDu('');
    setAu('');
    setMotif('');
  };
  const pret = agence !== null && ville !== null && du !== '' && au !== '' && au >= du && motif.trim().length >= 5;

  const choix = (
    <div className="space-y-4" data-testid="offrir-place">
      <div className="space-y-1.5">
        <label htmlFor="place-agence" className="block text-[0.8125rem] font-medium">
          {t('agence')}
        </label>
        {agence ? (
          <div className="flex items-center gap-3 rounded-lg border border-primary bg-primary/[0.05] p-3" data-testid="offrir-place-agence">
            <span className="inline-flex size-10 flex-none items-center justify-center rounded-md bg-secondary text-primary-deep">
              <Building2 className="size-5" strokeWidth={1.6} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.875rem] font-semibold">{agence.name}</span>
              {portefeuille.data ? <span className="block text-detail text-muted-foreground">{t('solde', { count: portefeuille.data.data.balance, credits: fmt.nombre(portefeuille.data.data.balance) })}</span> : null}
            </span>
            <button type="button" onClick={() => setAgence(null)} className="rounded-sm text-detail font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring">
              {t('changer')}
            </button>
          </div>
        ) : (
          <>
            <Input id="place-agence" profil="recherche" placeholder={t('agenceExemple')} value={saisie} onChange={(e) => setSaisie(e.target.value)} data-testid="offrir-place-recherche" />
            {agences.isSuccess && agences.data.data.length === 0 ? <p className="text-detail text-muted-foreground">{t('aucuneAgence')}</p> : null}
            {(agences.data?.data ?? []).length > 0 ? (
              <ul className="flex flex-wrap gap-2" aria-label={t('resultats')}>
                {(agences.data?.data ?? []).map((a) => (
                  <li key={a.id}>
                    <Button type="button" size="sm" variant="outline" onClick={() => setAgence({ id: a.id, name: a.name })}>
                      {a.name}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-1.5">
          <label htmlFor="place-ville" className="block text-[0.8125rem] font-medium">
            {t('ville')}
          </label>
          <Combobox id="place-ville" options={optionsVille} value={ville} onChange={(o) => setVille(o?.value ?? null)} chargement={villes.isLoading} aucunResultat={t('aucuneVille')} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="place-du" className="block text-[0.8125rem] font-medium">
            {t('du')}
          </label>
          <DatePicker id="place-du" value={du} onValueChange={setDu} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="place-au" className="block text-[0.8125rem] font-medium">
            {t('au')}
          </label>
          <DatePicker id="place-au" value={au} onValueChange={setAu} min={du || undefined} />
        </div>
      </div>
      <label className="block space-y-1.5">
        <span className="text-[0.8125rem] font-medium">{t('motif')}</span>
        <Textarea profil="texte-long" rows={2} placeholder={t('motifExemple')} value={motif} onChange={(e) => setMotif(e.target.value)} data-testid="offrir-place-motif" />
      </label>
    </div>
  );

  const effet =
    agence && nomDeLaVille && du && au && au >= du ? (
      <p>
        {t('effet', {
          agence: agence.name,
          ville: ville === SANS_VILLE ? t('toutLAnnuaireMinuscule') : t('annuaireDe', { ville: nomDeLaVille }),
          du: fmt.jourMois(minuit(du)),
          au: fmt.jourMois(minuit(au)),
        })}
      </p>
    ) : (
      <p>{t('effetIncomplet')}</p>
    );

  return (
    <RecapitulatifDuGeste
      ouvert={ouvert}
      surChangementOuvert={(o) => {
        if (!o) reinitialiser();
        surChangementOuvert(o);
      }}
      titre={t('titre')}
      sousTitre={t('offerte')}
      choix={choix}
      effet={effet}
      largeur={600}
      ton="primary"
      libelleConfirmer={agence ? t('confirmer', { agence: agence.name }) : t('confirmerSansAgence')}
      confirmerInactif={!pret}
      repliDErreur={t('echec')}
      surConfirmer={() =>
        createAgencySpotlight({
          agency_id: agence?.id ?? 0,
          geo_city_id: ville === null || ville === SANS_VILLE ? null : Number(ville),
          starts_at: minuit(du),
          ends_at: minuit(lendemain(au)),
          note: motif.trim(),
        })
      }
      surSucces={async () => {
        reinitialiser();
        await queryClient.invalidateQueries({ queryKey: ['super-admin', 'agency-spotlights'] });
      }}
    />
  );
}

function RetirerLaPlace({
  place,
  periode,
  ville,
  nom,
  origine,
  surFermer,
}: {
  readonly place: AgencySpotlight;
  readonly periode: string;
  readonly ville: string;
  readonly nom: string;
  readonly origine: string;
  readonly surFermer: () => void;
}) {
  const t = useTranslations('superAdmin.miseEnAvant.annuaire.retirerPlace');
  const queryClient = useQueryClient();
  const achetee = place.origin === 'purchased';
  const rendus = place.refundable_credits ?? 0;
  return (
    <RecapitulatifDuGeste
      ouvert
      surChangementOuvert={(o) => (o ? null : surFermer())}
      titre={t('titre', { agence: nom })}
      sousTitre={`${ville} · ${periode} · ${origine.toLocaleLowerCase('fr')}`}
      effet={<p>{achetee ? t('effetAchetee', { count: rendus, agence: nom }) : t('effetOfferte', { ville })}</p>}
      ton="destructive"
      libelleConfirmer={achetee && rendus > 0 ? t('confirmerEtRendre', { count: rendus }) : t('confirmer')}
      libelleRenoncer={t('renoncer')}
      repliDErreur={t('echec')}
      surConfirmer={() => deleteAgencySpotlight(place.id)}
      surSucces={() => queryClient.invalidateQueries({ queryKey: ['super-admin', 'agency-spotlights'] })}
    />
  );
}
