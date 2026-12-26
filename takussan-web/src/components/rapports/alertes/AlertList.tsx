'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { BellRing, Loader2, MoreHorizontal, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { createThresholdAlertAction, deleteThresholdAlertAction, lireThresholdAlertAction, recipientCandidatesAction, updateThresholdAlertAction } from '@/app/actions/alerts';
import { StatusBadge, type StatusTone } from '@/components/console';
import { EmptyState } from '@/components/feedback';
import { VersionChangeeAilleurs } from '@/components/forms/VersionChangeeAilleurs';
import { espaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { lireNombre } from '@/lib/clavier';
import { useActionDOnglet } from '@/components/rapports/ActionDeLOnglet';
import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { ActionDEnTete } from '@/components/layout/EnTeteMobile';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PanneauDroit } from '@/components/ui/panneau-droit';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useSaisieRelue } from '@/hooks/useSaisieRelue';
import { direLesMontants } from '@/lib/format/par-devise';
import type { Apercus } from '@/lib/rapports/indicateurs';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { pourcentMesure, pourcentSaisi } from '@/lib/rapports/pourcentages';
import { memeValeurLue } from '@/lib/saisie-relue';
import { CANAUX_D_ALERTE, type AlertChannel, type ThresholdAlert, type ThresholdAlertInput } from '@/types/alert';
import {
  METRIQUES_D_ALERTE,
  dernierDeclenchement,
  formeDeLaMetrique,
  jaugeDeLAlerte,
  type Jauge,
  type MetriqueDAlerte,
} from '@/lib/rapports/alertes';
import { cn } from '@/lib/utils';

import { Segmente } from '../Segmente';

/** La valeur envoyée à l'API, et la clé de son libellé (`>` n'est pas une clé de dictionnaire). */
const OPERATORS = [
  { value: '>', key: 'gt' },
  { value: '>=', key: 'gte' },
  { value: '<', key: 'lt' },
  { value: '<=', key: 'lte' },
] as const;

const SEVERITIES = ['info', 'warning', 'critical'] as const;
type Severity = (typeof SEVERITIES)[number];

/** Le ton de pastille de chaque sévérité — la table de la console, pas une couleur locale. */
const SEVERITY_TONE: Record<Severity, StatusTone> = { info: 'info', warning: 'attention', critical: 'danger' };

const SYMBOLE: Record<string, string> = { '>': '>', '>=': '≥', '<': '<', '<=': '≤' };

const REQUETE_DU_BUREAU = '(width >= 64rem)';

interface AlertListProps {
  readonly initialAlerts: ThresholdAlert[];
  /**
   * TCK-2629 (AC-F3) — la valeur actuelle de chaque métrique, lue du résumé de l'agence (`apercusDuResume`) :
   * « Nouvelle alerte » la dit sous la métrique choisie (maquette a-6). Absent (hôte, lecture en échec) : rien.
   */
  readonly apercus?: Apercus;
}

