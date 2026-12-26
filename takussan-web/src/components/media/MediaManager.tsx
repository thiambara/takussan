'use client';

import {
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
} from 'react';
import { useTranslations } from 'next-intl';
import { Camera, GripVertical, Loader2, Star, Trash2, UploadCloud, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useAnnonce } from '@/hooks/useAnnonce';
import { useFocusDemande } from '@/hooks/useFocusDemande';
import { cibleDeLigne, cibleVoisine, placeDeLaLigne, repliDeLaListe } from '@/lib/focus-de-ligne';
import type { DeplacementDePhoto } from '@/lib/queries/properties-server';
import { cn } from '@/lib/utils';
import { reduirePhotos, reduirePhotosSousPlafond } from '@/lib/reduire-photo';

/**
 * MediaManager — TCK-071
 *
 * Reusable gallery manager with:
 *  - multi-file drag-drop upload zone (images by default) with
 *    per-file progress lines and independent error reporting
 *  - sortable thumbnail grid (native HTML5 drag-drop, no extra dep)
 *    with immediate persist via the caller-provided `onReorder`
 *  - client-side MIME + size validation (prevents pointless requests)
 *
 * Plug the callbacks to any resource's media endpoints. The backend
 * contract we assume:
 *   - `onUpload([file])` — called once PER FILE, sequentially (TCK-673) —
 *     resolves once the item is persisted and returns the freshly-created
 *     media (so the grid updates immediately).
 *   - `onReorder({ mediaId, position })` moves ONE photo; position 1 = cover.
 *     The grid is then re-read (TCK-3822): somebody else may have moved others.
 *   - `onDelete(id)` removes a single item.
 *
 * The component is **optimistic** on reorder / delete — it mutates the
 * grid first, then calls the server. If the server rejects it, the grid is
 * re-read through `onRelire` (P243.02, TCK-2371) : the snapshot captured
 * before the gesture is wrong as soon as two gestures overlap. Without
 * `onRelire`, or if the re-read fails too, the snapshot is the fallback.
 */

export interface MediaItem {
  readonly id: number;
  readonly thumbnail: string;
  readonly preview?: string;
  readonly original?: string;
  readonly order?: number | null;
}

export interface MediaManagerProps {
  readonly items: MediaItem[];
  /** Appelé UNE fois par photo, l'une après l'autre (TCK-673) : `files` n'en porte qu'une. */
  readonly onUpload: (files: File[]) => Promise<MediaItem[]>;
  readonly onReorder: (deplacement: DeplacementDePhoto) => Promise<void>;
  readonly onDelete: (mediaId: number) => Promise<void>;
  /**
   * P243.02 (TCK-2371) — relit la liste du serveur après un geste refusé, et après un déplacement (TCK-3822).
   * Sans elle, un refus remet l'instantané pris avant le geste.
   */
  readonly onRelire?: () => Promise<MediaItem[]>;
  /** Accepted MIME list — defaults to images only. */
  readonly accept?: readonly string[];
  /** Max size per file in bytes — defaults to 10 Mo for property images. */
  readonly maxSize?: number;
  /** Max number of files in a single drop — defaults to 20. */
  readonly maxFiles?: number;
  /** Optional header title rendered above the dropzone. */
  readonly title?: string;
  /** Localized dropzone hint. */
  readonly hint?: string;
}

export interface UploadProgress {
  readonly name: string;
  readonly size: number;
  readonly status: 'pending' | 'uploading' | 'done' | 'error';
  readonly progress: number; // 0..100
  readonly error?: string;
}

const DEFAULT_ACCEPT: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];
const DEFAULT_MAX_SIZE = 10 * 1024 * 1024;
const DEFAULT_MAX_FILES = 20;

