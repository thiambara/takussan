<?php

namespace App\Services\Export;

use App\Models\CommissionEntry;
use App\Models\Customer;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\Property;
use App\Models\User;
use App\Services\Dashboard\CollectedPayments;
use App\Services\Lecture\BauxLisibles;
use App\Services\Lecture\ClientsLisibles;
use App\Services\Lecture\FacturesLisibles;
use App\Services\Lecture\ReversementsLisibles;
use App\Services\Payments\PaymentHistory;
use App\Services\Payout\FacturesDuBailleur;
use App\Services\Property\BailleurDuBien;
use App\Services\Reporting\AgingBalanceService;
use App\Support\DayRange;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Collects rows for the CSV/XLSX/PDF exports (TCK-032 P2).
 *
 * Scoping follows the actor's role — agency_admin/super_admin see all data in
 * their agency; owners see only their own leases/properties; tenants only
 * their own payments. This mirrors the dashboard services.
 */
class ExportDataService
{
    public function __construct(
        private readonly PaymentHistory $paymentHistory,
    ) {}

    /**
     * TCK-713 (piste P02.07) — l'export est synchrone : il se borne. 10 000 lignes au plus, 2 000 en
     * PDF, dont le rendu coûte bien plus par ligne. `ShowExportRequest` refuse une `limit` au-delà ;
     * le défaut (5 000) est ramené au plafond du format.
     *
     * TCK-1306 (piste P112.01) — 200 en PDF, et non plus 2 000 : rendu dans la requête sous
     * `memory_limit = 256M`, un PDF de paiements mourait à 400 lignes (mesuré). La garde est
     * `ExportMemoireAuPlafondTest`. Le PDF en file reste à faire.
     *
     * TCK-1746 (piste P112.02) — 5 000 en XLSX : la feuille se bâtit entière en mémoire
     * (`FromArray`), et 10 000 reversements, l'entité la plus large, coûtaient 136 à 174 Mo de
     * surcroît et mouraient sous 256M (mesuré). Même remède que l'export d'audit (TCK-1418) : une
     * borne, et une `limit` au-delà refusée. La garde est `ExportMemoireAuPlafondTest`.
     */
    public const MAX_ROWS = 10_000;

    public const MAX_ROWS_PDF = 200;

    public const MAX_ROWS_XLSX = 5_000;

    public const DEFAULT_ROWS = 5_000;

    /**
     * @return array{columns: array<int,string>, rows: array<int,array<string,mixed>>, filename: string}
     */
    public function payments(User $actor, array $filters = []): array
    {
        $query = $this->query('payments', $actor, $filters);

        $rows = $query->orderByDesc('due_date')->limit($this->limit($filters) + 1)->get()->map(function ($p) {
            return [
                'id' => $p->id,
                'reference' => $p->reference_number,
                'lease' => $p->lease?->reference_number,
                'payer' => $p->payer ? trim("{$p->payer->first_name} {$p->payer->last_name}") : null,
                'amount' => (float) $p->amount,
                'currency' => $p->currency?->value,
                'payment_method' => $p->payment_method?->value,
                'payment_type' => $p->payment_type?->value,
                'due_date' => $p->due_date?->toDateString(),
                'paid_at' => $p->paid_at?->toDateTimeString(),
                'status' => $p->status?->value,
                'late_fee_amount' => (float) $p->late_fee_amount,
                // TCK-1135 (P76.06) — la valeur en base, sans calcul.
                'refund_amount' => $p->refund_amount !== null ? (float) $p->refund_amount : null,
                // TCK-2060 (P206.05) — pénalité réglée ou due : la valeur en base, sans calcul.
                'late_fee_paid_at' => $p->late_fee_paid_at?->toDateTimeString(),
            ];
        })->all();

        return [
            'columns' => ['id', 'reference', 'lease', 'payer', 'amount', 'currency', 'payment_method', 'payment_type', 'due_date', 'paid_at', 'status', 'late_fee_amount', 'refund_amount', 'late_fee_paid_at'],
            'rows' => $rows,
            'filename' => 'payments-'.now()->format('Ymd-His'),
        ];
    }