/** Les lectures d'une alerte, dans la langue de la page. */
function useLectureDAlerte() {
  const t = useTranslations('rapports.alertes');
  const tA = useTranslations('dashboard.alerts');
  const tMetric = useTranslations('dashboard.kpis.metrics');
  const f = useFormatteurs();
  const metrique = (code: string) => ((METRIQUES_D_ALERTE as readonly string[]).includes(code) ? tMetric(code) : code);
  // TCK-2801 — la valeur MESURÉE à une décimale (« 3,9 % », comme la tuile), plus si l'arrondi tombait de l'autre
  // côté du seuil (`pourcentMesure(f, n, seuil)`) ; le seuil SAISI tel quel.
  const chiffre = (metric: string, v: Apercus[string] | string | undefined, { saisi = false, seuil, devise }: { saisi?: boolean; seuil?: number | string; devise?: string | null } = {}) => {
    if (typeof v === 'object' && v !== null) return direLesMontants(v, f.montantAbrege);
    if (v === null || v === undefined || v === '') return '—';
    const n = Number(v);
    if (!Number.isFinite(n)) return '—';
    const forme = formeDeLaMetrique(metric);
    return forme === 'pourcent'
      ? (saisi ? pourcentSaisi(f, n) : pourcentMesure(f, n, seuil === undefined ? undefined : Number(seuil)))
      : forme === 'montant'
        ? f.montantAbrege(n, devise)
        : f.nombre(n);
  };
  const quand = (a: ThresholdAlert) => {
    const at = dernierDeclenchement(a);
    return at ? t('declencheeLe', { date: f.jourMois(at) }) : t('jamais');
  };
  const destinataires = (a: ThresholdAlert) => {
    const r = a.recipients;
    if (!r) return '—';
    if (r.users.length > 0) return r.users.map((u) => u.name ?? t('sansNom')).join(', ');
    return t('destinatairesCompte', { n: r.count });
  };
  // TCK-2868 — le canal CHOISI (`channel`, TCK-2866) : « E-mail », « WhatsApp », « E-mail et WhatsApp » (maquette).
  // `channels` (la cloche + ce choix) ne sert plus qu'à une réponse sans `channel`.
  const nomDuCanal = (c: AlertChannel) => t(`canaux.${c}`);
  const canal = (a: ThresholdAlert) => {
    if (a.channel && (CANAUX_D_ALERTE as readonly string[]).includes(a.channel)) return nomDuCanal(a.channel);
    const c = (a.channels ?? []).map((x) => (x === 'email' || x === 'inapp' || x === 'whatsapp' ? t(`canaux.${x}`) : x));
    return c.length > 0 ? new Intl.ListFormat(f.locale, { type: 'conjunction' }).format(c) : '—';
  };
  const severite = (s: string) => ((SEVERITIES as readonly string[]).includes(s) ? tA(`severities.${s}`) : s);
  const ton = (s: string): StatusTone => ((SEVERITIES as readonly string[]).includes(s) ? SEVERITY_TONE[s as Severity] : 'neutral');
  return {
    metrique,
    chiffre,
    quand,
    destinataires,
    canal,
    nomDuCanal,
    severite,
    ton,
    titre: (a: ThresholdAlert) => `${metrique(a.metric)} ${SYMBOLE[a.operator] ?? a.operator} ${chiffre(a.metric, a.threshold, { saisi: true, devise: a.currency })}`,
    actuel: (a: ThresholdAlert) => chiffre(a.metric, a.current_value, { seuil: a.threshold, devise: a.currency }),
    seuil: (a: ThresholdAlert) => t('seuil', { valeur: chiffre(a.metric, a.threshold, { saisi: true, devise: a.currency }) }),
    delai: (a: ThresholdAlert) => t('delai', { h: a.cooldown_hours }),
  };
}

/**
 * TCK-2629 — l'onglet « Alertes » de Rapports (maquette `app-rapports`, écrans « Alertes » et « Nouvelle
 * alerte ») : une ligne par alerte qui DIT SON ÉTAT — la valeur actuelle (`current_value`) sur une jauge
 * dont le trait est le seuil, le dernier déclenchement (« jamais » ou une date), qui est prévenu, par quel
 * canal, et le délai entre deux alertes. Au téléphone une carte par alerte, au bureau un tableau.
 *
 * Création ET modification dans le même formulaire (feuille du bas au téléphone, panneau droit au bureau) :
 * métrique, condition, seuil, sévérité, délai (24 h par défaut). TCK-2868 — et « Qui est prévenu » (parmi
 * les destinataires possibles de la mesure, `recipient-candidates` ; aucun choisi = tous) et « Canal »
 * (E-mail · WhatsApp · Les deux), que l'API garde depuis TCK-2866. « Évaluées toutes les heures » est dit à l'écran.
 */
