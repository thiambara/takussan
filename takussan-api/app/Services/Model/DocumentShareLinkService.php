<?php

namespace App\Services\Model;

use App\Exceptions\ApiError;
use App\Models\Document;
use App\Models\DocumentShareLink;
use App\Models\Enums\UserStatus;
use App\Models\User;
use App\Services\Documents\AuteurDuDocument;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;

class DocumentShareLinkService
{
    /** TCK-602 (ADR-0051 §7) — 32 octets aléatoires, en base64url : 43 caractères. */
    public const TOKEN_BYTES = 32;

    /** Mots de passe faux tolérés par lien, toutes adresses confondues, sur la fenêtre. */
    public const PASSWORD_MAX_ATTEMPTS = 5;

    public const PASSWORD_DECAY_SECONDS = 900;

    /** @param array<string,mixed> $data */
    public function create(Document $document, User $actor, array $data = []): DocumentShareLink
    {
        return DocumentShareLink::create([
            'document_id' => $document->id,
            'created_by_id' => $actor->id,
            'token' => rtrim(strtr(base64_encode(random_bytes(self::TOKEN_BYTES)), '+/', '-_'), '='),
            'expires_at' => $data['expires_at'] ?? now()->addDays(7),
            'max_downloads' => $data['max_downloads'] ?? null,
            'password_hash' => isset($data['password']) ? bcrypt($data['password']) : null,
            'downloads_count' => 0,
        ]);
    }

    public function validate(string $token, ?string $password = null): DocumentShareLink
    {
        // TCK-602 — recherche par l'empreinte : le jeton en clair n'est plus en base.
        $hash = DocumentShareLink::hashToken($token);
        $link = DocumentShareLink::query()->where('token_hash', $hash)->firstOrFail();
        abort_if(! hash_equals((string) $link->token_hash, $hash), 404);

        abort_code_if($link->revoked_at !== null, 410, 'share_link.revoked');
        // TCK-3146 (P260.02) — le document supprimé (en douceur) ne supprime pas ses liens : ils ne valent plus.
        // TCK-3202 (P260.04) — de même quand le porteur du document (bien, bail, fiche…) est supprimé.
        abort_code_if($link->document?->documentable === null, 410, 'share_link.revoked');
        abort_code_if($link->expires_at !== null && $link->expires_at->isPast(), 410, 'share_link.expired');
        abort_code_if(
            $link->max_downloads !== null && $link->downloads_count >= $link->max_downloads,
            410,
            'share_link.download_limit'
        );
        // TCK-3227 (P263.05) — le lien d'un particulier bloqué ne vaut rien le temps du blocage. Celui d'un membre
        // du personnel appartient à l'agence, qui le révoque. Lu à chaque ouverture, jamais écrit sur le lien.
        abort_code_if(
            $link->creator?->status === UserStatus::Blocked
                && ! AuteurDuDocument::estDuPersonnel($link->document, (int) $link->created_by_id),
            410,
            'share_link.revoked',
        );

        if ($link->password_hash !== null) {
            // TCK-602 (ADR-0051 §7) — les essais faux se comptent PAR LIEN, quelle que soit
            // l'adresse : un limiteur par IP se contourne en changeant d'adresse. Au-delà, même
            // le bon mot de passe attend la fin de la fenêtre.
            // VERIF-602 m1 — l'essai est compté AVANT d'être évalué, par l'incrément atomique du
            // cache, et c'est la valeur qu'il rend qui décide : des requêtes simultanées ne passent
            // plus toutes un contrôle lu avant le premier compte. Le bon mot de passe rend son essai.
            // TCK-3182 (P264.03) — une ouverture sans mot de passe n'est pas un essai : elle lit le verrou, sans compter.
            $key = 'share-password:'.$link->getKey();
            $verrouille = $password === null
                ? RateLimiter::tooManyAttempts($key, self::PASSWORD_MAX_ATTEMPTS)
                : RateLimiter::hit($key, self::PASSWORD_DECAY_SECONDS) > self::PASSWORD_MAX_ATTEMPTS;
            if ($verrouille) {
                $attente = max(1, RateLimiter::availableIn($key));
                throw (new ApiError(429, 'share_link.too_many_attempts', [], ['Retry-After' => (string) $attente]))
                    ->with(['retry_after' => $attente]);
            }
            abort_code_if(
                $password === null || ! Hash::check($password, $link->password_hash),
                401,
                'share_link.password_invalid',
            );
            RateLimiter::decrement($key, self::PASSWORD_DECAY_SECONDS);
        }

        return $link;
    }

    /**
     * TCK-3154 (P260.09) — prend une place, à appeler AVANT de servir le fichier. Le plafond lu par
     * {@see validate()} peut être atteint entre-temps par un autre téléchargement : c'est cette mise à jour
     * conditionnelle, en une seule instruction, qui décide.
     */
    public function recordDownload(DocumentShareLink $link): void
    {
        $prises = DocumentShareLink::query()
            ->whereKey($link->getKey())
            ->where(fn (Builder $q) => $q->whereNull('max_downloads')->orWhereColumn('downloads_count', '<', 'max_downloads'))
            ->increment('downloads_count', 1, ['last_accessed_at' => now()]);

        abort_code_if($prises === 0, 410, 'share_link.download_limit');
    }

    /**
     * TCK-3202 (P260.04) — révoque les liens encore ouverts des documents de ce porteur, documents supprimés
     * compris : restaurés, ils ne doivent pas rouvrir un lien.
     */
    public function revokeOfCarrier(Model $porteur): void
    {
        DocumentShareLink::query()
            ->whereNull('revoked_at')
            ->whereIn('document_id', Document::withTrashed()
                ->where('documentable_type', $porteur->getMorphClass())
                ->where('documentable_id', $porteur->getKey())
                ->select('id'))
            ->update(['revoked_at' => now()]);
    }

    public function revoke(DocumentShareLink $link): void
    {
        $link->update(['revoked_at' => now()]);
    }
}