    /**
     * TCK-2721 — le registre des encaissements (« Argent »), avec ses filtres : les lignes que
     * `GET /api/payments/history` rendrait à ce lecteur, par la MÊME sélection
     * ({@see PaymentHistory::select()}) — cloisonnement, réservations, `paid_at`, tri. Une ligne de
     * plus que la limite, comme les autres constructeurs : `collect()` en déduit la coupure. `from` et
     * `to` n'y ont pas de sens (les bornes sont `filter[paid_from]`/`filter[paid_to]`).
     *
     * @return array{columns: array<int,string>, rows: array<int,array<string,mixed>>, filename: string}
     */
    public function paymentHistory(User $actor, array $filters = []): array
    {
        $selection = $this->paymentHistory->select(
            $actor,
            (array) ($filters['history_filters'] ?? []),
            ['payer', 'property'],
            PaymentHistory::sort($filters['history_sort'] ?? '-date'),
            $this->limit($filters) + 1,
        );

        $rows = $selection['rows']->map(fn (array $r) => [
            'paid_at' => isset($r['paid_at']) ? Carbon::parse($r['paid_at'])->toDateString() : null,
            'payer' => $r['payer']['name'] ?? null,
            'property' => $r['property']['title'] ?? null,
            'payment_type' => $r['payment_type'] ?? null,
            'period_start' => $r['period_start'] ?? null,
            'period_end' => $r['period_end'] ?? null,
            'payment_method' => $r['payment_method'] ?? null,
            'amount' => $r['amount'],
            'currency' => $r['currency'] ?? null,
            'status' => $r['status'] ?? null,
            'reference' => $r['reference_number'] ?? null,
        ])->all();

        return [
            'columns' => ['paid_at', 'payer', 'property', 'payment_type', 'period_start', 'period_end', 'payment_method', 'amount', 'currency', 'status', 'reference'],
            'rows' => $rows,
            'filename' => 'encaissements-'.now()->format('Ymd-His'),
        ];
    }

    /**
     * @return array{columns: array<int,string>, rows: array<int,array<string,mixed>>, filename: string}
     */
    public function leases(User $actor, array $filters = []): array
    {
        $query = $this->query('leases', $actor, $filters);

        $rows = $query->orderByDesc('start_date')->limit($this->limit($filters) + 1)->get()->map(function ($l) {
            return [
                'id' => $l->id,
                'reference' => $l->reference_number,
                'property' => $l->property?->title,
                'tenant' => $l->tenant ? trim("{$l->tenant->first_name} {$l->tenant->last_name}") : null,
                'landlord' => $this->fullName($l->landlord),
                'monthly_rent' => (float) $l->monthly_rent,
                'currency' => $l->currency?->value,
                'type' => $l->type?->value,
                'status' => $l->status?->value,
                'start_date' => $l->start_date?->toDateString(),
                'end_date' => $l->end_date?->toDateString(),
                'signed_at' => $l->signed_at?->toDateTimeString(),
            ];
        })->all();

        return [
            'columns' => ['id', 'reference', 'property', 'tenant', 'landlord', 'monthly_rent', 'currency', 'type', 'status', 'start_date', 'end_date', 'signed_at'],
            'rows' => $rows,
            'filename' => 'leases-'.now()->format('Ymd-His'),
        ];
    }

    /**
     * @return array{columns: array<int,string>, rows: array<int,array<string,mixed>>, filename: string}
     */
    public function customers(User $actor, array $filters = []): array
    {
        $query = $this->query('customers', $actor, $filters);

        $rows = $query->orderByDesc('created_at')->limit($this->limit($filters) + 1)->get()->map(function ($c) {
            return [
                'id' => $c->id,
                'first_name' => $c->first_name,
                'last_name' => $c->last_name,
                'email' => $c->email,
                'phone' => $c->phone,
                'status' => $c->status?->value,
                'pipeline_stage' => $c->pipeline_stage?->value,
                'occupation' => $c->occupation,
                'created_at' => $c->created_at?->toDateTimeString(),
            ];
        })->all();

        return [
            'columns' => ['id', 'first_name', 'last_name', 'email', 'phone', 'status', 'pipeline_stage', 'occupation', 'created_at'],
            'rows' => $rows,
            'filename' => 'customers-'.now()->format('Ymd-His'),
        ];
    }

