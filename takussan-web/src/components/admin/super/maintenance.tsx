'use client';

import { useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { format } from 'date-fns';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Eye, Plus, Wrench, X } from 'lucide-react';

import { PageDeConsole, RecapitulatifDuGeste, usePeutAgir } from '@/components/admin/super/briques';
import { StatusBadge } from '@/components/console/StatusBadge';
import { Button } from '@/components/ui/button';
import { DateTimePicker } from '@/components/ui/date-time-picker';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { cancelMaintenance, fetchMaintenance, scheduleMaintenance } from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';
import type {
  MaintenanceCourante,
  MaintenanceDeLaConsole,
  MaintenanceMode,
  MaintenancePassee,
  MaintenanceSeverity,
} from '@/types/super-admin';

import { REQUETE_TELEPHONE } from './sante/EnTeteDeLaSante';

/**
 * TCK-3074 (audit 13 § 6, chantier B, décisions 5a et 6a) — **la maintenance**, le geste le plus lourd de la console :
 * fermer Takussan à toutes les agences et à tous les visiteurs.
 *
 *  · une carte d'état (aucune · programmée, par qui · en cours) et l'historique (`GET admin/maintenance`, `current` et
 *    `history`) ;
 *  · « Programmer une maintenance » ouvre un assistant en trois temps — Quand · Ce qui s'arrête · Le message, avec
 *    l'aperçu par mode —, puis le RÉCAPITULATIF de l'effet (`RecapitulatifDuGeste`), puis le second facteur (step-up de
 *    TCK-3070) : rien ne part au clic ;
 *  · « Annuler la maintenance… » (« Terminer maintenant… » en cours) passe aussi par le récapitulatif, au bureau
 *    comme au téléphone (feuille du bas) ;
 *  · au téléphone (5a), la page est lisible et « Annuler » y est confirmé ; « Programmer » n'est pas rendu.
 *
 * `severity` n'a plus de champ : elle se DÉRIVE du mode (`banner` → `scheduled`, sinon `interruption`) — le bandeau
 * public ne s'en sert que pour sa teinte, que le mode `down` impose déjà. Le message wolof n'a plus de champ (wolof
 * en pause) : le bandeau et l'écran de maintenance replient sur le français.
 */

const CLE = ['super-admin', 'maintenance'] as const;
const MODES: readonly MaintenanceMode[] = ['banner', 'read_only', 'down'];
const DELAIS = [15, 30, 60, 120, 1440] as const;
type Delai = (typeof DELAIS)[number];

/** TCK-3074 — décision de rédaction : la sévérité suit le mode. */
export function severiteDuMode(mode: MaintenanceMode): MaintenanceSeverity {
  return mode === 'banner' ? 'scheduled' : 'interruption';
}

interface Brouillon {
  readonly debut: string;
  readonly fin: string;
  readonly delai: Delai;
  readonly mode: MaintenanceMode;
  readonly fr: string;
  readonly en: string;
}

type GesteOuvert = 'programmer' | 'annuler' | 'apercu' | null;

/** Lot fidélité 5 — le bouton « tactile » des maquettes au téléphone (`BoutonConsole taille="tactile"`) : 44 px, 15 px. */
const TACTILE = 'h-11 rounded-md px-4 text-corps leading-normal';

