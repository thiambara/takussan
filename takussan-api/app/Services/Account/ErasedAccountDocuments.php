<?php

namespace App\Services\Account;

use App\Console\Commands\PruneEndedKycPieces;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Document;
use App\Models\DocumentShareLink;
use App\Models\Lease;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

/**
 * TCK-3200 (P260.03, décision du porteur du 2026-12-23) — le sort des pièces d'un compte à son effacement :
 *
 * - déposées sur le compte (« Mes pièces ») : supprimées définitivement, fichiers, versions et liens compris ;
 * - déposées par la personne dans un dossier d'agence dont elle est le client (fiche, réservation, bail) : gardées
 *   par l'agence, sans nom de personne, datées ({@see Document::RELATION_ENDED_AT}) pour que
 *   {@see PruneEndedKycPieces} supprime celles de vérification cinq ans plus tard ;
 * - rattachées à un de ses profils : gardées sans nom, le profil porte la date (TCK-1061).
 *
 * Les liens que la personne a créés vers une pièce gardée sont révoqués ; ceux de l'agence restent. Un document
 * qu'un membre du personnel a rangé pour son agence n'est pas une pièce du compte : il garde son nom.
 */
class ErasedAccountDocuments
{
    /**
     * Les pièces déposées dans les dossiers dont le compte est le client. À lire AVANT que ses fiches ne soient
     * détachées (`customers.user_id`), qui seules le désignent.
     *
     * @return list<int>
     */
    public function inAgencyFiles(User $user): array
    {
        $fiches = Customer::withTrashed()->where('user_id', $user->id)->pluck('id')->all();
        if ($fiches === []) {
            return [];
        }

        return Document::withTrashed()
            ->where('uploaded_by', $user->id)
            ->where(fn (Builder $q) => $q
                ->where(fn (Builder $d) => $d->where('documentable_type', Customer::class)->whereIn('documentable_id', $fiches))
                ->orWhere(fn (Builder $d) => $d->where('documentable_type', Booking::class)
                    ->whereIn('documentable_id', Booking::withTrashed()->whereIn('customer_id', $fiches)->select('id')))
                ->orWhere(fn (Builder $d) => $d->where('documentable_type', Lease::class)
                    ->whereIn('documentable_id', Lease::withTrashed()->whereIn('tenant_id', $fiches)->select('id'))))
            ->orderBy('id')
            ->pluck('id')
            ->map(fn ($id) => (int) $id)
            ->all();
    }

    /** @param  list<int>  $inAgencyFiles  {@see self::inAgencyFiles()} */
    public function settle(User $user, array $inAgencyFiles): void
    {
        Document::withTrashed()
            ->where('documentable_type', User::class)
            ->where('documentable_id', $user->id)
            ->get()
            ->each(fn (Document $document) => $document->forceDelete());

        $this->keepWithoutName($user, Document::withTrashed()->whereIn('id', $inAgencyFiles), now()->toDateString());
    }

    /**
     * Retire le nom d'origine de pièces gardées (document, médias et fichiers) au profit du type, et révoque les
     * liens que la personne a créés vers elles.
     *
     * @param  Builder<Document>  $pieces
     */
    public function keepWithoutName(User $user, Builder $pieces, ?string $endedAt = null): void
    {
        $documents = $pieces->with('media')->get();

        foreach ($documents as $document) {
            $label = $document->type?->value ?? 'document';
            $document->forceFill([
                'name' => $label,
                ...($endedAt !== null ? ['metadata' => [...($document->metadata ?? []), Document::RELATION_ENDED_AT => $endedAt]] : []),
            ])->save();
            $document->media->each(fn (Media $media) => $this->renameMedia($media, $label));
        }

        DocumentShareLink::query()
            ->whereIn('document_id', $documents->modelKeys())
            ->where('created_by_id', $user->id)
            ->whereNull('revoked_at')
            ->update(['revoked_at' => now()]);
    }

    /**
     * Copie sous le nom neutre, puis supprime l'ancien fichier APRÈS le commit : le déplacement que fait
     * medialibrary à l'écriture de `file_name` perdrait le fichier si la transaction de l'effacement échouait ensuite.
     */
    private function renameMedia(Media $media, string $label): void
    {
        $extension = strtolower(pathinfo($media->file_name, PATHINFO_EXTENSION));
        $nomNeutre = preg_match('/^[a-z0-9]{1,5}$/', $extension) === 1 ? "{$label}.{$extension}" : $label;
        $ancien = $media->getPathRelativeToRoot();
        $media->name = $label;

        $disk = Storage::disk($media->disk);
        if ($media->file_name !== $nomNeutre && $disk->exists($ancien)) {
            $nouveau = dirname($ancien).'/'.$nomNeutre;
            throw_unless($disk->copy($ancien, $nouveau), \RuntimeException::class, "Copie refusée par le disque « {$media->disk} » (média {$media->id}).");
            DB::afterCommit(fn () => $disk->delete($ancien));
        }

        // Sans événement : l'observateur de medialibrary déplacerait un fichier déjà copié.
        $media->file_name = $nomNeutre;
        $media->saveQuietly();
    }
}