    /**
     * @return array{columns: array<int,string>, rows: array<int,array<string,mixed>>, filename: string}
     */
    public function properties(User $actor, array $filters = []): array
    {
        $query = $this->query('properties', $actor, $filters);

        $rows = $query->orderByDesc('created_at')->limit($this->limit($filters) + 1)->get()->map(function ($p) {
            return [
                'id' => $p->id,
                'reference' => $p->reference_number,
                'title' => $p->title,
                'type' => $p->type?->value,
                'contract_type' => $p->contract_type?->value,
                'status' => $p->status?->value,
                'price' => (float) $p->price,
                'currency' => $p->currency?->value,
                'area' => $p->area,
                'bedrooms' => $p->bedrooms,
                'bathrooms' => $p->bathrooms,
                'created_at' => $p->created_at?->toDateTimeString(),
            ];
        })->all();

        return [
            'columns' => ['id', 'reference', 'title', 'type', 'contract_type', 'status', 'price', 'currency', 'area', 'bedrooms', 'bathrooms', 'created_at'],
            'rows' => $rows,
            'filename' => 'properties-'.now()->format('Ymd-His'),
        ];
    }

    /**
     * TCK-595 (§7) — les reversements de l'agence, une ligne par sortie d'argent (ADR-0039).
     *
     * @return array{columns: array<int,string>, rows: array<int,array<string,mixed>>, filename: string}
     */
    public function payouts(User $actor, array $filters = []): array
    {
        $query = $this->query('payouts', $actor, $filters);

        $rows = $query->orderByDesc('created_at')->limit($this->limit($filters) + 1)->get()->map(fn ($p) => [
            'id' => $p->id,
            'reference' => $p->reference_number,
            'payee_role' => $p->payee_role?->value,
            'payee' => $this->fullName($p->landlord),
            'lease' => $p->lease?->reference_number,
            'period_start' => $p->period_start?->toDateString(),
            'period_end' => $p->period_end?->toDateString(),
            'gross_amount' => (float) $p->gross_amount,
            'commission_amount' => (float) $p->commission_amount,
            'fees_amount' => (float) $p->fees_amount,
            // TCK-4016 (ADR-0039) — la reprise imputée : brut − commission − frais − reprise = net.
            'clawback_amount' => (float) $p->clawback_amount,
            'credit_amount' => (float) $p->credit_amount,
            'net_amount' => (float) $p->net_amount,
            'currency' => $p->currency?->value,
            'status' => $p->status?->value,
            'approved_at' => $p->approved_at?->toDateTimeString(),
            'processed_at' => $p->processed_at?->toDateTimeString(),
            'refunded_payment_type' => $p->refundedPaymentTypeKey(),
            'refunded_payment_id' => $p->refunded_payment_id,
        ])->all();

        return [
            // TCK-2052 — les deux dernières colonnes désignent le payable d'un `Payout` constaté.
            'columns' => ['id', 'reference', 'payee_role', 'payee', 'lease', 'period_start', 'period_end', 'gross_amount', 'commission_amount', 'fees_amount', 'clawback_amount', 'credit_amount', 'net_amount', 'currency', 'status', 'approved_at', 'processed_at', 'refunded_payment_type', 'refunded_payment_id'],
            'rows' => $rows,
            'filename' => 'payouts-'.now()->format('Ymd-His'),
        ];
    }

    /**
     * TCK-595 (§7) — les factures et avoirs de l'agence.
     *
     * @return array{columns: array<int,string>, rows: array<int,array<string,mixed>>, filename: string}
     */
    public function invoices(User $actor, array $filters = []): array
    {
        $query = $this->query('invoices', $actor, $filters);

        $rows = $query->orderByDesc('issue_date')->orderByDesc('id')->limit($this->limit($filters) + 1)->get()->map(fn ($i) => [
            'id' => $i->id,
            'reference' => $i->reference_number,
            'kind' => $i->kind?->value,
            'customer' => $this->fullName($i->customer),
            'issue_date' => $i->issue_date?->toDateString(),
            'due_date' => $i->due_date?->toDateString(),
            'subtotal' => (float) $i->subtotal,
            'tax_amount' => (float) $i->tax_amount,
            'total_amount' => (float) $i->total_amount,
            'currency' => $i->currency?->value,
            'status' => $i->status?->value,
        ])->all();

        return [
            'columns' => ['id', 'reference', 'kind', 'customer', 'issue_date', 'due_date', 'subtotal', 'tax_amount', 'total_amount', 'currency', 'status'],
            'rows' => $rows,
            'filename' => 'invoices-'.now()->format('Ymd-His'),
        ];
    }

