<?php

namespace App\Services\Document;

use App\Models\Document;
use App\Models\User;
use App\Services\Media\PrivateMediaAccess;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

/**
 * Manages the `versions` media collection on a Document.
 *
 * Invariants enforced:
 *  - Exactly one version has custom_properties.is_active = true at any time.
 *  - version_number in custom_properties tracks the monotone sequence (1 = first upload).
 *  - Soft-cap: when count > 20 the oldest version is deleted from disk but its
 *    ActivityLog entry (event = document.version.purged) remains for 90 days.
 *  - L'échéance de la version active vit sur le document (`expiry_date`) ; celle d'une version sortante se garde
 *    dans ses propriétés ({@see self::EXPIRY_PROPERTY}, TCK-3204), d'où sa restauration la repose.
 *
 * Implementation note: we query the `media` table directly via Media::query() instead of
 * $document->getMedia() to avoid Spatie's in-memory collection cache, which would return
 * stale results after multiple sequential uploads within the same request lifecycle.
 */
class DocumentVersionService
{
    public const COLLECTION = 'versions';

    public const VERSION_CAP = 20;

    /** L'échéance (`YYYY-MM-DD` ou nulle) d'une version sortie ; absente d'une version archivée avant TCK-3204. */
    public const EXPIRY_PROPERTY = 'expiry_date';

    public function __construct(private readonly PrivateMediaAccess $media) {}

    /**
     * Upload a new version, deactivate the previous active one, log the event.
     *
     * TCK-2300 (P231.03) — la version devient le fichier servi (`Document::currentFile()`) : la
     * vérification et l'échéance de l'ancien fichier se vident, par la voie de TCK-1063, sauf
     * l'échéance neuve qu'apporte la requête. Une pièce de profil ne se versionne pas : vidée de sa
     * vérification, son titulaire pourrait la supprimer (TCK-1062). Elle se renvoie par les assistants.
     *
     * @return Media The newly created media item (active version).
     */
    public function uploadVersion(Document $document, UploadedFile $file, User $actor, ?string $comment = null, ?string $expiryDate = null): Media
    {
        abort_code_if($document->isProfilePiece(), 422, 'document.profile_piece_not_versioned');

        return DB::transaction(function () use ($document, $file, $actor, $comment, $expiryDate): Media {
            $sortante = $this->replaceServedFile($document, $actor, $expiryDate);

            // TCK-2898 — le fichier d'origine (collection `file`) devient la version 1, inactive, au premier
            // remplacement : « l'ancienne reste dans les versions » (l'ajout du coffre, la fiche). Sans cela,
            // la première version neuve était seule listée et l'original ne se lisait plus nulle part.
            // Lu en base, jamais par la relation `media` (la mettre en cache ferait lire à l'appelant une liste périmée).
            $original = $this->freshVersions($document)->isEmpty()
                ? Media::query()->where('model_type', Document::class)->where('model_id', $document->id)->where('collection_name', 'file')->first()
                : null;
            // TCK-3427 (P289.04) — l'original perdu ne se copie pas, et n'interdit pas l'envoi qui répare le document.
            // Un disque qui ne répond pas lève ici : rien ne s'écrit.
            $originalPerdu = $original !== null && ! $this->media->fichierPresent($original);
            if ($originalPerdu) {
                report(new RuntimeException("Document #{$document->id} : le fichier d'origine (média #{$original->id}) n'est plus sur le disque « {$original->disk} », la nouvelle version s'enregistre sans lui."));
            } elseif ($original !== null) {
                $original->copy($document, self::COLLECTION, '', '', fn ($adder) => $adder->withCustomProperties([
                    'is_active' => false,
                    'version_number' => 1,
                    'comment' => null,
                    'uploaded_by_id' => $document->uploaded_by,
                    self::EXPIRY_PROPERTY => $sortante,
                ]));
            }

            // Deactivate previous active version.
            $this->deactivateAll($document, $sortante);

            // Next version number from the DB (not the cached collection): the highest existing
            // one plus one. `count() + 1` repeated 21 once the soft-cap purged the oldest.
            $nextVersion = (int) $this->freshVersions($document)
                ->max(fn (Media $m) => (int) $m->getCustomProperty('version_number', 0)) + 1;

            /** @var Media $media */
            $media = $document
                ->addMedia($file)
                ->withCustomProperties([
                    'is_active' => true,
                    'version_number' => $nextVersion,
                    'comment' => $comment,
                    'uploaded_by_id' => $actor->id,
                ])
                ->toMediaCollection(self::COLLECTION);

            // Log the upload event.
            activity()
                ->causedBy($actor)
                ->performedOn($document)
                ->withProperties([
                    'version_number' => $nextVersion,
                    'file_name' => $media->file_name,
                    'comment' => $comment,
                    'actor_id' => $actor->id,
                    ...($originalPerdu ? ['original_missing' => true] : []),
                ])
                ->event('document.version.uploaded')
                ->log("Version {$nextVersion} uploaded.");

            // Enforce soft-cap.
            $this->enforceCap($document, $actor);

            return $media->refresh();
        });
    }

