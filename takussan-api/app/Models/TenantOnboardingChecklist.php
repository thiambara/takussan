<?php

namespace App\Models;

use App\Console\Commands\RemindTenantOnboarding;
use App\Listeners\Lease\CreateTenantOnboardingChecklist;
use App\Models\Bases\AbstractModel;
use App\Models\Contracts\HasAuditAgency;
use App\Models\Enums\LeaseType;
use App\Services\Tenant\TenantOnboardingService;
use Database\Factories\TenantOnboardingChecklistFactory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * TCK-266 — Suit la complétion de l'onboarding "Espace résident".
 *
 * Crée à `Lease.activated` (cf. {@see CreateTenantOnboardingChecklist}),
 * fermée quand `inventory_completed_at` ET `first_payment_at` sont posés
 * (les deux autres items — welcome_seen, documents_acknowledged — sont
 * informatifs). Le service {@see TenantOnboardingService}
 * est l'unique entrée de mutation : aucun setter direct depuis les
 * controllers.
 *
 * `reminders_sent` stocke le journal d'idempotence du cron horaire
 * `tenant-onboarding:remind` ({@see RemindTenantOnboarding}) :
 * un push `{type: 'inventory_d7', sent_at: ISO}` par envoi, et une marque
 * `{type: 'inventory_reopened', sent_at: ISO}` quand l'EDL d'entrée est contesté après sa
 * signature (TCK-2368).
 */
class TenantOnboardingChecklist extends AbstractModel implements HasAuditAgency
{
    /** @use HasFactory<TenantOnboardingChecklistFactory> */
    use HasFactory;

    public const ITEM_WELCOME_SEEN = 'welcome_seen';

    public const ITEM_INVENTORY_COMPLETED = 'inventory_completed';

    public const ITEM_FIRST_PAYMENT = 'first_payment';

    public const ITEM_DOCUMENTS_ACKNOWLEDGED = 'documents_acknowledged';

    /** @var list<string> */
    public const ITEMS = [
        self::ITEM_WELCOME_SEEN,
        self::ITEM_INVENTORY_COMPLETED,
        self::ITEM_FIRST_PAYMENT,
        self::ITEM_DOCUMENTS_ACKNOWLEDGED,
    ];

    /** @var list<string> */
    public const REQUIRED_FOR_COMPLETION = [
        self::ITEM_INVENTORY_COMPLETED,
        self::ITEM_FIRST_PAYMENT,
    ];

    /** TCK-2642 — le délai après lequel une entrée ouverte est « en attente » ({@see self::scopePending()}). */
    public const PENDING_AFTER_DAYS = 7;

    public const REMINDER_INVENTORY_D7 = 'inventory_d7';

    /** TCK-2368 (P238.01) — l'EDL d'entrée est sorti de `signed` : le rappel J+7 rejoue après cette marque. */
    public const REMINDER_INVENTORY_REOPENED = 'inventory_reopened';

    protected $fillable = [
        'lease_id',
        'user_id',
        'welcome_seen_at',
        'inventory_completed_at',
        'first_payment_at',
        'documents_acknowledged_at',
        'reminders_sent',
        'completed_at',
    ];

    protected $casts = [
        'welcome_seen_at' => 'datetime',
        'inventory_completed_at' => 'datetime',
        'first_payment_at' => 'datetime',
        'documents_acknowledged_at' => 'datetime',
        'completed_at' => 'datetime',
        'reminders_sent' => 'array',
    ];

    protected $attributes = [
        'reminders_sent' => '[]',
    ];

    protected static array $requestFilterable = ['lease_id', 'user_id'];

    protected static array $requestSortable = ['id', 'created_at', 'completed_at'];

    protected static array $requestLoadable = ['lease', 'user'];

    protected static array $queryFields = [
        'id', 'lease_id', 'user_id',
        'welcome_seen_at', 'inventory_completed_at',
        'first_payment_at', 'documents_acknowledged_at',
        'reminders_sent', 'completed_at',
        'created_at', 'updated_at',
    ];

    /** TCK-4024 (ADR-0044) — l'agence d'une activité sur cette liste est celle du bail, supprimé compris. */
    public function auditAgencyId(): ?int
    {
        $agence = $this->lease()->withTrashed()->value('agency_id');

        return $agence !== null ? (int) $agence : null;
    }

    public function lease(): BelongsTo
    {
        return $this->belongsTo(Lease::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Checklists encore ouvertes (au moins un item requis manquant).
     * Utilisé par la queue agence et le sweeper J+7.
     */
    public function scopeIncomplete(Builder $query): Builder
    {
        return $query->whereNull('completed_at');
    }

    /**
     * TCK-2642 — une entrée EN ATTENTE : ouverte, créée il y a plus de {@see self::PENDING_AFTER_DAYS}
     * jours, et dont le bail a commencé depuis autant de jours (TCK-3545, P299.07) : un bail signé cinq
     * semaines avant l'entrée n'est pas en retard sur elle. Jamais celle d'une vente, née avant TCK-3776. Une seule règle, que lisent le rappel J+7
     * (`tenant-onboarding:remind`), la file de l'agence (`GET /api/agencies/{agency}/tenant-onboarding-pending`,
     * TCK-266), le filtre `filter[onboarding_pending]` de la liste des baux et le motif
     * `onboarding_incomplete` de sa file « À traiter » (`LeaseAttention`).
     *
     * @param  Builder<TenantOnboardingChecklist>  $query
     * @return Builder<TenantOnboardingChecklist>
     */
    public function scopePending(Builder $query): Builder
    {
        $seuil = now()->subDays(self::PENDING_AFTER_DAYS);

        return $query->incomplete()
            ->where($query->qualifyColumn('created_at'), '<', $seuil)
            // `start_date` est un jour : le septième jour après l'entrée est atteint dès son matin.
            ->whereDoesntHave('lease', fn (Builder $bail) => $bail->where(fn (Builder $q) => $q
                ->where('start_date', '>', $seuil->toDateString())
                ->orWhere('type', LeaseType::Sale->value)));
    }

    /**
     * Mapping item → colonne timestamp. Centralisé ici pour éviter qu'un
     * appelant calcule "manuellement" `{$item}_at` et passe à côté d'un
     * éventuel renommage.
     */
    public static function columnForItem(string $item): string
    {
        return match ($item) {
            self::ITEM_WELCOME_SEEN => 'welcome_seen_at',
            self::ITEM_INVENTORY_COMPLETED => 'inventory_completed_at',
            self::ITEM_FIRST_PAYMENT => 'first_payment_at',
            self::ITEM_DOCUMENTS_ACKNOWLEDGED => 'documents_acknowledged_at',
            default => throw new \InvalidArgumentException("Unknown checklist item: {$item}"),
        };
    }

    /**
     * Vérifie si tous les items requis sont posés sur l'instance courante.
     */
    public function hasAllRequiredItems(): bool
    {
        foreach (self::REQUIRED_FOR_COMPLETION as $item) {
            if ($this->getAttribute(self::columnForItem($item)) === null) {
                return false;
            }
        }

        return true;
    }
}