/** Les écritures de date, au fuseau de Dakar (`useFormatteurs`). */
function useDates() {
  const fmt = useFormatteurs();
  const t = useTranslations('superAdmin.maintenance');
  const jour = (iso: string) => fmt.date(iso, { weekday: 'long', day: 'numeric', month: 'short' });
  const jourSeul = (iso: string) => fmt.date(iso, { weekday: 'long' });
  const cle = (iso: string) => fmt.date(iso, { year: 'numeric', month: '2-digit', day: '2-digit' });
  const memeJour = (a: string, b: string) => cle(a) === cle(b);
  const heure = fmt.heure;
  const duree = (minutes: number) => {
    const m = Math.max(0, Math.round(minutes));
    if (m < 60) return t('duree.minutes', { n: m });
    const h = Math.floor(m / 60);
    return m % 60 === 0 ? t('duree.heures', { h }) : t('duree.heuresMinutes', { h, m: String(m % 60).padStart(2, '0') });
  };
  const ecart = (debut: string, fin: string) => (new Date(fin).getTime() - new Date(debut).getTime()) / 60_000;
  /** « jeudi 26 nov. de 22:00 à 23:00 », ou « du … au … » sur deux jours. */
  const quand = (debut: string, fin: string, court = false) =>
    memeJour(debut, fin)
      ? t('quand.memeJour', { jour: court ? jourSeul(debut) : jour(debut), debut: heure(debut), fin: heure(fin) })
      : t('quand.plusieursJours', { debut: `${jour(debut)} ${heure(debut)}`, fin: `${jour(fin)} ${heure(fin)}` });
  /** « jeudi 26 nov. 22:00 → 23:00 ». */
  const fleche = (debut: string, fin: string) =>
    t('quand.fleche', { debut: `${jour(debut)} ${heure(debut)}`, fin: memeJour(debut, fin) ? heure(fin) : `${jour(fin)} ${heure(fin)}` });
  // Lot fidélité 5 — la feuille du téléphone nomme le jour seul (« jeudi 22:00 », maquette a-7) quand il est dans la
  // semaine qui vient : au-delà, « jeudi » ne dit plus lequel, la date entière revient.
  const jourProche = (iso: string) => {
    const ecartMs = Date.parse(iso) - Date.now();
    return ecartMs >= 0 && ecartMs < 6 * 24 * 3600 * 1000 ? jourSeul(iso) : jour(iso);
  };
  return { fmt, jour, jourProche, heure, duree, ecart, quand, fleche, memeJour };
}

export function MaintenanceConsole() {
  const t = useTranslations('superAdmin.maintenance');
  const tPage = useTranslations('superAdmin.pages.maintenance');
  const telephone = useMatchesMedia(REQUETE_TELEPHONE);
  // La page n'est ouverte qu'au `super_admin` (garde de page) ; ses gestes le jugent aussi.
  const peutAgir = usePeutAgir(GESTE_SUPER_ADMIN);
  const client = useQueryClient();
  const lecture = useQuery({ queryKey: CLE, queryFn: fetchMaintenance, staleTime: 30_000 });
  const donnees = lecture.data?.data;

  const nouveauBrouillon = (): Brouillon => ({
    debut: '',
    fin: '',
    delai: 30,
    mode: 'banner',
    // TCK-292 — contenu ENVOYÉ À L'API : chaque champ porte la langue de SON destinataire (la même phrase française
    // dans les trois dictionnaires pour `defaultMessages.fr`).
    fr: t('defaultMessages.fr'),
    en: t('defaultMessages.en'),
  });
  const [brouillon, setBrouillon] = useState<Brouillon>(nouveauBrouillon);
  const [assistant, setAssistant] = useState<{ ouvert: boolean; etape: number }>({ ouvert: false, etape: 0 });
  const [geste, setGeste] = useState<GesteOuvert>(null);
  const reussi = useRef(false);

  const invalider = () =>
    Promise.all([client.invalidateQueries({ queryKey: CLE }), client.invalidateQueries({ queryKey: ['maintenance-status'] })]);

  const ouvrirAssistant = () => {
    setBrouillon(nouveauBrouillon());
    setAssistant({ ouvert: true, etape: 0 });
  };

  const actions =
    peutAgir && !telephone ? (
      <Button type="button" className="max-md:hidden" onClick={ouvrirAssistant}>
        <Plus className="size-3.5" aria-hidden="true" />
        {t('programmer')}
      </Button>
    ) : null;

  return (
    <PageDeConsole
      title={tPage('title')}
      description={tPage('subtitle')}
      actions={actions}
      lecture={{ chargement: lecture.isPending, erreur: lecture.error, donnee: lecture.data, onRetry: () => void lecture.refetch(), lignesDeSquelette: 3, classeDeLigne: 'h-24 rounded-xl', panne: 'maintenance' }}
    >
      {donnees ? (
        <div className="space-y-6" data-testid="maintenance">
          <CarteDEtat
            donnees={donnees}
            telephone={telephone}
            peutAgir={peutAgir}
            surAnnuler={() => setGeste('annuler')}
            surApercu={() => setGeste('apercu')}
          />
          {telephone ? <HistoriqueTelephone historique={donnees.history} /> : <Historique historique={donnees.history} />}
          {telephone ? <p className="text-[0.8125rem] text-muted-foreground">{t('depuisLeBureau')}</p> : null}
        </div>
      ) : null}

      {assistant.ouvert && !telephone ? (
        <Assistant
          brouillon={brouillon}
          surBrouillon={setBrouillon}
          etape={assistant.etape}
          surEtape={(etape) => setAssistant({ ouvert: true, etape })}
          surFermer={() => setAssistant({ ouvert: false, etape: 0 })}
          surVerifier={() => {
            setAssistant({ ouvert: false, etape: 2 });
            setGeste('programmer');
          }}
        />
      ) : null}

      {geste === 'programmer' && donnees ? (
        <RecapitulatifProgrammer
          brouillon={brouillon}
          existante={donnees.current}
          surFermer={() => {
            setGeste(null);
            // « Retour » rouvre la troisième étape, saisie intacte ; un succès ferme tout.
            if (!reussi.current) setAssistant({ ouvert: true, etape: 2 });
            reussi.current = false;
          }}
          surSucces={() => {
            reussi.current = true;
            return invalider();
          }}
        />
      ) : null}

      {geste === 'annuler' && donnees?.current ? (
        <RecapitulatifAnnuler courante={donnees.current} surFermer={() => setGeste(null)} surSucces={invalider} />
      ) : null}

      {geste === 'apercu' && donnees?.current ? <ApercuDesVisiteurs courante={donnees.current} surFermer={() => setGeste(null)} /> : null}
    </PageDeConsole>
  );
}