    /**
     * TCK-595 (ADR-0049 §3) — le grand livre des commissions de l'agence.
     *
     * @return array{columns: array<int,string>, rows: array<int,array<string,mixed>>, filename: string}
     */
    public function commissions(User $actor, array $filters = []): array
    {
        $query = $this->query('commissions', $actor, $filters);

        $rows = $query->orderByDesc('earned_at')->orderByDesc('id')->limit($this->limit($filters) + 1)->get()->map(fn ($c) => [
            'id' => $c->id,
            'lease' => $c->lease?->reference_number,
            'beneficiary' => $this->fullName($c->beneficiary),
            'origin' => $c->origin?->value,
            'base_amount' => (float) $c->base_amount,
            'share_percent' => (float) $c->share_percent,
            'amount' => (float) $c->amount,
            'currency' => $c->currency?->value,
            'status' => $c->status?->value,
            'earned_at' => $c->earned_at?->toDateTimeString(),
            'paid_at' => $c->paid_at?->toDateTimeString(),
        ])->all();

        return [
            'columns' => ['id', 'lease', 'beneficiary', 'origin', 'base_amount', 'share_percent', 'amount', 'currency', 'status', 'earned_at', 'paid_at'],
            'rows' => $rows,
            'filename' => 'commissions-'.now()->format('Ymd-His'),
        ];
    }

    /**
     * TCK-595 (§7, AD17) — la balance âgée à la ligne : chaque échéance impayée et échue, avec son
     * retard et sa tranche. La règle est celle de `AgingBalanceService` (*Impayé* : `pending`,
     * `partially_paid` ou `late`, jamais une restitution de caution), qui en rend l'agrégat :
     * `amount` est le RESTE DÛ, pour que la somme de l'export soit celle de la balance.
     *
     * @return array{columns: array<int,string>, rows: array<int,array<string,mixed>>, filename: string}
     */
    public function aging(User $actor, array $filters = []): array
    {
        $today = Carbon::today();
        $query = $this->query('aging', $actor, $filters);

        $rows = $query->orderBy('due_date')->orderBy('id')->limit($this->limit($filters) + 1)->get()->map(function ($p) use ($today) {
            $days = (int) $p->due_date->diffInDays($today);

            return [
                'id' => $p->id,
                'reference' => $p->reference_number,
                'lease' => $p->lease?->reference_number,
                'tenant' => $this->fullName($p->payer),
                'landlord' => $this->fullName($p->lease?->landlord),
                'due_date' => $p->due_date?->toDateString(),
                'days_overdue' => $days,
                'bucket' => $this->agingBucket($days),
                'amount' => (float) $p->remaining_amount,
                'currency' => $p->currency?->value,
                'status' => $p->status?->value,
            ];
        })->all();

        return [
            'columns' => ['id', 'reference', 'lease', 'tenant', 'landlord', 'due_date', 'days_overdue', 'bucket', 'amount', 'currency', 'status'],
            'rows' => $rows,
            'filename' => 'aging-'.now()->format('Ymd-His'),
        ];
    }

