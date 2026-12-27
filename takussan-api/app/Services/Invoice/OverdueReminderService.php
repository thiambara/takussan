<?php

namespace App\Services\Invoice;

use App\Models\Enums\InvoiceStatus;
use App\Models\Invoice;
use App\Models\User;
use App\Notifications\InvoiceOverdueReminderNotification;
use App\Services\Admin\PlatformSettingService;
use App\Support\Jobs\EchecsIsoles;
use App\Support\ScopedSetting;
use Carbon\Carbon;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Throwable;

/**
 * TCK-092 — Picks the overdue invoices that match a configured offset
 * (`invoice.reminder_offsets_days`, default `[3, 7, 15]`) and dispatches
 * a single reminder per (invoice, offset) pair. TCK-739 — an offset missed on
 * its day is still sent up to `CATCH_UP_DAYS` later, once.
 *
 * Idempotence rests on `last_reminder_sent_at` alone (TCK-3467, P283.05): one
 * reminder per offset, at most one a day. `reminders_sent_count` is a tally,
 * never a criterion: it was counted on whatever list was configured at the
 * time, so comparing it to today's list silenced already-reminded invoices.
 */
class OverdueReminderService
{
    public const SETTING_KEY = 'invoice.reminder_offsets_days';

    /** @var list<int> */
    public const DEFAULT_OFFSETS = [3, 7, 15];

    /**
     * TCK-739 (P05.02) — un jalon manqué (job arrêté le jour prévu) part encore jusqu'à ce nombre
     * de jours après, une seule fois. Au-delà, il est perdu.
     */
    public const CATCH_UP_DAYS = 3;

    /**
     * Statuses that legitimately get reminders. The spec text says
     * "pending|partial" but the actual `InvoiceStatus` enum has no such
     * cases — `Sent` (issued, awaiting payment) and `Overdue` (past due
     * with prior tracking) are the natural equivalents and align with
     * what the legacy job handled.
     *
     * @var list<InvoiceStatus>
     */
    public const REMINDABLE_STATUSES = [
        InvoiceStatus::Sent,
        InvoiceStatus::Overdue,
    ];

    /**
     * @return list<int>
     */
    public function offsets(?int $agencyId = null): array
    {
        // TCK-600 (verif-600 H1) — le réglage de l'agence, sinon le global, sinon le défaut.
        // TCK-651 (ADR-0065) — le global et le défaut viennent du catalogue.
        $value = ScopedSetting::value(self::SETTING_KEY, $agencyId,
            app(PlatformSettingService::class)->getValue('invoice.reminder_offsets_days'));

        if (! is_array($value)) {
            return self::DEFAULT_OFFSETS;
        }

        $clean = array_values(array_filter(array_map(
            static fn ($v) => is_numeric($v) ? (int) $v : null,
            $value,
        ), static fn (?int $v) => $v !== null && $v > 0));

        sort($clean);

        return $clean === [] ? self::DEFAULT_OFFSETS : $clean;
    }

    /**
     * Iterate every eligible invoice for the given agency and process it
     * via {@see processOne()}. Returns the count of reminders actually
     * dispatched (i.e. excluding skipped ones). The agency filter is
     * applied at the SQL layer to avoid leaking across tenants.
     *
     * P282.07 (TCK-3494) — each invoice is isolated. With the caller's `$echecs`, the caller ends in
     * failure; without it, the first failure is rethrown here, once every invoice has been played.
     */
    public function sendForAgency(?int $agencyId, ?CarbonInterface $now = null, ?EchecsIsoles $echecs = null): int
    {
        $aRelancer = $echecs === null;
        $echecs ??= new EchecsIsoles;
        $now = $now ? Carbon::instance($now) : now();
        $offsets = $this->offsets($agencyId);
        $sent = 0;

        $this->candidateQuery($agencyId, $offsets, $now)
            ->chunkById(200, function ($chunk) use ($offsets, $now, $echecs, &$sent): void {
                foreach ($chunk as $invoice) {
                    $echecs->isoler(['invoice_id' => (int) $invoice->id], function () use ($invoice, $offsets, $now, &$sent): void {
                        $sent += (int) $this->processOne($invoice, $offsets, $now);
                    });
                }
            });

        if ($aRelancer) {
            $echecs->relancerLePremier();
        }

        return $sent;
    }