/* ──────────────────────────────── Carte d'état ──────────────────────────────── */

function CarteDEtat({
  donnees,
  telephone,
  peutAgir,
  surAnnuler,
  surApercu,
}: {
  readonly donnees: MaintenanceDeLaConsole;
  readonly telephone: boolean;
  readonly peutAgir: boolean;
  readonly surAnnuler: () => void;
  readonly surApercu: () => void;
}) {
  const t = useTranslations('superAdmin.maintenance');
  const d = useDates();
  const [maintenant] = useState(() => Date.now());
  const courante = donnees.current;

  if (!courante) {
    const derniere = donnees.history.find((h) => h.outcome !== 'cancelled_before_start');
    return (
      <section className="flex items-start gap-3 rounded-xl border border-border bg-card px-5 py-4" data-testid="carte-etat" data-etat="aucune">
        <span className="inline-flex size-9 flex-none items-center justify-center rounded-full bg-success/12 text-success">
          <Check className="size-4" strokeWidth={2.5} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-action leading-normal font-semibold">{t('carte.aucune')}</p>
          <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">
            {t('carte.normal')}
            {derniere ? (
              <>
                {' '}
                {t('carte.derniere', {
                  date: d.fmt.jourMois(derniere.starts_at),
                  mode: t(`modes.${derniere.mode}`).toLocaleLowerCase(d.fmt.locale),
                  duree: d.duree(d.ecart(derniere.starts_at, derniere.cancelled_at ?? derniere.ends_at)),
                })}
              </>
            ) : null}
          </p>
        </div>
      </section>
    );
  }

  const active = courante.state === 'active';
  const mode = t(`modes.${courante.mode}`);
  return (
    <section
      data-testid="carte-etat"
      data-etat={courante.state}
      className={cn(
        'rounded-xl border',
        active ? 'border-warning/40 bg-warning/[0.08]' : 'border-primary/30 bg-primary/[0.05]',
        telephone ? 'p-4' : 'px-5 py-4',
      )}
    >
      <div className={cn('flex gap-4', telephone ? 'flex-col' : 'items-start')}>
        <div className="min-w-0 flex-1">
          <StatusBadge tone={active ? 'attention' : 'primary'} label={active ? t('carte.enCours') : t('carte.programmee')} />
          <p className="mt-2 text-lg font-semibold leading-snug tabular-nums">
            {active
              ? t('carte.titreEnCours', { mode, debut: d.heure(courante.starts_at), fin: d.heure(courante.ends_at) })
              : t('carte.titreProgrammee', { mode, quand: d.fleche(courante.starts_at, courante.ends_at) })}
          </p>
          <p className="mt-1 text-[0.8125rem] text-encre-douce">
            {active ? (
              <>
                {t(`carte.effetEnCours.${courante.mode}`)}
                {' · '}
                {t('carte.ilReste', { duree: d.duree((new Date(courante.ends_at).getTime() - maintenant) / 60_000) })}
              </>
            ) : (
              <>
                {t('carte.bandeauDes', { heure: d.heure(courante.banner_from) })}
                {courante.created_by
                  ? ` · ${t('carte.par', { nom: courante.created_by.name, date: d.fmt.jourMois(courante.created_at ?? courante.starts_at) })}`
                  : null}
              </>
            )}
          </p>
        </div>
        <div className={cn('flex gap-2', telephone ? 'flex-col' : 'flex-none')}>
          <Button type="button" variant="outline" className={cn(telephone && TACTILE)} onClick={surApercu}>
            <Eye className="size-3.5" aria-hidden="true" />
            {t('carte.voir')}
          </Button>
          {peutAgir ? (
            <Button type="button" variant="destructive" className={cn(telephone && TACTILE)} onClick={surAnnuler}>
              {active ? t('carte.terminer') : t('carte.annuler')}
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/* ──────────────────────────────── Historique ──────────────────────────────── */

function useLigneDHistorique() {
  const t = useTranslations('superAdmin.maintenance');
  const d = useDates();
  return (h: MaintenancePassee) => ({
    quand: d.memeJour(h.starts_at, h.ends_at)
      ? `${d.fmt.jourMois(h.starts_at)} ${d.heure(h.starts_at)}-${d.heure(h.ends_at)}`
      : `${d.fmt.jourMois(h.starts_at)} ${d.heure(h.starts_at)} → ${d.fmt.jourMois(h.ends_at)} ${d.heure(h.ends_at)}`,
    mode: t(`modes.${h.mode}`),
    par: h.created_by?.name ?? t('historique.inconnu'),
    issue:
      h.outcome === 'cancelled'
        ? h.cancelled_by
          ? t('historique.issues.cancelled', { nom: h.cancelled_by.name })
          : t('historique.issues.cancelledSansNom')
        : t(`historique.issues.${h.outcome}`),
  });
}

function Historique({ historique }: { readonly historique: readonly MaintenancePassee[] }) {
  const t = useTranslations('superAdmin.maintenance.historique');
  const ligne = useLigneDHistorique();
  return (
    <section aria-labelledby="historique-maintenance">
      <div className="mb-3">
        <h2 id="historique-maintenance" className="text-corps leading-normal font-semibold">
          {t('titre')}
        </h2>
        <p className="text-[0.8125rem] text-muted-foreground">{t('aide')}</p>
      </div>
      {historique.length === 0 ? (
        <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">{t('vide')}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[45rem] text-left text-ui" data-testid="historique">
            <thead className="text-[0.6875rem] uppercase tracking-[0.06em] text-muted-foreground">
              <tr className="h-10 [&>th]:border-b [&>th]:border-border">
                <th scope="col" className="w-[13.75rem] pr-3 pl-4 font-semibold">{t('quand')}</th>
                <th scope="col" className="w-[10rem] px-3 font-semibold">{t('mode')}</th>
                <th scope="col" className="px-3 font-semibold">{t('par')}</th>
                <th scope="col" className="w-[13.75rem] pr-4 pl-3 font-semibold">{t('issue')}</th>
              </tr>
            </thead>
            <tbody>
              {historique.map((h) => {
                const l = ligne(h);
                return (
                  <tr key={h.id} className="h-11 [&>td]:border-b [&>td]:border-border">
                    <td className="pr-3 pl-4 tabular-nums">{l.quand}</td>
                    <td className="px-3">{l.mode}</td>
                    <td className="px-3">{l.par}</td>
                    <td className="pr-4 pl-3 text-muted-foreground">{l.issue}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function HistoriqueTelephone({ historique }: { readonly historique: readonly MaintenancePassee[] }) {
  const t = useTranslations('superAdmin.maintenance.historique');
  const { locale } = useFormatteurs();
  const ligne = useLigneDHistorique();
  return (
    <section>
      <h2 className="mb-1.5 text-xs leading-normal font-semibold uppercase tracking-[0.06em] text-muted-foreground">{t('titre')}</h2>
      {historique.length === 0 ? (
        <p className="rounded-xl border border-border bg-card px-4 py-4 text-sm text-muted-foreground">{t('vide')}</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="historique">
          {historique.map((h) => {
            const l = ligne(h);
            return (
              <li key={h.id} className="min-h-14 px-4 py-2">
                <p className="text-[0.9375rem] font-semibold tabular-nums">{l.quand}</p>
                <p className="text-[0.8125rem] text-muted-foreground">
                  {l.mode} · {l.par} · {l.issue.toLocaleLowerCase(locale)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ──────────────────────────────── L'assistant en trois temps ──────────────────────────────── */

function Assistant({
  brouillon,
  surBrouillon,
  etape,
  surEtape,
  surFermer,
  surVerifier,
}: {
  readonly brouillon: Brouillon;
  readonly surBrouillon: (b: Brouillon) => void;
  readonly etape: number;
  readonly surEtape: (etape: number) => void;
  readonly surFermer: () => void;
  readonly surVerifier: () => void;
}) {
  const t = useTranslations('superAdmin.maintenance.assistant');
  const tM = useTranslations('superAdmin.maintenance');
  const d = useDates();
  // P230.04 — `starts_at` `after_or_equal:now` (TCK-218) : le début part de l'instant présent, la fin du début choisi.
  const [maintenant] = useState(() => format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  const maj = (partiel: Partial<Brouillon>) => surBrouillon({ ...brouillon, ...partiel });

  const datesSaisies = brouillon.debut !== '' && brouillon.fin !== '';
  const finApresDebut = datesSaisies && new Date(brouillon.fin) > new Date(brouillon.debut);
  const debutIso = brouillon.debut ? new Date(brouillon.debut).toISOString() : '';
  const finIso = brouillon.fin ? new Date(brouillon.fin).toISOString() : '';
  const bandeauIso = debutIso ? new Date(new Date(debutIso).getTime() - brouillon.delai * 60_000).toISOString() : '';
  const peutContinuer = etape === 0 ? finApresDebut : etape === 1 ? true : brouillon.fr.trim() !== '';

  const etapes = [t('etapes.quand'), t('etapes.mode'), t('etapes.message')];

  return (
    <Dialog open onOpenChange={(o) => !o && surFermer()}>
      <DialogContent className="top-[4rem] gap-0 p-0 translate-y-0 sm:max-w-[42.5rem]" data-testid="assistant-maintenance">
        <DialogHeader className="gap-1 border-b border-border px-5 py-3.5">
          <DialogTitle className="text-titre-court font-semibold">{tM('programmer')}</DialogTitle>
          <DialogDescription render={<ol />} className="mt-1 flex flex-wrap items-center gap-2 text-[0.8125rem] text-foreground">
            {etapes.map((e, i) => (
              <li key={e} className="flex items-center gap-2" aria-current={i === etape ? 'step' : undefined}>
                {i > 0 ? <span className="h-px w-6 bg-border" aria-hidden="true" /> : null}
                <span
                  className={cn(
                    'inline-flex size-[1.375rem] items-center justify-center rounded-full text-xs font-semibold tabular-nums',
                    i < etape ? 'bg-primary/15 text-primary-deep' : i === etape ? 'bg-primary text-primary-foreground' : 'bg-foreground/[0.07] text-muted-foreground',
                  )}
                  aria-hidden="true"
                >
                  {i < etape ? <Check className="size-3" strokeWidth={3} /> : i + 1}
                </span>
                <span className={cn(i === etape ? 'font-semibold' : 'text-muted-foreground')}>{e}</span>
              </li>
            ))}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[calc(100dvh-14rem)] space-y-4 overflow-y-auto px-5 py-5">
          {etape === 0 ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="maintenance-start">{t('debut')}</Label>
                  <DateTimePicker id="maintenance-start" min={maintenant} value={brouillon.debut} onValueChange={(v) => maj({ debut: v })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="maintenance-end">{t('fin')}</Label>
                  <DateTimePicker id="maintenance-end" min={brouillon.debut || maintenant} value={brouillon.fin} onValueChange={(v) => maj({ fin: v })} />
                  {datesSaisies ? (
                    <p className={cn('text-xs', finApresDebut ? 'text-muted-foreground' : 'text-destructive')}>
                      {finApresDebut ? t('duree', { duree: d.duree(d.ecart(debutIso, finIso)) }) : t('finAvantDebut')}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="maintenance-delai">{t('prevenir')}</Label>
                <Select
                  value={String(brouillon.delai)}
                  onValueChange={(v) => v !== null && maj({ delai: Number(v) as Delai })}
                  items={DELAIS.map((n) => ({ value: String(n), label: t(`delais.${n}`) }))}
                >
                  <SelectTrigger id="maintenance-delai" className="w-auto min-w-40 bg-card">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DELAIS.map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {t(`delais.${n}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {bandeauIso ? <p className="text-xs text-muted-foreground">{t('prevenirAide', { heure: d.heure(bandeauIso) })}</p> : null}
              </div>
            </>
          ) : etape === 1 ? (
            <fieldset className="space-y-2">
              <legend className="sr-only">{t('etapes.mode')}</legend>
              {MODES.map((m) => {
                const choisi = brouillon.mode === m;
                return (
                  <label
                    key={m}
                    className={cn(
                      'flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                      choisi ? 'border-primary bg-primary/[0.05] ring-2 ring-primary/12' : 'border-border bg-card',
                    )}
                  >
                    <input type="radio" name="maintenance-mode" value={m} checked={choisi} onChange={() => maj({ mode: m })} className="sr-only" />
                    <span
                      className={cn('mt-0.5 inline-flex size-4 flex-none items-center justify-center rounded-full border', choisi ? 'border-primary' : 'border-foreground/30')}
                      aria-hidden="true"
                    >
                      {choisi ? <span className="size-2 rounded-full bg-primary" /> : null}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-onglet font-semibold">{tM(`modes.${m}`)}</span>
                      <span className="block text-[0.8125rem] text-muted-foreground" data-testid={`phrase-${m}`}>
                        {tM(`phrases.${m}`)}
                      </span>
                    </span>
                  </label>
                );
              })}
              <p className="pt-1 text-xs text-muted-foreground">{t('console')}</p>
            </fieldset>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="maintenance-fr">{t('messageFr')}</Label>
                  <Textarea profil="texte-long" id="maintenance-fr" placeholder={tM('messagePlaceholderFr')} value={brouillon.fr} onChange={(e) => maj({ fr: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="maintenance-en">{t('messageEn')}</Label>
                  <Textarea profil="texte-long" id="maintenance-en" placeholder={tM('messagePlaceholderEn')} value={brouillon.en} onChange={(e) => maj({ en: e.target.value })} />
                </div>
              </div>
              <p className="text-detail text-muted-foreground">{t('wolofEnPause')}</p>
              <div>
                <p className="mb-1.5 text-[0.8125rem] font-medium">{t('apercu', { mode: tM(`modes.${brouillon.mode}`) })}</p>
                <ApercuParMode mode={brouillon.mode} message={brouillon.fr} debut={debutIso} fin={finIso} bandeau={bandeauIso} />
              </div>
            </>
          )}
        </div>

        <DialogFooter className="mx-0 mb-0 flex-row items-center gap-2 bg-card px-5 py-3">
          <Button type="button" variant="ghost" className="mr-auto" onClick={() => (etape === 0 ? surFermer() : surEtape(etape - 1))}>
            {etape === 0 ? t('annuler') : t('retour')}
          </Button>
          <Button type="button" disabled={!peutContinuer} onClick={() => (etape === 2 ? surVerifier() : surEtape(etape + 1))}>
            {etape === 2 ? t('verifier') : t('continuer')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ──────────────────────────────── L'aperçu par mode ──────────────────────────────── */

/**
 * Ce que verra le visiteur : le bandeau pour `banner` et `read_only` (le site reste ouvert), le bandeau AVANT puis la
 * page de fermeture PENDANT pour `down`.
 */
function ApercuParMode({
  mode,
  message,
  debut,
  fin,
  bandeau,
}: {
  readonly mode: MaintenanceMode;
  readonly message: string;
  readonly debut: string;
  readonly fin: string;
  readonly bandeau: string;
}) {
  const t = useTranslations('superAdmin.maintenance.assistant');
  const d = useDates();
  const h = (iso: string) => (iso ? d.heure(iso) : '—');
  if (mode !== 'down') {
    return (
      <div className="sm:max-w-[50%]">
        <p className="mb-1 text-detail text-muted-foreground">{t('apercuBandeauPendant', { debut: h(bandeau), fin: h(fin) })}</p>
        <ApercuBandeau message={message} />
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div>
        <p className="mb-1 text-detail text-muted-foreground">{t('apercuBandeauDes', { heure: h(bandeau) })}</p>
        <ApercuBandeau message={message} />
      </div>
      <div className="flex flex-col">
        <p className="mb-1 text-detail text-muted-foreground">{t('apercuFermeture', { debut: h(debut), fin: h(fin) })}</p>
        <div className="flex-1">
          <ApercuFermeture fin={fin} />
        </div>
      </div>
    </div>
  );
}

function ApercuBandeau({ message }: { readonly message: string }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-background" data-testid="apercu-bandeau">
      <div className="bg-warning px-3 py-1.5 text-[0.6875rem] font-medium leading-snug text-warning-foreground">{message}</div>
      <div className="space-y-1.5 p-3" aria-hidden="true">
        <div className="h-[3.375rem] rounded-md bg-muted" />
        <div className="h-2 w-3/4 rounded bg-muted" />
        <div className="h-2 w-1/2 rounded bg-muted" />
      </div>
    </div>
  );
}

function ApercuFermeture({ fin }: { readonly fin: string }) {
  const t = useTranslations('superAdmin.maintenance.assistant');
  const d = useDates();
  return (
    <div className="flex h-full flex-col items-center justify-center rounded-lg border border-border bg-background p-4 text-center" data-testid="apercu-fermeture">
      <Wrench className="size-5 text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />
      <p className="mt-2 text-xs font-semibold leading-snug">{t('fermetureTitre')}</p>
      {fin ? <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">{t('fermetureRetour', { heure: d.heure(fin) })}</p> : null}
    </div>
  );
}

function ApercuDesVisiteurs({ courante, surFermer }: { readonly courante: MaintenanceCourante; readonly surFermer: () => void }) {
  const t = useTranslations('superAdmin.maintenance.apercuVisiteurs');
  return (
    <Dialog open onOpenChange={(o) => !o && surFermer()}>
      <DialogContent className="sm:max-w-[35rem]">
        <DialogHeader>
          <DialogTitle className="text-titre-court font-semibold">{t('titre')}</DialogTitle>
        </DialogHeader>
        <ApercuParMode
          mode={courante.mode}
          message={courante.messages.fr}
          debut={courante.starts_at}
          fin={courante.ends_at}
          bandeau={courante.banner_from}
        />
      </DialogContent>
    </Dialog>
  );
}

/* ──────────────────────────────── Les récapitulatifs ──────────────────────────────── */

function RecapitulatifProgrammer({
  brouillon,
  existante,
  surFermer,
  surSucces,
}: {
  readonly brouillon: Brouillon;
  readonly existante: MaintenanceCourante | null;
  readonly surFermer: () => void;
  readonly surSucces: () => Promise<unknown>;
}) {
  const t = useTranslations('superAdmin.maintenance');
  const d = useDates();
  const debut = new Date(brouillon.debut).toISOString();
  const fin = new Date(brouillon.fin).toISOString();
  const bandeau = new Date(new Date(debut).getTime() - brouillon.delai * 60_000).toISOString();
  const en = brouillon.en.trim();

  return (
    <RecapitulatifDuGeste
      ouvert
      surChangementOuvert={(o) => !o && surFermer()}
      titre={t('recapitulatif.titre')}
      effet={
        <div className="space-y-2" data-testid="effet-programmer">
          <p>
            {t.rich(`recapitulatif.effet.${brouillon.mode}`, {
              quand: d.quand(debut, fin),
              bandeau: d.heure(bandeau),
              b: (c) => <strong className="font-semibold">{c}</strong>,
            })}
          </p>
          <ul className="space-y-1 text-ui text-encre-douce">
            <li>· {t(`recapitulatif.puces.arret.${brouillon.mode}`)}</li>
            <li>· {t('recapitulatif.puces.console')}</li>
            <li>· {t('recapitulatif.puces.annuler', { debut: d.heure(debut) })}</li>
          </ul>
          {existante ? (
            <p className="text-[0.8125rem] font-medium" data-testid="fenetre-remplacee">
              {t('recapitulatif.remplace', { quand: d.quand(existante.starts_at, existante.ends_at) })}
            </p>
          ) : null}
        </div>
      }
      libelleConfirmer={t(`recapitulatif.verbe.${brouillon.mode}`, { quand: d.quand(debut, fin, true) })}
      libelleRenoncer={t('assistant.retour')}
      // Le verbe de la programmation est primaire, quel que soit le mode (maquette f13-maintenance a-6, TCK-3070) :
      // programmer n'arrête rien sur-le-champ ; « Annuler » et « Terminer » restent destructeurs.
      ton="primary"
      surConfirmer={() =>
        scheduleMaintenance({
          starts_at: debut,
          ends_at: fin,
          mode: brouillon.mode,
          severity: severiteDuMode(brouillon.mode),
          // Le wolof est en pause : aucun `messages.wo` (le bandeau replie sur le français).
          messages: en === '' ? { fr: brouillon.fr.trim() } : { fr: brouillon.fr.trim(), en },
          banner_lead_minutes: brouillon.delai,
        })
      }
      surSucces={surSucces}
    />
  );
}

function RecapitulatifAnnuler({
  courante,
  surFermer,
  surSucces,
}: {
  readonly courante: MaintenanceCourante;
  readonly surFermer: () => void;
  readonly surSucces: () => Promise<unknown>;
}) {
  const t = useTranslations('superAdmin.maintenance');
  const d = useDates();
  // Au téléphone, la feuille dit « Garder » (maquette f13-maintenance a-7, téléphone) : deux verbes côte à côte.
  const telephone = useMatchesMedia(REQUETE_TELEPHONE);
  const active = courante.state === 'active';
  const effet: ReactNode = active ? (
    <p>{t('terminaison.effet')}</p>
  ) : (
    <p>
      {t(telephone ? 'annulation.effetTelephone' : 'annulation.effet', { jour: telephone ? d.jourProche(courante.starts_at) : d.jour(courante.starts_at), heure: d.heure(courante.starts_at) })}
    </p>
  );
  // Au téléphone, une fermeture se nomme avec son heure (maquette f13-maintenance a-7) ; les autres modes gardent le titre du bureau.
  const titreAnnulation =
    telephone && courante.mode === 'down'
      ? t('annulation.titreTelephone', { jour: d.jourProche(courante.starts_at), heure: d.heure(courante.starts_at) })
      : t('annulation.titre', { jour: d.jour(courante.starts_at) });
  return (
    <RecapitulatifDuGeste
      ouvert
      surChangementOuvert={(o) => !o && surFermer()}
      titre={active ? t('terminaison.titre') : titreAnnulation}
      effet={effet}
      libelleConfirmer={active ? t('terminaison.verbe') : t('annulation.verbe')}
      // Lot fidélité 5 — la feuille du téléphone (maquette a-7) dessine la croix dans le verbe d'annulation.
      icone={active ? undefined : <X strokeWidth={2} />}
      libelleRenoncer={telephone ? t('annulation.garderCourt') : t('annulation.garder')}
      ton="destructive"
      largeur={520}
      surConfirmer={() => cancelMaintenance()}
      surSucces={surSucces}
    />
  );
}
