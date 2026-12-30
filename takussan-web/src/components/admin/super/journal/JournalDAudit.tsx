'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ChevronRight, Download, Eye, Loader2, SearchX } from 'lucide-react';

import { EtatDeLecture, Geste, PageDeConsole, useAutorisation } from '@/components/admin/super/briques';
import { AvantApres } from '@/components/admin/super/briques/RecapitulatifDuGeste';
import {
  useLibelleDEvenement,
  useLibelleDeChamp,
  useNomDObjet,
  usePhraseDAction,
  useValeurDuJournal,
} from '@/components/admin/super/PhraseDAction';
import { useMotifDAudit } from '@/components/admin/MotifDAudit';
import { lienPermis } from '@/components/admin/super/accueil/liens';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { Pagination } from '@/components/console/Pagination';
import { Button } from '@/components/ui/button';
import { Combobox, type OptionDeListe } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { PanneauDroit } from '@/components/ui/panneau-droit';
import { PuceDeFiltre, RangeeDePuces } from '@/components/ui/puce-de-filtre';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { ApiError } from '@/lib/api';
import { FAMILLES_DU_JOURNAL, commenceParUneVoyelle, motifDesProprietes, type ActiviteNommee } from '@/lib/audit-events';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import {
  downloadAuditLogExport,
  exportAuditLog,
  fetchAuditLog,
  fetchSuperAdminListing,
  type AuditLogExport,
  type AuditLogFilterParams,
  type PageDuJournalDAudit,
} from '@/lib/queries/super-admin';
import { fetchGlobalSearch } from '@/lib/queries/super-admin-coque';
import { nomAffichable } from '@/lib/identite';
import { cn } from '@/lib/utils';

/**
 * TCK-3077 — **le journal d'audit en phrases** (`/super-admin/audit`, super_admin seul — la garde de page rend
 * « Réservé » à tout autre niveau, sans rien lire) : une phrase par entrée (`PhraseDAction`, celle de l'accueil),
 * groupée par jour ; filtres Famille · Auteur · Objet · Période, l'événement exact sous « Plus de filtres » ; un
 * panneau de détail (qui, quand, objet, avant → après, « Fait en consultant le compte de … », détail technique).
 *
 * Ce qui reste de TCK-601/613 : « Tout le journal · Gestes sensibles » et sa phrase d'aide, l'export CSV des filtres
 * AFFICHÉS par lien signé au seul demandeur (second facteur, « N lignes exportées », refus au-delà de 25 000 lignes
 * dit en clair), le compte, la pagination, les états chargement / vide / erreur.
 */

/** Le geste de `GET admin/audit/export` : aucun déclaré, `super_admin`. */
const GESTE_EXPORT = 'super_admin' as const;

/** Les objets que `filter[subject_type]` comprend (`ActivityLabels::SUBJECT_TYPES`) et que « Aller à » trouve. */
const OBJETS_FILTRABLES = new Set(['user', 'agency', 'property', 'lease']);

/** Les fiches de la console, pour le lien de l'objet (rendu seulement si la route existe et que le geste est porté). */
const FICHES: Readonly<Record<string, (id: number) => string>> = {
  user: (id) => `/super-admin/users/${id}`,
  agency: (id) => `/super-admin/agencies/${id}`,
};

type Periode = 'tout' | 'j7' | 'j30' | 'j90' | 'dates';
const PERIODES: readonly Periode[] = ['tout', 'j7', 'j30', 'j90', 'dates'];
const JOURS_DE_LA_PERIODE: Partial<Record<Periode, number>> = { j7: 7, j30: 30, j90: 90 };

interface Choix {
  readonly id: number;
  readonly label: string;
}
interface ObjetChoisi extends Choix {
  readonly type: string;
}