    /**
     * Decide whether the invoice matches an offset *right now* and
     * dispatch the reminder if so. Returns true when a reminder was
     * actually sent (false on skip / opt-out / cap).
     *
     * The state mutation is wrapped in `DB::transaction` + `lockForUpdate`
     * to close a race where two workers (or a cron + manual call) both
     * observe `reminders_sent_count = 0` and both increment + dispatch.
     * The lock is released as soon as the row is stamped; the queued
     * notification is sent outside the transaction so the queue dispatch
     * never holds the row.
     *
     * P282.07 (TCK-3494) — a send that throws gives the claim back (date, count, status) and rethrows:
     * the next run sends it. The trace says the reminder was sent, so it is written after the send.
     *
     * @param  list<int>  $offsets
     */
    public function processOne(Invoice $invoice, array $offsets, CarbonInterface $now): bool
    {
        if (! in_array($invoice->status, self::REMINDABLE_STATUSES, true)) {
            return false;
        }

        if ($invoice->due_date === null) {
            return false;
        }

        $today = Carbon::instance($now)->startOfDay();
        $due = Carbon::parse($invoice->due_date)->startOfDay();
        $daysOverdue = (int) $due->diffInDays($today, false);

        // TCK-739 — le jalon le plus tardif dont la fenêtre [offset, offset + CATCH_UP_DAYS]
        // contient aujourd'hui.
        $offset = null;
        foreach ($offsets as $candidate) {
            if ($daysOverdue >= $candidate && $daysOverdue - $candidate <= self::CATCH_UP_DAYS) {
                $offset = $candidate;
            }
        }
        if ($daysOverdue <= 0 || $offset === null) {
            return false;
        }

        $milestoneDay = $due->copy()->addDays($offset);

        $avant = null;
        $recipient = DB::transaction(function () use ($invoice, $now, $today, $daysOverdue, $milestoneDay, &$avant) {
            // Re-read the row under a lock so we observe the freshest
            // state — another worker may have just stamped it.
            $fresh = Invoice::query()->lockForUpdate()->find($invoice->id);
            if ($fresh === null) {
                return null;
            }

            if (! in_array($fresh->status, self::REMINDABLE_STATUSES, true)) {
                return null;
            }

            // Fallback intra-day idempotence: if a reminder has already been
            // sent today (any offset), do not send a second one.
            if ($fresh->last_reminder_sent_at !== null
                && Carbon::parse($fresh->last_reminder_sent_at)->isSameDay($today)
            ) {
                return null;
            }

            // TCK-739 — un envoi par jalon : une relance partie depuis le jour prévu de ce jalon
            // l'a servi. TCK-3467 — la date seule juge, jamais le nombre de relances déjà parties.
            if ($fresh->last_reminder_sent_at !== null
                && Carbon::parse($fresh->last_reminder_sent_at)->startOfDay()->gte($milestoneDay)
            ) {
                return null;
            }

            // The chunk query already eager-loaded `customer.user`; reuse
            // it instead of triggering an extra select inside the lock.
            $recipient = $invoice->customer?->user;

            $avant = $fresh->only(['last_reminder_sent_at', 'reminders_sent_count', 'status']);

            // Always record the attempt: even if the recipient opted out
            // (or has no User account), the audit log has to reflect that
            // we tried — that's the spec's "tentée" semantics.
            $fresh->forceFill([
                'last_reminder_sent_at' => $now,
                'reminders_sent_count' => (int) ($fresh->reminders_sent_count ?? 0) + 1,
                // Promote `Sent` → `Overdue` lazily here, mirroring what the
                // legacy job did, but only after the first reminder fires so
                // we don't pre-emptively flip status before any user-visible
                // signal. Subsequent reminders keep the row in `Overdue`.
                'status' => InvoiceStatus::Overdue,
            ])->save();

            if ($recipient === null) {
                $this->tracer($fresh, $daysOverdue, null);
            }

            // Refresh the chunk-fed instance so callers see the new
            // counters / status without re-querying.
            $invoice->setRawAttributes($fresh->getAttributes(), true);

            return $recipient;
        });

        if ($recipient === null) {
            return false;
        }

        try {
            Notification::send($recipient, new InvoiceOverdueReminderNotification($invoice, $daysOverdue));
        } catch (Throwable $e) {
            $this->rendre($invoice, $avant);

            throw $e;
        }
        $this->tracer($invoice, $daysOverdue, $recipient);

        return true;
    }