    /**
     * Restore an archived version as the active one.
     *
     * TCK-3204 (P260.05, décision du porteur du 2026-12-23) — la règle de l'envoi vaut ici : la vérification portait
     * sur un autre fichier, elle se vide ; l'échéance est celle de la version restaurée, nulle si elle n'est pas
     * connue. Sous le même verrou que l'envoi. La version déjà active ne change rien.
     *
     * @param  int|Media  $version  Either the media ID or the Media model itself.
     */
    public function restoreVersion(Document $document, Media|int $version, User $actor): Media
    {
        abort_code_if($document->isProfilePiece(), 422, 'document.profile_piece_not_versioned');
        abort_code_if($version instanceof Media && $version->model_id !== $document->id, 403, 'document.version_mismatch');

        return DB::transaction(function () use ($document, $version, $actor): Media {
            $this->lock($document);
            $media = $this->freshVersions($document)->firstWhere('id', $version instanceof Media ? $version->id : $version);
            abort_code_if($media === null, 404, 'document.version_not_found');

            if ($media->getCustomProperty('is_active')) {
                return $media;
            }

            // TCK-3429 (P289.05) — avant toute écriture : restaurer un fichier perdu rendrait illisible un document
            // qui se lit. Un disque qui ne répond pas lève.
            abort_code_unless($this->media->fichierPresent($media), 422, 'document.version_file_missing');

            $sortante = $this->replaceServedFile($document, $actor, $media->getCustomProperty(self::EXPIRY_PROPERTY));

            // Deactivate all, then reactivate the target.
            $this->deactivateAll($document, $sortante);

            $media->setCustomProperty('is_active', true);
            $media->save();

            $versionNumber = $media->getCustomProperty('version_number');

            activity()
                ->causedBy($actor)
                ->performedOn($document)
                ->withProperties([
                    'version_number' => $versionNumber,
                    'file_name' => $media->file_name,
                    'actor_id' => $actor->id,
                ])
                ->event('document.version.restored')
                ->log("Version {$versionNumber} restored.");

            return $media->refresh();
        });
    }

    /**
     * List all versions ordered by version_number descending (latest first).
     *
     * @return Collection<int, Media>
     */
    public function listVersions(Document $document): Collection
    {
        /** @var Collection<int,Media> */
        return $this->freshVersions($document)
            ->sortByDesc(fn (Media $m) => $m->getCustomProperty('version_number', 0))
            ->values();
    }

    /**
     * Return the currently active media item, or null if none.
     */
    public function activeVersion(Document $document): ?Media
    {
        return $this->freshVersions($document)
            ->first(fn (Media $m) => (bool) $m->getCustomProperty('is_active', false));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Private helpers
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Query the media table directly — bypasses the in-memory cache on the model.
     *
     * @return Collection<int, Media>
     */
    private function freshVersions(Document $document): Collection
    {
        return Media::query()
            ->where('model_type', Document::class)
            ->where('model_id', $document->id)
            ->where('collection_name', self::COLLECTION)
            ->get();
    }

    /** P231.05 (TCK-2239) — deux gestes simultanés sur les versions se sérialisent sur la ligne du document. */
    private function lock(Document $document): Document
    {
        return Document::query()->whereKey($document->getKey())->lockForUpdate()->first() ?? $document;
    }

    /**
     * TCK-2300 (P231.03) — un autre fichier devient celui qui fait foi : la vérification de l'ancien s'efface, après
     * s'être écrite au journal, et `$expiryDate` devient l'échéance. Lu sous le verrou : la vérification qu'on
     * efface est la dernière écrite.
     *
     * @return string|null l'échéance du fichier remplacé, à garder sur sa version
     */
    private function replaceServedFile(Document $document, User $actor, ?string $expiryDate): ?string
    {
        $locked = $this->lock($document);
        $sortante = $locked->expiry_date?->toDateString();

        $locked->logVerificationReset($actor);
        $locked->forceFill([
            'is_verified' => false,
            'verified_by' => null,
            'verified_at' => null,
            'expiry_date' => $expiryDate,
        ])->save();
        $document->setRawAttributes($locked->getAttributes(), true);

        return $sortante;
    }

    /** @param  string|null  $expiryDate  l'échéance que la version sortante garde (TCK-3204) */
    private function deactivateAll(Document $document, ?string $expiryDate): void
    {
        foreach ($this->freshVersions($document) as $media) {
            if ($media->getCustomProperty('is_active')) {
                $media->setCustomProperty('is_active', false);
                $media->setCustomProperty(self::EXPIRY_PROPERTY, $expiryDate);
                $media->save();
            }
        }
    }

    private function enforceCap(Document $document, User $actor): void
    {
        $all = $this->freshVersions($document)
            ->sortBy(fn (Media $m) => $m->getCustomProperty('version_number', 0))
            ->values();

        if ($all->count() <= self::VERSION_CAP) {
            return;
        }

        $oldest = $all->first();
        if ($oldest === null) {
            return;
        }

        // Log before deleting (audit trail preserved for 90 days via spatie activitylog).
        activity()
            ->causedBy($actor)
            ->performedOn($document)
            ->withProperties([
                'version_number' => $oldest->getCustomProperty('version_number'),
                'file_name' => $oldest->file_name,
                'actor_id' => $actor->id,
            ])
            ->event('document.version.purged')
            ->log('Version purged: soft-cap of '.self::VERSION_CAP.' exceeded.');

        $oldest->delete();
    }
}