function formatMo(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

/**
 * Signature minimale d'un traducteur next-intl. `validateFile` vit au niveau du module — aucun
 * hook n'y est appelable — donc le traducteur lui est PASSÉ par le composant appelant
 * (TCK-292, lot I). Les deux appelants, `MediaManager` et `MediaDropzone`, en ont un.
 */
type Traducteur = (cle: string, valeurs?: Record<string, string | number>) => string;

function validateFile(
  file: File,
  accept: readonly string[],
  maxSize: number,
  t: Traducteur,
): string | null {
  if (!accept.includes(file.type)) {
    return t('unsupported_type', { type: file.type || t('unknown_mime') });
  }
  if (file.size > maxSize) {
    return t('too_large', { size: formatMo(maxSize) });
  }
  return null;
}

export function MediaManager({
  items,
  onUpload,
  onReorder,
  onDelete,
  onRelire,
  accept = DEFAULT_ACCEPT,
  maxSize = DEFAULT_MAX_SIZE,
  maxFiles = DEFAULT_MAX_FILES,
  title,
  hint,
}: MediaManagerProps) {
  const t = useTranslations('media');
  const [grid, setGrid] = useState<MediaItem[]>(items);
  const [progress, setProgress] = useState<UploadProgress[]>([]);
  const [isDragOverDropzone, setIsDragOverDropzone] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  // TCK-596 — un identifiant par instance (voir `MediaDropzone`).
  const inputId = useId();
  // Mirror of `dragIndex` so synchronous drop handlers can read it even
  // before React has committed the state update from dragStart.
  const dragIndexRef = useRef<number | null>(null);
  // P243.02 — les suppressions qui n'ont pas encore dit leur sort : une liste relue entre-temps
  // les porte encore, et leur photo ne doit pas reparaître avant la réponse.
  // P306.04 — la vignette voisine prend le focus de la photo retirée ; une photo n'a pas de contrôle sans effet.
  const listeDesPhotos = `photos-${inputId}`;
  const demanderLeFocus = useFocusDemande();
  const { zone: zoneDAnnonce, annoncer } = useAnnonce();
  const suppressionsEnVolRef = useRef<Set<number>>(new Set());
  // TCK-3822 — ce que la grille a vécu : une liste demandée avant le dernier geste ou le dernier envoi ne le connaît pas.
  const versionRef = useRef(0);

  // Sync external updates (e.g. initial fetch). Pendant le rendu, et non dans un effet
  // (`react-hooks/set-state-in-effect`, levé depuis TCK-673) : même résultat, sans second rendu.
  const [itemsRecus, setItemsRecus] = useState(items);
  if (items !== itemsRecus) {
    setItemsRecus(items);
    setGrid(items);
  }

  const acceptAttr = useMemo(() => accept.join(','), [accept]);

  const handleFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      if (fileList.length > maxFiles) {
        setError(t('max_files_batch', { max: maxFiles }));
        return;
      }

      // Réduites AVANT la validation : une photo de 12 Mo qui tombe sous le plafond une fois
      // réduite n'a pas à être refusée (TCK-542). Les lignes s'affichent pendant la réduction.
      const choisis = Array.from(fileList);
      setProgress(
        choisis.map((f) => ({ name: f.name, size: f.size, status: 'pending', progress: 0 })),
      );
      const files = await reduirePhotos(choisis);
      const entries: UploadProgress[] = files.map((f) => {
        const err = validateFile(f, accept, maxSize, t);
        return {
          name: f.name,
          size: f.size,
          status: err ? 'error' : 'pending',
          progress: err ? 0 : 0,
          error: err ?? undefined,
        };
      });

      setProgress(entries);
      setError(null);

      // TCK-673 (P08.01) — UNE requête par photo, l'une après l'autre. Le lot partait en un seul
      // appel, plafonné par Next (`serverActions.bodySizeLimit`) : au-delà, tout tombait d'un coup,
      // après une progression SIMULÉE jusqu'à 85 %. Chaque ligne dit désormais ce qui arrive à SA
      // photo, et un échec n'emporte pas les autres.
      const majLigne = (i: number, ligne: Partial<UploadProgress>) =>
        setProgress((prev) => prev.map((p, j) => (j === i ? { ...p, ...ligne } : p)));
      try {
        for (let i = 0; i < files.length; i++) {
          if (entries[i].status === 'error') continue;
          majLigne(i, { status: 'uploading', progress: 0 });
          try {
            const created = await onUpload([files[i]]);
            versionRef.current += 1;
            // La photo a pu arriver par une relecture partie pendant l'envoi.
            setGrid((prev) => [...prev, ...created.filter((c) => !prev.some((m) => m.id === c.id))]);
            majLigne(i, { status: 'done', progress: 100 });
          } catch (e) {
            majLigne(i, {
              status: 'error',
              progress: 0,
              error: e instanceof Error ? e.message : t('upload_error'),
            });
          }
        }
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [accept, maxFiles, maxSize, onUpload, t],
  );

  // P243.02 (TCK-2371) — sur l'échec d'un geste, la grille se pose sur la liste relue, pas sur
  // l'instantané d'avant le geste : deux gestes en vol se recouvraient, et une suppression refusée
  // après une autre acceptée faisait reparaître la photo supprimée en base.
  const relireApresEchec = useCallback(
    async (snapshot: MediaItem[]) => {
      if (!onRelire) {
        setGrid(snapshot);
        return;
      }
      try {
        const relue = await onRelire();
        setGrid(relue.filter((m) => !suppressionsEnVolRef.current.has(m.id)));
      } catch {
        setGrid(snapshot);
      }
    },
    [onRelire],
  );

  const persistReorder = useCallback(
    async (next: MediaItem[], deplacement: DeplacementDePhoto) => {
      const snapshot = grid;
      const version = ++versionRef.current;
      setGrid(next);
      try {
        await onReorder(deplacement);
      } catch {
        setError(t('reorder_error'));
        await relireApresEchec(snapshot);
        return;
      }
      if (!onRelire || versionRef.current !== version) return;
      try {
        const relue = await onRelire();
        if (versionRef.current === version) setGrid(relue.filter((m) => !suppressionsEnVolRef.current.has(m.id)));
      } catch {
        // Le déplacement est enregistré : une relecture en panne laisse la grille telle qu'elle est.
      }
    },
    [grid, onRelire, onReorder, relireApresEchec, t],
  );

  const onItemDrop = useCallback(
    (targetIndex: number) => {
      const from = dragIndexRef.current;
      if (from === null || from === targetIndex) {
        setDragIndex(null);
        setDropTarget(null);
        dragIndexRef.current = null;
        return;
      }
      const next = [...grid];
      const [moved] = next.splice(from, 1);
      next.splice(targetIndex, 0, moved);
      setDragIndex(null);
      setDropTarget(null);
      dragIndexRef.current = null;
      void persistReorder(next, { mediaId: moved.id, position: targetIndex + 1 });
    },
    [grid, persistReorder],
  );

  const deleteItem = async (mediaId: number) => {
    const place = placeDeLaLigne(listeDesPhotos, mediaId);
    setBusyId(mediaId);
    const snapshot = grid;
    setGrid((prev) => prev.filter((m) => m.id !== mediaId));
    demanderLeFocus(() => cibleVoisine(place), place.depuis);
    suppressionsEnVolRef.current.add(mediaId);
    versionRef.current += 1;
    try {
      await onDelete(mediaId);
      suppressionsEnVolRef.current.delete(mediaId);
      versionRef.current += 1;
      annoncer(t('annonceSupprimee'));
    } catch {
      suppressionsEnVolRef.current.delete(mediaId);
      setError(t('delete_error'));
      await relireApresEchec(snapshot);
    } finally {
      setBusyId(null);
    }
  };

  const makeCover = useCallback(
    (mediaId: number) => {
      const next = [
        ...grid.filter((m) => m.id === mediaId),
        ...grid.filter((m) => m.id !== mediaId),
      ];
      void persistReorder(next, { mediaId, position: 1 });
    },
    [grid, persistReorder],
  );

  return (
    <div className="space-y-4" data-testid="media-manager">
      {zoneDAnnonce}
      <header className="flex items-baseline justify-between gap-4">
        <div>
          <h3 {...repliDeLaListe(listeDesPhotos)} className="text-base font-semibold text-foreground">{title ?? t('title')}</h3>
          {hint ? (
            <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
          ) : null}
        </div>
        {grid.length > 0 ? (
          <span className="text-xs text-muted-foreground">
            {t.rich('photo_count', {
              count: grid.length,
              sup: (chunks) => <sup>{chunks}</sup>,
            })}
          </span>
        ) : null}
      </header>

      <label
        htmlFor={inputId}
        onDragEnter={(e) => {
          e.preventDefault();
          setIsDragOverDropzone(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOverDropzone(true);
        }}
        onDragLeave={() => setIsDragOverDropzone(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOverDropzone(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-muted/40 px-6 py-10 text-center text-sm text-muted-foreground transition-colors hover:border-primary/60 has-focus-visible:border-primary has-focus-visible:ring-3 has-focus-visible:ring-ring',
          isDragOverDropzone && 'border-primary bg-muted',
        )}
      >
        <UploadCloud className="size-6 text-primary" aria-hidden="true" />
        <p className="text-sm font-medium text-foreground">{t('dropzone_title')}</p>
        <p className="text-xs text-pretty">
          {t('dropzone_hint', { size: formatMo(maxSize), max: maxFiles })}
        </p>
        <input
          ref={fileInputRef}
          id={inputId}
          data-testid="media-manager-input"
          type="file"
          accept={acceptAttr}
          multiple
          className="sr-only"
          onChange={(e) => void handleFiles(e.target.files)}
        />
      </label>

      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {progress.length > 0 ? (
        <ul className="space-y-2" data-testid="media-manager-progress">
          {progress.map((p) => (
            <li
              key={`${p.name}-${p.size}`}
              className={cn(
                'flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md bg-muted px-3 py-2 text-xs',
                p.status === 'error' && 'bg-destructive/10 text-destructive',
              )}
            >
              {/* Nom souple, taille à sa mesure, barre sur sa propre ligne sous `sm` : les
                  largeurs fixes (160 + 80 px) dépassaient la carte à 360 px. */}
              <span className="min-w-0 flex-1 truncate text-foreground">{p.name}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {formatMo(p.size)}
              </span>
              {p.status === 'error' ? (
                <span className="basis-full sm:w-40 sm:basis-auto" role="alert">
                  {p.error}
                </span>
              ) : (
                <div className="h-1.5 basis-full overflow-hidden rounded-full bg-border sm:w-40 sm:basis-auto">
                  <div
                    className={cn(
                      'h-full bg-primary transition-[width]',
                      p.status === 'done' && 'bg-success',
                      // Une server action ne rend aucun octet de progression : la barre dit que
                      // CETTE photo part, sans inventer de pourcentage (TCK-673).
                      p.status === 'uploading' && 'animate-pulse opacity-60',
                    )}
                    style={{ width: p.status === 'uploading' ? '100%' : `${p.progress}%` }}
                    data-testid="progress-bar"
                    data-status={p.status}
                    data-progress={p.progress}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {grid.length > 0 ? (
        <ul
          className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4"
          data-testid="media-manager-grid"
        >
          {grid.map((item, index) => (
            <MediaTile
              key={item.id}
              liste={listeDesPhotos}
              item={item}
              index={index}
              isCover={index === 0}
              isDragging={dragIndex === index}
              isDropTarget={dropTarget === index}
              isBusy={busyId === item.id}
              onDragStart={() => {
                dragIndexRef.current = index;
                setDragIndex(index);
              }}
              onDragOver={(e: ReactDragEvent<HTMLLIElement>) => {
                e.preventDefault();
                setDropTarget(index);
              }}
              onDrop={() => onItemDrop(index)}
              onDragEnd={() => {
                setDragIndex(null);
                setDropTarget(null);
              }}
              onDelete={() => void deleteItem(item.id)}
              onMakeCover={() => makeCover(item.id)}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

interface MediaTileProps {
  readonly liste: string;
  readonly item: MediaItem;
  readonly index: number;
  readonly isCover: boolean;
  readonly isDragging: boolean;
  readonly isDropTarget: boolean;
  readonly isBusy: boolean;
  readonly onDragStart: () => void;
  readonly onDragOver: (e: ReactDragEvent<HTMLLIElement>) => void;
  readonly onDrop: () => void;
  readonly onDragEnd: () => void;
  readonly onDelete: () => void;
  readonly onMakeCover: () => void;
}

function MediaTile({
  liste,
  item,
  index,
  isCover,
  isDragging,
  isDropTarget,
  isBusy,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onDelete,
  onMakeCover,
}: MediaTileProps) {
  const t = useTranslations('media');

  return (
    <li
      {...cibleDeLigne(liste, item.id)}
      draggable
      data-testid="media-tile"
      data-index={index}
      data-cover={isCover ? 'true' : 'false'}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        onDragStart();
      }}
      onDragOver={onDragOver}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
      onDragEnd={onDragEnd}
      className={cn(
        'group relative overflow-hidden rounded-lg border border-border bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring',
        isDragging && 'opacity-40',
        isDropTarget && 'ring-2 ring-primary',
        isBusy && 'pointer-events-none opacity-60',
      )}
    >
      {/* biome-ignore lint/a11y/useAltText: thumbnails have decorative role; grid announces count */}
      {/* eslint-disable-next-line @next/next/no-img-element -- vignette d'un média en cours de gestion (URL d'aperçu locale ou CDN non déclaré) : `next/image` exigerait un hôte connu. */}
      <img
        src={item.thumbnail}
        alt=""
        loading="lazy"
        className="aspect-square w-full object-cover"
        draggable={false}
      />
      <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-background/80 px-2 py-0.5 text-xs font-semibold text-foreground">
        <GripVertical className="size-3" aria-hidden="true" />
        {index + 1}
      </span>
      {isCover ? (
        <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
          <Star className="size-3" aria-hidden="true" />
          {t('cover')}
        </span>
      ) : null}
      {/* Révélées au survol pour une souris SEULEMENT : sur écran tactile il n'y a pas de
          survol, et « Couverture » / « Supprimer » étaient introuvables. */}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-foreground/70 to-transparent p-2 transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-within:opacity-100">
        {!isCover ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onMakeCover}
            className="h-8 px-2.5 text-xs"
          >
            <Star className="size-3" aria-hidden="true" />
            <span className="ml-1">{t('cover')}</span>
          </Button>
        ) : (
          <span aria-hidden="true" />
        )}
        <Button
          type="button"
          variant="destructive"
          size="sm"
          onClick={onDelete}
          aria-label={t('delete_photo_aria')}
          className="h-8 px-2.5 text-xs"
        >
          {isBusy ? (
            <Loader2 className="size-3 animate-spin" aria-hidden="true" />
          ) : (
            <Trash2 className="size-3" aria-hidden="true" />
          )}
        </Button>
      </div>
    </li>
  );
}

/**
 * La validation d'un dépôt de fichiers locaux (sans envoi) : le plafond du nombre, la réduction des
 * photos, le type et le poids. Partagée par `MediaDropzone` et, TCK-2819, par le dépôt de photos de
 * l'assistant d'annonce (`wizard/DepotDePhotos`), qui a son propre dessin et les mêmes règles.
 */
export function useDepotDeFichiers({
  files,
  onChange,
  accept = DEFAULT_ACCEPT,
  maxSize = DEFAULT_MAX_SIZE,
  maxFiles = DEFAULT_MAX_FILES,
}: {
  readonly files: readonly File[];
  readonly onChange: (files: File[]) => void;
  readonly accept?: readonly string[];
  readonly maxSize?: number;
  readonly maxFiles?: number;
}) {
  const t = useTranslations('media');
  const [error, setError] = useState<string | null>(null);

  const deposer = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    if (list.length + files.length > maxFiles) {
      setError(t('max_files', { max: maxFiles }));
      return;
    }
    // TCK-596 — réduites AVANT la validation, comme `MediaManager` (TCK-542), et jusque sous le
    // plafond : une photo de téléphone de 7 Mo passe sous les 5 Mo de l'état des lieux au lieu
    // d'être refusée.
    const reduites = await reduirePhotosSousPlafond(Array.from(list), maxSize);
    const next: File[] = [];
    for (const f of reduites) {
      const err = validateFile(f, accept, maxSize, t);
      if (err) {
        setError(err);
        return;
      }
      next.push(f);
    }
    setError(null);
    onChange(next);
  };

  return { error, deposer, accept, maxSize, maxFiles };
}

/**
 * Minimal self-contained export for consumers that simply want to
 * remove files from a local pending list (see PropertyForm) without
 * persisting to a server. Keeps PropertyForm change-surface small.
 */
export function MediaDropzone({
  onChange,
  files,
  onRemove,
  accept = DEFAULT_ACCEPT,
  maxSize = DEFAULT_MAX_SIZE,
  maxFiles = DEFAULT_MAX_FILES,
  camera = false,
}: {
  readonly onChange: (files: File[]) => void;
  readonly files: File[];
  readonly onRemove: (index: number) => void;
  readonly accept?: readonly string[];
  readonly maxSize?: number;
  readonly maxFiles?: number;
  /**
   * TCK-913 (P08.10) — un second bouton « Prendre une photo » (`capture="environment"`) ouvre
   * directement l'appareil photo, sur les écrans tactiles seulement : sur un ordinateur, `capture`
   * est ignoré et le bouton doublerait la zone.
   */
  readonly camera?: boolean;
}) {
  const t = useTranslations('media');
  const [isDragOver, setIsDragOver] = useState(false);
  const { error, deposer: validateAndEmit } = useDepotDeFichiers({ files, onChange, accept, maxSize, maxFiles });
  // TCK-596 — un identifiant PAR zone. Un id fixe faisait désigner au `<label for>` de chaque zone
  // le premier input de la page : toucher la zone de la pièce N remplissait la pièce 1.
  const inputId = useId();
  const cameraId = useId();

  return (
    <div>
      <label
        htmlFor={inputId}
        onDragEnter={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          void validateAndEmit(e.dataTransfer.files);
        }}
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-muted/40 px-6 py-10 text-center text-sm text-muted-foreground transition-colors hover:border-primary/60 has-focus-visible:border-primary has-focus-visible:ring-3 has-focus-visible:ring-ring',
          isDragOver && 'border-primary bg-muted',
        )}
      >
        <UploadCloud className="size-6 text-primary" aria-hidden="true" />
        <p className="text-sm font-medium text-foreground">{t('dropzone_title')}</p>
        <p className="text-xs text-pretty">
          {t('dropzone_hint_short', { size: formatMo(maxSize), max: maxFiles })}
        </p>
        <input
          id={inputId}
          data-testid="media-dropzone-input"
          type="file"
          accept={accept.join(',')}
          multiple
          className="sr-only"
          onChange={(e) => {
            void validateAndEmit(e.target.files);
          }}
        />
      </label>

      {camera ? (
        <label
          htmlFor={cameraId}
          className="mt-2 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring pointer-fine:hidden"
        >
          <Camera className="size-4 text-primary" aria-hidden="true" />
          {t('take_photo')}
          <input
            id={cameraId}
            type="file"
            accept={accept.join(',')}
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              void validateAndEmit(e.target.files);
              e.target.value = '';
            }}
          />
        </label>
      ) : null}

      {error ? (
        <p className="mt-2 text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {files.length > 0 ? (
        <ul className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              className="group relative overflow-hidden rounded-lg bg-muted p-2 text-xs"
            >
              <span className="block truncate text-foreground">{file.name}</span>
              <span className="block text-muted-foreground">{formatMo(file.size)}</span>
              <button
                type="button"
                onClick={() => onRemove(index)}
                className="absolute right-1 top-1 rounded-full bg-background/70 p-1.5 text-foreground transition-colors hover:bg-background focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
                aria-label={t('remove_file_aria', { name: file.name })}
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
