'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { DoorOpen, Loader2, Trash2 } from 'lucide-react';

import { PageHeader } from '@/components/console';
import { EmptyState } from '@/components/feedback';
import { MediaDropzone } from '@/components/media';
import { QueryBoundary } from '@/components/shared/QueryBoundary';
import { VignettePrivee } from '@/components/shared/VignettePrivee';
import { Button, buttonVariants } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useFormatteurs, type Formatteurs } from '@/lib/format/useFormatteurs';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';
import {
  useDeleteInventoryRoomPhoto,
  useDisputeInventory,
  useInventory,
  useSubmitInventory,
  useUploadInventoryRoomPhotos,
} from '@/lib/queries/inventory';
import type { Inventory, InventoryRoomPhoto } from '@/types/inventory';

/**
 * TCK-596 — le plafond de l'API (`UploadRoomPhotosInventoryRequest` : `max:5120` Ko). La zone
 * l'affiche et réduit chaque photo jusque sous lui avant de valider : une photo de téléphone plus
 * lourde passe, réduite, au lieu d'être refusée.
 */
import { INVENTORY_PHOTO_MAX_BYTES, photosDeLaPiece } from './terrain/parcours';
export { INVENTORY_PHOTO_MAX_BYTES };

import {
  InventoryElementStateBadge,
  InventoryStatusBadge,
  InventoryTypeBadge,
} from './InventoryBadges';
import { InventorySignatures } from './InventorySignatures';
import { InventoryPdfButton } from './InventoryPdfButton';
import { RemettreEnBrouillon } from './RemettreEnBrouillon';
import { gestesDeLEtatDesLieux } from './gestes';
import { ParcoursDeTerrain } from './terrain/ParcoursDeTerrain';
import { RecapEtSignatures } from './terrain/RecapEtSignatures';

/**
 * TCK-2647 — un BROUILLON que le lecteur peut modifier s'ouvre sur le parcours de terrain, à la
 * première pièce non terminée (reprise après une coupure) ; `?piece=N` y revient sur une pièce.
 * TCK-2648 — `?etape=signatures` ouvre le récapitulatif et les signatures sur place (la dernière pièce
 * du parcours y mène). Sinon, la fiche : son en-tête nomme le logement (jamais « #25 »), et il n'est
 * rendu que hors du parcours et du récapitulatif, qui portent le leur.
 */
export function InventoryDetail({ id }: { readonly id: number }) {
  useLecturesDuServeur();
  const query = useInventory(id);
  useAttendreLesLectures();
  const parametres = useSearchParams();
  const brut = parametres?.get('piece') ?? '';
  const piece = /^\d{1,3}$/.test(brut) ? Number(brut) || null : null;
  const etape = parametres?.get('etape') ?? null;

  return (
    <QueryBoundary query={query}>
      {(payload) =>
        enRecap(payload.data, etape) ? (
          <RecapEtSignatures inventory={payload.data} />
        ) : enTerrain(payload.data, piece) ? (
          <ParcoursDeTerrain inventory={payload.data} pieceDemandee={piece} />
        ) : (
          <div className="space-y-6">
            <EnTeteDeLaFiche inventory={payload.data} />
            <InventoryBody inventory={payload.data} />
          </div>
        )
      }
    </QueryBoundary>
  );
}

/**
 * TCK-2648 — le récapitulatif s'ouvre à qui conduit l'état des lieux (`abilities.update`), tant qu'il
 * se signe — et encore signé, pour que « Terminer » s'active sous les deux signatures. Le locataire et
 * le bailleur qui ne le modifient pas restent sur la fiche, où chacun signe depuis son compte.
 */
function enRecap(inventory: Inventory, etape: string | null): boolean {
  return (
    etape === 'signatures' &&
    inventory.abilities?.update === true &&
    (inventory.status === 'draft' || inventory.status === 'pending_signature' || inventory.status === 'signed')
  );
}

