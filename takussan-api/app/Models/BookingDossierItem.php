<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Models\Enums\DossierPiece;
use App\Services\Booking\BookingDossierService;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * TCK-2872 (ADR-0110 § 2) — une pièce du dossier d'une candidature ou d'une offre : attendue
 * (`required`), reçue (`document_id`, `received_at`), demandée (`requested_at`, `requested_by_id` : la dernière fois ;
 * `first_requested_at` : la première, jamais réécrite).
 *
 * La liste est posée à la création de la réservation et ne s'écrit que par
 * {@see BookingDossierService}. La pièce reçue est un {@see Document} dont le
 * porteur est la réservation : elle se lit selon `DocumentPolicy` (ADR-0099), jamais par ici.
 */
class BookingDossierItem extends AbstractModel
{
    /** TCK-3853 (P325.03, ADR-0110 amendé) — la première demande d'une pièce tient la demande ce nombre de jours. */
    public const JOURS_DE_TENUE = 3;

    protected $fillable = [
        'booking_id', 'piece', 'required', 'document_id', 'requested_at', 'first_requested_at', 'requested_by_id', 'received_at',
    ];

    protected $casts = [
        'piece' => DossierPiece::class,
        'required' => 'boolean',
        'requested_at' => 'datetime',
        'first_requested_at' => 'datetime',
        'received_at' => 'datetime',
    ];

    protected static array $queryFields = [
        'id', 'booking_id', 'piece', 'required', 'document_id', 'requested_at', 'received_at',
    ];

    public function booking(): BelongsTo
    {
        return $this->belongsTo(Booking::class);
    }

    public function document(): BelongsTo
    {
        return $this->belongsTo(Document::class);
    }

    /** TCK-3853 — la fin des trois jours ; `null` pour une pièce jamais demandée, ou demandée avant la règle. */
    public function finDeTenue(): ?CarbonImmutable
    {
        return $this->first_requested_at === null
            ? null
            : CarbonImmutable::instance($this->first_requested_at)->addDays(self::JOURS_DE_TENUE);
    }

    /**
     * TCK-3853 — les pièces qui tenaient encore la demande après `$instant` : ni reçues avant lui, ni au bout de leurs
     * trois jours.
     *
     * @param  Builder<BookingDossierItem>  $query
     * @return Builder<BookingDossierItem>
     */
    public function scopeTientApres(Builder $query, CarbonInterface $instant): Builder
    {
        return $query
            ->where('first_requested_at', '>', $instant->copy()->subDays(self::JOURS_DE_TENUE))
            ->where(fn (Builder $q) => $q->whereDoesntHave('document')->orWhere('received_at', '>', $instant));
    }
}