    /**
     * TCK-2866 — les cautions détenues par bail (encaissées ou déclarées versées, moins restituées et retenues réglées, non nulles), sous le
     * cloisonnement de l'acteur : la sélection du fichier des cautions et de son compte.
     *
     * @return Collection<int|string, object>
     */
    protected function depositSums(User $actor): Collection
    {
        $query = LeasePayment::query()
            ->where('status', PaymentStatus::Paid->value)
            ->whereIn('payment_type', [LeasePaymentType::Deposit->value, LeasePaymentType::DepositRefund->value]);

        $this->scopeToActor($query, $actor, 'lease_payment');
        // P351.02 (ADR-0159, point 4) — l'agence n'y lit pas la caution que le bailleur détient.
        $query->when($actor->staffAgencyId() !== null, fn ($q) => $q->where('received_by_landlord', false));

        $sums = $query->toBase()
            ->selectRaw(
                'lease_id, SUM(CASE WHEN payment_type = ? THEN amount ELSE 0 END) AS collected, SUM(CASE WHEN payment_type = ? THEN amount ELSE 0 END) AS refunded',
                [LeasePaymentType::Deposit->value, LeasePaymentType::DepositRefund->value],
            )
            ->groupBy('lease_id')
            ->get()
            ->keyBy('lease_id');

        // ADR-0152 (TCK-3756) — la caution déclarée versée avant Takussan est détenue sans échéance.
        $reprises = Lease::query()->cautionReprise();
        $this->scopeToActor($reprises, $actor, 'lease');
        foreach ($reprises->toBase()->get(['leases.id', 'leases.deposit_amount']) as $bail) {
            $sum = $sums[$bail->id] ?? (object) ['lease_id' => $bail->id, 'collected' => 0, 'refunded' => 0];
            $sum->collected = (float) $sum->collected + (float) $bail->deposit_amount;
            $sums[$bail->id] = $sum;
        }

        // P355.04 — la part retenue, sa facture réglée, revient au bailleur : elle n'est plus détenue.
        $retenues = FacturesDuBailleur::reglees(FacturesDuBailleur::RETENUE)->whereIn('leases.id', $sums->keys()->all())
            ->toBase()->select('leases.id')->selectRaw('SUM(invoices.total_amount) AS retained')->groupBy('leases.id')->pluck('retained', 'id');
        $sums->each(fn ($row, $id) => $row->retained = (float) ($retenues[$id] ?? 0));

        return $sums->filter(fn ($row) => round((float) $row->collected - (float) $row->refunded - $row->retained, 2) != 0.0);
    }

    /**
     * TCK-595 (§7) — les cautions détenues, une ligne par bail : encaissées moins restituées et retenues réglées, payées
     * (la règle de `AgingBalanceService::depositsHeld`). Un stock, sans borne de dates.
     *
     * @return array{columns: array<int,string>, rows: array<int,array<string,mixed>>, filename: string}
     */
    public function deposits(User $actor, array $filters = []): array
    {
        $sums = $this->depositSums($actor);

        $leases = Lease::query()
            ->select(['id', 'reference_number', 'property_id', 'tenant_id', 'landlord_id', 'currency'])
            ->whereIn('id', $sums->keys()->all())
            ->with(['property:id,title', 'tenant:id,first_name,last_name', 'landlord:id,first_name,last_name,username'])
            ->orderBy('id')
            ->limit($this->limit($filters) + 1)
            ->get();

        $rows = $leases->map(function ($l) use ($sums) {
            $sum = $sums[$l->id];

            return [
                'lease' => $l->reference_number,
                'property' => $l->property?->title,
                'tenant' => $this->fullName($l->tenant),
                'landlord' => $this->fullName($l->landlord),
                'collected' => round((float) $sum->collected, 2),
                'refunded' => round((float) $sum->refunded, 2),
                'retained' => round($sum->retained, 2),
                'held' => round((float) $sum->collected - (float) $sum->refunded - $sum->retained, 2),
                'currency' => $l->currency?->value,
            ];
        })->all();

        return [
            'columns' => ['lease', 'property', 'tenant', 'landlord', 'collected', 'refunded', 'retained', 'held', 'currency'],
            'rows' => $rows,
            'filename' => 'deposits-'.now()->format('Ymd-His'),
        ];
    }

