'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Archive, Home, Loader2, X } from 'lucide-react';

import { BarreDeSelectionDeLaCoque } from '@/components/layout/BarreDeSelectionDeLaCoque';
import { REQUETE_DE_LA_BARRE } from '@/components/layout/plein-ecran';
import { useEcriture } from '@/hooks/useEcriture';
import { useCan } from '@/hooks/useCan';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { EmptyState } from '@/components/feedback';
import { RefusDansLaSurface } from '@/components/feedback/RefusDansLaSurface';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { espaceDeLOnglet, type EspaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { parametresSansFiltre } from '@/lib/biens/mode-de-liste';
import { cn } from '@/lib/utils';
import type { PaginatedResponse } from '@/types/api';
import type { PropertyListItem } from '@/types/property';
import {
  bulkArchivePropertiesAction,
  bulkAssignPropertiesAction,
  bulkUnpublishPropertiesAction,
} from '@/app/actions/dashboard-properties';
import type { BulkResult } from '@/types/agent-crm';

import { CarteAnnonce } from './CarteAnnonce';
import { DansLaBarre } from './emplacements-du-lot';
import { CarteGestion } from './GestionDuBien';
import { CaseDeSelection, TableauGestion } from './TableauGestion';
import type { GesteAConfirmer } from './useGestesRapides';

/**
 * La liste des biens du tableau de bord, en deux présentations (TCK-2638) : `gestion` (carte compacte au
 * téléphone, tableau d'une ligne par bien au bureau, `TableauGestion`) et `annonces`
 * (cartes à grande photo, une colonne au téléphone, deux dès `lg`, trois dès `xl`). La sélection, les
 * actions groupées (barre du lot, à la place de la barre d'outils — des onglets au téléphone) et les deux états vides sont les mêmes dans les deux.
 */

interface PropertyListProps {
  readonly page: PaginatedResponse<PropertyListItem>;
  readonly currentUserId?: number;
  readonly agentOptions?: readonly { id: number; name: string }[];
  /**
   * TCK-2638 — `gestion` : l'occupation, le loyer et l'état du mois (carte compacte, tableau
   * Bien · Réf. · Bailleur · Locataire · Fin de bail · Loyer · Ce mois · Agent). `annonces` (défaut) : les cartes à grande
   * photo du mode Annonces (lot B), « En ligne » lu sur `is_online`.
   */
  readonly presentation?: 'gestion' | 'annonces';
}

/** Un lot périme les biens qui ont changé, d'après la réponse ; `runBatch` relit la page si l'un d'eux a changé. */
const LOT = {
  ids: (r: { readonly ok: boolean; readonly data?: BulkResult }) => r.data?.updated_ids ?? [],
  relirePage: false,
} as const;

export function PropertyList({
  page,
  currentUserId,
  agentOptions = [],
  presentation = 'annonces',
}: PropertyListProps) {
  const t = useTranslations('propertyDashboard.list');
  const tGestion = useTranslations('propertyDashboard.gestion');
  const tAnnonces = useTranslations('propertyDashboard.annonces');
  // L'état du mois compte des jours : une seule date pour toute la liste, prise au premier rendu.
  const [aujourdhui] = useState(() => new Date());
  const router = useRouter();
  const ecrire = useEcriture('bien');
  const searchParams = useSearchParams();
  const { data: properties } = page;
  const [cochesDeLaListe, setSelectedIds] = useState<number[]>([]);
  const [bulkAgentId, setBulkAgentId] = useState<string>('');
  const [pending, startTransition] = useTransition();
  const [bulkMessage, setBulkMessage] = useState<string | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  // TCK-3773 (P327.03) — « Archiver » et « Dépublier » le lot se confirment, comme à l'unité (`useGestesRapides`).
  // Le geste reste posé pendant que le dialogue se referme : son titre et son compte ne changent pas à la sortie.
  const [aConfirmer, setAConfirmer] = useState<{ geste: GesteAConfirmer; nombre: number }>({ geste: 'archive', nombre: 0 });
  const [confirmationOuverte, setConfirmationOuverte] = useState(false);
  const [bulkFailures, setBulkFailures] = useState<BulkResult['failed']>([]);
  const tBulk = useTranslations('agentCrm.bulk');
  const racine = useRef<HTMLDivElement>(null);
  const refTout = useRef<HTMLInputElement>(null);
  const visibleIds = useMemo(
    () => properties?.map((property) => property.id) ?? [],
    [properties],
  );
  // P368.04 — le lot ne porte que sur les biens à l'écran : un bien coché avant un filtre ou un changement de page n'en est plus.
  const selectedIds = cochesDeLaListe.filter((id) => visibleIds.includes(id));

  // Les paramètres qui ne filtrent pas — ni ceux de l'AUTRE mode, gardés pour le retour (TCK-2638) — ne
  // font pas d'un portefeuille vide un « filtre sans résultat ».
  const sansFiltre = parametresSansFiltre(presentation);
  const hasActiveFilters = Array.from(searchParams.keys()).some((k) => !sansFiltre.has(k));

  if (!properties || properties.length === 0) {
    const vide = hasActiveFilters ? (
      // TCK-2638 — réinitialiser garde le mode : c'est une vue, pas un filtre.
      <PortfolioFilteredEmpty
        onReset={() => router.replace(searchParams.get('mode') ? `?mode=${searchParams.get('mode')}` : '?')}
      />
    ) : (
      <PortfolioEmpty />
    );
    // TCK-2638 — la page est pleine largeur au téléphone, dans les deux modes : l'état vide pose sa marge.
    return <div className="px-4 md:px-0">{vide}</div>;
  }

  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  const partiel = !allVisibleSelected && visibleIds.some((id) => selectedIds.includes(id));

  const toggleAll = () => {
    setSelectedIds(allVisibleSelected ? [] : visibleIds);
  };

  const toggleOne = (id: number) => {
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((selectedId) => selectedId !== id)
        : [...current, id],
    );
  };

  /**
   * TCK-591 §7 (AC28) — le bilan d'un lot : combien ont changé, lesquels sont refusés et POURQUOI.
   * Seuls les refus restent sélectionnés (on peut les corriger et relancer) ; la liste se rafraîchit
   * dès qu'un bien a changé, succès partiel compris.
   *
   * TCK-603 — « Changer l'agent responsable » passe par le même lot (`bulk-assign`) : il remplaçait
   * un `Promise.all` d'appels unitaires qui s'arrêtait au premier refus sans dire lesquels avaient
   * changé. Un bien déjà suivi par l'agent est compté à part (`unchanged`), pas refusé.
   */
  const runBatch = (
    action: (ids: number[], espace: EspaceDeLOnglet) => Promise<{ ok: boolean; message?: string; data?: BulkResult }>,
    kind: 'archive' | 'unpublish' | 'assign',
  ) => {
    if (selectedIds.length === 0) return;
    setBulkError(null);
    setBulkMessage(null);
    setBulkFailures([]);
    startTransition(async () => {
      const result = await action(selectedIds, espaceDeLOnglet());
      if (!result.ok || !result.data) {
        setBulkError(result.message ?? t('bulkError'));
        return;
      }
      const { updated, failed, unchanged = 0 } = result.data;
      setConfirmationOuverte(false);
      setSelectedIds(failed.map((f) => f.id));
      setBulkFailures(failed);
      if (failed.length === 0) setBulkAgentId('');
      setBulkMessage(tBulk(`summary.${kind}`, { updated, unchanged, failed: failed.length }));
      if (updated > 0) router.refresh();
    });
  };

  const titleOf = (id: number) => properties.find((p) => p.id === id)?.title ?? `#${id}`;
  const KNOWN_REASONS = new Set(['not_found', 'forbidden', 'unchanged', 'invalid_target', 'invalid_status', 'already_archived', 'has_open_lease']);
  const failureLines = bulkFailures.map((f) => ({
    id: f.id,
    text: tBulk('failure', {
      title: titleOf(f.id),
      reason: tBulk(`reason.${KNOWN_REASONS.has(f.reason) ? f.reason : 'other'}`),
    }),
  }));

  const selectedCount = selectedIds.length;

  // « Tout désélectionner » disparaît avec sa barre : le focus va à la première case encore à l'écran.
  const rendreLeFocus = () => {
    const cases = [refTout.current, ...(racine.current?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]') ?? [])];
    cases.find((c) => c !== null && c.getClientRects().length > 0)?.focus({ preventScroll: true });
  };

  const demanderConfirmation = (geste: GesteAConfirmer) => {
    setBulkError(null);
    setAConfirmer({ geste, nombre: selectedCount });
    setConfirmationOuverte(true);
  };
  const confirmation = (
    <ConfirmationDuLot
      geste={aConfirmer.geste}
      nombre={aConfirmer.nombre}
      open={confirmationOuverte}
      enVol={pending}
      erreur={bulkError}
      onOpenChange={(ouverte) => {
        // Fermé pendant l'envoi, le dialogue emporterait l'échec.
        if (pending) return;
        setBulkError(null);
        setConfirmationOuverte(ouverte);
      }}
      onConfirmer={() =>
        aConfirmer.geste === 'archive'
          ? runBatch((ids, espace) => ecrire(() => bulkArchivePropertiesAction(ids, espace), LOT), 'archive')
          : runBatch((ids, espace) => ecrire(() => bulkUnpublishPropertiesAction(ids, espace), LOT), 'unpublish')
      }
    />
  );

  // Le bilan reste lisible quand le lot a tout traité et que la sélection s'est vidée.
  const barreGroupee =
    selectedCount > 0 || bulkMessage ? (
      <BulkActionBar
        selectedCount={selectedCount}
        pending={pending}
        bulkError={confirmationOuverte ? null : bulkError}
        bulkMessage={bulkMessage}
        bulkAgentId={bulkAgentId}
        setBulkAgentId={setBulkAgentId}
        agentOptions={agentOptions}
        currentUserId={currentUserId}
        failureLines={failureLines}
        onArchive={() => demanderConfirmation('archive')}
        onUnpublish={() => demanderConfirmation('unpublish')}
        onAssign={() =>
          runBatch((ids, espace) => ecrire(() => bulkAssignPropertiesAction(ids, Number(bulkAgentId), espace), LOT), 'assign')
        }
        onClear={() => {
          rendreLeFocus();
          setSelectedIds([]);
          setBulkAgentId('');
          setBulkError(null);
          setBulkMessage(null);
          setBulkFailures([]);
        }}
      />
    ) : null;

  if (presentation === 'gestion') {
    return (
      <div ref={racine} className={SOUS_LA_BARRE}>
        <TableauGestion
          biens={properties}
          aujourdhui={aujourdhui}
          estSelectionne={(id) => selectedIds.includes(id)}
          onBasculer={toggleOne}
          toutSelectionne={allVisibleSelected}
          partiel={partiel}
          onToutBasculer={toggleAll}
          refTout={refTout}
        />
        <ul
          aria-label={tGestion('caption')}
          className="divide-y divide-border border-y border-border bg-card md:-mx-6 lg:hidden"
        >
          {properties.map((property) => (
            <CarteGestion
              key={property.id}
              property={property}
              aujourdhui={aujourdhui}
              selectionne={selectedIds.includes(property.id)}
              onBasculer={() => toggleOne(property.id)}
              libelleCase={t('selectOne', { title: property.title })}
            />
          ))}
        </ul>
        {barreGroupee}
        {confirmation}
      </div>
    );
  }

  /**
   * TCK-2638 (lot B) — les cartes du mode Annonces (maquette a-1) : une colonne au téléphone, deux dès
   * `lg`, trois dès `xl`. `minmax(0, 1fr)` (`grid-cols-1`) borne la piste à la largeur disponible : la
   * piste implicite d'une grille se dimensionne au contenu maximal (TCK-644, carte élargie à 498 px).
   * « Tout sélectionner » est au bureau, à gauche de la barre d'outils (TCK-3851).
   */
  return (
    <div ref={racine} className={SOUS_LA_BARRE}>
      <DansLaBarre place="toutSelectionner">
        <CaseDeSelection ref={refTout} libelle={t('selectAll')} coche={allVisibleSelected} partiel={partiel} onBasculer={toggleAll} />
      </DansLaBarre>
      <ul aria-label={tAnnonces('caption')} className="grid grid-cols-1 gap-3 px-4 md:px-0 lg:grid-cols-2 lg:gap-3.5 xl:grid-cols-3">
        {properties.map((property) => (
          <CarteAnnonce
            key={property.id}
            property={property}
            currentUserId={currentUserId}
            selectionne={selectedIds.includes(property.id)}
            onBasculer={() => toggleOne(property.id)}
            libelleCase={t('selectOne', { title: property.title })}
            maintenant={aujourdhui}
          />
        ))}
      </ul>
      {barreGroupee}
      {confirmation}
    </div>
  );
}

function PortfolioEmpty() {
  const t = useTranslations('propertyPortfolio');
  return (
    <EmptyState
      icon={<Home className="size-8" aria-hidden="true" />}
      title={t('empty_title')}
      description={t('empty_description')}
      action={
        <Link href="/app/properties/new" className={buttonVariants()}>
          {t('empty_cta')}
        </Link>
      }
    />
  );
}

function PortfolioFilteredEmpty({ onReset }: { readonly onReset: () => void }) {
  const t = useTranslations('propertyPortfolio');
  return (
    <EmptyState
      icon={<Home className="size-8" aria-hidden="true" />}
      title={t('filtered_empty_title')}
      description={t('filtered_empty_description')}
      action={
        <Button type="button" variant="outline" size="sm" onClick={onReset}>
          {t('filtered_empty_cta')}
        </Button>
      }
    />
  );
}

/** TCK-3773 — ce que le lot va retirer du site, dit avant qu'il parte ; un échec du lot entier se lit ici. */
function ConfirmationDuLot({
  geste,
  nombre,
  open,
  enVol,
  erreur,
  onOpenChange,
  onConfirmer,
}: {
  readonly geste: GesteAConfirmer;
  readonly nombre: number;
  readonly open: boolean;
  readonly enVol: boolean;
  readonly erreur: string | null;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConfirmer: () => void;
}) {
  const t = useTranslations('propertyDashboard.list');
  const tActions = useTranslations('propertyDashboard.actions');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(geste === 'archive' ? 'bulkArchiveTitle' : 'bulkUnpublishTitle', { count: nombre })}</DialogTitle>
          <DialogDescription>{t(geste === 'archive' ? 'bulkArchiveBody' : 'bulkUnpublishBody', { count: nombre })}</DialogDescription>
        </DialogHeader>
        <RefusDansLaSurface raisons={erreur === null ? [] : [erreur]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={enVol}>
            {tActions('cancel')}
          </Button>
          <Button onClick={onConfirmer} enAttente={enVol}>
            {enVol ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {tActions(geste)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Au clavier, l'élément visé s'arrête sous la barre et l'en-tête collés, jamais derrière. */
const SOUS_LA_BARRE = '[&_:is(a,button,input)]:scroll-mt-28';

const BOUTON_DU_LOT =
  'border-card/30 bg-transparent text-primary-foreground hover:bg-card/10 hover:text-primary-foreground pointer-coarse:h-controle';

function BulkActionBar({
  selectedCount,
  pending,
  bulkError,
  bulkMessage,
  bulkAgentId,
  setBulkAgentId,
  agentOptions,
  currentUserId,
  failureLines = [],
  onArchive,
  onUnpublish,
  onAssign,
  onClear,
}: {
  readonly selectedCount: number;
  readonly pending: boolean;
  readonly bulkError: string | null;
  readonly bulkMessage: string | null;
  readonly bulkAgentId: string;
  readonly setBulkAgentId: (v: string) => void;
  readonly agentOptions: readonly { id: number; name: string }[];
  readonly currentUserId?: number;
  readonly failureLines?: readonly { id: number; text: string }[];
  readonly onArchive: () => void;
  readonly onUnpublish: () => void;
  readonly onAssign: () => void;
  readonly onClear: () => void;
}) {
  const t = useTranslations('propertyDashboard.list');
  // TCK-587 — dépublier est un geste `properties.publish`, en lot comme à l'unité.
  // Le lot se juge sur la capacité du profil actif (`bulkPublish`), l'API jugeant ensuite bien par bien.
  const { can: canPublish } = useCan('properties.publish');
  // TCK-2836 — au téléphone, la barre prend la place de la barre d'onglets (`BarreDeSelectionDeLaCoque`, en flux au
  // bas de la coque). TCK-3851 — au-dessus, elle prend celle de la barre d'outils, à la même hauteur : elle ne couvre
  // aucun bien, et le tableau ne bouge pas.
  const telephone = useMatchesMedia(REQUETE_DE_LA_BARRE);
  const items = agentOptions.map((agent) => ({
    value: String(agent.id),
    label:
      agent.id === currentUserId
        ? t('agentSelf', { name: agent.name })
        : agent.name,
  }));
  // Un lot qui vide la sélection laisse son bilan : la barre ne dit pas « 0 bien ».
  const compte =
    selectedCount > 0 ? (
      <span className="flex-none font-semibold whitespace-nowrap">{t('bulkSelected', { count: selectedCount })}</span>
    ) : null;
  const croix = (
    <button
      type="button"
      onClick={onClear}
      aria-label={t('bulkClear')}
      className="-mr-2 ml-auto inline-flex size-8 flex-none items-center justify-center rounded-full text-primary-foreground/70 outline-none hover:bg-card/10 hover:text-primary-foreground focus-visible:ring-3 focus-visible:ring-card pointer-coarse:size-controle"
    >
      <X aria-hidden="true" className="size-4" />
    </button>
  );
  const gestes = (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className={cn(BOUTON_DU_LOT, 'max-md:flex-1')}
        disabled={pending}
        onClick={onArchive}
      >
        {pending ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : (
          <Archive aria-hidden="true" />
        )}
        {t('bulkArchive')}
      </Button>
      {canPublish ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={cn(BOUTON_DU_LOT, 'max-md:flex-1')}
          disabled={pending}
          onClick={onUnpublish}
        >
          {t('bulkUnpublish')}
        </Button>
      ) : null}
      {agentOptions.length > 0 ? (
        <>
          {/* TCK-2836 — au téléphone, le choix de l'agent prend toute sa rangée. */}
          <div className="w-[calc(var(--spacing)*50)] min-w-0 max-md:basis-full">
            <Select
              value={bulkAgentId}
              onValueChange={(v) => setBulkAgentId((v ?? '') as string)}
              items={items}
            >
              <SelectTrigger
                aria-label={t('bulkReassignPlaceholder')}
                className="w-full border-card/30 bg-card/10 text-primary-foreground data-placeholder:text-primary-foreground/80"
              >
                <SelectValue placeholder={t('bulkReassignPlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                {items.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {/* Sans agent choisi, le geste est inactif : éteint dès `xl`, absent dessous, où la place manque. */}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={cn(BOUTON_DU_LOT, 'max-md:basis-full', !bulkAgentId && 'max-xl:hidden')}
            disabled={pending || !bulkAgentId}
            onClick={onAssign}
          >
            {t('bulkAssign')}
          </Button>
        </>
      ) : null}
    </>
  );
  const issue = (
    <>
      {bulkError ? (
        <span role="alert" className="w-fit rounded-md bg-background px-2 py-0.5 text-destructive">
          {bulkError}
        </span>
      ) : null}
      {bulkMessage ? (
        <span role="status" className="basis-full">
          {bulkMessage}
          {failureLines.length > 0 ? (
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-primary-foreground/80" data-testid="bulk-failures">
              {failureLines.map((line) => (
                <li key={line.id}>{line.text}</li>
              ))}
            </ul>
          ) : null}
        </span>
      ) : null}
    </>
  );
  if (telephone) {
    return (
      <BarreDeSelectionDeLaCoque aria-label={t('bulkAria')} className="bg-foreground pt-1 text-sm text-primary-foreground">
        <div className="flex basis-full items-center">
          {compte}
          {croix}
        </div>
        {issue}
        {gestes}
      </BarreDeSelectionDeLaCoque>
    );
  }
  return (
    <DansLaBarre place="barre">
      <div
        role="region"
        aria-label={t('bulkAria')}
        data-barre-du-lot=""
        className="bg-foreground px-4 text-sm text-primary-foreground md:max-lg:rounded-lg"
      >
        <div className="flex min-h-(--barre-de-la-liste) items-center gap-2">
          {compte}
          <span className="mx-1 h-4 w-px flex-none bg-card/20" aria-hidden="true" />
          {gestes}
          {croix}
        </div>
        {bulkError || bulkMessage ? <div className="flex flex-wrap gap-2 pb-2.5">{issue}</div> : null}
      </div>
    </DansLaBarre>
  );
}