function ilYaJours(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Le jour (Africa/Dakar = UTC) d'un instant, clé du regroupement. */
function jourDe(instant: string | null): string {
  return instant ? instant.slice(0, 10) : '';
}

/** La recherche différée : une requête quand la saisie se pose, pas à chaque frappe. */
function useDiffere(valeur: string, delai = 250): string {
  const [pose, setPose] = useState(valeur);
  useEffect(() => {
    const minuterie = setTimeout(() => setPose(valeur), delai);
    return () => clearTimeout(minuterie);
  }, [valeur, delai]);
  return pose;
}

function useTitreDuJour() {
  const t = useTranslations('superAdmin.journal.jours');
  const f = useFormatteurs();
  return (jour: string) => {
    const date = `${jour}T12:00:00Z`;
    const libelle = f.date(date, { dateStyle: undefined, weekday: 'long', day: 'numeric', month: 'short' });
    const aujourdhui = new Date().toISOString().slice(0, 10);
    const hier = ilYaJours(1);
    if (jour === aujourdhui) return t('aujourdhui', { date: libelle });
    if (jour === hier) return t('hier', { date: libelle });
    return libelle.charAt(0).toUpperCase() + libelle.slice(1);
  };
}

/* ─────────────────────────────────────────── Filtres ─────────────────────────────────────────── */

function FiltreAuteur({ valeur, onChange }: { readonly valeur: Choix | null; readonly onChange: (c: Choix | null) => void }) {
  const t = useTranslations('superAdmin.journal.filtres');
  const [texte, setTexte] = useState(valeur?.label ?? '');
  const recherche = useDiffere(texte.trim());
  // L'équipe d'abord (la liste des opérateurs), puis tout compte par le moteur de « Aller à ».
  const equipe = useQuery({ queryKey: ['super-admin', 'super-admins'], queryFn: fetchSuperAdminListing, staleTime: 60_000 });
  const comptes = useQuery({
    queryKey: ['super-admin', 'search', recherche],
    queryFn: ({ signal }) => fetchGlobalSearch(recherche, signal),
    enabled: recherche.length >= 2 && recherche !== valeur?.label,
    staleTime: 30_000,
  });
  const operateurs: OptionDeListe[] = (equipe.data?.super_admins ?? []).map((o) => ({
    value: String(o.id),
    label: nomAffichable(o),
    indice: t('equipe'),
  }));
  const idsEquipe = new Set(operateurs.map((o) => o.value));
  const autres: OptionDeListe[] = (comptes.data?.data ?? [])
    .filter((h) => h.type === 'user' && !idsEquipe.has(String(h.id)))
    .map((h) => ({ value: String(h.id), label: h.label, indice: h.sublabel ?? undefined }));
  const options = [...operateurs, ...autres];
  if (valeur && !options.some((o) => o.value === String(valeur.id))) options.push({ value: String(valeur.id), label: valeur.label });

  return (
    <Combobox
      label={t('auteur')}
      placeholder={t('auteurPlaceholder')}
      aucunResultat={t('aucunResultat')}
      options={options}
      value={valeur ? String(valeur.id) : null}
      chargement={comptes.isFetching}
      saisieLibre={{
        texte,
        surSaisie: (suivant) => {
          setTexte(suivant);
          if (suivant === '' && valeur) onChange(null);
        },
      }}
      onChange={(o) => onChange(o ? { id: Number(o.value), label: o.label } : null)}
      className="w-full md:w-[13.5rem]"
    />
  );
}

function FiltreObjet({ valeur, onChange }: { readonly valeur: ObjetChoisi | null; readonly onChange: (c: ObjetChoisi | null) => void }) {
  const t = useTranslations('superAdmin.journal.filtres');
  const [texte, setTexte] = useState(valeur?.label ?? '');
  const recherche = useDiffere(texte.trim());
  const resultats = useQuery({
    queryKey: ['super-admin', 'search', recherche],
    queryFn: ({ signal }) => fetchGlobalSearch(recherche, signal),
    enabled: recherche.length >= 2 && recherche !== valeur?.label,
    staleTime: 30_000,
  });
  const options: OptionDeListe[] = (resultats.data?.data ?? [])
    .filter((h) => OBJETS_FILTRABLES.has(h.type))
    .map((h) => ({ value: `${h.type}:${h.id}`, label: h.label, indice: h.sublabel ?? undefined }));
  if (valeur && !options.some((o) => o.value === `${valeur.type}:${valeur.id}`)) {
    options.push({ value: `${valeur.type}:${valeur.id}`, label: valeur.label });
  }

  return (
    <Combobox
      label={t('objet')}
      placeholder={t('objetPlaceholder')}
      aucunResultat={t('aucunResultat')}
      options={options}
      value={valeur ? `${valeur.type}:${valeur.id}` : null}
      chargement={resultats.isFetching}
      saisieLibre={{
        texte,
        surSaisie: (suivant) => {
          setTexte(suivant);
          if (suivant === '' && valeur) onChange(null);
        },
      }}
      onChange={(o) => {
        if (!o) return onChange(null);
        const [type, id] = o.value.split(':');
        onChange({ type, id: Number(id), label: o.label });
      }}
      className="w-full md:w-[17.5rem]"
    />
  );
}

/* ─────────────────────────────────────────── Lignes ─────────────────────────────────────────── */

function LigneDuJournal({ a, choisie, onOuvrir }: { readonly a: ActiviteNommee; readonly choisie: boolean; readonly onOuvrir: () => void }) {
  const t = useTranslations('superAdmin.journal');
  const phrase = usePhraseDAction();
  const f = useFormatteurs();
  const famille = a.family && t.has(`familles.${a.family}`) ? t(`familles.${a.family}`) : null;
  return (
    <li data-testid={`entree-${a.id}`}>
      <button
        type="button"
        onClick={onOuvrir}
        aria-current={choisie || undefined}
        className={cn(
          'flex w-full items-start gap-3 px-4 py-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring max-md:min-h-16',
          'md:h-11 md:items-center md:gap-4 md:py-0 md:text-ui',
          choisie && 'bg-primary/[0.06] shadow-[inset_2px_0_0_var(--primary)]',
        )}
      >
        <span className="w-[2.75rem] flex-none tabular-nums text-muted-foreground max-md:hidden">{f.heure(a.at)}</span>
        <span className="min-w-0 flex-1">
          <span className="block leading-snug max-md:line-clamp-2 max-md:text-[0.9375rem] md:truncate" data-testid="phrase-d-action">
            {phrase(a)}
          </span>
          {famille ? <span className="mt-0.5 block text-ui text-muted-foreground md:hidden">{famille}</span> : null}
        </span>
        {a.impersonator ? (
          <span className="flex flex-none items-center gap-1 text-xs text-muted-foreground max-md:hidden" title={t('enConsultationTitre')}>
            <Eye className="size-3.5" aria-hidden="true" />
            {t('enConsultation')}
          </span>
        ) : null}
        {famille ? (
          <span className="inline-flex h-[1.375rem] w-[10rem] flex-none items-center justify-center truncate rounded-full bg-foreground/7 px-2 text-detail leading-normal font-medium text-encre-douce max-md:hidden">
            {famille}
          </span>
        ) : null}
        <span className="flex-none pt-0.5 text-ui tabular-nums text-muted-foreground md:hidden">{f.heure(a.at)}</span>
        <ChevronRight className="size-4 flex-none text-muted-foreground max-md:hidden" aria-hidden="true" />
      </button>
    </li>
  );
}

/* ─────────────────────────────────────────── Panneau ─────────────────────────────────────────── */

function Ligne({ libelle, children }: { readonly libelle: string; readonly children: React.ReactNode }) {
  return (
    <div className="flex gap-3 border-b border-border py-2 text-ui last:border-b-0">
      <dt className="w-20 flex-none text-muted-foreground">{libelle}</dt>
      <dd className="min-w-0 flex-1">{children}</dd>
    </div>
  );
}

function PanneauDEntree({
  a,
  onFermer,
  onFiltrerObjet,
}: {
  readonly a: ActiviteNommee | null;
  readonly onFermer: () => void;
  readonly onFiltrerObjet: (o: ObjetChoisi) => void;
}) {
  const t = useTranslations('superAdmin.journal');
  const phrase = usePhraseDAction();
  const libelle = useLibelleDEvenement();
  const nomDObjet = useNomDObjet();
  const champ = useLibelleDeChamp();
  const valeur = useValeurDuJournal();
  const peut = useAutorisation();
  const f = useFormatteurs();
  const objet = a ? nomDObjet(a.subject) : null;
  const fiche = a?.subject && a.subject.label !== null && FICHES[a.subject.type] ? lienPermis(FICHES[a.subject.type](a.subject.id), peut) : null;
  const famille = a?.family && t.has(`familles.${a.family}`) ? t(`familles.${a.family}`) : null;
  const motif = useMotifDAudit({ event: a?.event ?? null, ...(a ? motifDesProprietes(a) : {}) });
  const deAuteur = (nom: string) => (commenceParUneVoyelle(nom) ? t('phrase.deElide', { nom }) : t('phrase.de', { nom }));

  return (
    <PanneauDroit
      // La maquette `console-f13-journal` a-1 dessine le panneau à 420 px (le jeton `w-panneau` en vaut 480).
      className="xl:w-[26.25rem]!"
      open={a !== null}
      onOpenChange={(ouvert) => {
        if (!ouvert) onFermer();
      }}
      titre={a ? libelle(a.event) : ''}
      sousTitre={a ? [f.dateTime(a.at), famille].filter(Boolean).join(' · ') : undefined}
      data-testid="panneau-entree"
    >
      {a ? (
        <div className="space-y-5">
          <p className="text-[0.9375rem] leading-snug" data-testid="phrase-du-panneau">
            {phrase(a)}
          </p>
          <dl>
            <Ligne libelle={t('panneau.qui')}>{a.impersonator?.name ?? a.causer?.name ?? t('phrase.systeme')}</Ligne>
            <Ligne libelle={t('panneau.quand')}>
              <span className="tabular-nums">{f.dateTime(a.at, { dateStyle: 'full', timeStyle: 'short' })}</span>
            </Ligne>
            {famille ? <Ligne libelle={t('panneau.famille')}>{famille}</Ligne> : null}
            {a.subject && objet ? (
              <Ligne libelle={t('panneau.objet')}>
                {fiche ? (
                  <Link href={fiche} className="font-medium text-primary underline-offset-4 hover:underline">
                    {objet} ›
                  </Link>
                ) : (
                  <span className="font-medium">{objet}</span>
                )}
                {a.subject.label !== null && OBJETS_FILTRABLES.has(a.subject.type) ? (
                  <button
                    type="button"
                    className="mt-1 block text-xs font-medium text-primary underline-offset-4 hover:underline"
                    onClick={() => onFiltrerObjet({ type: a.subject!.type, id: a.subject!.id, label: a.subject!.label ?? '' })}
                  >
                    {t('panneau.filtrerObjet')}
                  </button>
                ) : null}
              </Ligne>
            ) : null}
            {motif ? (
              <Ligne libelle={t('panneau.motif')}>
                <span className="wrap-anywhere whitespace-pre-wrap">{motif}</span>
              </Ligne>
            ) : null}
          </dl>
          {(a.changes ?? []).length > 0 ? (
            <section>
              <h3 className="mb-1.5 text-detail leading-normal font-semibold tracking-[0.06em] text-muted-foreground uppercase">{t('panneau.changement')}</h3>
              <div className="divide-y divide-border rounded-lg border border-border bg-muted/40 px-3" data-testid="avant-apres">
                {(a.changes ?? []).map((c) => (
                  <AvantApres key={c.field} libelle={champ(a, c.field)} avant={valeur(c.field, c.before)} apres={valeur(c.field, c.after)} />
                ))}
              </div>
            </section>
          ) : null}
          {a.impersonator ? (
            <div className="flex gap-2.5 rounded-lg border border-primary/25 bg-primary/[0.05] px-3 py-2.5 text-ui leading-snug" data-testid="fait-en-consultation">
              <Eye className="mt-0.5 size-4 flex-none text-primary" strokeWidth={1.75} aria-hidden="true" />
              <span>
                <strong className="font-semibold">{t('panneau.consultation', { deAuteur: deAuteur(a.causer?.name ?? t('phrase.inconnu')) })}</strong>
                {', '}
                {t('panneau.consultationPar', { operateur: a.impersonator.name ?? t('phrase.inconnu') })}
              </span>
            </div>
          ) : null}
          <details className="rounded-lg border border-border px-3 py-2 text-xs">
            <summary className="cursor-pointer font-medium text-muted-foreground">{t('panneau.technique')}</summary>
            <dl className="mt-2 space-y-1">
              <div className="flex gap-2">
                <dt className="text-muted-foreground">{t('panneau.evenement')}</dt>
                <dd className="font-mono">{a.event ?? '—'}</dd>
              </div>
            </dl>
            {a.properties && Object.keys(a.properties).length > 0 ? (
              <pre className="mt-2 max-h-64 overflow-auto rounded bg-muted p-2 font-mono text-[0.6875rem] whitespace-pre-wrap">
                {JSON.stringify(a.properties, null, 2)}
              </pre>
            ) : null}
          </details>
          <p className="text-detail leading-normal text-muted-foreground">{t('panneau.immuable')}</p>
        </div>
      ) : null}
    </PanneauDroit>
  );
}

/* ─────────────────────────────────────────── La page ─────────────────────────────────────────── */

export function JournalDAudit() {
  const t = useTranslations('superAdmin.journal');
  const tPage = useTranslations('superAdmin.pages.audit');
  const libelle = useLibelleDEvenement();
  const titreDuJour = useTitreDuJour();
  const f = useFormatteurs();
  const messageErreur = useMessageErreurApi();
  const toast = useToast();
  const garde = useGardeDoubleFacteur();

  const [sensibles, setSensibles] = useState(false);
  const [famille, setFamille] = useState<string>('tout');
  const [auteur, setAuteur] = useState<Choix | null>(null);
  const [objet, setObjet] = useState<ObjetChoisi | null>(null);
  const [periode, setPeriode] = useState<Periode>('tout');
  const [du, setDu] = useState('');
  const [au, setAu] = useState('');
  const [evenement, setEvenement] = useState<string>('tout');
  const [plus, setPlus] = useState(false);
  const [page, setPage] = useState(1);
  const [ouverte, setOuverte] = useState<number | null>(null);
  // Une clé par filtre remis à zéro : les listes à recherche repartent vides.
  const [generation, setGeneration] = useState(0);

  const jours = JOURS_DE_LA_PERIODE[periode];
  const filtres: AuditLogFilterParams = {
    sensitive: sensibles || undefined,
    family: famille !== 'tout' ? famille : undefined,
    causerId: auteur?.id,
    subjectType: objet?.type,
    subjectId: objet?.id,
    event: evenement !== 'tout' ? evenement : undefined,
    dateFrom: jours ? ilYaJours(jours) : periode === 'dates' && du ? du : undefined,
    dateTo: periode === 'dates' && au ? au : undefined,
  };
  const filtresPoses = famille !== 'tout' || auteur !== null || objet !== null || periode !== 'tout' || evenement !== 'tout';
  const changer = <V,>(poser: (v: V) => void) => (v: V) => {
    poser(v);
    setPage(1);
  };
  const effacer = () => {
    setFamille('tout');
    setAuteur(null);
    setObjet(null);
    setPeriode('tout');
    setDu('');
    setAu('');
    setEvenement('tout');
    setPage(1);
    setGeneration((g) => g + 1);
  };

  const lecture = useQuery<PageDuJournalDAudit, ApiError>({
    queryKey: ['super-admin', 'audit', filtres, page],
    queryFn: () => fetchAuditLog({ ...filtres, page, perPage: 50 }),
    staleTime: 10_000,
    // La page précédente reste affichée pendant qu'un filtre change : la liste ne clignote pas.
    placeholderData: keepPreviousData,
  });
  const familles = lecture.data?.meta.events_by_family ?? {};

  /**
   * TCK-601 — l'export reprend EXACTEMENT les filtres affichés. TCK-613 — un chemin signé que seul le demandeur,
   * connecté, télécharge, par le relais de la console. Au-delà de 25 000 lignes, l'API refuse : on le dit en clair.
   */
  const exporter = useMutation<AuditLogExport, ApiError>({
    mutationFn: () =>
      avecGardeDoubleFacteur(async () => {
        const resultat = await exportAuditLog(filtres);
        await downloadAuditLogExport(resultat.url);
        return resultat;
      }, garde),
    onSuccess: (resultat) => toast.add({ title: t('export.ready', { count: resultat.count }), type: 'success' }),
    onError: (err) => {
      const tropGros = err instanceof ApiError && (err.data as { code?: string } | null)?.code === 'activity_log.export_too_large';
      toast.add({ title: t('export.error'), description: tropGros ? t('export.tropGros') : messageErreur(err), type: 'error' });
    },
  });

  const entrees = lecture.data?.data ?? [];
  const ouverteEntree = entrees.find((a) => a.id === ouverte) ?? null;
  const groupes: { jour: string; entrees: ActiviteNommee[] }[] = [];
  for (const a of entrees) {
    const jour = jourDe(a.at);
    const dernier = groupes.at(-1);
    if (dernier && dernier.jour === jour) dernier.entrees.push(a);
    else groupes.push({ jour, entrees: [a] });
  }
  const total = lecture.data?.meta.total;
  const journal = lecture.data?.meta.journal_total;
  const compte =
    total === undefined
      ? null
      : (filtresPoses || sensibles) && journal !== undefined
        ? t('compteSur', { total, n: f.nombre(total), journal: f.nombre(journal) })
        : t('compte', { total, n: f.nombre(total) });

  const optionsFamille = [{ value: 'tout', label: t('filtres.toutes') }, ...FAMILLES_DU_JOURNAL.map((v) => ({ value: v, label: t(`familles.${v}`) }))];
  const optionsPeriode = PERIODES.map((v) => ({ value: v, label: t(`filtres.periodes.${v}`) }));
  const groupesDEvenements = FAMILLES_DU_JOURNAL.map((fam) => ({ famille: fam, cles: [...(familles[fam] ?? [])].sort((x, y) => libelle(x).localeCompare(libelle(y))) })).filter((g) => g.cles.length > 0);
  const optionsEvenement = [{ value: 'tout', label: t('filtres.tousLesEvenements') }, ...groupesDEvenements.flatMap((g) => g.cles.map((c) => ({ value: c, label: libelle(c) })))];

  return (
    <PageDeConsole
      title={tPage('title')}
      description={tPage('subtitle')}
      actions={
        <Geste geste={GESTE_EXPORT}>
          <Button type="button" variant="outline" className="gap-1.5 max-md:hidden" disabled={exporter.isPending} onClick={() => exporter.mutate()}>
            {exporter.isPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Download className="size-3.5" aria-hidden="true" />}
            {t('export.label')}
          </Button>
        </Geste>
      }
    >
      <div className={cn('space-y-5', ouverteEntree && 'xl:mr-[30rem]')}>
        <div className="space-y-3">
          <RangeeDePuces aria-label={t('presets.aria')} className="-mx-4 items-center px-4 md:mx-0 md:px-0">
            <PuceDeFiltre taille="sm" active={!sensibles} onClick={() => changer(setSensibles)(false)}>
              {t('presets.all')}
            </PuceDeFiltre>
            <PuceDeFiltre taille="sm" active={sensibles} onClick={() => changer(setSensibles)(true)}>
              {t('presets.sensitive')}
            </PuceDeFiltre>
            {compte ? (
              <span className="ml-auto flex-none self-center pl-2 text-ui whitespace-nowrap tabular-nums text-muted-foreground" data-testid="compte-du-journal">
                {compte}
              </span>
            ) : null}
          </RangeeDePuces>
          {sensibles ? <p className="text-sm text-pretty text-muted-foreground">{t('presets.sensitiveHint')}</p> : null}
          <div role="group" aria-label={t('filtres.aria')} className="flex flex-wrap items-center gap-2" key={generation}>
            <Select value={famille} onValueChange={(v) => v !== null && changer(setFamille)(v)} items={optionsFamille}>
              <SelectTrigger aria-label={t('filtres.famille')} className="w-full bg-card md:w-auto" data-testid="filtre-famille">
                <span className="text-muted-foreground">{t('filtres.libelle', { nom: t('filtres.famille') })}</span>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {optionsFamille.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FiltreAuteur valeur={auteur} onChange={changer(setAuteur)} />
            <FiltreObjet valeur={objet} onChange={changer(setObjet)} />
            <Select value={periode} onValueChange={(v) => v !== null && changer(setPeriode)(v as Periode)} items={optionsPeriode}>
              <SelectTrigger aria-label={t('filtres.periode')} className="w-full bg-card md:w-auto">
                <span className="font-normal text-muted-foreground">{t('filtres.libelle', { nom: t('filtres.periode') })}</span>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {optionsPeriode.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {periode === 'dates' ? (
              <>
                <DatePicker value={du} onValueChange={changer(setDu)} aria-label={t('filtres.du')} placeholder={t('filtres.du')} buttonClassName="h-controle w-full md:w-40" />
                <DatePicker value={au} onValueChange={changer(setAu)} aria-label={t('filtres.au')} placeholder={t('filtres.au')} buttonClassName="h-controle w-full md:w-40" />
              </>
            ) : null}
            <Button type="button" variant="ghost" size="sm" aria-expanded={plus} onClick={() => setPlus((p) => !p)}>
              {plus ? t('filtres.moins') : t('filtres.plus')}
            </Button>
            {filtresPoses ? (
              <Button type="button" variant="link" size="sm" className="h-auto px-0" onClick={effacer}>
                {t('filtres.effacer')}
              </Button>
            ) : null}
          </div>
          {plus ? (
            <div className="flex flex-wrap items-center gap-2" data-testid="plus-de-filtres">
              <Select value={evenement} onValueChange={(v) => v !== null && changer(setEvenement)(v)} items={optionsEvenement}>
                <SelectTrigger aria-label={t('filtres.evenement')} className="w-full bg-card md:w-auto md:max-w-[26rem]">
                  <span className="text-muted-foreground">{t('filtres.libelle', { nom: t('filtres.evenement') })}</span>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="tout">{t('filtres.tousLesEvenements')}</SelectItem>
                  {groupesDEvenements.map((g) => (
                    <SelectGroup key={g.famille}>
                      <SelectLabel>{t(`familles.${g.famille}`)}</SelectLabel>
                      {g.cles.map((cle) => (
                        <SelectItem key={cle} value={cle}>
                          {libelle(cle)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>

        <EtatDeLecture
          chargement={lecture.isPending}
          erreur={lecture.error}
          donnee={lecture.data}
          onRetry={() => void lecture.refetch()}
          panne="journal"
          vide={entrees.length === 0}
          classeDeLigne="h-10"
          lignesDeSquelette={8}
          etatVide={
            <div className="flex flex-col items-center rounded-xl border border-border bg-card px-6 py-12 text-center" data-testid="journal-vide">
              {/* Maquette a-4 : loupe nue (sans pastille), titre à 25 px sous elle, phrase 13 px sur 403 px, bouton à 18 px. */}
              <SearchX className="size-6 text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />
              <p className="mt-7 text-action leading-normal font-semibold">{filtresPoses || sensibles ? t('vide.titre') : t('vide.journal')}</p>
              {filtresPoses ? (
                <>
                  <p className="mt-1 max-w-md text-ui text-muted-foreground">{t('vide.detail')}</p>
                  <Button type="button" variant="outline" className="mt-5" onClick={effacer}>
                    {t('filtres.effacer')}
                  </Button>
                </>
              ) : null}
            </div>
          }
        >
          <div className="space-y-4" aria-label={t('listeAria')} data-testid="journal-d-audit">
            {groupes.map((g) => (
              <section key={g.jour} aria-label={titreDuJour(g.jour)}>
                <h2 className="pb-1.5 text-detail leading-normal font-semibold tracking-[0.06em] text-muted-foreground uppercase">{titreDuJour(g.jour)}</h2>
                <ul className="divide-y divide-border border-y border-border bg-card max-md:-mx-4 md:rounded-xl md:border">
                  {g.entrees.map((a) => (
                    <LigneDuJournal key={a.id} a={a} choisie={a.id === ouverte} onOuvrir={() => setOuverte(a.id)} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
          {lecture.data ? <Pagination page={lecture.data.meta.current_page} lastPage={lecture.data.meta.last_page} onChange={setPage} className="mt-4" /> : null}
        </EtatDeLecture>
      </div>
      <PanneauDEntree
        a={ouverteEntree}
        onFermer={() => setOuverte(null)}
        onFiltrerObjet={(o) => {
          setObjet(o);
          setPage(1);
          setOuverte(null);
          setGeneration((g) => g + 1);
        }}
      />
    </PageDeConsole>
  );
}
