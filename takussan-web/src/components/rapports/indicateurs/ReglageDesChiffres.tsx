'use client';

import { useId, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { createKpiConfigAction, deleteKpiConfigAction, updateKpiConfigAction } from '@/app/actions/kpis';
import { Button } from '@/components/ui/button';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PanneauDroit } from '@/components/ui/panneau-droit';
import { Switch } from '@/components/ui/switch';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { espaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { direLesMontants } from '@/lib/format/par-devise';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { pourcentMesure } from '@/lib/rapports/pourcentages';
import type { KpiConfig } from '@/lib/queries/kpis';
import { deplacer, ecrituresDuReglage, formatParDefaut, inverse, ordonner, type Apercus, type ChiffreRegle, type Ecriture } from '@/lib/rapports/indicateurs';
import { cn } from '@/lib/utils';

import { Segmente } from '../Segmente';

const FORMATS = ['number', 'currency', 'percent'] as const;

/** Les métriques du catalogue de l'API (`KpiConfig::METRICS`) qui ont un libellé. */
const METRIQUES_NOMMEES = new Set([
  'properties_total', 'properties_rented', 'properties_available', 'leases_active',
  'customers_count', 'members_count', 'bookings_pending', 'maintenance_open', 'revenue_month',
  'commission_month', 'overdue_count', 'overdue_amount', 'unpaid_rate_percent',
  'occupancy_rate_percent',
]);

interface ReglageProps {
  readonly configs: readonly KpiConfig[];
  readonly catalog: readonly string[];
  /** L'aperçu de la valeur de chaque métrique (`apercusDuResume`) ; absent : pas d'aperçu. */
  readonly apercus?: Apercus;
}

/** Écrire une liste d'écritures ; en cas d'échec d'UNE, rendre aux autres ce qu'elles étaient. */
async function ecrire(ecritures: readonly Ecriture[], avant: readonly ChiffreRegle[]): Promise<boolean> {
  // TCK-3724 — lu une fois : l'annulation d'un réglage à moitié passé part sous l'espace qui l'a écrit.
  const espace = espaceDeLOnglet();
  const envoyer = ({ id, ...corps }: Ecriture) => updateKpiConfigAction(id, corps, espace);
  const resultats = await Promise.all(ecritures.map(envoyer));
  if (resultats.every((r) => r.ok)) return true;
  await Promise.all(ecritures.filter((_, i) => resultats[i]!.ok).map((e) => envoyer(inverse(e, avant))));
  return false;
}

/**
 * TCK-2629 — le réglage des chiffres de la vue d'ensemble (maquette `app-rapports`, « Personnaliser les
 * chiffres ») : une poignée pour ordonner (glisser, ou « Monter / Descendre » au clavier), un interrupteur
 * pour masquer, l'aperçu de la valeur, la suppression, et « Ajouter un chiffre » (métrique, libellé,
 * format).
 *
 * Ajouter et supprimer s'écrivent tout de suite (`POST`, `DELETE`), comme sur l'ancienne page. L'ordre et
 * le masquage s'écrivent à « Terminé » : `PATCH kpi-configs/{id}` pour les seules lignes changées
 * (`ecrituresDuReglage`). Un échec rend l'ordre d'avant — à l'écran ET à l'API, les écritures déjà passées
 * sont défaites — et le dit.
 *
 * TCK-2868 — un chiffre AFFICHÉ se déplie (« Libellé / Format », maquette) : le libellé et le format changés
 * partent avec l'ordre, à « Terminé », dans le même `PATCH` ; « Annuler » et le retour arrière d'un échec
 * les couvrent aussi. Un libellé vide n'est pas envoyé : l'écran le refuse.
 */
export function useReglageDesChiffres({ configs }: Pick<ReglageProps, 'configs'>) {
  const router = useRouter();
  const [enregistres, setEnregistres] = useState<ChiffreRegle[]>(() => ordonner(configs));
  const [lignes, setLignes] = useState<ChiffreRegle[]>(enregistres);
  const [echec, setEchec] = useState(false);
  const [libelleVide, setLibelleVide] = useState(false);
  const [isPending, startTransition] = useTransition();

  const terminer = (apres: () => void) => {
    setEchec(false);
    // TCK-2868 — un libellé vide ne part pas (l'API l'exige) : l'écran le dit et garde le réglage ouvert.
    if (lignes.some((c) => !c.label.trim())) {
      setLibelleVide(true);
      return;
    }
    setLibelleVide(false);
    const ecritures = ecrituresDuReglage(enregistres, lignes);
    if (ecritures.length === 0) {
      apres();
      return;
    }
    startTransition(async () => {
      const ok = await ecrire(ecritures, enregistres);
      if (!ok) {
        setLignes(enregistres);
        setEchec(true);
        return;
      }
      const suivants = lignes.map((c, rang) => ({ ...c, label: c.label.trim(), sort_order: rang }));
      setEnregistres(suivants);
      setLignes(suivants);
      router.refresh();
      apres();
    });
  };

  return {
    lignes,
    setLignes,
    echec,
    libelleVide,
    isPending,
    terminer,
    annuler: () => {
      setLignes(enregistres);
      setEchec(false);
      setLibelleVide(false);
    },
    /** Après un ajout ou une suppression (écrits tout de suite) : les deux états suivent. */
    ajoutee: (c: KpiConfig) => {
      setEnregistres((e) => [...e, c]);
      setLignes((l) => [...l, c]);
      router.refresh();
    },
    supprimee: (id: number) => {
      setEnregistres((e) => e.filter((c) => c.id !== id));
      setLignes((l) => l.filter((c) => c.id !== id));
      router.refresh();
    },
  };
}

type Reglage = ReturnType<typeof useReglageDesChiffres>;

/** Le corps du réglage : affichés, puis « À ajouter ». */
export function ListeDuReglage({ reglage, catalog, apercus }: { readonly reglage: Reglage } & Omit<ReglageProps, 'configs'>) {
  const t = useTranslations('rapports.reglage');
  const tK = useTranslations('dashboard.kpis');
  const f = useFormatteurs();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const [ajout, setAjout] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const { lignes, setLignes } = reglage;

  const libelleMetrique = (code: string) => (METRIQUES_NOMMEES.has(code) ? tK(`metrics.${code}`) : code);
  const apercu = (metric: string, format: KpiConfig['format']) => {
    const v = apercus?.[metric];
    if (apercus === undefined || v === undefined) return null;
    if (v === null) return '—';
    if (typeof v !== 'number') return direLesMontants(v, f.montantAbrege);
    return format === 'currency' ? f.montantAbrege(v) : format === 'percent' ? pourcentMesure(f, v) : f.nombre(v);
  };
  const affiches = lignes.filter((c) => c.is_enabled).length;
  const configurees = new Set(lignes.map((c) => c.metric));
  const aAjouter = catalog.filter((m) => !configurees.has(m));

  const surFin = ({ active, over }: DragEndEvent) => {
    if (!over) return;
    setLignes((l) => deplacer(l, l.findIndex((c) => c.id === active.id), l.findIndex((c) => c.id === over.id)));
  };

  const supprimer = (c: ChiffreRegle) => {
    setErreur(null);
    startTransition(async () => {
      const res = await deleteKpiConfigAction(c.id, espaceDeLOnglet());
      if (res.ok) reglage.supprimee(c.id);
      else setErreur(t('suppressionEchec'));
    });
  };

  return (
    <div data-slot="reglage-des-chiffres">
      <p className="text-ui font-semibold text-muted-foreground">{t('affiches', { n: affiches, total: lignes.length })}</p>
      {lignes.length === 0 ? (
        <p className="mt-2 rounded-xl border border-border p-4 text-sm text-pretty text-muted-foreground" data-testid="reglage-vide">
          {t('vide')}
        </p>
      ) : (
        <DndContext sensors={sensors} onDragEnd={surFin}>
          <ol className="mt-2 divide-y divide-border rounded-xl border border-border" aria-label={t('ordreAria')}>
            {lignes.map((c, i) => (
              <LigneDuReglage
                key={c.id}
                chiffre={c}
                rang={i}
                total={lignes.length}
                apercu={apercu(c.metric, c.format)}
                metrique={libelleMetrique(c.metric)}
                enCours={isPending || reglage.isPending}
                onDeplacer={(a) => setLignes((l) => deplacer(l, i, a))}
                onBasculer={(on) => setLignes((l) => l.map((x) => (x.id === c.id ? { ...x, is_enabled: on } : x)))}
                onSupprimer={() => supprimer(c)}
                onChanger={(suivant) => setLignes((l) => l.map((x) => (x.id === c.id ? { ...x, ...suivant } : x)))}
              />
            ))}
          </ol>
        </DndContext>
      )}
      {erreur ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {erreur}
        </p>
      ) : null}

      {aAjouter.length > 0 ? (
        <>
          <p className="mt-5 text-ui font-semibold text-muted-foreground">{t('aAjouter')}</p>
          <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
            {aAjouter.map((m) => (
              <li key={m}>
                <div className="flex min-h-12 items-center gap-2 pr-1 pl-4">
                  <span className="min-w-0 flex-1 truncate text-corps">{libelleMetrique(m)}</span>
                  <span className="flex-none text-sm tabular-nums text-muted-foreground">{apercu(m, formatParDefaut(m))}</span>
                  <button
                    type="button"
                    aria-label={t('ajouterAria', { metrique: libelleMetrique(m) })}
                    aria-expanded={ajout === m}
                    onClick={() => setAjout((a) => (a === m ? null : m))}
                    className="inline-flex size-11 flex-none items-center justify-center rounded-md text-primary outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
                  >
                    <Plus className="size-5" aria-hidden="true" />
                  </button>
                </div>
                {ajout === m ? (
                  <AjoutDUnChiffre
                    metric={m}
                    libelleParDefaut={libelleMetrique(m)}
                    onAjoute={(c) => {
                      reglage.ajoutee(c);
                      setAjout(null);
                    }}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p className="mt-3 text-xs text-pretty text-muted-foreground">{t('aide')}</p>
      {reglage.echec ? (
        <p role="alert" className="mt-3 text-sm text-pretty text-destructive" data-testid="reglage-echec">
          {t('echec')}
        </p>
      ) : null}
      {reglage.libelleVide ? (
        <p role="alert" className="mt-3 text-sm text-pretty text-destructive" data-testid="reglage-libelle-vide">
          {t('libelleVide')}
        </p>
      ) : null}
    </div>
  );
}

function LigneDuReglage({
  chiffre,
  rang,
  total,
  apercu,
  metrique,
  enCours,
  onDeplacer,
  onBasculer,
  onSupprimer,
  onChanger,
}: {
  readonly chiffre: ChiffreRegle;
  readonly rang: number;
  readonly total: number;
  readonly apercu: string | null;
  readonly metrique: string;
  readonly enCours: boolean;
  readonly onDeplacer: (a: number) => void;
  readonly onBasculer: (on: boolean) => void;
  readonly onSupprimer: () => void;
  readonly onChanger: (suivant: Partial<Pick<ChiffreRegle, 'label' | 'format'>>) => void;
}) {
  const t = useTranslations('rapports.reglage');
  const [deplie, setDeplie] = useState(false);
  const idPanneau = useId();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, isDragging } = useDraggable({ id: chiffre.id });
  const { setNodeRef: setDepotRef, isOver } = useDroppable({ id: chiffre.id });
  const style = transform ? { transform: `translate3d(0, ${transform.y}px, 0)` } : undefined;
  return (
    <li
      ref={setDepotRef}
      data-chiffre={chiffre.metric}
      className={cn('bg-card first:rounded-t-xl last:rounded-b-xl', isOver && 'bg-muted', isDragging && 'relative z-10 shadow-sm')}
    >
      <div ref={setNodeRef} style={style} className="flex min-h-12 items-center gap-1 pr-1 pl-1">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          onPointerDown={(e) => listeners?.onPointerDown?.(e)}
          onKeyDown={(e) => listeners?.onKeyDown?.(e)}
          aria-label={t('glisserAria', { libelle: chiffre.label })}
          className="inline-flex size-11 flex-none cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          <GripVertical className="size-4" aria-hidden="true" />
        </button>
        {/* TCK-2629 (O9) — sous `lg`, la ligne n'a pas la place d'un libellé, d'un aperçu et de quatre commandes :
            l'aperçu passe sous le libellé, qui passe à la ligne plutôt que d'être coupé. */}
        {/* TCK-2868 — le libellé déplie la ligne : « Libellé / Format » du chiffre affiché. */}
        <button
          type="button"
          aria-expanded={deplie}
          aria-controls={idPanneau}
          aria-label={t('modifierAria', { libelle: chiffre.label })}
          onClick={() => setDeplie((d) => !d)}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md text-left leading-tight outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
        <span className="min-w-0 flex-1">
          <span className={cn('block text-corps font-medium break-words lg:truncate', !chiffre.is_enabled && 'text-muted-foreground')}>{chiffre.label || '—'}</span>
          {apercu !== null || chiffre.label !== metrique ? (
            <span className="block truncate text-xs text-muted-foreground">
              {apercu !== null ? (
                <span className="tabular-nums lg:hidden" data-slot="apercu-dessous">
                  {apercu}
                  {chiffre.label !== metrique ? ' · ' : null}
                </span>
              ) : null}
              {chiffre.label !== metrique ? metrique : null}
            </span>
          ) : null}
        </span>
        <ChevronDown className={cn('size-4 flex-none text-muted-foreground transition-transform', deplie && 'rotate-180')} aria-hidden="true" />
        </button>
        {apercu !== null ? <span className="flex-none text-sm tabular-nums text-muted-foreground max-lg:hidden" data-slot="apercu">{apercu}</span> : null}
        <button
          type="button"
          disabled={rang === 0 || enCours}
          onClick={() => onDeplacer(rang - 1)}
          aria-label={t('monterAria', { libelle: chiffre.label })}
          className="inline-flex size-11 flex-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-40 lg:size-9"
        >
          <ArrowUp className="size-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          disabled={rang === total - 1 || enCours}
          onClick={() => onDeplacer(rang + 1)}
          aria-label={t('descendreAria', { libelle: chiffre.label })}
          className="inline-flex size-11 flex-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-40 lg:size-9"
        >
          <ArrowDown className="size-4" aria-hidden="true" />
        </button>
        <Switch
          checked={chiffre.is_enabled}
          onCheckedChange={(on) => onBasculer(on)}
          disabled={enCours}
          aria-label={t('afficherAria', { libelle: chiffre.label })}
          className="mx-1.5 flex-none"
        />
        <button
          type="button"
          disabled={enCours}
          onClick={onSupprimer}
          aria-label={t('supprimerAria', { libelle: chiffre.label })}
          className="inline-flex size-11 flex-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-destructive focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-40 lg:size-9"
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </div>
      {deplie ? (
        <div id={idPanneau} className="border-t border-border bg-muted/40 p-3" data-slot="edition-du-chiffre">
          <ChampsDuChiffre
            label={chiffre.label}
            format={chiffre.format}
            onLabel={(label) => onChanger({ label })}
            onFormat={(format) => onChanger({ format })}
            aide={apercu !== null ? t('metriqueAvecValeur', { metrique, valeur: apercu }) : t('metrique', { metrique })}
          />
        </div>
      ) : null}
    </li>
  );
}

/** TCK-2868 — « Libellé » et « Format » (Nombre · Montant · Pourcentage) : l'ajout et l'édition d'un chiffre. */
function ChampsDuChiffre({
  label,
  format,
  onLabel,
  onFormat,
  aide,
}: {
  readonly label: string;
  readonly format: KpiConfig['format'];
  readonly onLabel: (label: string) => void;
  readonly onFormat: (format: KpiConfig['format']) => void;
  readonly aide?: string;
}) {
  const t = useTranslations('rapports.reglage');
  const tK = useTranslations('dashboard.kpis');
  const id = useId();
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-libelle`}>{tK('label')}</Label>
        <Input
          id={`${id}-libelle`}
          profil="mots"
          placeholder={t('libelleExemple')}
          value={label}
          maxLength={120}
          onChange={(e) => onLabel(e.target.value)}
          aria-describedby={aide ? `${id}-aide` : undefined}
        />
        {aide ? (
          <p id={`${id}-aide`} className="text-xs text-pretty text-muted-foreground tabular-nums">
            {aide}
          </p>
        ) : null}
      </div>
      <div>
        <p id={`${id}-format`} className="mb-1.5 text-sm font-medium text-foreground">
          {tK('format')}
        </p>
        <Segmente idDuLibelle={`${id}-format`} valeur={format} onChange={onFormat} options={FORMATS.map((v) => ({ valeur: v, libelle: t(`formats.${v}`) }))} />
      </div>
    </div>
  );
}

/** « Ajouter un chiffre » : la métrique choisie, son libellé et son format ; écrit tout de suite. */
function AjoutDUnChiffre({
  metric,
  libelleParDefaut,
  onAjoute,
}: {
  readonly metric: string;
  readonly libelleParDefaut: string;
  readonly onAjoute: (c: KpiConfig) => void;
}) {
  const t = useTranslations('rapports.reglage');
  const tK = useTranslations('dashboard.kpis');
  const [label, setLabel] = useState(libelleParDefaut);
  const [format, setFormat] = useState<KpiConfig['format']>(formatParDefaut(metric));
  const [erreur, setErreur] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const ajouter = () => {
    if (!label.trim()) {
      setErreur(tK('validation'));
      return;
    }
    setErreur(null);
    startTransition(async () => {
      const res = await createKpiConfigAction({ metric, label: label.trim(), format }, espaceDeLOnglet());
      if (!res.ok) {
        setErreur(res.message || tK('createError'));
        return;
      }
      onAjoute(res.data);
    });
  };

  return (
    <div className="space-y-3 border-t border-border bg-muted/40 p-3" data-slot="ajout-d-un-chiffre">
      <ChampsDuChiffre label={label} format={format} onLabel={setLabel} onFormat={setFormat} />
      {erreur ? (
        <p role="alert" className="text-sm text-destructive">
          {erreur}
        </p>
      ) : null}
      <Button type="button" onClick={ajouter} disabled={isPending} className="w-full">
        {isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Plus aria-hidden="true" />}
        {t('ajouter')}
      </Button>
    </div>
  );
}

const REQUETE_DU_BUREAU = '(width >= 64rem)';

/**
 * « Personnaliser » de la vue d'ensemble : le réglage SUR LA PAGE, dans une feuille du bas au téléphone
 * (« Terminé ») et un panneau droit au bureau (« Annuler », « Enregistrer »), maquette `app-rapports`.
 */
export function PersonnaliserLesChiffres(props: ReglageProps) {
  const t = useTranslations('rapports.reglage');
  const tR = useTranslations('rapports');
  const bureau = useMatchesMedia(REQUETE_DU_BUREAU);
  const [ouvert, setOuvert] = useState(false);
  const reglage = useReglageDesChiffres(props);
  const fermer = () => setOuvert(false);
  const changer = (o: boolean) => {
    if (!o) reglage.annuler();
    setOuvert(o);
  };
  const enregistrer = (
    <Button type="button" className={cn(!bureau && 'h-11 w-full')} disabled={reglage.isPending} onClick={() => reglage.terminer(fermer)}>
      {reglage.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
      {bureau ? t('enregistrer') : t('termine')}
    </Button>
  );
  const corps = <ListeDuReglage reglage={reglage} catalog={props.catalog} apercus={props.apercus} />;

  return (
    <>
      <button
        type="button"
        onClick={() => setOuvert(true)}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-sm text-ui font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
      >
        <Pencil className="size-3.5" aria-hidden="true" />
        {tR('personnaliser')}
      </button>
      {bureau ? (
        <PanneauDroit
          open={ouvert}
          onOpenChange={changer}
          titre={t('titre')}
          pied={
            <>
              <Button type="button" variant="outline" onClick={() => changer(false)}>
                {t('annuler')}
              </Button>
              {enregistrer}
            </>
          }
        >
          {corps}
        </PanneauDroit>
      ) : (
        <FeuilleDuBas open={ouvert} onOpenChange={changer} titre={t('titre')} pied={enregistrer}>
          {corps}
        </FeuilleDuBas>
      )}
    </>
  );
}

/** `/app/reports/indicators` (l'ancienne adresse des indicateurs) : le même réglage, posé sur la page. */
export function ReglageEnPage(props: ReglageProps) {
  const t = useTranslations('rapports.reglage');
  const reglage = useReglageDesChiffres(props);
  const [enregistre, setEnregistre] = useState(false);
  return (
    <div className="max-w-2xl space-y-4">
      <ListeDuReglage reglage={reglage} catalog={props.catalog} apercus={props.apercus} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={reglage.isPending} onClick={() => reglage.terminer(() => setEnregistre(true))}>
          {reglage.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {t('enregistrer')}
        </Button>
        {enregistre && !reglage.echec ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t('enregistre')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