    /**
     * TCK-2866 — la requête d'une entité, CLOISONNÉE et FILTRÉE, sans tri ni limite : la même pour le
     * fichier ({@see self::dataset()}) et pour son compte ({@see self::count()}). Une seule source, pour
     * que le nombre annoncé avant l'export soit celui des lignes du fichier.
     *
     * @return Builder<Model>
     */
    protected function query(string $entity, User $actor, array $filters): Builder
    {
        return match ($entity) {
            'payments' => (function () use ($actor, $filters): Builder {
                $query = LeasePayment::query()
                    ->select(['id', 'reference_number', 'lease_id', 'payer_id', 'amount', 'currency', 'payment_method', 'payment_type', 'due_date', 'paid_at', 'status', 'late_fee_amount', 'refund_amount', 'late_fee_paid_at'])
                    ->with(['lease:id,reference_number,agency_id,landlord_id', 'payer:id,first_name,last_name']);

                $this->scopeToActor($query, $actor, 'lease_payment');

                $this->applyRangeFilter($query, 'due_date', $filters['from'] ?? null, $filters['to'] ?? null);

                return $query;
            })(),
            'leases' => (function () use ($actor, $filters): Builder {
                $query = Lease::query()
                    ->select(['id', 'reference_number', 'property_id', 'tenant_id', 'landlord_id', 'monthly_rent', 'currency', 'type', 'status', 'start_date', 'end_date', 'signed_at'])
                    ->with(['property:id,title,reference_number', 'tenant:id,first_name,last_name', 'landlord:id,first_name,last_name,username']);

                $this->scopeToActor($query, $actor, 'lease');

                $this->applyRangeFilter($query, 'start_date', $filters['from'] ?? null, $filters['to'] ?? null);

                return $query;
            })(),
            'customers' => (function () use ($actor, $filters): Builder {
                $query = Customer::query()
                    ->select(['id', 'first_name', 'last_name', 'email', 'phone', 'status', 'pipeline_stage', 'occupation', 'created_at']);
                $this->scopeToActor($query, $actor, 'customer');
                $this->applyRangeFilter($query, 'created_at', $filters['from'] ?? null, $filters['to'] ?? null);

                return $query;
            })(),
            'properties' => (function () use ($actor, $filters): Builder {
                $query = Property::query()
                    ->select(['id', 'reference_number', 'title', 'type', 'contract_type', 'status', 'price', 'currency', 'area', 'bedrooms', 'bathrooms', 'created_at']);
                $this->scopeToActor($query, $actor, 'property');
                $this->applyRangeFilter($query, 'created_at', $filters['from'] ?? null, $filters['to'] ?? null);

                return $query;
            })(),
            'payouts' => (function () use ($actor, $filters): Builder {
                $query = Payout::query()
                    ->select(['id', 'reference_number', 'payee_role', 'landlord_id', 'lease_id', 'period_start', 'period_end', 'gross_amount', 'commission_amount', 'fees_amount', 'clawback_amount', 'credit_amount', 'net_amount', 'currency', 'status', 'approved_at', 'processed_at', 'refunded_payment_type', 'refunded_payment_id'])
                    ->with(['lease:id,reference_number', 'landlord:id,first_name,last_name,username']);

                $this->scopeToActor($query, $actor, 'payout');
                $this->applyRangeFilter($query, 'created_at', $filters['from'] ?? null, $filters['to'] ?? null);

                return $query;
            })(),
            'invoices' => (function () use ($actor, $filters): Builder {
                $query = Invoice::query()
                    ->select(['id', 'reference_number', 'kind', 'customer_id', 'issue_date', 'due_date', 'subtotal', 'tax_amount', 'total_amount', 'currency', 'status'])
                    ->with('customer:id,first_name,last_name');

                $this->scopeToActor($query, $actor, 'invoice');
                $this->applyRangeFilter($query, 'issue_date', $filters['from'] ?? null, $filters['to'] ?? null);

                return $query;
            })(),
            'commissions' => (function () use ($actor, $filters): Builder {
                $query = CommissionEntry::query()
                    ->select(['id', 'lease_id', 'beneficiary_id', 'origin', 'base_amount', 'share_percent', 'amount', 'currency', 'status', 'earned_at', 'paid_at'])
                    ->with(['lease:id,reference_number', 'beneficiary:id,first_name,last_name,username']);

                // verif-595 M2 — le périmètre du relevé, pas seulement l'agence : sans `viewReports`, ses lignes.
                $query->visibleTo($actor);
                // TCK-2661 — l'export ouvert au bénéficiaire sans `reports.export` (`ExportController`) : ses
                // seules lignes, quel que soit ce que le relevé lui montre.
                if (! empty($filters['own_lines_only'])) {
                    $query->where('commission_entries.beneficiary_id', $actor->id);
                }
                $this->applyRangeFilter($query, 'earned_at', $filters['from'] ?? null, $filters['to'] ?? null);

                return $query;
            })(),
            'aging' => (function () use ($actor, $filters): Builder {
                $today = Carbon::today();
                $query = CollectedPayments::leaseOwed()
                    ->whereDate('due_date', '<', $today->toDateString())
                    // `metadata` porte le reçu d'un paiement partiel, que lit `remaining_amount`.
                    ->select(['id', 'reference_number', 'lease_id', 'payer_id', 'due_date', 'amount', 'currency', 'status', 'metadata'])
                    ->with(['lease:id,reference_number,landlord_id', 'lease.landlord:id,first_name,last_name,username', 'payer:id,first_name,last_name']);

                $this->scopeToActor($query, $actor, 'lease_payment');
                $this->applyRangeFilter($query, 'due_date', $filters['from'] ?? null, $filters['to'] ?? null);

                return $query;
            })(),
            default => throw new \InvalidArgumentException("Unknown export entity: {$entity}"),
        };
    }