export function AlertList({ initialAlerts, apercus }: AlertListProps) {
  const t = useTranslations('rapports.alertes');
  const tA = useTranslations('dashboard.alerts');
  const l = useLectureDAlerte();
  const f = useFormatteurs();
  const bureau = useMatchesMedia(REQUETE_DU_BUREAU);
  const [alerts, setAlerts] = useState(initialAlerts);
  const [edition, setEdition] = useState<{ readonly alerte: ThresholdAlert | null; readonly ouverte: boolean } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [erreurSuppression, setErreurSuppression] = useState(false);

  const declenchees = alerts.filter((a) => jaugeDeLAlerte(a)?.sonne).length;
  const recents = alerts
    .flatMap((a) =>
      (a.triggers ?? [])
        .filter((x) => x.at)
        .map((x) => ({ alerte: a, at: x.at as string, value: x.value, channel: x.channel ?? null, n: x.recipients_count ?? null })),
    )
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5);

  function removeAlert(id: number) {
    setErreurSuppression(false);
    startTransition(async () => {
      const res = await deleteThresholdAlertAction(id, espaceDeLOnglet());
      if (res.ok) setAlerts((prev) => prev.filter((a) => a.id !== id));
      else setErreurSuppression(true);
    });
  }

  /** Une relecture partie avant un enregistrement, ou pour une autre ouverture, ne remplace rien. */
  const relecture = useRef(0);
  const remplacer = (a: ThresholdAlert) =>
    // TCK-2868 (AC7) — une réponse sans `triggers` ne vide pas « Déclenchements récents » de l'alerte modifiée.
    setAlerts((prev) =>
      prev.some((x) => x.id === a.id)
        ? prev.map((x) => (x.id === a.id ? { ...a, triggers: a.triggers ?? x.triggers } : x))
        : [a, ...prev],
    );
  const ouvrir = (alerte: ThresholdAlert | null) => {
    setEdition({ alerte, ouverte: true });
    const tour = ++relecture.current;
    if (!alerte) return;
    // P330.04 — la page a reçu l'alerte à son chargement : le formulaire s'ouvre et la relit. En échec, il garde ce
    // qu'il a.
    void lireThresholdAlertAction(alerte.id).then((res) => {
      if (res.ok && tour === relecture.current) remplacer(res.data);
    });
  };
  // TCK-2629 (O10) — dans « Rapports », « Nouvelle alerte » est l'action de tête de l'onglet (layout).
  const dansRapports = useActionDOnglet(() => ouvrir(null));
  const fermer = () => setEdition((e) => (e ? { ...e, ouverte: false } : e));
  const enregistree = (a: ThresholdAlert) => {
    relecture.current += 1;
    remplacer(a);
    fermer();
  };

  const menu = (a: ThresholdAlert) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('menuAria', { titre: l.titre(a) })}
        enAttente={isPending}
        className="inline-flex size-11 flex-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring lg:size-9"
      >
        <MoreHorizontal className="size-5 lg:size-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => ouvrir(a)}>{t('modifier')}</DropdownMenuItem>
        <DropdownMenuItem onClick={() => removeAlert(a.id)} className="text-destructive">
          {tA('delete')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const formulaire = edition ? (
    <FormulaireDAlerte key={edition.alerte?.id ?? 'nouvelle'} alerte={alerts.find((a) => a.id === edition.alerte?.id) ?? edition.alerte} apercus={apercus} onEnregistree={enregistree} />
  ) : null;
  const titreDuFormulaire = edition?.alerte ? t('modifierTitre') : t('nouvelle');

  return (
    <div className="space-y-4" data-slot="alertes-du-rapport">
      {/* TCK-2629 (AC-F3) — au téléphone, le « + » rond de l'en-tête de la coque (maquette a-5) ; dès `md`, le bouton de la page. */}
      <DeclarerEnTete action={<ActionDEnTete libelle={t('nouvelle')} icone={<Plus className="size-5" aria-hidden="true" />} onClick={() => ouvrir(null)} primaire />} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-ui text-muted-foreground">
          {t('resume', { n: alerts.length, declenchees })}
        </p>
        {dansRapports ? null : (
          <Button type="button" className="max-md:hidden" onClick={() => ouvrir(null)}>
            <Plus aria-hidden="true" />
            {t('nouvelle')}
          </Button>
        )}
      </div>

      {erreurSuppression ? (
        <p role="alert" className="text-sm text-destructive">
          {t('suppressionEchec')}
        </p>
      ) : null}

      {alerts.length === 0 ? (
        <EmptyState icon={<BellRing className="size-8" aria-hidden="true" />} title={tA('empty')} description={t('videDescription')} />
      ) : (
        <>
          <ul className="space-y-3 lg:hidden" data-slot="cartes-alertes">
            {alerts.map((a) => {
              const jauge = jaugeDeLAlerte(a);
              return (
                <li key={a.id} className="rounded-xl border border-border bg-card p-4" data-alerte={a.id}>
                  <div className="flex items-start gap-2">
                    <p className="min-w-0 flex-1 text-corps font-semibold">{l.titre(a)}</p>
                    <StatusBadge label={l.severite(a.severity)} tone={l.ton(a.severity)} />
                    <span className="-my-2.5 -mr-3">{menu(a)}</span>
                  </div>
                  <p className="mt-3 flex items-baseline justify-between gap-3 text-ui">
                    <span>
                      <span className="text-muted-foreground">{t('actuel')} </span>
                      <b className={cn('text-corps font-semibold tabular-nums', jauge?.sonne && 'text-destructive')} data-slot="valeur-actuelle">
                        {l.actuel(a)}
                      </b>
                      <span className="text-muted-foreground"> · {l.seuil(a)}</span>
                    </span>
                    <span className={cn('flex-none', jauge?.sonne ? 'font-medium text-destructive' : 'text-muted-foreground')} data-slot="dernier-declenchement">
                      {l.quand(a)}
                    </span>
                  </p>
                  <JaugeDuSeuil jauge={jauge} className="mt-2" />
                  <p className="mt-3 truncate text-ui text-foreground">{t('previent', { qui: l.destinataires(a), canal: l.canal(a) })}</p>
                  <p className="mt-0.5 text-ui text-muted-foreground">{t('auPlusUne', { delai: l.delai(a) })}</p>
                </li>
              );
            })}
          </ul>

          <div className="overflow-x-auto rounded-xl border border-border bg-card max-lg:hidden">
            <table className="w-full min-w-[59rem] text-sm" data-slot="table-alertes">
              <caption className="sr-only">{t('caption')}</caption>
              <thead className="bg-muted/40 text-ui text-muted-foreground">
                <tr>
                  {(['alerte', 'actuelle', 'declenchement', 'destinataires', 'canal', 'delai'] as const).map((c) => (
                    <th key={c} scope="col" className="px-4 py-2.5 text-left font-medium">
                      {t(`colonnes.${c}`)}
                    </th>
                  ))}
                  <th scope="col" className="w-12 px-2 py-2.5">
                    <span className="sr-only">{t('colonnes.gestes')}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {alerts.map((a) => {
                  const jauge = jaugeDeLAlerte(a);
                  return (
                    <tr key={a.id} data-alerte={a.id}>
                      <th scope="row" className="px-4 py-3 text-left font-normal">
                        <span className="flex items-center gap-2">
                          <span className="truncate font-medium">{l.titre(a)}</span>
                          <StatusBadge label={l.severite(a.severity)} tone={l.ton(a.severity)} />
                        </span>
                      </th>
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-3">
                          <b className={cn('w-16 flex-none font-semibold tabular-nums', jauge?.sonne && 'text-destructive')}>{l.actuel(a)}</b>
                          <JaugeDuSeuil jauge={jauge} className="min-w-16 flex-1" />
                        </span>
                        <span className="sr-only">{l.seuil(a)}</span>
                      </td>
                      <td className={cn('px-4 py-3', jauge?.sonne ? 'font-medium text-destructive' : 'text-muted-foreground')}>{l.quand(a)}</td>
                      <td className="px-4 py-3 text-foreground">
                        <span className="line-clamp-2">{l.destinataires(a)}</span>
                      </td>
                      <td className="px-4 py-3 text-foreground">{l.canal(a)}</td>
                      <td className="px-4 py-3 tabular-nums text-foreground">{l.delai(a)}</td>
                      <td className="px-2 py-1 text-right">{menu(a)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <p className="text-xs text-pretty text-muted-foreground">{t('note')}</p>

      {recents.length > 0 ? (
        <section aria-labelledby="alertes-recentes" className="pt-3 max-lg:hidden">
          <h2 id="alertes-recentes" className="mb-2.5 text-corps font-semibold">
            {t('recents')}
          </h2>
          <ul className="divide-y divide-border rounded-xl border border-border bg-card text-sm">
            {recents.map((r) => (
              <li key={`${r.alerte.id}-${r.at}`} className="flex min-h-11 items-center gap-4 px-4">
                <span className="w-28 flex-none tabular-nums text-muted-foreground">{f.jourMois(r.at)}</span>
                <span className="w-56 min-w-0 shrink truncate font-medium">{l.titre(r.alerte)}</span>
                <span className="w-24 flex-none text-right font-semibold tabular-nums">{l.chiffre(r.alerte.metric, r.value, { seuil: r.alerte.threshold, devise: r.alerte.currency })}</span>
                {/* TCK-2868 — ce qui est parti : le canal et le nombre de personnes prévenues (journal du déclenchement). */}
                <span className="min-w-0 flex-1 truncate text-muted-foreground" data-slot="suite-du-declenchement">
                  {r.channel && (CANAUX_D_ALERTE as readonly string[]).includes(r.channel)
                    ? r.n !== null
                      ? t('suite', { canal: l.nomDuCanal(r.channel), n: r.n })
                      : l.nomDuCanal(r.channel)
                    : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {edition && bureau ? (
        <PanneauDroit open={edition.ouverte} onOpenChange={(o) => (o ? null : fermer())} titre={titreDuFormulaire}>
          {formulaire}
        </PanneauDroit>
      ) : null}
      {edition && !bureau ? (
        <FeuilleDuBas open={edition.ouverte} onOpenChange={(o) => (o ? null : fermer())} titre={titreDuFormulaire}>
          {formulaire}
        </FeuilleDuBas>
      ) : null}
    </div>
  );
}

/** Le trait vertical est le seuil (maquette `JaugeSeuil`) ; sans valeur actuelle, pas de jauge. */
function JaugeDuSeuil({ jauge, className }: { readonly jauge: Jauge | null; readonly className?: string }) {
  if (!jauge) return <span className={cn('block h-1.5', className)} aria-hidden="true" />;
  return (
    <span className={cn('relative block h-1.5 rounded-full bg-muted', className)} aria-hidden="true" data-slot="jauge" data-part={Math.round(jauge.part)}>
      <span className={cn('absolute inset-y-0 left-0 rounded-full', jauge.sonne ? 'bg-destructive' : 'bg-success')} style={{ width: `${jauge.part}%` }} />
      <span className="absolute -inset-y-1 w-0.5 rounded-full bg-foreground" style={{ left: `${jauge.seuil}%` }} data-slot="trait-du-seuil" />
    </span>
  );
}

/** Ce que le formulaire règle : `seuil` et `delai` y sont du TEXTE, comme on les tape. */
interface ReglageDAlerte {
  readonly metric: MetriqueDAlerte;
  readonly operator: ThresholdAlert['operator'];
  readonly seuil: string;
  readonly severity: Severity;
  readonly delai: string;
  /** `[]` : tous les destinataires de la mesure. */
  readonly destinataires: number[];
  readonly channel: AlertChannel;
}

function reglageDe(alerte: ThresholdAlert | null): ReglageDAlerte {
  return {
    metric: (METRIQUES_D_ALERTE as readonly string[]).includes(alerte?.metric ?? '') ? (alerte!.metric as MetriqueDAlerte) : 'unpaid_rate_percent',
    operator: alerte?.operator ?? '>',
    seuil: alerte ? String(alerte.threshold) : '10',
    severity: alerte && (SEVERITIES as readonly string[]).includes(alerte.severity) ? alerte.severity : 'warning',
    delai: String(alerte?.cooldown_hours ?? 24),
    destinataires: alerte?.recipient_ids ?? [],
    channel: alerte?.channel ?? 'email',
  };
}

const memesPersonnes = (a: readonly number[], b: readonly number[]) => memeValeurLue([...a].sort((x, y) => x - y), [...b].sort((x, y) => x - y));

/** « 7,5 » et « 7.5 », ou les mêmes personnes dans un autre ordre : le même réglage. */
function memeReglage(cle: string, a: ReglageDAlerte[keyof ReglageDAlerte], b: ReglageDAlerte[keyof ReglageDAlerte]): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return memesPersonnes(a, b);
  if (cle === 'seuil' || cle === 'delai') return memeValeurLue(lireNombre(String(a).trim(), false), lireNombre(String(b).trim(), false));
  return memeValeurLue(a, b);
}

/** Créer ou modifier une alerte : les cinq champs de l'API, et (TCK-2868) qui est prévenu et par quel canal. */
function FormulaireDAlerte({
  alerte,
  apercus,
  onEnregistree,
}: {
  readonly alerte: ThresholdAlert | null;
  readonly apercus?: Apercus;
  readonly onEnregistree: (a: ThresholdAlert) => void;
}) {
  const l = useLectureDAlerte();
  const t = useTranslations('rapports.alertes');
  const tA = useTranslations('dashboard.alerts');
  const tMetric = useTranslations('dashboard.kpis.metrics');
  const id = useId();
  // P330.04 (ADR-0153) — `alerte` se relit à l'ouverture : un champ non touché la suit, un champ touché changé entre-temps
  // se dit, et la modification n'envoie que ce qui change.
  const saisie = useSaisieRelue<ReglageDAlerte>(reglageDe(alerte), memeReglage);
  const { metric, operator, seuil: threshold, severity, delai: cooldownHours, channel } = saisie.valeurs;
  // TCK-2868 — « Qui est prévenu » : le choix (`[]` = tous) parmi les destinataires possibles de la mesure, relus à
  // chaque changement de mesure ; un choix qui n'en fait plus partie est retiré (l'API le refuserait).
  const [candidats, setCandidats] = useState<{ id: number; name: string | null }[] | null>(
    alerte?.recipient_candidates && alerte.recipient_candidates.length > 0 && alerte.metric === metric ? alerte.recipient_candidates : null,
  );
  /** Les possibles RELUS à l'API : une lecture en échec ne retire personne du choix. */
  const [possibles, setPossibles] = useState<ReadonlySet<number> | null>(null);
  const recipientIds = possibles === null ? saisie.valeurs.destinataires : saisie.valeurs.destinataires.filter((x) => possibles.has(x));
  // P343.03 (TCK-3965) — tant que ni la mesure ni le choix ne sont touchés, le choix enregistré reste tel quel : retirer
  // de lui-même les destinataires partis envoyait `null`, soit « tous », pour un simple changement de seuil.
  const choixTouche = saisie.modifies.has('metric') || saisie.modifies.has('destinataires');
  const tousPartis = !choixTouche && saisie.valeurs.destinataires.length > 0 && recipientIds.length === 0;
  const [error, setError] = useState<string | null>(null);

  const nomDuCandidat = (x: number) =>
    candidats?.find((c) => c.id === x)?.name ?? alerte?.recipients?.users.find((u) => u.id === x)?.name ?? t('sansNom');

  useEffect(() => {
    let actif = true;
    void recipientCandidatesAction(metric).then((res) => {
      if (!actif) return;
      if (!res.ok) {
        setCandidats((c) => c ?? []);
        return;
      }
      setCandidats(res.data);
      setPossibles(new Set(res.data.map((c) => c.id)));
    });
    return () => {
      actif = false;
    };
  }, [metric]);
  const [isPending, startTransition] = useTransition();

  const metricItems = METRIQUES_D_ALERTE.map((m) => ({ value: m, label: tMetric(m) }));
  const operatorItems = OPERATORS.map((o) => ({ value: o.value, label: tA(`operators.${o.key}`) }));

  function enregistrer() {
    setError(null);
    // ADR-0135 — des champs TEXTE (profils `decimal`, `entier`) : « 7,5 » se lit 7.5, et les bornes que le
    // navigateur tenait en `type="number"` (délai de 1 à 720 h) se jugent ici.
    const parsed = lireNombre(threshold.trim(), false);
    if (typeof parsed !== 'number') {
      setError(tA('invalidThreshold'));
      return;
    }
    const delai = cooldownHours.trim() === '' ? 24 : lireNombre(cooldownHours.trim());
    if (typeof delai !== 'number' || !Number.isInteger(delai) || delai < 1 || delai > 720) {
      setError(tA('invalidCooldown'));
      return;
    }
    const input = {
      metric,
      operator,
      threshold: parsed,
      severity,
      cooldown_hours: delai,
      // Vide = tous.
      recipient_ids: recipientIds.length > 0 ? recipientIds : null,
      channel,
    };
    const { modifies } = saisie;
    // Un choix que la mesure n'admet plus part aussi : l'API re-juge le choix gardé sur la mesure NOUVELLE (TCK-2866).
    const changes: Partial<ThresholdAlertInput> = alerte
      ? {
          ...(modifies.has('metric') ? { metric } : {}),
          ...(modifies.has('operator') ? { operator } : {}),
          ...(modifies.has('seuil') ? { threshold: parsed } : {}),
          ...(modifies.has('severity') ? { severity } : {}),
          ...(modifies.has('delai') ? { cooldown_hours: delai } : {}),
          ...(choixTouche && !memesPersonnes(recipientIds, alerte.recipient_ids ?? []) ? { recipient_ids: input.recipient_ids } : {}),
          ...(modifies.has('channel') ? { channel } : {}),
        }
      : {};
    if (alerte && Object.keys(changes).length === 0) {
      onEnregistree(alerte);
      return;
    }
    startTransition(async () => {
      const res = alerte ? await updateThresholdAlertAction(alerte.id, changes, espaceDeLOnglet()) : await createThresholdAlertAction(input, espaceDeLOnglet());
      if (!res.ok) {
        setError(res.message || (alerte ? t('modificationEchec') : tA('createError')));
        return;
      }
      onEnregistree(res.data);
    });
  }

  return (
    <form
      className="space-y-4"
      data-slot="formulaire-alerte"
      onSubmit={(e) => {
        e.preventDefault();
        enregistrer();
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-metric`}>{tA('metric')}</Label>
        <Select value={metric} onValueChange={(v) => saisie.saisir('metric', (v ?? metric) as MetriqueDAlerte)} items={metricItems}>
          <SelectTrigger id={`${id}-metric`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {metricItems.map((m) => (
              <SelectItem key={m.value} value={m.value}>
                {m.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {apercus && metric in apercus ? (
          <p className="text-xs text-muted-foreground tabular-nums">{t('valeurActuelle', { valeur: l.chiffre(metric, apercus[metric]) })}</p>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${id}-operator`}>{t('condition')}</Label>
          <Select value={operator} onValueChange={(v) => saisie.saisir('operator', (v ?? operator) as ThresholdAlert['operator'])} items={operatorItems}>
            <SelectTrigger id={`${id}-operator`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {operatorItems.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${id}-threshold`}>{tA('threshold')}</Label>
          <Input
            id={`${id}-threshold`}
            profil="decimal"
            placeholder={t('exempleSeuil')}
            value={threshold}
            onChange={(e) => saisie.saisir('seuil', e.target.value)}
            className="tabular-nums"
          />
        </div>
      </div>
      <div>
        <p id={`${id}-severity`} className="mb-1.5 text-sm font-medium text-foreground">
          {tA('severity')}
        </p>
        {/* TCK-2801 — une sévérité, et une seule : le contrôle segmenté de la maquette, plus des puces. */}
        <Segmente
          idDuLibelle={`${id}-severity`}
          valeur={severity}
          onChange={(v) => saisie.saisir('severity', v)}
          options={SEVERITIES.map((s) => ({ valeur: s, libelle: tA(`severities.${s}`) }))}
        />
      </div>
      {/* TCK-2868 — « Qui est prévenu » : un champ comme « Métrique » (maquette), à choix multiple parmi les
          destinataires possibles de la mesure ; vide, il dit « Tous les administrateurs ». */}
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-destinataires`}>{t('quiEstPrevenu')}</Label>
        <Select<string, true>
          multiple
          value={recipientIds.map(String)}
          onValueChange={(v) => saisie.saisir('destinataires', (v ?? []).map(Number))}
        >
          <SelectTrigger id={`${id}-destinataires`} className="w-full" aria-describedby={tousPartis ? undefined : `${id}-destinataires-aide`} data-slot="destinataires">
            <SelectValue>
              {(choisis: string[]) =>
                choisis.length === 0
                  ? tousPartis
                    ? t('destinatairesCompte', { n: 0 })
                    : t('tousLesAdministrateurs')
                  : choisis.map((x) => nomDuCandidat(Number(x))).join(', ')
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(candidats ?? []).map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {c.name ?? t('sansNom')}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {tousPartis ? null : (
          <p id={`${id}-destinataires-aide`} className="text-xs text-pretty text-muted-foreground">
            {candidats === null ? t('destinatairesChargement') : t('quiEstPrevenuAide')}
          </p>
        )}
      </div>
      <div>
        <p id={`${id}-canal`} className="mb-1.5 text-sm font-medium text-foreground">
          {t('colonnes.canal')}
        </p>
        <Segmente
          idDuLibelle={`${id}-canal`}
          valeur={channel}
          onChange={(v) => saisie.saisir('channel', v)}
          options={CANAUX_D_ALERTE.map((c) => ({ valeur: c, libelle: t(`canalChoix.${c}`) }))}
        />
        {channel !== 'email' ? <p className="mt-1.5 text-xs text-pretty text-muted-foreground">{t('canalWhatsappAide')}</p> : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-cooldown`}>{tA('cooldown')}</Label>
        {/* TCK-2801 — « 24 heures » (maquette) : l'unité écrite à côté du champ, plus dans son libellé. */}
        <div className="flex items-center gap-2">
          <Input
            id={`${id}-cooldown`}
            profil="entier"
            enterKeyHint="done"
            placeholder={t('exempleDelai')}
            value={cooldownHours}
            onChange={(e) => saisie.saisir('delai', e.target.value)}
            aria-describedby={`${id}-cooldown-unite ${id}-cooldown-hint`}
            className="w-24 tabular-nums"
          />
          <span id={`${id}-cooldown-unite`} className="text-sm text-foreground">
            {t('uniteHeures')}
          </span>
        </div>
        <p id={`${id}-cooldown-hint`} className="text-xs text-pretty text-muted-foreground">
          {t('relueToutesLesHeures')}
        </p>
      </div>
      {alerte && saisie.changees.size > 0 ? (
        <VersionChangeeAilleurs
          version={[l.titre(alerte), l.severite(alerte.severity), l.destinataires(alerte), l.canal(alerte), l.delai(alerte)].join(' · ')}
          champId={`${id}-threshold`}
          onRepartir={saisie.annuler}
        />
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="h-11 w-full" disabled={isPending}>
        {isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
        {alerte ? t('enregistrer') : tA('create')}
      </Button>
    </form>
  );
}