/** Le titre de la fiche : « État des lieux d'entrée — Appartement F3 · Mermoz ». */
function titreDeLaFiche(inventory: Inventory, t: (cle: 'titreAvecBien', valeurs: Record<string, string>) => string, type: string): string {
  const bien = inventory.property?.title;
  return bien ? t('titreAvecBien', { type, bien }) : type;
}

function EnTeteDeLaFiche({ inventory }: { readonly inventory: Inventory }) {
  const t = useTranslations('inventory.detail');
  const tTerrain = useTranslations('inventory.terrain');
  const tConsole = useTranslations('console.pageHeader');
  const titre = titreDeLaFiche(inventory, t, tTerrain(inventory.type === 'move_out' ? 'titre.move_out' : 'titre.move_in'));
  return (
    <PageHeader
      title={titre}
      // TCK-2617 — plus de bouton « ← Retour » : la flèche de l'en-tête au téléphone, le fil dès `md`.
      fil={{
        label: tConsole('breadcrumb'),
        etapes: [{ label: tTerrain('fil.liste'), href: '/app/inventories' }, { label: titre }],
      }}
    />
  );
}

/**
 * TCK-2648 (AC4) — une date sans « 00:00 » quand l'heure n'est pas connue : un instant posé à minuit
 * (heure de Dakar) est une date saisie sans heure, et se dit comme telle.
 */
export function dateSansHeureFictive(f: Formatteurs, iso: string | null | undefined): string {
  if (!iso) return '—';
  return f.heure(iso) === '00:00' ? f.date(iso) : f.dateTime(iso);
}

/**
 * TCK-2647 — le brouillon s'ouvre dans le parcours de terrain quand une pièce y est EXPLICITEMENT
 * inachevée (`completed: false`, posé par « Démarrer »), ou quand `?piece=` le demande (« Revoir les
 * pièces »). Une pièce SANS la clé (brouillon antérieur au parcours) n'y envoie pas : sinon un
 * brouillon dont le serveur ne garderait pas `completed` rouvrirait la pièce 1 sans fin.
 */
function enTerrain(inventory: Inventory, piece: number | null): boolean {
  // TCK-3011 — le parcours est celui d'un brouillon que le lecteur MODIFIE (`abilities.edit`).
  if (!gestesDeLEtatDesLieux(inventory).modifier || inventory.rooms.length === 0) return false;
  return piece !== null || inventory.rooms.some((r) => r.completed === false);
}

