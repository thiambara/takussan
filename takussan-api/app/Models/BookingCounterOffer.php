<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Models\Enums\CounterOfferStatus;
use App\Services\Booking\BookingCounterOfferService;
use App\Support\FinInclusive;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * TCK-2873 (ADR-0110 § 5) — une contre-offre de l'agence sur une offre d'achat en attente : un
 * prix (`amount`), un message facultatif, une validité (`valid_until`, un JOUR, inclus jusqu'à la
 * fin de la journée de Dakar) et son état ({@see CounterOfferStatus}).
 *
 * Ne s'écrit que par {@see BookingCounterOfferService}, et se lit dans la
 * réservation (`BookingResource::counter_offer`, la dernière) : aucune route ne la lit seule.
 */
class BookingCounterOffer extends AbstractModel
{
    protected $fillable = [
        'booking_id', 'amount', 'message', 'valid_until', 'created_by_id', 'status', 'responded_at',
    ];

    protected $casts = [
        'amount' => 'decimal:2',
        'valid_until' => 'date',
        'status' => CounterOfferStatus::class,
        'responded_at' => 'datetime',
    ];

    protected static array $queryFields = [
        'id', 'booking_id', 'amount', 'message', 'valid_until', 'status', 'responded_at', 'created_at',
    ];

    public function booking(): BelongsTo
    {
        return $this->belongsTo(Booking::class);
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_id');
    }

    /** Le dernier instant de `valid_until` : le jour lui-même compte, jusqu'à 23:59:59 à Dakar. */
    public function finDeValidite(): ?CarbonImmutable
    {
        return $this->valid_until === null
            ? null
            : CarbonImmutable::instance(FinInclusive::de($this->valid_until->toDateString()));
    }

    /** Échue : `valid_until` est passé. */
    public function isOverdue(): bool
    {
        return $this->finDeValidite()?->isPast() ?? false;
    }

    /** En attente d'une réponse du client : `pending` et non échue. */
    public function isOpen(): bool
    {
        return $this->status === CounterOfferStatus::Pending && ! $this->isOverdue();
    }

    /**
     * TCK-3537 (P299.02) — l'instant où elle a cessé d'attendre le client, d'où repart le délai de l'agence : sa réponse,
     * sinon la fin de validité, que la tâche soit passée ou non. `null` si elle est ouverte ou remplacée.
     */
    public function closeLe(): ?CarbonImmutable
    {
        return match (true) {
            $this->isOpen(), $this->status === CounterOfferStatus::Superseded => null,
            $this->responded_at !== null => CarbonImmutable::instance($this->responded_at),
            default => $this->finDeValidite(),
        };
    }

    /**
     * {@see self::closeLe()} en requête : encore ouverte à `$instant`, ou close après lui.
     *
     * @param  Builder<BookingCounterOffer>  $query
     * @return Builder<BookingCounterOffer>
     */
    public function scopeCloseApres(Builder $query, CarbonInterface $instant): Builder
    {
        return $query->where(fn (Builder $q) => $q
            ->where('responded_at', '>', $instant)
            ->orWhere(fn (Builder $sans) => $sans
                ->whereIn('status', [CounterOfferStatus::Pending->value, CounterOfferStatus::Expired->value])
                ->where('valid_until', '>=', $instant->copy()->setTimezone(FinInclusive::TIMEZONE)->toDateString())));
    }
}
