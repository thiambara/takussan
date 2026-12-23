<?php

namespace App\Jobs\Notifications;

use App\Http\Controllers\NotificationUnsubscribeController;
use App\Mail\NotificationDigestMail;
use App\Models\Enums\EmailFrequency;
use App\Models\User;
use App\Services\Notifications\DigestBuilderService;
use App\Services\Property\PrimaryPropertyContact;
use Carbon\Carbon;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Mail;

/**
 * TCK-103 — Per-user digest job dispatched by SendNotificationDigestJob.
 *
 * Collects eligible notifications in the appropriate window, sends the
 * digest email if non-empty, and marks each notification as digested.
 */
class BuildUserDigestJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(public readonly User $user) {}

    public function handle(DigestBuilderService $builder): void
    {
        // TCK-1752 (P166.02) — un compte effacé entre la mise en file et le worker est relu sans
        // portée, son adresse anonymisée : rien ne lui part. TCK-3169 (P263.03) — ni vers un compte
        // bloqué : `Mail::to()` échappe à l'écouteur `RienPourUnCompteNonJoignable`.
        if ($this->user->trashed() || ! PrimaryPropertyContact::joignable($this->user)) {
            return;
        }

        $frequency = $this->user->email_frequency;

        // Guard: only process digest-eligible users. Re-checked here because
        // preferences may have changed between dispatch and worker execution.
        if (! in_array($frequency, [EmailFrequency::Daily, EmailFrequency::Weekly], true)) {
            return;
        }

        if (! $this->user->notifications_email_enabled || ! $this->user->email) {
            return;
        }

        $windowStart = $this->windowStart($frequency);
        // TCK-589 — un compte créé par téléphone n'a pas d'e-mail : pas de résumé
        // par courriel (ses notifications restent dans l'application).
        if (! $this->user->email) {
            return;
        }

        $grouped = $builder->buildForUser($this->user, $windowStart);
        $all = $builder->flatten($grouped);

        if ($all->isEmpty()) {
            return;
        }

        $truncated = $all->count() >= DigestBuilderService::MAX_NOTIFICATIONS;
        $liens = NotificationUnsubscribeController::liens($this->user);

        try {
            Mail::to($this->user->email)->send(new NotificationDigestMail(
                user: $this->user,
                grouped: $grouped,
                unsubscribeUrl: $liens['page'],
                oneClickUrl: $liens['one_click'],
                truncated: $truncated,
            ));
        } finally {
            // Always mark as digested even on partial failures to prevent
            // re-sending the same batch on the next run.
            $builder->markDigested($all);
        }
    }

    private function windowStart(EmailFrequency $frequency): Carbon
    {
        return match ($frequency) {
            EmailFrequency::Daily => now()->subDay(),
            EmailFrequency::Weekly => now()->subWeek(),
            default => now()->subDay(),
        };
    }
}