function InventoryBody({ inventory }: { readonly inventory: Inventory }) {
  const t = useTranslations('inventory.detail');
  const tLease = useTranslations('lease');
  const tConditions = useTranslations('inventory.conditions');
  const tTerrain = useTranslations('inventory.terrain');
  const f = useFormatteurs();
  // TCK-1869 (P189.02), TCK-3011 — `abilities.edit` : la policy ET le brouillon, jugés par l'API ; le
  // locataire et le bailleur suspendu lisent le brouillon, ils ne le modifient pas.
  const canEditDraft = gestesDeLEtatDesLieux(inventory).modifier;

  return (
    <div className="space-y-6">
      <header className="rounded-xl bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold tracking-tight text-balance text-foreground">
              {inventory.property?.title ?? tTerrain(inventory.type === 'move_out' ? 'titre.move_out' : 'titre.move_in')}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {inventory.property?.has_public_page === false ? null : (
                <>
                  {inventory.property?.slug ? (
                    <Link
                      href={`/properties/${inventory.property.slug}`}
                      className="underline-offset-2 hover:text-foreground hover:underline"
                    >
                      {t('viewProperty')}
                    </Link>
                  ) : (
                    tTerrain('contexte.bienSansTitre')
                  )}
                  {' · '}
                </>
              )}
              <Link
                href={`/app/leases/${inventory.lease_id}`}
                className="underline-offset-2 hover:text-foreground hover:underline"
              >
                {inventory.lease?.reference_number ?? tLease('fallbackReference', { id: String(inventory.lease_id) })}
              </Link>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <InventoryTypeBadge type={inventory.type} />
            <InventoryStatusBadge status={inventory.status} />
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 text-xs text-muted-foreground tabular-nums lg:grid-cols-4">
          <div>
            <dt className="font-semibold uppercase tracking-wide">{t('generalCondition')}</dt>
            <dd className="mt-0.5 text-foreground">
              {tConditions(inventory.general_condition)}
            </dd>
          </div>
          <div>
            <dt className="font-semibold uppercase tracking-wide">{t('conductedAt')}</dt>
            <dd className="mt-0.5 text-foreground">{dateSansHeureFictive(f, inventory.conducted_at)}</dd>
          </div>
          {/* TCK-2648 (AC4) — les signatures se disent UNE fois, nommées, dans « Signatures des parties ». */}
        </dl>

        {inventory.notes ? (
          <p className="mt-4 max-w-prose whitespace-pre-wrap rounded-lg bg-muted p-3 text-sm leading-relaxed text-foreground">
            {inventory.notes}
          </p>
        ) : null}
      </header>

      <ActionBar inventory={inventory} />

      <SignatureSection inventory={inventory} />

      {/* TCK-2648 — « Revenir aux pièces » du récapitulatif, une fois figé, relit les pièces ici. */}
      <section id="pieces" className="scroll-mt-20 space-y-3">
        <h2 className="font-display text-base font-semibold text-foreground tabular-nums">
          {t('rooms', { count: String(inventory.rooms.length) })}
        </h2>
        {inventory.rooms.length === 0 ? (
          <EmptyState
            icon={<DoorOpen className="size-8" aria-hidden="true" />}
            title={t('empty_rooms_title')}
            description={t('empty_rooms_description')}
          />
        ) : (
          <div className="space-y-3">
            {inventory.rooms.map((room, index) => (
              <RoomCard
                key={`${room.name}-${index}`}
                room={room}
                inventoryId={inventory.id}
                canUpload={canEditDraft}
                photos={photosDeLaPiece(inventory, room)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function RoomCard({
  room,
  inventoryId,
  canUpload,
  photos: sent,
}: {
  readonly room: Inventory['rooms'][number];
  readonly inventoryId: number;
  readonly canUpload: boolean;
  readonly photos: readonly InventoryRoomPhoto[];
}) {
  const t = useTranslations('inventory.detail');
  const tConditions = useTranslations('inventory.conditions');
  const upload = useUploadInventoryRoomPhotos(inventoryId);
  const remove = useDeleteInventoryRoomPhoto(inventoryId);
  const messageErreur = useMessageErreurApi();
  const [photos, setPhotos] = useState<File[]>([]);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreurEnvoi, setErreurEnvoi] = useState<unknown>(null);

  // TCK-2370 (P236.02) — une photo par appel, comme la clôture (TCK-2330) : tout le lot dans un
  // corps (jusqu'à 20 photos de 5 Mo) dépassait la borne du proxy (25 Mio). Le premier échec arrête
  // tout et se dit ; une photo jointe sort de la sélection, pour que réessayer n'envoie que le reste.
  const envoyer = async () => {
    setEnvoi(true);
    setErreurEnvoi(null);
    try {
      for (const photo of photos) {
        await upload.mutateAsync({ files: [photo], roomId: room.id, roomName: room.name });
        setPhotos((restantes) => restantes.filter((p) => p !== photo));
      }
    } catch (e) {
      setErreurEnvoi(e);
    } finally {
      void upload.relire();
      setEnvoi(false);
    }
  };

  return (
    <article className="rounded-xl bg-card p-4" data-testid={`room-card-${room.name}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display text-sm font-semibold text-foreground">{room.name}</h3>
          <p className="text-xs text-muted-foreground">
            {t('roomCondition', { condition: tConditions(room.condition) })}
          </p>
        </div>
      </div>

      {room.notes ? (
        <p className="mt-2 max-w-prose whitespace-pre-wrap text-sm leading-relaxed text-foreground">{room.notes}</p>
      ) : null}

      {room.elements && room.elements.length > 0 ? (
        <ul className="mt-3 space-y-1.5">
          {room.elements.map((el, i) => (
            <li
              key={`${el.label}-${i}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted px-3 py-2 text-sm"
            >
              <span className="font-medium text-foreground">{el.label}</span>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {el.state ? <InventoryElementStateBadge state={el.state} /> : <span className="text-xs text-muted-foreground">{t('nonQualifie')}</span>}
                {el.notes ? (
                  <span className="text-xs text-muted-foreground">{el.notes}</span>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {sent.length > 0 ? (
        <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6" aria-label={t('roomPhotos', { room: room.name })}>
          {sent.map((photo, i) => (
            <li key={photo.id} className="relative overflow-hidden rounded-lg bg-muted outline outline-1 -outline-offset-1 outline-border">
              {/* TCK-2088 — la `preview` signée dans la tuile, l'original au clic. */}
              <a
                href={photo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <VignettePrivee
                  vignette={photo.preview_url}
                  original={photo.url}
                  alt={t('roomPhotoAlt', { index: i + 1, room: room.name })}
                  className="aspect-square w-full object-cover"
                  loading="lazy"
                />
              </a>
              {canUpload ? (
                <button
                  type="button"
                  onClick={async () => {
                    setDeletingId(photo.id);
                    try {
                      await remove.mutateAsync(photo.id);
                    } catch {
                      // Surfaced via `remove.isError` below.
                    } finally {
                      setDeletingId(null);
                    }
                  }}
                  disabled={deletingId !== null}
                  aria-label={t('deleteRoomPhotoAria', { index: i + 1, room: room.name })}
                  className="absolute right-1 top-1 inline-flex size-8 items-center justify-center rounded-full bg-background/80 text-foreground transition-colors hover:bg-background focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
                >
                  {deletingId === photo.id ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  )}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {remove.isError ? (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {t('deleteRoomPhotoFailed')}
        </p>
      ) : null}

      {canUpload ? (
        <div className="mt-3 space-y-3 rounded-lg border border-dashed border-border p-3">
          <MediaDropzone
            camera
            maxSize={INVENTORY_PHOTO_MAX_BYTES}
            onChange={(next) => setPhotos((prev) => [...prev, ...next])}
            files={photos}
            onRemove={(index) =>
              setPhotos((prev) => prev.filter((_, i) => i !== index))
            }
          />
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={photos.length === 0 || envoi}
              onClick={() => void envoyer()}
            >
              {envoi ? t('sending') : t('sendPhotos')}
            </Button>
            {erreurEnvoi !== null ? (
              <span role="alert" className="text-xs text-destructive">
                {messageErreur(erreurEnvoi, t('uploadFailed'))}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}

function ActionBar({ inventory }: { readonly inventory: Inventory }) {
  const t = useTranslations('inventory.detail');
  const tStatus = useTranslations('inventory.status');
  const submit = useSubmitInventory(inventory.id);
  const dispute = useDisputeInventory(inventory.id);
  const messageErreur = useMessageErreurApi();
  // P228.05 (TCK-2218) — l'envoi à la signature refusé (écran périmé : l'état des lieux n'est plus un
  // brouillon) se dit sous les gestes ; il ne disait rien.
  const [erreurEnvoi, setErreurEnvoi] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [showDispute, setShowDispute] = useState(false);

  // TCK-3011 (ADR-0139) — chaque geste suit l'API, policy ET état (`./gestes.ts`) : ni le statut, ni
  // `update && status`. TCK-2648 (AC3) — « Contester » aux deux parties seules ; la signature sur place
  // (code SMS au locataire, l'agence pour le bailleur) à qui conduit l'état des lieux.
  const gestes = gestesDeLEtatDesLieux(inventory);
  const canSubmit = gestes.envoyer;
  const canDispute = gestes.contester;
  const surPlace = gestes.signerSurPlace;
  const canReturnToDraft = gestes.remettreEnBrouillon;
  // L'action principale quand rien n'est à soumettre ; secondaire à côté de « Soumettre ».
  const varianteSurPlace = canSubmit ? 'outline' : 'default';
  // PDF download is surfaced here (always visible when signed) so it sits
  // next to the other actions. Signing itself happens in <SignatureSection>.
  const showPdfAction = inventory.signed_at !== undefined && inventory.signed_at !== null;

  if (!canSubmit && !canDispute && !showPdfAction && !surPlace && !canReturnToDraft) {
    return (
      <div className="rounded-xl bg-card p-4 text-sm text-muted-foreground sm:p-5">
        {t('terminalState', { status: tStatus(inventory.status) })}
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        {canSubmit ? (
          <Link href={`/app/inventories/${inventory.id}?piece=1`} className={buttonVariants({ variant: 'outline' })}>
            {t('revoirLesPieces')}
          </Link>
        ) : null}
        {surPlace ? (
          <Link href={`/app/inventories/${inventory.id}?etape=signatures`} className={buttonVariants({ variant: varianteSurPlace })}>
            {t('faireSignerSurPlace')}
          </Link>
        ) : null}
        {canSubmit ? (
          <Button
            type="button"
            onClick={() => {
              setErreurEnvoi(null);
              submit.mutate(undefined, {
                onError: (erreur) => setErreurEnvoi(messageErreur(erreur)),
              });
            }}
            disabled={submit.isPending}
          >
            {submit.isPending ? t('submitting') : t('submitForSignature')}
          </Button>
        ) : null}
        {canReturnToDraft ? <RemettreEnBrouillon inventory={inventory} /> : null}
        {canDispute ? (
          <Button
            type="button"
            variant="outline"
            disabled={dispute.isPending}
            onClick={() => setShowDispute((v) => !v)}
          >
            {showDispute ? t('cancelDispute') : t('dispute')}
          </Button>
        ) : null}
        {showPdfAction ? (
          <InventoryPdfButton
            inventoryId={inventory.id}
            signedAt={inventory.signed_at ?? null}
          />
        ) : null}
      </div>
      {erreurEnvoi ? (
        <p role="alert" className="text-xs text-destructive">
          {erreurEnvoi}
        </p>
      ) : null}

      {showDispute ? (
        <div className="space-y-2 rounded-lg bg-muted p-3">
          <label
            htmlFor="dispute-reason"
            className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {t('disputeReason')}
          </label>
          <Textarea
            profil="texte-long"
            id="dispute-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            readOnly={dispute.isPending}
            rows={3}
            className="bg-card"
            placeholder={t('disputeReasonPlaceholder')}
          />
          {dispute.isError ? (
            <p role="alert" className="text-xs text-destructive">
              {t('disputeFailed')}
            </p>
          ) : null}
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={reason.trim().length === 0 || dispute.isPending}
            onClick={async () => {
              try {
                await dispute.mutateAsync({ reason });
                setReason('');
                setShowDispute(false);
              } catch {
                /* surfaced via `dispute.isError` above */
              }
            }}
          >
            {t('sendDispute')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Renders the two-party signature block. The canvas is only offered while
 * the inventory is actively signable (`draft` or `pending_signature`).
 *
 * TCK-596 — le canevas s'ouvre à qui l'API laisse signer, et à lui seul : `can_sign_as` est jugé
 * par le même prédicat que la signature (`InventorySignatureService::canSignAs`). Deviner à partir
 * des rôles ouvrait le canevas bailleur à tout `agent|agency_admin|owner|super_admin`, puis l'API
 * répondait 403 ; le super-admin voyait même les deux.
 */
function SignatureSection({ inventory }: { readonly inventory: Inventory }) {
  // TCK-3011 — `can_sign_as` ne nomme que les rôles qui peuvent signer MAINTENANT (statut, déjà signé).
  const gestes = gestesDeLEtatDesLieux(inventory);

  return (
    <InventorySignatures
      inventory={inventory}
      canSignTenant={gestes.signerCommeLocataire}
      canSignLandlord={gestes.signerCommeBailleur}
      landlordOnBehalfOf={inventory.sign_on_behalf_of?.full_name ?? null}
      nomDuLocataire={inventory.tenant?.full_name ?? null}
      nomDuBailleur={inventory.landlord?.full_name ?? null}
    />
  );
}
