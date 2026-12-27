<?php

namespace App\Services\Kyc;

use App\Models\Document;
use App\Models\Enums\DocumentType;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

/**
 * TCK-1063 (P64.04) — une pièce de profil par (profil, type), écrite par les trois `uploadKyc`
 * (`OwnerProfileController`, `AgentProfileController`, `ServiceProviderProfileController`).
 *
 * Un nouvel envoi remplace le fichier : la pièce redevient « non vérifiée », et les trois champs
 * de vérification se vident ensemble. `Document` n'étant pas journalisé, qui avait vérifié la pièce
 * remplacée, et quand, s'écrit au journal d'audit avant d'être effacé (décision du porteur,
 * 2026-10-20).
 */
class ProfilePieces
{
    /**
     * TCK-3264 (P272.03) — la pièce et son fichier, ou rien : un fichier qui ne s'écrit pas laisse la
     * pièce en place, sa vérification et son nom ; un premier dépôt ne laisse aucune pièce.
     *
     * TCK-1026 (P64.05) — pas de `clearMediaCollection()` avant : la collection `singleFile` retire
     * l'ancien fichier APRÈS l'ajout du nouveau. Le fichier se range en dernier : la base revient en
     * arrière, le disque non.
     *
     * @param  array<string, mixed>  $metadata
     * @return array{0: Document, 1: Media}
     */
    public function deposer(Model $profile, DocumentType $type, User $uploader, UploadedFile $file, string $kind, array $metadata): array
    {
        return DB::transaction(function () use ($profile, $type, $uploader, $file, $kind, $metadata): array {
            $document = $this->upsert($profile, $type, $uploader, [
                'name' => $file->getClientOriginalName() ?: ucfirst($kind),
                'description' => null,
                'metadata' => $metadata,
            ]);
            $media = $document->addMedia($file->getRealPath())
                ->usingFileName($file->hashName())
                ->usingName($file->getClientOriginalName() ?: $kind)
                ->toMediaCollection('file');

            return [$document, $media];
        });
    }

    /**
     * @param  array<string, mixed>  $attributes  `name`, `description`, `metadata`…
     */
    private function upsert(Model $profile, DocumentType $type, User $uploader, array $attributes): Document
    {
        return DB::transaction(function () use ($profile, $type, $uploader, $attributes): Document {
            $keys = [
                'documentable_type' => $profile::class,
                'documentable_id' => $profile->getKey(),
                'type' => $type,
            ];

            Document::query()->where($keys)->lockForUpdate()->first()?->logVerificationReset($uploader);

            return Document::query()->updateOrCreate($keys, [
                'uploaded_by' => $uploader->id,
                ...$attributes,
                'is_verified' => false,
                'verified_by' => null,
                'verified_at' => null,
            ]);
        });
    }
}