    /**
     * TCK-2866 — le nombre de lignes qu'un export produirait SANS plafond, par les requêtes mêmes
     * du fichier ({@see self::query()}), et le plafond du format (`limit`) : l'écran prévient avant de
     * lancer un export qui serait coupé.
     *
     * @return array{count: int, limit: int}
     */
    public function count(string $entity, User $actor, array $filters = []): array
    {
        $count = match ($entity) {
            // Les baux de la sélection, comme le fichier (un bail supprimé n'y a pas de ligne).
            'deposits' => Lease::query()->whereIn('id', $this->depositSums($actor)->keys()->all())->count(),
            'payment_history' => $this->paymentHistory->select(
                $actor,
                (array) ($filters['history_filters'] ?? []),
                [],
                PaymentHistory::sort($filters['history_sort'] ?? '-date'),
                0,
            )['count'],
            default => $this->query($entity, $actor, $filters)->toBase()->getCountForPagination(),
        };

        return ['count' => (int) $count, 'limit' => $this->limit($filters)];
    }

    /**
     * Dispatch an entity name → dataset resolver.
     */
    public function collect(string $entity, User $actor, array $filters = []): array
    {
        $payload = $this->dataset($entity, $actor, $filters);

        // TCK-1308 (piste P112.03) — chaque constructeur lit UNE LIGNE DE PLUS que la limite : si
        // elle existe, l'export est coupé. Elle n'est pas écrite, et `truncated` le dit à l'appelant.
        $limit = $this->limit($filters);
        $payload['truncated'] = count($payload['rows']) > $limit;
        $payload['rows'] = array_slice($payload['rows'], 0, $limit);
        $payload['limit'] = $limit;

        return $payload;
    }

    /**
     * @return array{columns: array<int,string>, rows: array<int,array<string,mixed>>, filename: string}
     */
    protected function dataset(string $entity, User $actor, array $filters): array
    {
        return match ($entity) {
            'payments' => $this->payments($actor, $filters),
            'leases' => $this->leases($actor, $filters),
            'customers' => $this->customers($actor, $filters),
            'properties' => $this->properties($actor, $filters),
            'payouts' => $this->payouts($actor, $filters),
            'invoices' => $this->invoices($actor, $filters),
            'commissions' => $this->commissions($actor, $filters),
            'aging' => $this->aging($actor, $filters),
            'deposits' => $this->deposits($actor, $filters),
            'payment_history' => $this->paymentHistory($actor, $filters),
            default => throw new \InvalidArgumentException("Unknown export entity: {$entity}"),
        };
    }