    private function tracer(Invoice $invoice, int $daysOverdue, ?User $recipient): void
    {
        activity('Invoice')
            ->performedOn($invoice)
            ->withProperties([
                'offset_days' => $daysOverdue,
                'recipient_email' => $recipient?->email,
                'channel' => $recipient ? 'email_inapp' : 'audit_only',
            ])
            ->event('invoice_reminder_sent')
            ->log('invoice_reminder_sent');
    }

    /**
     * Rend la réclamation sur la ligne relue sous verrou, si elle est encore la nôtre : une facture payée ou annulée
     * pendant l'envoi garde son statut.
     *
     * @param  array<string, mixed>  $avant
     */
    private function rendre(Invoice $invoice, array $avant): void
    {
        DB::transaction(function () use ($invoice, $avant): void {
            $fresh = Invoice::query()->lockForUpdate()->find($invoice->id);
            if ($fresh === null || (int) $fresh->reminders_sent_count !== (int) $invoice->reminders_sent_count) {
                return;
            }
            if ($fresh->status !== InvoiceStatus::Overdue) {
                unset($avant['status']);
            }
            $fresh->forceFill($avant)->save();
            $invoice->setRawAttributes($fresh->getAttributes(), true);
        });
    }

    /**
     * Distinct agency IDs that currently have at least one remindable
     * invoice. Includes the `null` agency bucket (invoices not attached
     * to any agency, typically platform-issued ones).
     *
     * @return list<int|null>
     */
    public function agenciesWithRemindableInvoices(?CarbonInterface $now = null): array
    {
        $now = $now ? Carbon::instance($now) : now();
        // TCK-600 (verif-600 H1) — balayage de TOUTES les agences : chaque échéance que l'une
        // d'elles retient compte, sans quoi une agence aux échéances propres n'y figurerait jamais.
        $offsets = $this->offsets();
        foreach (ScopedSetting::agencyRows(self::SETTING_KEY) as $ligne) {
            $offsets = array_merge($offsets, $this->offsets((int) $ligne->scope_id));
        }
        $offsets = array_values(array_unique($offsets));

        return $this->candidateQuery(null, $offsets, $now, withAgencyFilter: false)
            ->reorder()
            ->select('agency_id')
            ->distinct()
            ->pluck('agency_id')
            ->all();
    }

    /**
     * @param  list<int>  $offsets
     */
    protected function candidateQuery(
        ?int $agencyId,
        array $offsets,
        CarbonInterface $now,
        bool $withAgencyFilter = true,
    ): Builder {
        $today = Carbon::instance($now)->startOfDay();

        // TCK-739 — une fenêtre par jalon : due_date ∈ [today - offset - CATCH_UP_DAYS,
        // today - offset]. `whereDate` is used (instead of plain comparisons) because the
        // underlying column may serialize a `date` cast as `Y-m-d H:i:s`. (This line named
        // "SQLite/MySQL" until 2026-08-22; both were retired by ADR-0020,
        // and the reason is a property of the CAST, not of the engine.)
        $windows = array_map(
            static fn (int $offset) => [
                $today->copy()->subDays($offset + self::CATCH_UP_DAYS)->toDateString(),
                $today->copy()->subDays($offset)->toDateString(),
            ],
            $offsets,
        );

        $query = Invoice::query()
            ->with('customer.user')
            ->whereIn('status', array_map(static fn (InvoiceStatus $s) => $s->value, self::REMINDABLE_STATUSES))
            ->where(function ($q) use ($windows): void {
                foreach ($windows as [$from, $to]) {
                    $q->orWhere(fn ($w) => $w->whereDate('due_date', '>=', $from)->whereDate('due_date', '<=', $to));
                }
            });

        if ($withAgencyFilter) {
            if ($agencyId === null) {
                $query->whereNull('agency_id');
            } else {
                $query->where('agency_id', $agencyId);
            }
        }

        return $query->orderBy('id');
    }
}
