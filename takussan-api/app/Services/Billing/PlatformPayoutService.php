<?php

namespace App\Services\Billing;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Exceptions\ApiError;
use App\Http\Resources\Bases\BaseResource;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\AgencyAdminProfileStatus;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\InvoiceKind;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PlatformPayoutStatus;
use App\Models\Integration;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\PlatformPayout;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Services\Auth\SuperAdminCooptationService;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Model\NotificationService;
use App\Services\Payments\DuplicatePayments;
use App\Services\Payout\FacturesDuBailleur;
use App\Support\SegregationOfDuties;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class PlatformPayoutService
{
    /** TCK-1214 (P76.02) — le montant d'une ligne que la plateforme garde : payé moins rendu. */
    private const NET_SQL = 'amount - COALESCE(refund_amount, 0)';

    /** TCK-4098 — le même, pour une facture ({@see FacturesDuBailleur::gardee()}). */
    private const INVOICE_NET_SQL = 'GREATEST(0, '.FacturesDuBailleur::GARDE_SQL.')';

    /**
     * Allowed transitions matrix for PlatformPayoutStatus.
     *
     * @var array<string, list<PlatformPayoutStatus>>
     */
    private const TRANSITIONS = [
        'pending' => [PlatformPayoutStatus::Approved, PlatformPayoutStatus::Cancelled],
        'approved' => [PlatformPayoutStatus::Processing, PlatformPayoutStatus::Paid, PlatformPayoutStatus::Cancelled],
        'processing' => [PlatformPayoutStatus::Paid, PlatformPayoutStatus::Failed],
        'failed' => [PlatformPayoutStatus::Approved, PlatformPayoutStatus::Cancelled],
    ];

    /**
     * Closes a billing period for one or all agencies.
     *
     * TCK-594 (ADR-0039 §4, §3b) — with an `agency_id`, the historical contract holds: 409 when the
     * period is already closed, and 422 (`platform_payout.agency_frozen`) for an agency that is
     * not `active`. Without it, the global close NEVER stops on one agency: each one runs in its
     * own transaction, and an agency that is not active or already closed is listed in
     * `excluded` with its reason instead. A race lost on the partial unique index is caught
     * OUTSIDE the transaction (PostgreSQL pitfall n° 1) and excludes that agency only.
     *
     * @return array{created: list<PlatformPayout>, excluded: list<array{agency_id: int, reason: string}>}
     */
    public function closePeriod(?Agency $agency, Carbon $periodEnd, User $actor, ?string $expectedFingerprint = null): array
    {
        $periodEnd = $periodEnd->copy()->endOfDay();

        // TCK-3043 — la clôture confirmée sur un aperçu : si le plan recalculé n'est plus celui que
        // l'opérateur a lu, rien n'est écrit. Jugé AVANT la première transaction : la clôture
        // globale écrit agence par agence, un refus tardif aurait déjà écrit.
        if ($expectedFingerprint !== null && ! hash_equals($this->planClose($agency, $periodEnd)['fingerprint'], $expectedFingerprint)) {
            abort_code(409, 'platform_payout.preview_stale');
        }

        if ($agency !== null) {
            abort_code_unless($agency->status === AgencyStatus::Active, 422, 'platform_payout.agency_frozen');

            try {
                $payout = DB::transaction(fn () => $this->closeForAgency($agency->id, $periodEnd, $actor));
            } catch (UniqueConstraintViolationException) {
                abort_code(409, 'platform_payout.already_exists');
            }

            $created = array_values(array_filter([$payout]));
            $this->notifyApprovers($created);

            return ['created' => $created, 'excluded' => []];
        }

        $created = [];
        $excluded = [];

        foreach ($this->agenciesWithUnpaidEligiblePayments($periodEnd) as $agencyId) {
            $status = Agency::query()->whereKey($agencyId)->first(['id', 'status'])?->status;
            if ($status !== AgencyStatus::Active) {
                $excluded[] = ['agency_id' => $agencyId, 'reason' => 'agency_not_active'];

                continue;
            }

            try {
                $payout = DB::transaction(fn () => $this->closeForAgency($agencyId, $periodEnd, $actor));
            } catch (UniqueConstraintViolationException) {
                $excluded[] = ['agency_id' => $agencyId, 'reason' => 'already_closed'];

                continue;
            } catch (ApiError $e) {
                $reason = match ($e->errorCode) {
                    'platform_payout.already_exists' => 'already_closed',
                    // TCK-733 (P04.05) — un reversement ne mélange pas deux devises : l'agence est
                    // écartée, la clôture globale continue.
                    'payout.mixed_currencies' => 'mixed_currencies',
                    default => throw $e,
                };
                $excluded[] = ['agency_id' => $agencyId, 'reason' => $reason];

                continue;
            }

            if ($payout !== null) {
                $created[] = $payout;
            }
        }

        $this->notifyApprovers($created);

        return ['created' => $created, 'excluded' => $excluded];
    }

    /**
     * TCK-3455 (P293.08) — les super-admins qui peuvent approuver ce reversement aujourd'hui : un compte
     * qui ouvre une session, et la règle même du geste ({@see self::mayHold()}).
     *
     * @return Collection<int, User>
     */
    private function approversOf(PlatformPayout $payout): Collection
    {
        // L'agence est relue : la console charge la relation sans `primary_admin_id`, que la règle lit.
        $agency = Agency::withTrashed()->findOrFail($payout->agency_id, ['id', 'primary_admin_id']);

        return app(SuperAdminCooptationService::class)->superAdmins()->filter(
            fn (User $user): bool => $user->canOpenSession()
                && $this->mayHold($user, $payout, $agency, SegregationOfDuties::STEP_APPROVE),
        );
    }

    /** Personne ne peut approuver ce reversement en attente : la console cite la sortie (coopter). */
    public function noApproverLeft(PlatformPayout $payout): bool
    {
        return $payout->status === PlatformPayoutStatus::Pending && $this->approversOf($payout)->isEmpty();
    }

    /**
     * TCK-3455 (P293.08) — un avis par personne et par clôture, avec le nombre de reversements qu'ELLE
     * peut approuver. L'auteur n'en reçoit aucun : `mayHold` l'écarte de ce qu'il a clôturé.
     *
     * @param  list<PlatformPayout>  $created
     */
    private function notifyApprovers(array $created): void
    {
        $approvers = collect($created)->flatMap(fn (PlatformPayout $payout) => $this->approversOf($payout));

        foreach ($approvers->groupBy('id') as $payouts) {
            app(NotificationService::class)->send(
                $payouts->first(),
                NotificationCode::PlatformPayoutAwaitingApproval,
                ['count' => $payouts->count()],
                NotificationTarget::of('platform_payouts'),
            );
        }
    }

    /**
     * TCK-3043 — ce que `closePeriod` écrirait, calculé sans RIEN écrire (ni reversement, ni
     * rattachement, ni journal) ni verrouiller : le calcul même de la clôture
     * ({@see self::planForAgency()}), qui l'écrit, lui, sous verrou. Les agences écartées portent le
     * motif de la clôture globale ; une agence désignée et non active y figure aussi, quand la
     * clôture la refuserait en 422.
     *
     * @return array{plans: list<array<string, mixed>>, excluded: list<array{agency_id: int, reason: string}>, fingerprint: string}
     */
    public function planClose(?Agency $agency, Carbon $periodEnd): array
    {
        $periodEnd = $periodEnd->copy()->endOfDay();
        $agencyIds = $agency !== null ? [(int) $agency->id] : $this->agenciesWithUnpaidEligiblePayments($periodEnd);
        $statuses = Agency::query()->whereKey($agencyIds)->get(['id', 'status'])->keyBy('id');

        $plans = [];
        $excluded = [];
        foreach ($agencyIds as $agencyId) {
            if ($statuses->get($agencyId)?->status !== AgencyStatus::Active) {
                $excluded[] = ['agency_id' => $agencyId, 'reason' => 'agency_not_active'];

                continue;
            }

            try {
                $plan = $this->planForAgency($agencyId, $periodEnd, lock: false);
            } catch (ApiError $e) {
                $excluded[] = ['agency_id' => $agencyId, 'reason' => match ($e->errorCode) {
                    'platform_payout.already_exists' => 'already_closed',
                    'payout.mixed_currencies' => 'mixed_currencies',
                    default => throw $e,
                }];

                continue;
            }

            if ($plan !== null) {
                $plans[] = $plan;
            }
        }

        return ['plans' => $plans, 'excluded' => $excluded, 'fingerprint' => $this->fingerprint($periodEnd, $plans, $excluded)];
    }

    /**
     * L'empreinte d'un plan : les lignes prises (identifiants triés), les montants arrondis et les
     * agences écartées. Ni l'acteur ni l'heure : deux lectures des mêmes données la rendent égale.
     *
     * @param  list<array<string, mixed>>  $plans
     * @param  list<array{agency_id: int, reason: string}>  $excluded
     */
    private function fingerprint(Carbon $periodEnd, array $plans, array $excluded): string
    {
        $canon = [
            'period_end' => $periodEnd->toDateString(),
            'plans' => array_map(fn (array $plan): array => [
                $plan['agency_id'],
                $plan['period_start']->toDateString(),
                $plan['currency'],
                self::decimal($plan['gross']),
                self::decimal($plan['fee']),
                self::decimal($plan['net']),
                $plan['booking_ids'],
                $plan['lease_ids'],
                $plan['late_fee_alone_ids'],
                $plan['invoice_ids'],
            ], $plans),
            'excluded' => $excluded,
        ];

        return hash('sha256', (string) json_encode($canon));
    }

    /** Un montant sur le fil, en chaîne décimale (principe 3 : la forme cible des champs neufs). */
    public static function decimal(float|int|string|null $amount): string
    {
        return number_format((float) $amount, 2, '.', '');
    }

    /**
     * TCK-3043 (ADR-0039 §4) — la règle des quatre yeux de la chaîne plateforme, côté ACTEUR, écrite
     * une fois : `approve` et `markPaid` l'appellent en levant, le résumé des étapes en comptant
     * (`actionable_by_me`). Jamais le geste précédent (la clôture pour approuver, l'approbation pour
     * payer), jamais le bénéficiaire (l'administrateur principal ou un membre de l'agence, même suspendu :
     * {@see self::isMemberAt()}).
     *
     * @param  (callable(int): bool)|null  $isMemberAt  mémoïsation de l'appartenance par agence
     */
    public function mayHold(User $actor, PlatformPayout $payout, Agency $agency, string $step, ?callable $isMemberAt = null): bool
    {
        $isMemberAt ??= fn (int $agencyId): bool => $this->isMemberAt($actor, $agencyId);

        return ! $this->heldPriorStepOrBenefits($actor, $payout, $agency, $step) && ! $isMemberAt((int) $agency->id);
    }

    /** Le refus du geste, avec le motif qui est celui de l'acteur (TCK-3471, P293.09). */
    private function assertMayHold(User $actor, PlatformPayout $payout, Agency $agency, string $step): void
    {
        if ($this->heldPriorStepOrBenefits($actor, $payout, $agency, $step)) {
            SegregationOfDuties::refuse($step);
        }

        abort_code_if($this->isMemberAt($actor, (int) $agency->id), 403, 'platform_payout.agency_member');
    }

    private function heldPriorStepOrBenefits(User $actor, PlatformPayout $payout, Agency $agency, string $step): bool
    {
        $prior = match ($step) {
            SegregationOfDuties::STEP_APPROVE => $payout->closed_by_id,
            SegregationOfDuties::STEP_PAY => $payout->approved_by,
        };

        foreach ([$prior, $agency->primary_admin_id] as $id) {
            if ($id !== null && (int) $id === (int) $actor->id) {
                return true;
            }
        }

        return false;
    }

    /**
     * TCK-3471 (P293.09, amendement du 2026-12-24) — membre de l'agence payée : son personnel, ou un profil d'agent ou
     * d'administrateur SUSPENDU. La suspension est temporaire, le lien avec l'agence demeure. `isStaffAt` ne change
     * pas : il juge ailleurs qui agit pour l'agence, ce qu'un suspendu ne fait pas.
     */
    private function isMemberAt(User $user, int $agencyId): bool
    {
        return app(MembershipCapabilityResolver::class)->isStaffAt($user, $agencyId)
            || AgencyAdminProfile::query()->where('user_id', $user->id)->where('agency_id', $agencyId)
                ->where('status', AgencyAdminProfileStatus::Suspended)->exists()
            || AgentProfile::query()->where('user_id', $user->id)->where('agency_id', $agencyId)
                ->where('status', AgentProfileStatus::Suspended)->exists();
    }

    /**
     * TCK-3043 — les comptes par étape et ce qui attend le geste de l'opérateur. Les sommes nettes
     * sont par devise, en liste (vide quand l'étape est vide).
     *
     * @return array{stages: array<string, array{count: int, net_total: list<array{currency: string, net: string}>}>, actionable_by_me: array{to_approve: int, to_pay: int}}
     */
    public function summary(User $actor): array
    {
        $stages = [
            'to_approve' => PlatformPayoutStatus::Pending,
            'to_pay' => PlatformPayoutStatus::Approved,
            'paid' => PlatformPayoutStatus::Paid,
            'cancelled' => PlatformPayoutStatus::Cancelled,
        ];

        $rows = PlatformPayout::query()
            ->whereIn('status', array_map(fn (PlatformPayoutStatus $s) => $s->value, array_values($stages)))
            ->groupBy('status', 'currency')
            ->orderBy('currency')
            ->selectRaw('status, currency, COUNT(*) as n, COALESCE(SUM(net_amount), 0) as net')
            ->get();

        $out = [];
        foreach ($stages as $key => $status) {
            $mine = $rows->filter(fn ($row) => $row->status === $status);
            $out[$key] = [
                'count' => (int) $mine->sum('n'),
                'net_total' => $mine->map(fn ($row) => ['currency' => (string) $row->currency, 'net' => self::decimal($row->net)])->values()->all(),
            ];
        }

        $member = [];
        $isMemberAt = function (int $agencyId) use ($actor, &$member): bool {
            return $member[$agencyId] ??= $this->isMemberAt($actor, $agencyId);
        };
        $actionable = ['to_approve' => 0, 'to_pay' => 0];
        $open = PlatformPayout::query()
            ->whereIn('status', [PlatformPayoutStatus::Pending->value, PlatformPayoutStatus::Approved->value])
            ->with(['agency' => fn ($q) => $q->withTrashed()->select(['id', 'primary_admin_id'])])
            ->get(['id', 'agency_id', 'status', 'closed_by_id', 'approved_by']);
        foreach ($open as $payout) {
            if ($payout->agency === null) {
                continue;
            }
            [$key, $step] = $payout->status === PlatformPayoutStatus::Pending
                ? ['to_approve', SegregationOfDuties::STEP_APPROVE]
                : ['to_pay', SegregationOfDuties::STEP_PAY];
            if ($this->mayHold($actor, $payout, $payout->agency, $step, $isMemberAt)) {
                $actionable[$key]++;
            }
        }

        return ['stages' => $out, 'actionable_by_me' => $actionable];
    }

    /**
     * TCK-3043 — les lignes qui composent le reversement, par date de paiement, bornées à `$limit`
     * (`count` dit combien il y en a en tout). Le net d'une ligne est celui de la clôture : payé moins
     * rendu, plus la pénalité que la plateforme a encaissée avec, moins la commission arrondie ligne
     * à ligne. Une pénalité payée seule que ce reversement a prise est une ligne `late_fee_only`.
     *
     * @return array{items: list<array<string, mixed>>, count: int}
     */
    public function payments(PlatformPayout $payout, int $limit = 200): array
    {
        $property = fn ($q) => $q->withTrashed()->select(['id', 'title']);
        $bookingRows = BookingPayment::query()->where('platform_payout_id', $payout->id)
            ->with(['booking' => fn ($q) => $q->withTrashed()->select(['id', 'property_id']), 'booking.property' => $property])
            ->orderBy('paid_at')->orderBy('id')->limit($limit)->get();
        $leaseRows = LeasePayment::query()->where('platform_payout_id', $payout->id)
            ->with(['lease' => fn ($q) => $q->withTrashed()->select(['id', 'property_id']), 'lease.property' => $property])
            ->orderBy('paid_at')->orderBy('id')->limit($limit)->get();
        $lateFeeAloneQuery = LeasePayment::query()->where('late_fee_platform_payout_id', $payout->id)
            ->where(fn ($q) => $q->whereNull('platform_payout_id')->orWhere('platform_payout_id', '!=', $payout->id));
        $lateFeeRows = (clone $lateFeeAloneQuery)
            ->with(['lease' => fn ($q) => $q->withTrashed()->select(['id', 'property_id']), 'lease.property' => $property])
            ->orderBy('late_fee_paid_at')->orderBy('id')->limit($limit)->get();

        $invoiceRows = Invoice::query()->where('platform_payout_id', $payout->id)
            ->with(['invoiceable' => fn (MorphTo $q) => $q->withTrashed()->morphWith([Lease::class => ['property' => $property], Booking::class => ['property' => $property]])])
            ->orderBy('paid_at')->orderBy('id')->limit($limit)->get();

        $count = BookingPayment::query()->where('platform_payout_id', $payout->id)->count()
            + Invoice::query()->where('platform_payout_id', $payout->id)->count()
            + LeasePayment::query()->where('platform_payout_id', $payout->id)->count()
            + (clone $lateFeeAloneQuery)->count();

        $currency = $payout->currency;
        $global = $this->globalIntegrationIds($bookingRows->concat($leaseRows)->concat($lateFeeRows));
        $line = function (string $type, BookingPayment|LeasePayment|Invoice $row, mixed $paidAt, float $base, float $lateFee, bool $lateFeeOnly) use ($currency): array {
            $fee = array_sum(PlatformCommission::of($row, $base, $lateFee, $currency));
            $gross = $base + $lateFee;
            $property = match (true) {
                $row instanceof BookingPayment => $row->booking?->property,
                $row instanceof LeasePayment => $row->lease?->property,
                default => $row->invoiceable instanceof Lease || $row->invoiceable instanceof Booking ? $row->invoiceable->property : null,
            };

            return [
                'type' => $type,
                'id' => (int) $row->id,
                'reference_number' => $row->reference_number,
                'property' => $property === null ? null : ['id' => (int) $property->id, 'title' => $property->title],
                'paid_at' => BaseResource::instantOnWire($paidAt === null ? null : Carbon::parse($paidAt)),
                'late_fee_only' => $lateFeeOnly,
                'gross' => self::decimal(Currency::roundAmount($gross, $currency)),
                'fee' => self::decimal($fee),
                'net' => self::decimal(Currency::roundAmount($gross - $fee, $currency)),
                'currency' => $row->currency instanceof Currency ? $row->currency->value : (string) ($row->currency ?? $currency),
            ];
        };

        $items = [];
        foreach ($bookingRows as $row) {
            $items[] = $line('booking_payment', $row, $row->paid_at, max(0.0, (float) $row->amount - (float) ($row->refund_amount ?? 0)), 0.0, false);
        }
        foreach ($leaseRows as $row) {
            $lateFee = $this->lateFeeSettledWith($row, $this->settledBy($row, $global));
            $items[] = $line('lease_payment', $row, $row->paid_at, max(0.0, (float) $row->amount - (float) ($row->refund_amount ?? 0)), $lateFee, false);
        }
        foreach ($lateFeeRows as $row) {
            $items[] = $line('lease_payment', $row, $row->late_fee_paid_at, 0.0, $this->lateFeeAloneNet($row, $this->lateFeeAloneByPlatform($row, $global)), true);
        }
        foreach ($invoiceRows as $row) {
            $items[] = $line('invoice', $row, $row->paid_at, FacturesDuBailleur::gardee($row), 0.0, false);
        }

        usort($items, fn (array $a, array $b) => [$a['paid_at'] ?? '', $a['type'], $a['id']] <=> [$b['paid_at'] ?? '', $b['type'], $b['id']]);

        return ['items' => array_slice($items, 0, $limit), 'count' => $count];
    }

    /**
     * TCK-594 (ADR-0039 §4) — the second gesture. Never the super-admin who closed the period,
     * never a member of the agency being paid; and only for an agency that is active (frozen
     * otherwise, even when it was active at closing) and, if `standard`, verified.
     */
    public function approve(PlatformPayout $payout, User $actor): PlatformPayout
    {
        DB::transaction(function () use ($payout, $actor): void {
            $locked = PlatformPayout::query()->whereKey($payout->id)->lockForUpdate()->firstOrFail();
            $this->assertTransition($locked, PlatformPayoutStatus::Approved);
            $this->assertItemsStillPaid($locked);
            $agency = $this->payableAgency($locked);

            abort_code_if(
                $agency->kind === AgencyKind::Standard && ! $agency->is_verified,
                422,
                'platform_payout.agency_unverified',
            );

            // TCK-3043 — la règle que le résumé des étapes compte (`actionable_by_me`), écrite une fois.
            $this->assertMayHold($actor, $locked, $agency, SegregationOfDuties::STEP_APPROVE);

            $locked->update([
                'status' => PlatformPayoutStatus::Approved,
                'approved_by' => $actor->id,
                'approved_at' => now(),
            ]);
        });

        $payout->refresh();
        $this->logAction($payout, $actor, 'super_admin_payout_approved');

        return $payout;
    }

    /**
     * The third gesture: the money left. Never the approver; a payment reference is mandatory;
     * an agency suspended since the approval is frozen.
     *
     * @param  array<string,mixed>|null  $metadata
     */
    public function markPaid(PlatformPayout $payout, User $actor, Carbon $processedAt, string $reference, ?array $metadata = null): PlatformPayout
    {
        DB::transaction(function () use ($payout, $actor, $processedAt, $reference, $metadata): void {
            $locked = PlatformPayout::query()->whereKey($payout->id)->lockForUpdate()->firstOrFail();
            $this->assertTransition($locked, PlatformPayoutStatus::Paid);
            $this->assertItemsStillPaid($locked);
            $agency = $this->payableAgency($locked);

            $this->assertMayHold($actor, $locked, $agency, SegregationOfDuties::STEP_PAY);

            $reference = trim($reference);
            abort_code_if($reference === '', 422, 'payout.reference_required');

            $locked->update([
                'status' => PlatformPayoutStatus::Paid,
                'processed_at' => $processedAt,
                'paid_by_id' => $actor->id,
                'payment_reference' => $reference,
                'metadata' => array_merge($locked->metadata ?? [], $metadata ?? []),
            ]);
        });

        $payout->refresh();
        $this->logAction($payout, $actor, 'super_admin_payout_marked_paid', ['payment_reference' => $payout->payment_reference]);

        return $payout;
    }

    /**
     * TCK-1156 (P76.01) — les montants sont figés à la clôture : une ligne qui n'est plus `paid`
     * depuis (remboursée, le plus souvent) ferait verser à l'agence de l'argent rendu au locataire.
     * Le reversement s'annule alors, et une nouvelle clôture le recompose.
     */
    private function assertItemsStillPaid(PlatformPayout $payout): void
    {
        // TCK-2793 — une ligne que le reversement ne porte que par sa pénalité payée seule
        // (`late_fee_platform_payout_id`) n'y entre pas par son loyer : son statut n'en juge pas, la
        // part rendue de sa pénalité si (`refundedSinceClosing`).
        $changed = BookingPayment::query()->where('platform_payout_id', $payout->id)->where('status', '!=', PaymentStatus::Paid->value)->exists()
            || LeasePayment::query()->where('platform_payout_id', $payout->id)->where('status', '!=', PaymentStatus::Paid->value)->exists()
            || Invoice::query()->where('platform_payout_id', $payout->id)->where('status', '!=', InvoiceStatus::Paid->value)->exists();

        abort_code_if($changed || $this->refundedSinceClosing($payout), 422, 'platform_payout.items_changed');
    }

    /**
     * TCK-1214 (P76.02) — un remboursement partiel laisse la ligne `paid` : il ne se voit qu'au brut.
     * Le brut des lignes, relu à `montant − refund_amount` plus la pénalité figée, ne retombe plus
     * sur celui de la clôture. Lu seulement quand une ligne porte un remboursement.
     */
    private function refundedSinceClosing(PlatformPayout $payout): bool
    {
        $refunded = fn (string $model): bool => $model::query()->where('platform_payout_id', $payout->id)->where('refund_amount', '>', 0)->exists();
        // P206.04 — la part de pénalité rendue depuis la clôture se voit aussi. TCK-2793 — celle
        // d'une pénalité payée seule que ce reversement a prise aussi.
        $lateFeeRefunded = LeasePayment::query()
            ->where(fn ($q) => $q->where('platform_payout_id', $payout->id)->orWhere('late_fee_platform_payout_id', $payout->id))
            ->where('late_fee_refund_amount', '>', 0)->exists();
        // TCK-4098 — une facture note son remboursement dans `metadata` (TCK-3746).
        $invoiceRefunded = Invoice::query()->where('platform_payout_id', $payout->id)->whereNotNull('metadata->gateway->refund->amount')->exists();
        if (! $refunded(BookingPayment::class) && ! $refunded(LeasePayment::class) && ! $lateFeeRefunded && ! $invoiceRefunded) {
            return false;
        }

        $lateFees = $lateFeeRefunded
            ? $this->lateFeesCarriedBy($payout)
            : (float) (($payout->metadata ?? [])['late_fees_gross'] ?? 0);
        $gross = (float) BookingPayment::query()->where('platform_payout_id', $payout->id)->sum(DB::raw(self::NET_SQL))
            + (float) LeasePayment::query()->where('platform_payout_id', $payout->id)->sum(DB::raw(self::NET_SQL))
            + (float) Invoice::query()->where('platform_payout_id', $payout->id)->sum(DB::raw(self::INVOICE_NET_SQL))
            + $lateFees;

        return Currency::roundAmount($gross, $payout->currency) < (float) $payout->gross_amount;
    }

    public function cancel(PlatformPayout $payout, User $actor, string $reason): PlatformPayout
    {
        // TCK-2056 (P182.05) — la transition se juge sur la ligne VERROUILLÉE, dans la transaction,
        // comme `approve` et `markPaid` : jugée sur le modèle de la route, hors transaction, elle
        // laissait un `markPaid` concurrent être écrasé en `cancelled`, et ses lignes détachées
        // revenir à la clôture suivante alors que l'argent était parti.
        DB::transaction(function () use ($payout, $reason): void {
            $locked = PlatformPayout::query()->whereKey($payout->id)->lockForUpdate()->firstOrFail();
            $this->assertTransition($locked, PlatformPayoutStatus::Cancelled);

            // Detach payments — they become eligible for a future close-period.
            BookingPayment::query()->where('platform_payout_id', $locked->id)
                ->update(['platform_payout_id' => null]);
            LeasePayment::query()->where('platform_payout_id', $locked->id)
                ->update(['platform_payout_id' => null]);
            Invoice::query()->where('platform_payout_id', $locked->id)
                ->update(['platform_payout_id' => null]);
            // TCK-2793 — la pénalité payée seule qu'il avait prise redevient éligible, elle aussi.
            LeasePayment::query()->where('late_fee_platform_payout_id', $locked->id)
                ->update(['late_fee_platform_payout_id' => null]);

            $locked->update([
                'status' => PlatformPayoutStatus::Cancelled,
                'failure_reason' => $reason,
            ]);
        });

        $this->logAction($payout, $actor, 'super_admin_payout_cancelled', ['reason' => $reason]);

        return $payout->refresh();
    }

    /**
     * Single SQL aggregation per payment type — returns the breakdown without
     * loading individual payment rows. AC: ≤ 2 queries, one more when it carries invoices.
     *
     * @return array{booking: array, lease: array, invoice: array}
     */
    public function breakdown(PlatformPayout $payout): array
    {
        // TCK-736 (P04.08) — la commission s'arrondit ligne par ligne à l'unité de la devise, comme
        // à la clôture : un `SUM` brut des commissions ne retomberait pas sur le montant figé.
        $currency = $payout->currency;
        $places = Currency::decimalPlacesOf($currency);
        // TCK-1214 (P76.02) — une ligne remboursée en partie compte pour `montant − refund_amount`.
        $net = self::NET_SQL;
        // TCK-4098 — chaque commission s'arrête au plafond figé avec le taux.
        $aggregate = fn (string $net, string $table): string => "COUNT(*) as count, COALESCE(SUM({$net}), 0) as gross, COALESCE(SUM("
            .PlatformCommission::capSql("ROUND(({$net}) * {$table}.platform_fee_pct_at_payment / 100, ?)", $table).'), 0) as fees';

        $booking = BookingPayment::query()
            ->where('platform_payout_id', $payout->id)
            ->selectRaw($aggregate($net, 'booking_payments'), [$places])
            ->first();

        $lease = LeasePayment::query()
            ->where('platform_payout_id', $payout->id)
            ->selectRaw($aggregate($net, 'lease_payments'), [$places])
            ->first();

        // Un reversement sans facture n'en cherche pas : la clôture a figé leur compte.
        $invoice = (int) (($payout->metadata ?? [])['invoices_count'] ?? 0) === 0 ? null : Invoice::query()
            ->where('platform_payout_id', $payout->id)
            ->selectRaw($aggregate(self::INVOICE_NET_SQL, 'invoices'), [$places])
            ->first();

        // TCK-733 (P04.05) — la pénalité encaissée avec le loyer vit dans le `metadata` du paiement,
        // hors de portée d'un agrégat SQL : la clôture en a figé la somme sur le reversement.
        $meta = is_array($payout->metadata) ? $payout->metadata : [];

        return [
            'booking' => [
                'count' => (int) ($booking->count ?? 0),
                'gross' => Currency::roundAmount((float) ($booking->gross ?? 0), $currency),
                'fees' => Currency::roundAmount((float) ($booking->fees ?? 0), $currency),
            ],
            'lease' => [
                'count' => (int) ($lease->count ?? 0),
                'gross' => Currency::roundAmount((float) ($lease->gross ?? 0) + (float) ($meta['late_fees_gross'] ?? 0), $currency),
                'fees' => Currency::roundAmount((float) ($lease->fees ?? 0) + (float) ($meta['late_fees_fee'] ?? 0), $currency),
            ],
            'invoice' => [
                'count' => (int) ($invoice->count ?? 0),
                'gross' => Currency::roundAmount((float) ($invoice->gross ?? 0), $currency),
                'fees' => Currency::roundAmount((float) ($invoice->fees ?? 0), $currency),
            ],
        ];
    }

    private function closeForAgency(int $agencyId, Carbon $periodEnd, User $actor): ?PlatformPayout
    {
        // TCK-3043 — le plan, recalculé ici sous verrou, est celui que l'aperçu lit sans verrou.
        $plan = $this->planForAgency($agencyId, $periodEnd, lock: true);
        if ($plan === null) {
            return null;
        }

        // TCK-594 — la course perdue sur l'index unique partiel n'est PAS attrapée ici : PostgreSQL
        // a déjà abandonné la transaction (piège n° 1). Elle remonte, et `closePeriod` la range.
        $payout = PlatformPayout::query()->create([
            'agency_id' => $agencyId,
            'period_start' => $plan['period_start']->toDateString(),
            'period_end' => $periodEnd->toDateString(),
            'gross_amount' => $plan['gross'],
            'platform_fee_amount' => $plan['fee'],
            'net_amount' => $plan['net'],
            'currency' => $plan['currency'],
            'status' => PlatformPayoutStatus::Pending,
            'closed_by_id' => $actor->id,
            'metadata' => [
                'booking_payments_count' => count($plan['booking_ids']),
                'lease_payments_count' => count($plan['lease_ids']),
                'invoices_count' => count($plan['invoice_ids']),
                'late_fees_gross' => $plan['late_fees_gross'],
                'late_fees_fee' => $plan['late_fees_fee'],
                'late_fee_alone_count' => count($plan['late_fee_alone_ids']),
            ],
        ]);

        BookingPayment::query()
            ->whereIn('id', $plan['booking_ids'])
            ->update(['platform_payout_id' => $payout->id]);
        LeasePayment::query()
            ->whereIn('id', $plan['lease_ids'])
            ->update(['platform_payout_id' => $payout->id]);
        LeasePayment::query()
            ->whereIn('id', $plan['late_fee_alone_ids'])
            ->whereNull('late_fee_platform_payout_id')
            ->update(['late_fee_platform_payout_id' => $payout->id]);

        Invoice::query()
            ->whereIn('id', $plan['invoice_ids'])
            ->update(['platform_payout_id' => $payout->id]);

        $this->logAction($payout, $actor, 'super_admin_payout_period_closed', [
            'period_end' => $periodEnd->toDateString(),
            'agency_id' => $agencyId,
            'gross' => $plan['raw_gross'],
            'fees' => $plan['raw_fee'],
            'net' => $plan['net'],
        ]);

        return $payout;
    }

    /**
     * TCK-3043 — le calcul de la clôture d'une agence, PUR : il lit, il n'écrit rien. Sous verrou
     * (`$lock`) quand la clôture l'écrit, sans verrou pour l'aperçu. `null` : rien à reverser. Lève
     * `platform_payout.already_exists` (409) et `payout.mixed_currencies` (422).
     *
     * @return array{agency_id: int, period_start: Carbon, currency: string, gross: float, fee: float, net: float, raw_gross: float, raw_fee: float, late_fees_gross: float, late_fees_fee: float, booking_ids: list<int>, lease_ids: list<int>, late_fee_alone_ids: list<int>, invoice_ids: list<int>, payments_count: int}|null
     */
    private function planForAgency(int $agencyId, Carbon $periodEnd, bool $lock): ?array
    {
        $existing = PlatformPayout::query()
            ->where('agency_id', $agencyId)
            ->whereDate('period_end', $periodEnd->toDateString())
            ->where('status', '!=', PlatformPayoutStatus::Cancelled)
            ->when($lock, fn ($q) => $q->lockForUpdate())
            ->first();

        if ($existing !== null) {
            abort_code(409, 'platform_payout.already_exists', ['period_end' => $periodEnd->toDateString()]);
        }

        $bookingPayments = BookingPayment::query()
            ->whereHas('booking', fn ($q) => $q->where('agency_id', $agencyId))
            ->where('status', PaymentStatus::Paid)
            ->whereNotNull('paid_at')
            ->where('paid_at', '<=', $periodEnd)
            ->whereNull('platform_payout_id')
            ->when($lock, fn ($q) => $q->lockForUpdate())
            ->get(['id', 'amount', 'refund_amount', 'platform_fee_pct_at_payment', 'platform_fee_cap_at_payment', 'paid_at', 'currency', 'transaction_id', 'metadata']);

        // VERIF-594 passe 3, P3-2 — une ligne `deposit_refund` payée est une caution RENDUE au
        // locataire, une sortie : elle n'entre jamais dans ce que la plateforme reverse à l'agence.
        $leasePayments = LeasePayment::query()
            ->whereHas('lease', fn ($q) => $q->where('agency_id', $agencyId))
            ->where('payment_type', '!=', LeasePaymentType::DepositRefund->value)
            ->where('status', PaymentStatus::Paid)
            ->whereNotNull('paid_at')
            ->where('paid_at', '<=', $periodEnd)
            ->whereNull('platform_payout_id')
            ->when($lock, fn ($q) => $q->lockForUpdate())
            ->get(['id', 'amount', 'refund_amount', 'platform_fee_pct_at_payment', 'platform_fee_cap_at_payment', 'paid_at', 'currency', 'transaction_id', 'metadata', 'late_fee_amount', 'late_fee_refund_amount']);

        // TCK-733 (P04.05) — la plateforme ne reverse que ce qu'elle a encaissé : un paiement soldé
        // par une intégration GLOBALE. Espèces, virement, intégration propre à l'agence : l'argent
        // est déjà chez l'agence, la ligne reste hors de toute clôture.
        // TCK-2793 (ADR-0039, amendement du 2026-11-14, point 3) — la pénalité payée SEULE que la
        // plateforme a encaissée a son éligibilité propre (`late_fee_platform_payout_id`), datée par
        // `late_fee_paid_at` : le loyer de sa ligne a pu être réglé hors plateforme, ou être déjà
        // porté par un reversement antérieur. Ni le statut du loyer ni `platform_payout_id` n'y
        // entrent.
        $lateFeeAlone = LeasePayment::query()
            ->whereHas('lease', fn ($q) => $q->where('agency_id', $agencyId))
            ->where('payment_type', '!=', LeasePaymentType::DepositRefund->value)
            ->whereNotNull('late_fee_paid_at')
            ->where('late_fee_paid_at', '<=', $periodEnd)
            ->whereNull('late_fee_platform_payout_id')
            ->whereRaw("(metadata->'gateway'->>'late_fee_settled_by') IS NOT NULL")
            ->when($lock, fn ($q) => $q->lockForUpdate())
            ->get(['id', 'platform_fee_pct_at_payment', 'platform_fee_cap_at_payment', 'late_fee_paid_at', 'currency', 'metadata', 'late_fee_amount', 'late_fee_refund_amount']);

        // TCK-4098 (porteur, 2026-12-27) — les factures de l'agence payées en ligne à la plateforme, comme les loyers. Un
        // avoir n'encaisse rien ; une facture entièrement remboursée n'a plus rien à verser.
        $invoices = Invoice::query()
            ->where('agency_id', $agencyId)
            ->where('kind', InvoiceKind::Invoice->value)
            ->where('status', InvoiceStatus::Paid->value)
            ->whereNotNull('paid_at')
            ->where('paid_at', '<=', $periodEnd)
            ->whereNull('platform_payout_id')
            ->when($lock, fn ($q) => $q->lockForUpdate())
            ->get(['id', 'total_amount', 'platform_fee_pct_at_payment', 'platform_fee_cap_at_payment', 'paid_at', 'currency', 'transaction_id', 'metadata']);

        $globalIntegrations = $this->globalIntegrationIds($bookingPayments->concat($leasePayments)->concat($lateFeeAlone)->concat($invoices));
        $invoices = $invoices->filter(fn (Invoice $i) => $this->settledBy($i, $globalIntegrations) !== null && FacturesDuBailleur::gardee($i) > 0)->values();
        $bookingPayments = $bookingPayments->filter(fn ($p) => $this->settledBy($p, $globalIntegrations) !== null)->values();
        $leasePayments = $leasePayments->filter(fn ($p) => $this->settledBy($p, $globalIntegrations) !== null)->values();
        // Une pénalité rendue en entier avant la clôture n'a plus rien à verser : elle n'est pas prise
        // (aucun reversement à 0 pour elle seule).
        $lateFeeAlone = $lateFeeAlone->filter(fn (LeasePayment $p) => $this->lateFeeAloneNet($p, $this->lateFeeAloneByPlatform($p, $globalIntegrations)) > 0)->values();

        $eligible = $bookingPayments->concat($leasePayments)->concat($invoices);
        if ($eligible->isEmpty() && $lateFeeAlone->isEmpty()) {
            return null;
        }

        // TCK-733 (P04.05) — un reversement ne mélange pas deux devises, comme `PayoutCalculator`.
        $currencies = $eligible->concat($lateFeeAlone)
            ->map(fn ($row) => $row->currency instanceof Currency ? $row->currency->value : (string) ($row->currency ?? 'XOF'))
            ->unique();
        abort_code_if($currencies->count() > 1, 422, 'payout.mixed_currencies');
        $currencyValue = (string) $currencies->first();

        // TCK-736 (P04.08) — chaque commission s'arrondit à l'unité de la devise du reversement.
        $gross = 0.0;
        $fees = 0.0;
        $lateFeesGross = 0.0;
        $lateFeesFee = 0.0;
        foreach ($eligible as $row) {
            // TCK-1214 (P76.02, option (b)) — un remboursement partiel laisse la ligne `paid` : la
            // plateforme reverse ce qu'elle garde, `montant − refund_amount`, commission comprise.
            $amount = $row instanceof Invoice ? FacturesDuBailleur::gardee($row) : max(0.0, (float) $row->amount - (float) ($row->refund_amount ?? 0));
            $gross += $amount;

            // La pénalité réglée DANS le checkout qui a soldé le loyer est encaissée par la
            // plateforme : elle entre au brut, et la commission la frappe comme le loyer.
            $lateFee = $row instanceof LeasePayment ? $this->lateFeeSettledWith($row, $this->settledBy($row, $globalIntegrations)) : 0.0;
            $commission = PlatformCommission::of($row, $amount, $lateFee, $currencyValue);
            $fees += $commission['base'];
            $lateFeesGross += $lateFee;
            $lateFeesFee += $commission['late_fee'];
        }
        // TCK-2793 — la pénalité payée seule, à son montant figé moins la part rendue, au taux de
        // sa ligne : la règle de la pénalité réglée avec le loyer.
        foreach ($lateFeeAlone as $row) {
            $lateFee = $this->lateFeeAloneNet($row, $this->lateFeeAloneByPlatform($row, $globalIntegrations));
            if ($lateFee > 0) {
                $lateFeesGross += $lateFee;
                $lateFeesFee += PlatformCommission::of($row, 0.0, $lateFee, $currencyValue)['late_fee'];
            }
        }
        $gross += $lateFeesGross;
        $fees += $lateFeesFee;

        $net = Currency::roundAmount($gross - $fees, $currencyValue);

        $firstDate = collect([$eligible->min('paid_at'), $lateFeeAlone->min('late_fee_paid_at')])->filter()->min();
        $periodStart = $firstDate
            ? Carbon::parse($firstDate)->startOfDay()
            : $periodEnd->copy()->startOfMonth();

        $ids = fn ($rows): array => $rows->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all();

        return [
            'agency_id' => $agencyId,
            'period_start' => $periodStart,
            'currency' => $currencyValue,
            'gross' => Currency::roundAmount($gross, $currencyValue),
            'fee' => Currency::roundAmount($fees, $currencyValue),
            'net' => $net,
            'raw_gross' => $gross,
            'raw_fee' => $fees,
            'late_fees_gross' => Currency::roundAmount($lateFeesGross, $currencyValue),
            'late_fees_fee' => Currency::roundAmount($lateFeesFee, $currencyValue),
            'booking_ids' => $ids($bookingPayments),
            'lease_ids' => $ids($leasePayments),
            'late_fee_alone_ids' => $ids($lateFeeAlone),
            'invoice_ids' => $ids($invoices),
            'payments_count' => $eligible->count() + $lateFeeAlone->count(),
        ];
    }

    /**
     * TCK-1160 (P76.04) — ce paiement a-t-il été soldé en ligne par une intégration globale, donc
     * encaissé par la plateforme ? La lecture même de la clôture.
     */
    public function isSettledByPlatform(BookingPayment|LeasePayment|Invoice $payment): bool
    {
        return $this->settledBy($payment, $this->globalIntegrationIds([$payment])) !== null;
    }

    /**
     * P206.01 (ADR-0039, amendement du 2026-10-24, point 6, « Encaisseur ») — la pénalité de cette
     * ligne a-t-elle été réglée dans le checkout de la plateforme qui a soldé le loyer ? La lecture
     * même de la clôture ({@see self::lateFeeSettledWith()}) : c'est elle qui la met au brut de
     * l'agence, et le reversement au bailleur l'attend.
     */
    public function lateFeeSettledByPlatform(LeasePayment $payment): bool
    {
        // TCK-2793 — la pénalité réglée AVEC le loyer seulement : celle payée seule a son propre
        // reversement, lu par {@see self::lateFeeAloneSettledByPlatform()}.
        $globalIntegrations = $this->globalIntegrationIds([$payment]);

        return $this->lateFeeSettledWith($payment, $this->settledBy($payment, $globalIntegrations)) > 0;
    }

    /**
     * P206.02 (ADR-0057, amendement du 2026-10-24, point 2) — la part de pénalité de cette ligne
     * réglée par le checkout de la plateforme, la méthode même de la clôture : les frais des
     * métriques et ceux de la clôture tombent égaux sur un même jeu. 0 hors de la plateforme.
     */
    public function platformSettledLateFee(LeasePayment $payment): float
    {
        return $this->platformSettledLateFees([$payment])[(int) $payment->id] ?? 0.0;
    }

    /**
     * TCK-4098 — la commission de la plateforme sur ces pénalités, celle de la clôture : réglée avec le loyer, elle n'a du
     * plafond que ce que le loyer en a laissé ; payée seule, elle a le sien.
     *
     * @param  iterable<LeasePayment>  $payments
     * @return array<int, float> par id de ligne
     */
    public function platformFeesOnLateFees(iterable $payments): array
    {
        $globalIntegrations = $this->globalIntegrationIds($payments);
        $fees = [];
        foreach ($payments as $payment) {
            $rent = max(0.0, (float) $payment->amount - (float) ($payment->refund_amount ?? 0));
            $fees[(int) $payment->id] = PlatformCommission::of($payment, $rent, $this->lateFeeSettledWith($payment, $this->settledBy($payment, $globalIntegrations)), $payment->currency)['late_fee']
                + PlatformCommission::of($payment, 0.0, $this->lateFeeAloneNet($payment, $this->lateFeeAloneByPlatform($payment, $globalIntegrations)), $payment->currency)['late_fee'];
        }

        return $fees;
    }

    /**
     * TCK-4099 (ADR-0057, amendement du 2026-12-27) — les factures d'agence payées en ligne à la plateforme sur la fenêtre :
     * ce qu'il en reste après remboursement, et la commission. Le jeu et les montants de la clôture.
     *
     * @return Collection<int, array{currency: string, gmv: float, fees: float}>
     */
    public function platformSettledInvoiceFlows(?CarbonInterface $from, CarbonInterface $to): Collection
    {
        $invoices = Invoice::query()
            ->where('kind', InvoiceKind::Invoice->value)
            ->where('status', InvoiceStatus::Paid->value)
            ->whereNotNull('agency_id')
            ->when($from !== null, fn ($q) => $q->where('paid_at', '>=', $from))
            ->where('paid_at', '<=', $to)
            ->whereRaw("(metadata->'gateway'->>'settled_by') IS NOT NULL")
            ->get(['id', 'total_amount', 'platform_fee_pct_at_payment', 'platform_fee_cap_at_payment', 'currency', 'metadata']);
        $globalIntegrations = $this->globalIntegrationIds($invoices);

        return $invoices
            ->filter(fn (Invoice $i) => $this->settledBy($i, $globalIntegrations) !== null)
            ->map(fn (Invoice $i): array => [
                'currency' => $i->currency instanceof Currency ? $i->currency->value : (string) ($i->currency ?? 'XOF'),
                'gmv' => $kept = FacturesDuBailleur::gardee($i),
                'fees' => PlatformCommission::of($i, $kept, 0.0, $i->currency)['base'],
            ])
            ->values()
            ->toBase();
    }

    /**
     * {@see self::platformSettledLateFee()} pour un lot, les intégrations globales lues une fois.
     *
     * @param  iterable<LeasePayment>  $payments
     * @return array<int, float> par id de ligne
     */
    public function platformSettledLateFees(iterable $payments): array
    {
        $globalIntegrations = $this->globalIntegrationIds($payments);
        $fees = [];
        foreach ($payments as $payment) {
            // TCK-2793 — plus la pénalité payée SEULE que la plateforme a encaissée : les deux ne
            // coexistent jamais (la pénalité seule n'est due que si le loyer ne l'a pas réglée).
            $fees[(int) $payment->id] = $this->lateFeeSettledWith($payment, $this->settledBy($payment, $globalIntegrations))
                + $this->lateFeeAloneNet($payment, $this->lateFeeAloneByPlatform($payment, $globalIntegrations));
        }

        return $fees;
    }

    /**
     * TCK-2793 (ADR-0039, amendement du 2026-11-14, point 1) — la pénalité de cette ligne a-t-elle
     * été payée SEULE par un checkout qu'une intégration de la plateforme a initié ? L'encaisseur se
     * lit sur l'entrée de `gateway.late_fee_settled_by`, jamais sur celle du loyer.
     */
    public function lateFeeAloneSettledByPlatform(LeasePayment $payment): bool
    {
        return $this->lateFeeAloneByPlatform($payment, $this->globalIntegrationIds([$payment])) !== null;
    }

    /**
     * TCK-2793 — la part de pénalité que ce reversement porte : celle réglée avec le loyer des lignes
     * qu'il a prises, et celle payée seule qu'il a prise. Relue par `refundedSinceClosing`.
     */
    private function lateFeesCarriedBy(PlatformPayout $payout): float
    {
        $rows = LeasePayment::query()
            ->where(fn ($q) => $q->where('platform_payout_id', $payout->id)->orWhere('late_fee_platform_payout_id', $payout->id))
            ->get();
        $globalIntegrations = $this->globalIntegrationIds($rows);

        $total = 0.0;
        foreach ($rows as $row) {
            if ((int) $row->platform_payout_id === (int) $payout->id) {
                $total += $this->lateFeeSettledWith($row, $this->settledBy($row, $globalIntegrations));
            }
            if ((int) $row->late_fee_platform_payout_id === (int) $payout->id) {
                $total += $this->lateFeeAloneNet($row, $this->lateFeeAloneByPlatform($row, $globalIntegrations));
            }
        }

        return $total;
    }

    /**
     * Le règlement de la pénalité payée seule (`LeasePayment::lateFeeAloneSettlement()`) quand une
     * intégration globale l'a initié ; `null` sinon.
     *
     * @param  array<int, true>  $globalIntegrations
     * @return array{transaction_id: string, integration_id: int|null, amount: float}|null
     */
    private function lateFeeAloneByPlatform(BookingPayment|LeasePayment $payment, array $globalIntegrations): ?array
    {
        if (! $payment instanceof LeasePayment) {
            return null;
        }
        $settlement = $payment->lateFeeAloneSettlement();

        return $settlement !== null && $settlement['integration_id'] !== null && isset($globalIntegrations[$settlement['integration_id']])
            ? $settlement
            : null;
    }

    /**
     * La part de la pénalité payée seule que la plateforme garde : son montant figé moins la part
     * rendue (P206.04). 0 sans règlement par la plateforme.
     *
     * @param  array{amount: float}|null  $settlement
     */
    private function lateFeeAloneNet(LeasePayment $payment, ?array $settlement): float
    {
        if ($settlement === null) {
            return 0.0;
        }

        return max(0.0, $settlement['amount'] - (float) ($payment->late_fee_refund_amount ?? 0));
    }

    /**
     * Les intégrations GLOBALES (`agency_id` nul, supprimées comprises) parmi celles qui ont initié
     * le règlement de ces paiements. Une requête pour toute la clôture.
     *
     * @param  iterable<BookingPayment|LeasePayment|Invoice>  $payments
     * @return array<int, true>
     */
    private function globalIntegrationIds(iterable $payments): array
    {
        $ids = [];
        foreach ($payments as $payment) {
            $id = $this->settlement($payment)['integration_id'];
            if ($id !== null) {
                $ids[$id] = true;
            }
            // TCK-2793 — l'intégration qui a initié la pénalité payée seule.
            $lateFeeId = $payment instanceof LeasePayment ? ($payment->lateFeeAloneSettlement()['integration_id'] ?? null) : null;
            if ($lateFeeId !== null) {
                $ids[$lateFeeId] = true;
            }
        }

        if ($ids === []) {
            return [];
        }

        return array_fill_keys(
            Integration::withTrashed()->whereKey(array_keys($ids))->whereNull('agency_id')->pluck('id')->map(fn ($id) => (int) $id)->all(),
            true,
        );
    }

    /**
     * L'entrée de checkout qui a soldé ce paiement, si une intégration globale l'a initié ; `null`
     * sinon (aucun règlement en ligne noté, ou intégration d'agence).
     *
     * @param  array<int, true>  $globalIntegrations
     * @return array<string, mixed>|null
     */
    private function settledBy(BookingPayment|LeasePayment|Invoice $payment, array $globalIntegrations): ?array
    {
        $settlement = $this->settlement($payment);

        return $settlement['integration_id'] !== null && isset($globalIntegrations[$settlement['integration_id']])
            ? $settlement['entry']
            : null;
    }

    /**
     * Le règlement noté par `PaymentGatewayService` : le checkout de `settled_by`, et l'intégration
     * qui l'a initié — la lecture de `PaymentGatewayService::initiatingIntegrationId()`.
     *
     * `settled_by` seul prouve un règlement EN LIGNE : un loyer réglé en espèces pendant qu'un
     * checkout était ouvert garde ce checkout dans `transaction_id` et dans l'historique, sans
     * qu'aucun argent soit passé par la plateforme.
     *
     * @return array{integration_id: int|null, entry: array<string, mixed>}
     */
    private function settlement(BookingPayment|LeasePayment|Invoice $payment): array
    {
        $meta = is_array($payment->metadata ?? null) ? $payment->metadata : [];
        $gateway = is_array($meta['gateway'] ?? null) ? $meta['gateway'] : [];
        $transactionId = $gateway['settled_by'] ?? null;

        if (! is_string($transactionId) || $transactionId === '') {
            return ['integration_id' => null, 'entry' => []];
        }

        foreach (is_array($gateway['transactions'] ?? null) ? $gateway['transactions'] : [] as $entry) {
            if (is_array($entry) && ($entry['transaction_id'] ?? null) === $transactionId) {
                return [
                    'integration_id' => is_numeric($entry['integration_id'] ?? null) ? (int) $entry['integration_id'] : null,
                    'entry' => $entry,
                ];
            }
        }

        // Sans historique (checkout antérieur à TCK-593) : le checkout courant, s'il est celui-là.
        if (($gateway['transaction_id'] ?? null) !== $transactionId) {
            return ['integration_id' => null, 'entry' => []];
        }

        return [
            'integration_id' => is_numeric($gateway['integration_id'] ?? null) ? (int) $gateway['integration_id'] : null,
            'entry' => ['late_fee_included' => ($meta['late_fee_included'] ?? false) === true],
        ];
    }

    /**
     * La part de pénalité du checkout qui a soldé le loyer : son `late_fee_amount` figé à
     * l'initiation, à défaut la pénalité de l'échéance (le repli de `applyStatusToPayment`).
     *
     * @param  array<string, mixed>|null  $entry
     */
    private function lateFeeSettledWith(LeasePayment $payment, ?array $entry): float
    {
        if ($entry === null || ($entry['late_fee_included'] ?? false) !== true) {
            return 0.0;
        }

        $fee = is_numeric($entry['late_fee_amount'] ?? null)
            ? (float) $entry['late_fee_amount']
            : (float) ($payment->late_fee_amount ?? 0);
        // ADR-0159, point 12 — la pénalité payée deux fois n'est pas à l'agence : la plateforme la rend au payeur, sans commission.
        $fee -= DuplicatePayments::penaliteEnDouble($payment->metadata, $payment->metadata['gateway']['settled_by'] ?? null);

        // P206.04 (ADR-0039, amendement du 2026-10-24, point 7) — la part rendue par un remboursement.
        return max(0.0, $fee - (float) ($payment->late_fee_refund_amount ?? 0));
    }

    /**
     * @return list<int>
     */
    private function agenciesWithUnpaidEligiblePayments(Carbon $periodEnd): array
    {
        $bookingAgencies = BookingPayment::query()
            ->join('bookings', 'bookings.id', '=', 'booking_payments.booking_id')
            ->where('booking_payments.status', PaymentStatus::Paid)
            ->whereNotNull('booking_payments.paid_at')
            ->where('booking_payments.paid_at', '<=', $periodEnd)
            ->whereNull('booking_payments.platform_payout_id')
            ->whereNotNull('bookings.agency_id')
            ->distinct()
            ->pluck('bookings.agency_id');

        $leaseAgencies = LeasePayment::query()
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->where('lease_payments.payment_type', '!=', LeasePaymentType::DepositRefund->value)
            ->where('lease_payments.status', PaymentStatus::Paid)
            ->whereNotNull('lease_payments.paid_at')
            ->where('lease_payments.paid_at', '<=', $periodEnd)
            ->whereNull('lease_payments.platform_payout_id')
            ->whereNotNull('leases.agency_id')
            ->distinct()
            ->pluck('leases.agency_id');

        // TCK-2793 — une pénalité payée seule pas encore prise (son encaisseur se juge à la clôture).
        $lateFeeAloneAgencies = LeasePayment::query()
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->where('lease_payments.payment_type', '!=', LeasePaymentType::DepositRefund->value)
            ->whereNotNull('lease_payments.late_fee_paid_at')
            ->where('lease_payments.late_fee_paid_at', '<=', $periodEnd)
            ->whereNull('lease_payments.late_fee_platform_payout_id')
            ->whereRaw("(lease_payments.metadata->'gateway'->>'late_fee_settled_by') IS NOT NULL")
            ->whereNotNull('leases.agency_id')
            ->distinct()
            ->pluck('leases.agency_id');

        $invoiceAgencies = Invoice::query()
            ->where('kind', InvoiceKind::Invoice->value)
            ->where('status', InvoiceStatus::Paid->value)
            ->whereNotNull('paid_at')
            ->where('paid_at', '<=', $periodEnd)
            ->whereNull('platform_payout_id')
            ->whereNotNull('agency_id')
            ->whereRaw("(metadata->'gateway'->>'settled_by') IS NOT NULL")
            ->distinct()
            ->pluck('agency_id');

        // TCK-3043 — triées : l'aperçu et la clôture parcourent les agences dans le même ordre.
        return $bookingAgencies->concat($leaseAgencies)->concat($lateFeeAloneAgencies)->concat($invoiceAgencies)->map(fn ($id) => (int) $id)->unique()->sort()->values()->all();
    }

    private function assertTransition(PlatformPayout $payout, PlatformPayoutStatus $next): void
    {
        $current = $payout->status instanceof PlatformPayoutStatus
            ? $payout->status
            : PlatformPayoutStatus::tryFrom((string) $payout->status);

        $allowed = self::TRANSITIONS[$current?->value ?? ''] ?? [];

        if (! in_array($next, $allowed, true)) {
            abort_code(422, 'platform_payout.status_transition_invalid', [
                'from' => $current?->value,
                'to' => $next->value,
            ]);
        }
    }

    /** Le gel (ADR-0039 §4) : l'état de l'agence se relit au geste, jamais à la clôture. */
    private function payableAgency(PlatformPayout $payout): Agency
    {
        $agency = Agency::query()->findOrFail($payout->agency_id);
        abort_code_unless($agency->status === AgencyStatus::Active, 422, 'platform_payout.agency_frozen');

        return $agency;
    }

    private function logAction(PlatformPayout $payout, User $actor, string $event, array $properties = []): void
    {
        activity('Billing')
            ->causedBy($actor)
            ->performedOn($payout)
            ->event($event)
            ->withProperties(array_merge(['agency_id' => $payout->agency_id], $properties))
            ->log($event);
    }
}