    protected function scopeToActor($query, User $actor, string $entity): void
    {
        // Super admin / platform admin can see everything
        if ($actor->agitEnConsole()) {
            return;
        }

        // TCK-3006 (ADR-0138) — plafond : l'export ne rend jamais plus que la LISTE du même objet. Les
        // entités qui ont un module de lecture passent d'abord par lui ; les bornes ci-dessous (agence
        // du profil actif, bailleur, locataire) ne font que rétrécir. `crm.export` seul rendait au
        // personnel sans `crm.view_all` toutes les fiches de l'agence, et `reports.export` les
        // reversements que la liste lui refuse (`payouts.create`).
        match ($entity) {
            'customer' => ClientsLisibles::restreindre($query, $actor),
            'lease' => BauxLisibles::restreindre($query, $actor),
            'invoice' => FacturesLisibles::restreindre($query, $actor),
            'payout' => ReversementsLisibles::restreindre($query, $actor),
            default => null,
        };

        $agencyId = $actor->agency_id;

        // TCK-587 (ADR-0031 §1) — le périmètre de l'agence est celui de son PERSONNEL actif.
        if (($staffAgencyId = $actor->staffAgencyId()) !== null) {
            $agencyId = $staffAgencyId;
            match ($entity) {
                'property', 'customer' => $query->where('agency_id', $agencyId),
                'lease' => $query->where('agency_id', $agencyId),
                'lease_payment' => $query->whereHas('lease', fn ($q) => $q->where('agency_id', $agencyId)),
                // TCK-595 (§7) — les exports financiers portent leur agence en colonne.
                'payout', 'invoice' => $query->where('agency_id', $agencyId),
                default => null,
            };

            return;
        }

        // TCK-2275 (P232.06 ; ADR-0031, amendement du 2026-10-25, D1) — le bailleur n'exporte que les
        // biens et baux dont il est le bailleur au sens de `BailleurDuBien`, dans toutes ses agences :
        // bailleur d'une agence B, il n'exporte pas ce qu'il a saisi comme agent d'une agence A.
        if ($agencyId && $actor->isOwnerAt((int) $agencyId)) {
            match ($entity) {
                'property' => BailleurDuBien::restreindre($query, $actor),
                'lease' => BailleurDuBien::restreindre($query, $actor, 'landlord_id'),
                'lease_payment' => $query->whereHas('lease', fn ($q) => BailleurDuBien::restreindre($q, $actor, 'landlord_id')),
                'customer' => $query->whereRaw('1 = 0'), // owners cannot export CRM
                // TCK-595 — un export financier d'agence n'est jamais celui du bailleur.
                default => $query->whereRaw('1 = 0'),
            };

            return;
        }

        // Tenants / customers: only their own payments.
        // TCK-2366 (P250.01) — toutes ses fiches, une par agence, comme `DashboardTenantService` :
        // un `->first()` sans ordre en prenait une au hasard et taisait l'autre agence.
        $customerIds = Customer::query()->where('user_id', $actor->id)->orderBy('id')->pluck('id');
        if ($customerIds->isNotEmpty()) {
            match ($entity) {
                'lease_payment' => $query->whereIn('payer_id', $customerIds),
                'lease' => $query->whereIn('tenant_id', $customerIds),
                'property' => $query->whereRaw('1 = 0'),
                'customer' => $query->whereIn('id', $customerIds),
                default => $query->whereRaw('1 = 0'),
            };
        } else {
            $query->whereRaw('1 = 0');
        }
    }

    /** La tranche de `AgingBalanceService::BUCKETS` d'un retard en jours. */
    protected function agingBucket(int $days): ?string
    {
        foreach (AgingBalanceService::BUCKETS as $label => [$min, $max]) {
            if ($days >= $min && ($max === null || $days <= $max)) {
                return $label;
            }
        }

        return null;
    }

    /**
     * P193.05 (TCK-2053) — un compte (`User`) se nomme par `nameWithoutContact()` : un compte créé
     * par téléphone n'a pas de nom, et sa cellule restait vide. Une fiche client garde son nom.
     */
    protected function fullName(?object $person): ?string
    {
        if ($person instanceof User) {
            return $person->nameWithoutContact();
        }

        return $person ? trim("{$person->first_name} {$person->last_name}") : null;
    }

    protected function applyRangeFilter($query, string $column, ?string $from, ?string $to): void
    {
        if ($from) {
            $query->where($column, '>=', DayRange::start($from));
        }
        if ($to) {
            $query->where($column, '<', DayRange::after($to));
        }
    }

    protected function limit(array $filters): int
    {
        $cap = self::maxRows($filters['format'] ?? null);
        $limit = (int) ($filters['limit'] ?? self::DEFAULT_ROWS);

        return max(1, min($limit, $cap));
    }

    /** Le plafond de lignes d'un format d'export (TCK-713). */
    public static function maxRows(mixed $format): int
    {
        return match ($format) {
            'pdf' => self::MAX_ROWS_PDF,
            'xlsx', 'excel' => self::MAX_ROWS_XLSX,
            default => self::MAX_ROWS,
        };
    }
}
