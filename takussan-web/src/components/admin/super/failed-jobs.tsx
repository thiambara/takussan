'use client';

import { useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronRight, Inbox, RotateCw, Trash2 } from 'lucide-react';

import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import { RecapitulatifDuGeste } from '@/components/admin/super/briques/RecapitulatifDuGeste';
import { Pagination } from '@/components/console/Pagination';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { PanneauDroit } from '@/components/ui/panneau-droit';
import { PuceDeFiltre } from '@/components/ui/puce-de-filtre';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { ApiError } from '@/lib/api';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { deleteFailedJob, retryAllFailedJobs, retryFailedJob } from '@/lib/queries/super-admin';
import { clesDeLaSante, optionsDeLaSante } from '@/lib/queries/super-admin-sante';
import { cn } from '@/lib/utils';
import type { FailedJob, FailedJobGroup, FailedJobKind } from '@/types/super-admin';

// TCK-3073 — par son fichier : l'état de lecture de la console (« Réservé », ou gris avec « Réessayer »).
import { EtatDeLecture } from './briques/PageDeConsole';
import { REQUETE_TELEPHONE } from './sante/EnTeteDeLaSante';
import { nomCourt, useLibellesDeSante } from './sante/libelles';
import { NomTechnique, Pastille } from './sante/pieces';

/** La phrase à retaper pour une purge. Non traduite, comme les phrases de `AgencyModerationCard`. */
const DELETE_PHRASE = 'SUPPRIMER';
/** La valeur du filtre « Toutes les files » : la liste de Base UI ne prend pas la chaîne vide pour une option. */
const TOUTES_LES_FILES = '__toutes__';
/** Idem pour le rejeu en lot. */
const RETRY_ALL_PHRASE = 'REJOUER';

/** Le refus de TCK-3071 : la tâche s'applique une fois (argent, envoi). */
const REPLAY_UNSAFE = 'failed_job.replay_unsafe';

/** Une tâche est sûre à rejouer SEULEMENT si le catalogue le dit : `unknown` se traite comme `unsafe` (TCK-3071). */
const estSure = (job: Pick<FailedJobKind, 'replay'>) => job.replay === 'safe';

/** Un échec choisi : son identifiant, et ce que la liste en sait déjà (type, file). */
interface EchecChoisi {
  readonly id: number;
  readonly job: FailedJobKind;
  readonly file: string | null;
  readonly technique: string | null;
}

type GesteDemande =
  | { readonly kind: 'retry'; readonly echec: EchecChoisi; readonly force: boolean }
  | { readonly kind: 'delete'; readonly echec: EchecChoisi }
  | { readonly kind: 'retry-all' };

/**
 * TCK-3072 (décision 3a de l'audit 13) — l'onglet **Tâches en échec** de Santé : groupées par type, nommées en mots,
 * sûres ou non à rejouer.
 *
 *  · en-tête « N tâches en échec · K types · plus ancienne il y a … », filtre File, « Rejouer N tâches sûres… » ;
 *  · une ligne par type (nom lisible, nom technique en petit, échecs, file, dernier échec, première ligne
 *    d'exception, « Sûre à rejouer » / « Non sûre à rejouer ») ; dépliée, ses échecs ; un échec ouvre le panneau de
 *    détail (exception et contenu ENTIERS, chargés à l'ouverture) ;
 *  · « Une par une » garde la liste à plat paginée de TCK-365.
 *
 * Tous les gestes passent par `RecapitulatifDuGeste` (TCK-3070 : effet dit avant le second facteur) :
 *  · une tâche `unsafe` (ou `unknown`) n'offre JAMAIS « Rejouer » nu — seulement « Rejouer quand même… », avec
 *    l'avertissement, qui envoie `force: true` ;
 *  · « Rejouer N tâches sûres… » et « Supprimer… » exigent la phrase à retaper ; `retry-all` n'emporte ni les
 *    `unsafe` ni les `unknown` (TCK-3071), et le récapitulatif dit combien seront laissées.
 *
 * Au téléphone (sous `md`) : lignes de 64 px, feuille du bas, « Rejouer cette tâche » pour une tâche sûre seulement ;
 * « Tout rejouer » et « Supprimer » ne sont pas rendus. Relecture à 60 s (TCK-365).
 */
export function FailedJobsConsole() {
  const t = useTranslations('superAdmin.sante.taches');
  const tAncien = useTranslations('superAdmin.failedJobs');
  const fmt = useFormatteurs();
  const lib = useLibellesDeSante();
  const client = useQueryClient();
  const telephone = useMatchesMedia(REQUETE_TELEPHONE);
  // La page n'est ouverte qu'au `super_admin` (garde de page) ; ses gestes le jugent aussi, pour le jour où elle s'ouvre.
  const peutRejouer = usePeutAgir(GESTE_SUPER_ADMIN);
  const haut = useRef<HTMLDivElement>(null);

  const [file, setFile] = useState<string | null>(null);
  const [vue, setVue] = useState<'types' | 'une-par-une'>('types');
  const [page, setPage] = useState(1);
  const [deplies, setDeplies] = useState<ReadonlySet<string>>(new Set());
  const [choisi, setChoisi] = useState<EchecChoisi | null>(null);
  const [geste, setGeste] = useState<GesteDemande | null>(null);
  const [resultat, setResultat] = useState<string | null>(null);

  // Les comptes (en-tête, bouton de masse, compteur de l'onglet) se lisent TOUJOURS sans filtre : `retry-all`
  // n'en prend aucun.
  const tous = useQuery(optionsDeLaSante.groupes(null));
  const filtres = useQuery(optionsDeLaSante.groupes(file, file !== null));
  const groupes = file === null ? tous : filtres;
  const liste = useQuery(optionsDeLaSante.liste(page, file, vue === 'une-par-une'));

  const invalider = () => client.invalidateQueries({ queryKey: clesDeLaSante.echecs() });

  const donnees = groupes.data;
  const lignes = donnees?.data ?? [];
  const meta = donnees?.meta;
  const toutes = tous.data?.data ?? [];
  const sures = toutes.filter(estSure).reduce((n, g) => n + g.count, 0);
  const nonSures = toutes.filter((g) => !estSure(g)).reduce((n, g) => n + g.count, 0);
  const files = [...new Set(toutes.flatMap((g) => g.queues))].sort();
  const vide = tous.data !== undefined && tous.data.meta.total === 0;

  const nom = (k: Pick<FailedJobKind, 'key' | 'type'>) => lib.tache(k.key, k.type);
  const ilYA = (iso: string | null) => lib.ecart(iso, new Date().toISOString());

  const choisirDansLeGroupe = (g: FailedJobGroup, id: number) =>
    setChoisi({ id, job: g, file: g.queues[0] ?? null, technique: g.type });

  const basculer = (cle: string) =>
    setDeplies((d) => {
      const n = new Set(d);
      if (n.has(cle)) n.delete(cle);
      else n.add(cle);
      return n;
    });

  const enTete = meta ? (
    <p className={cn('min-w-[15rem] flex-1 text-[0.9375rem] text-foreground', telephone && 'text-sm')} data-testid="en-tete-des-echecs">
      <strong className="font-semibold">{t('compte.total', { count: meta.total })}</strong>
      <span className="text-muted-foreground">
        {' · '}
        {t('compte.types', { count: meta.types })}
        {meta.oldest_failed_at ? <> · {t('compte.plusAncienne', { duree: ilYA(meta.oldest_failed_at) ?? '—' })}</> : null}
      </span>
    </p>
  ) : null;

  const pastilleRejeu = (job: Pick<FailedJobKind, 'replay'>) =>
    estSure(job) ? (
      <Pastille ton="succes" data-testid="rejeu-sur">
        {t('rejeu.sure')}
      </Pastille>
    ) : (
      <Pastille ton="alerte" point data-testid="rejeu-non-sur">
        {job.replay === 'unknown' ? t('rejeu.inconnue') : t('rejeu.nonSure')}
      </Pastille>
    );

  /* ─────────────── Les gestes ─────────────── */

  const recapitulatif = geste ? (
    geste.kind === 'retry-all' ? (
      <RecapitulatifDuGeste
        ouvert
        surChangementOuvert={(o) => !o && setGeste(null)}
        titre={t('gestes.toutRejouer.titre', { count: sures })}
        effet={<p>{t('gestes.toutRejouer.effet', { count: sures })}</p>}
        avertissement={nonSures > 0 ? <p data-testid="non-sures-laissees">{t('gestes.toutRejouer.laissees', { count: nonSures })}</p> : undefined}
        libelleConfirmer={t('gestes.toutRejouer.verbe', { count: sures })}
        ton="primary"
        phraseARetaper={RETRY_ALL_PHRASE}
        repliDErreur={tAncien('retryAllError')}
        surConfirmer={() => retryAllFailedJobs()}
        surSucces={(r) => {
          setResultat(t('gestes.toutRejouer.resultat', { count: r.data.retried, laissees: r.data.skipped_unsafe }));
          setPage(1);
          // Retour en tête : le lot vide la liste sous le curseur.
          haut.current?.scrollIntoView?.({ block: 'start' });
          return invalider();
        }}
      />
    ) : geste.kind === 'retry' ? (
      <RecapitulatifDuGeste
        // Une autre clé quand l'API refuse : le récapitulatif repart propre sur la seconde question.
        key={geste.force ? 'force' : 'sure'}
        ouvert
        surChangementOuvert={(o) => !o && setGeste(null)}
        titre={t('gestes.rejouer.titre', { nom: nom(geste.echec.job) })}
        effet={<p>{geste.echec.file ? t('gestes.rejouer.effet', { file: lib.file(geste.echec.file) }) : t('gestes.rejouer.effetSansFile')}</p>}
        avertissement={geste.force ? <p data-testid="avertissement-non-sure">{t('gestes.rejouer.avertissement')}</p> : undefined}
        libelleConfirmer={geste.force ? t('gestes.rejouer.quandMeme') : t('gestes.rejouer.verbe')}
        ton={geste.force ? 'destructive' : 'primary'}
        repliDErreur={tAncien('retryError')}
        surConfirmer={() => (geste.force ? retryFailedJob(geste.echec.id, { force: true }) : retryFailedJob(geste.echec.id))}
        // Le catalogue a pu changer entre la lecture et le geste : un 409 `replay_unsafe` pose la seconde question.
        surErreur={(err) => {
          if (!geste.force && err instanceof ApiError && err.status === 409 && err.codeMetier === REPLAY_UNSAFE) {
            setGeste({ ...geste, force: true });
            return true;
          }
          return false;
        }}
        surSucces={() => {
          setChoisi(null);
          return invalider();
        }}
      />
    ) : (
      <RecapitulatifDuGeste
        ouvert
        surChangementOuvert={(o) => !o && setGeste(null)}
        titre={t('gestes.supprimer.titre', { nom: nom(geste.echec.job) })}
        effet={<p>{t('gestes.supprimer.effet', { id: geste.echec.id })}</p>}
        libelleConfirmer={t('gestes.supprimer.verbe')}
        ton="destructive"
        phraseARetaper={DELETE_PHRASE}
        repliDErreur={tAncien('deleteError')}
        surConfirmer={() => deleteFailedJob(geste.echec.id)}
        surSucces={() => {
          setChoisi(null);
          return invalider();
        }}
      />
    )
  ) : null;

  const rejouer = (echec: EchecChoisi) => setGeste({ kind: 'retry', echec, force: !estSure(echec.job) });

  /* ─────────────── Le rendu ─────────────── */

  const barre = (
    <div className={cn('flex flex-wrap items-center gap-3', telephone && 'px-4 pt-4')}>
      {enTete}
      {!telephone ? (
        <>
          <Select
            value={file ?? TOUTES_LES_FILES}
            onValueChange={(v) => {
              if (v === null) return;
              setFile(v === TOUTES_LES_FILES ? null : v);
              setPage(1);
            }}
            items={[{ value: TOUTES_LES_FILES, label: t('toutesLesFiles') }, ...files.map((f) => ({ value: f, label: lib.file(f) }))]}
          >
            <SelectTrigger size="sm" aria-label={t('filtreFile')} className="bg-card">
              <span className="text-muted-foreground">{t('filtreFile')}</span>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TOUTES_LES_FILES}>{t('toutesLesFiles')}</SelectItem>
              {files.map((f) => (
                <SelectItem key={f} value={f}>
                  {lib.file(f)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {peutRejouer ? (
            <Button type="button" variant="outline" size="sm" disabled={sures === 0} onClick={() => setGeste({ kind: 'retry-all' })}>
              <RotateCw className="size-3.5" aria-hidden="true" />
              {t('toutRejouer', { count: sures })}
            </Button>
          ) : null}
        </>
      ) : null}
    </div>
  );

  const vues = !telephone ? (
    <div role="group" aria-label={t('vues.libelle')} className="flex gap-2">
      <PuceDeFiltre taille="sm" active={vue === 'types'} onClick={() => setVue('types')}>
        {t('vues.parType')}
      </PuceDeFiltre>
      <PuceDeFiltre taille="sm" active={vue === 'une-par-une'} onClick={() => setVue('une-par-une')}>
        {t('vues.uneParUne')}
      </PuceDeFiltre>
    </div>
  ) : null;

  const panneauOuvert = !telephone && choisi !== null;

  const tableDesTypes = (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className={cn('w-full table-fixed text-[0.8125rem]', panneauOuvert ? 'min-w-[27.5rem]' : 'min-w-[53.75rem]')} data-testid="types-en-echec">
        <caption className="sr-only">{tAncien('tableCaption')}</caption>
        <thead>
          <tr className="h-10 border-b border-border text-left text-[0.6875rem] tracking-[0.05em] text-muted-foreground uppercase [&>th]:font-semibold">
            <th scope="col" className={cn('px-3 pl-4', !panneauOuvert && 'w-[16.875rem]')}>{t('colonnes.tache')}</th>
            <th scope="col" className="w-[4.5rem] px-3 text-right">{t('colonnes.echecs')}</th>
            {panneauOuvert ? null : (
              <>
                <th scope="col" className="w-[7.25rem] px-3">{t('colonnes.file')}</th>
                <th scope="col" className="w-[7.5rem] px-3">{t('colonnes.dernier')}</th>
                <th scope="col" className="px-3">{t('colonnes.exception')}</th>
              </>
            )}
            <th scope="col" className="w-[10.625rem] px-3 pr-4">{t('colonnes.rejeu')}</th>
          </tr>
        </thead>
        <tbody>
          {lignes.map((g) => {
            const cle = g.type ?? '';
            const ouvert = deplies.has(cle);
            const actif = choisi !== null && g.latest_ids.includes(choisi.id);
            const colonnes = panneauOuvert ? 3 : 6;
            return (
              <FragmentDeGroupe key={cle}>
                <tr
                  data-testid={`type-${g.key ?? nomCourt(g.type ?? 'inconnu')}`}
                  aria-expanded={ouvert}
                  tabIndex={0}
                  onClick={() => basculer(cle)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      basculer(cle);
                    }
                  }}
                  className={cn('h-11 cursor-pointer border-b border-border outline-none hover:bg-muted/40 focus-visible:bg-muted/50', actif && 'bg-primary/[0.06]')}
                >
                  <td className="px-3 pl-4">
                    <span className="flex items-center gap-2">
                      <ChevronDown className={cn('size-4 flex-none text-muted-foreground transition-transform', !ouvert && '-rotate-90')} aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block truncate leading-tight font-medium text-foreground">{nom(g)}</span>
                        {g.type ? <NomTechnique>{nomCourt(g.type)}</NomTechnique> : null}
                      </span>
                    </span>
                  </td>
                  <td className="px-3 text-right font-semibold text-foreground tabular-nums">{fmt.nombre(g.count)}</td>
                  {panneauOuvert ? null : (
                    <>
                      <td className="truncate px-3 text-foreground">{g.queues.map(lib.file).join(', ')}</td>
                      <td className="truncate px-3 text-foreground tabular-nums">{quandCourt(g.last_failed_at, fmt)}</td>
                      <td className="truncate px-3 text-muted-foreground" title={g.exception_first_line}>
                        {g.exception_first_line}
                      </td>
                    </>
                  )}
                  <td className="px-3 pr-4">{pastilleRejeu(g)}</td>
                </tr>
                {ouvert
                  ? g.latest_ids.map((id, i) => (
                      <tr key={id} className="h-9 bg-muted/30 text-xs" data-testid={`echec-${id}`}>
                        <td className="border-b border-border pr-3 pl-[2.875rem] text-muted-foreground" colSpan={panneauOuvert ? 2 : 3}>
                          {i === 0 && g.last_failed_at
                            ? t('echec.dernier', { id, quand: quandCourt(g.last_failed_at, fmt) })
                            : i === g.latest_ids.length - 1 && g.count === g.latest_ids.length && g.first_failed_at
                              ? t('echec.premier', { id, quand: quandCourt(g.first_failed_at, fmt) })
                              : t('echec.numero', { id })}
                        </td>
                        {panneauOuvert ? null : (
                          <td className="truncate border-b border-border px-3 text-muted-foreground" colSpan={colonnes - 4}>
                            {g.exception_first_line}
                          </td>
                        )}
                        <td className="border-b border-border px-3 pr-4">
                          <button
                            type="button"
                            onClick={() => choisirDansLeGroupe(g, id)}
                            className="flex items-center gap-0.5 rounded-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
                          >
                            {t('echec.detail')}
                            <ChevronRight className="size-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))
                  : null}
                {ouvert && g.count > g.latest_ids.length ? (
                  <tr className="h-9 bg-muted/30 text-xs">
                    <td className="border-b border-border pr-3 pl-[2.875rem] text-muted-foreground" colSpan={colonnes}>
                      {t('echec.autres', { count: g.count - g.latest_ids.length })}
                    </td>
                  </tr>
                ) : null}
              </FragmentDeGroupe>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const listeAPlat = (
    <EtatDeLecture
      chargement={liste.isPending}
      erreur={liste.data ? null : liste.error}
      donnee={liste.data}
      onRetry={() => void liste.refetch()}
      quoi="liste"
      lignesDeSquelette={5}
      classeDeLigne="h-10"
    >
      <div className="space-y-4">
        <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="liste-a-plat">
          {(liste.data?.data ?? []).map((job: FailedJob) => (
            <li key={job.id} data-testid={`failed-job-${job.id}`} className="flex min-h-11 items-center gap-3 px-4 py-2 text-[0.8125rem]">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-foreground">{nom(job.job)}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {lib.file(job.queue)} · {fmt.dateTime(job.failed_at)} · {job.exception_first_line}
                </span>
              </span>
              {pastilleRejeu(job.job)}
              <button
                type="button"
                onClick={() => setChoisi({ id: job.id, job: job.job, file: job.queue, technique: job.job.type })}
                className="flex flex-none items-center gap-0.5 rounded-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
              >
                {t('echec.detail')}
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        <Pagination page={page} lastPage={liste.data?.meta.last_page ?? 1} onChange={setPage} />
      </div>
    </EtatDeLecture>
  );

  const telephoneListe = (
    <div>
      <ul className="divide-y divide-border border-y border-border bg-card" data-testid="types-en-echec">
        {lignes.map((g) => {
          const id = g.latest_ids[0];
          return (
            <li key={g.type ?? ''}>
              <button
                type="button"
                data-testid={`type-${g.key ?? nomCourt(g.type ?? 'inconnu')}`}
                disabled={id === undefined}
                onClick={() => id !== undefined && choisirDansLeGroupe(g, id)}
                className={cn(
                  'flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left outline-none focus-visible:bg-muted/50',
                  choisi !== null && g.latest_ids.includes(choisi.id) && 'bg-primary/[0.06]',
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] font-semibold text-foreground">{nom(g)}</span>
                  <span className="block truncate text-[0.8125rem] text-muted-foreground">
                    {t('telephone.resume', { count: g.count, quand: quandCourt(g.last_failed_at, fmt), file: g.queues.map(lib.file).join(', ') })}
                  </span>
                  <span className="mt-1 block">{pastilleRejeu(g)}</span>
                </span>
                <ChevronRight className="size-4 flex-none text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="px-4 py-4 text-[0.8125rem] text-muted-foreground">{t('telephone.auBureau')}</p>
    </div>
  );

  return (
    <div ref={haut} className={cn('space-y-4', telephone && '-mx-4 space-y-0', panneauOuvert && 'xl:mr-[30rem]')}>
      <EtatDeLecture
        chargement={groupes.isPending}
        erreur={groupes.data ? null : groupes.error}
        donnee={groupes.data}
        onRetry={() => void groupes.refetch()}
        quoi="liste"
        lignesDeSquelette={5}
        classeDeLigne="h-11"
        vide={vide}
        etatVide={
          <EmptyState
            icon={<Inbox className="size-8" aria-hidden="true" />}
            title={tAncien('empty_title')}
            description={tAncien('empty_description')}
          />
        }
      >
        <div className={cn('space-y-4', telephone && 'space-y-2')}>
          {barre}
          {resultat ? (
            <p role="status" data-testid="resultat-du-lot" className="rounded-lg border border-border bg-muted/40 px-4 py-2 text-[0.8125rem] text-foreground">
              {resultat}
            </p>
          ) : null}
          {vues}
          {telephone ? telephoneListe : vue === 'types' ? tableDesTypes : listeAPlat}
          {!telephone && vue === 'types' ? <p className="text-xs text-muted-foreground">{t('aide')}</p> : null}
        </div>
      </EtatDeLecture>

      <DetailDEchec
        echec={choisi}
        telephone={telephone}
        surFermer={() => setChoisi(null)}
        surRejouer={peutRejouer ? rejouer : undefined}
        surSupprimer={peutRejouer && !telephone ? (echec) => setGeste({ kind: 'delete', echec }) : undefined}
        pastilleRejeu={pastilleRejeu}
      />

      {recapitulatif}
    </div>
  );
}

function FragmentDeGroupe({ children }: { readonly children: ReactNode }) {
  return <>{children}</>;
}

/** L'heure seule aujourd'hui, le jour et l'heure avant. */
function quandCourt(iso: string | null, fmt: ReturnType<typeof useFormatteurs>): string {
  if (!iso) return '—';
  return new Date(iso).toDateString() === new Date().toDateString() ? fmt.heure(iso) : `${fmt.jourMois(iso)} ${fmt.heure(iso)}`;
}

/**
 * Le détail d'UN échec : panneau latéral au bureau (non modal dès `xl`), feuille du bas au téléphone. Exception et
 * contenu ENTIERS, chargés à l'ouverture seulement (la liste les tronque à 1024 caractères, TCK-365) ; l'avertissement
 * de l'API (`warning`) est rendu tel quel.
 */
function DetailDEchec({
  echec,
  telephone,
  surFermer,
  surRejouer,
  surSupprimer,
  pastilleRejeu,
}: {
  readonly echec: EchecChoisi | null;
  readonly telephone: boolean;
  readonly surFermer: () => void;
  readonly surRejouer?: (echec: EchecChoisi) => void;
  readonly surSupprimer?: (echec: EchecChoisi) => void;
  readonly pastilleRejeu: (job: Pick<FailedJobKind, 'replay'>) => ReactNode;
}) {
  const t = useTranslations('superAdmin.sante.taches');
  const tAncien = useTranslations('superAdmin.failedJobs');
  const tCommun = useTranslations('common.actions');
  const fmt = useFormatteurs();
  const lib = useLibellesDeSante();
  const detail = useQuery(optionsDeLaSante.detail(echec?.id ?? null));
  const job = detail.data?.data;
  const sure = echec ? estSure(echec.job) : false;
  const titre = echec ? lib.tache(echec.job.key, echec.job.type) : '';
  const lignesDeTrace = job ? job.exception.split('\n').length : 0;

  const corps = echec ? (
    <div className="space-y-4 text-sm" data-testid="detail-d-echec">
      {echec.technique && !telephone ? <NomTechnique className="-mt-2">{echec.technique}</NomTechnique> : null}
      {pastilleRejeu(echec.job)}
      {detail.isPending ? (
        <p className="text-muted-foreground">{t('detail.chargement')}</p>
      ) : detail.isError ? (
        <p className="text-muted-foreground">{tAncien('detailError')}</p>
      ) : job ? (
        <>
          <dl className="space-y-1.5 text-[0.8125rem]">
            <div className="flex gap-2">
              <dt className="w-20 flex-none text-muted-foreground">{t('detail.file')}</dt>
              <dd className="text-foreground">{lib.file(job.queue)}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-20 flex-none text-muted-foreground">{t('detail.quand')}</dt>
              <dd className="text-foreground tabular-nums">{fmt.dateTime(job.failed_at)}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-20 flex-none text-muted-foreground">{t('detail.numero')}</dt>
              <dd className="text-foreground tabular-nums">{job.id}</dd>
            </div>
          </dl>
          <div>
            <p className="mb-1.5 text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">{t('detail.ceQuiAEchoue')}</p>
            <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-[0.8125rem] leading-snug text-foreground">{job.exception_first_line}</p>
          </div>
          {!sure ? (
            <p className="rounded-lg border border-warning/30 bg-warning/[0.08] px-3 py-2 text-[0.8125rem] leading-snug text-foreground">
              {telephone ? t('detail.nonSureTelephone') : t('detail.nonSure')}
            </p>
          ) : null}
          {detail.data?.warning ? <p className="text-xs text-muted-foreground">{detail.data.warning}</p> : null}
          <details className="group text-[0.8125rem]">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-foreground [&::-webkit-details-marker]:hidden">
              <ChevronRight className="size-3.5 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden="true" />
              {t('detail.trace')} <span className="font-normal text-muted-foreground">· {t('detail.lignes', { count: lignesDeTrace })}</span>
            </summary>
            <pre data-testid="failed-job-exception" className="mt-2 max-h-80 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs whitespace-pre-wrap break-all text-foreground">
              {job.exception}
            </pre>
          </details>
          {telephone ? null : (
            <details className="group text-[0.8125rem]">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-foreground [&::-webkit-details-marker]:hidden">
                <ChevronRight className="size-3.5 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden="true" />
                {t('detail.contenu')}
              </summary>
              <pre data-testid="failed-job-payload" className="mt-2 max-h-80 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs whitespace-pre-wrap break-all text-foreground">
                {job.payload}
              </pre>
            </details>
          )}
        </>
      ) : null}
    </div>
  ) : null;

  if (telephone) {
    return (
      <FeuilleDuBas
        open={echec !== null}
        onOpenChange={(o) => !o && surFermer()}
        titre={titre}
        pied={
          echec && sure && surRejouer ? (
            <Button type="button" size="xl" className="flex-1" onClick={() => surRejouer(echec)}>
              <RotateCw className="size-4" aria-hidden="true" />
              {t('detail.rejouerCetteTache')}
            </Button>
          ) : (
            <Button type="button" size="xl" variant="outline" className="flex-1" onClick={surFermer}>
              {tCommun('close')}
            </Button>
          )
        }
      >
        {corps ?? <span />}
      </FeuilleDuBas>
    );
  }

  return (
    <PanneauDroit
      open={echec !== null}
      onOpenChange={(o) => !o && surFermer()}
      titre={titre}
      data-testid="panneau-d-echec"
      pied={
        echec ? (
          <div className="flex w-full gap-2">
            {surRejouer ? (
              <Button type="button" className="flex-1" variant={sure ? 'default' : 'outline'} onClick={() => surRejouer(echec)}>
                <RotateCw className="size-3.5" aria-hidden="true" />
                {sure ? t('detail.rejouer') : t('detail.rejouerQuandMeme')}
              </Button>
            ) : null}
            {surSupprimer ? (
              <Button type="button" variant="destructive" onClick={() => surSupprimer(echec)}>
                <Trash2 className="size-3.5" aria-hidden="true" />
                {t('detail.supprimer')}
              </Button>
            ) : null}
          </div>
        ) : undefined
      }
    >
      {corps ?? <span />}
    </PanneauDroit>
  );
}
