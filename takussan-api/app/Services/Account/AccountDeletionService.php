<?php

namespace App\Services\Account;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Models\AccountDeletionRequest;
use App\Models\ActionLink;
use App\Models\Activity;
use App\Models\Agency;
use App\Models\AlertSubscriber;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\DataExport;
use App\Models\Document;
use App\Models\Enums\AccountDeletionOrigin;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\DataExportStatus;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Enums\UserStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Invitation;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\MessageRelay;
use App\Models\NotificationDeliveryAttempt;
use App\Models\Payout;
use App\Models\PayoutMethod;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\PlatformProfile;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Models\WhatsappContact;
use App\Notifications\AccountDeletionExecutedNotification;
use App\Notifications\AccountDeletionRequestedNotification;
use App\Observers\Privacy\PrivacyRegistryObserver;
use App\Services\Admin\DestinatairesPartis;
use App\Services\Agency\AgencyMemberRemovalService;
use App\Services\Agency\PresenceDansLAgence;
use App\Services\Auth\AccountTokenRevoker;
use App\Services\Formatting\CurrencyFormatter;
use App\Services\Membership\MembresJoignables;
use App\Services\Model\NotificationService;
use App\Services\Notifications\Sms\PhoneNumber;
use App\Services\Payments\DoublonsNonRendus;
use App\Services\Payments\DuplicatePayments;
use App\Services\Payout\BeneficiaireDuReversement;
use App\Services\Payout\PayoutCalculator;
use App\Services\Payout\PiecesNonReversees;
use App\Services\Property\BailleurDuBien;
use App\Services\Property\TitulaireALaSaisie;
use App\Services\Visit\VisitReportService;
use App\Support\CaseInsensitive;
use App\Support\Jobs\EchecsIsoles;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

/**
 * TCK-080 — RGPD self-service account deletion.
 *
 * Lifecycle:
 *  - {@see requestDeletion()} verifies anti-escalade obligations, creates
 *    an {@see AccountDeletionRequest} with `scheduled_for = now() + grace`,
 *    revokes ALL Sanctum tokens, journals the transition and notifies
 *    the user.
 *  - {@see cancelDeletion()} purges the request before `scheduled_for`.
 *  - {@see executeDeletion()} runs at/after `scheduled_for` (called by the
 *    scheduled command) and performs irreversible anonymization while
 *    preserving accounting/legal records.
 *
 * Anonymization preserves: BookingPayment, LeasePayment, Invoice, Lease,
 * Booking, Payout, ActivityLog (10 yr retention). Customer rows attached
 * via `user_id` are dissociated (`user_id = null`) but kept.
 */
class AccountDeletionService
{
    /**
     * Allowed reason codes a user may attach to a deletion request —
     * validated as an allow-list via Rule::in().
     */
    public const REASON_CODES = [
        'service_completed',
        'quality_issue',
        'privacy',
        'other',
    ];

    /** TCK-3985 — la famille de chaque obligation au registre des droits ; `agency_admin_succession` n'y vient jamais (TCK-3725). */
    private const FAMILLES_D_OBLIGATIONS = [
        'open_leases' => ['lease'],
        'payments_due' => ['lease_payment', 'invoice', 'duplicate_refund_due'],
        'payouts_due' => ['payout', 'payout_due', 'third_party_payout_due', 'third_party_payout'],
        'open_bookings' => ['booking'],
    ];

    public function graceDays(): int
    {
        return max(1, (int) config('auth.account_deletion.grace_days', 30));
    }

    /**
     * Request deletion: validates obligations, persists the request, revokes
     * tokens.
     *
     * Caller is responsible for the step-up proof *before* invoking the
     * service — `RequestAccountDeletionRequest` handles it. Since TCK-272
     * that proof is one of TWO modes, and the caller passes which one it
     * validated so the audit trail records it:
     * `password` (historical) or `email_code` (accounts whose stored hash is
     * a machine value and who could not delete their account at all before).
     *
     * TCK-3910 (P334.05) — une demande en cours ne se réécrit pas : en redemander une rend celle qui existe, échéance, motif
     * et origine inchangés, sans nouveau courriel. Si elle vient de la plateforme, la demande de la personne s'inscrit alors
     * au registre des droits, avec la même échéance.
     *
     * TCK-600 — un OPÉRATEUR (`super_admin`) peut la demander pour le compte : même service, mêmes
     * obligations sauf la succession (TCK-3725), même délai de grâce — `$operator` devient le causeur de l'activité et le step-up
     * est le sien (`operator`). L'effacement opérateur n'a pas d'autre chemin.
     *
     * @param  string  $stepUp  mode de step-up déjà vérifié par l'appelant
     *
     * @throws ValidationException 422 with `obligations` payload listing
     *                             leases/payments still pending
     */
    public function requestDeletion(
        User $user,
        ?string $reason = null,
        ?string $reasonCode = null,
        string $stepUp = 'password',
        ?User $operator = null,
    ): AccountDeletionRequest {
        $obligations = $this->collectOpenObligations($user, parLaPlateforme: $operator !== null);
        if ($obligations !== []) {
            throw ValidationException::withMessages([
                'obligations' => [__('account.deletion.errors.has_obligations')],
            ])->status(422);
        }

        return DB::transaction(function () use ($user, $reason, $reasonCode, $stepUp, $operator) {
            // La ligne du compte sérialise deux demandes simultanées : la seconde relit celle de la première.
            User::query()->whereKey($user->id)->lockForUpdate()->pluck('id');
            $enCours = AccountDeletionRequest::query()->where('user_id', $user->id)->whereNull('executed_at')->first();
            if ($enCours !== null) {
                if ($operator === null && $enCours->decidedByPlatform()) {
                    app(PrivacyRegistryObserver::class)->personAlsoAsks($enCours);
                }

                return $enCours;
            }

            $now = now();
            $scheduledFor = $now->copy()->addDays($this->graceDays());

            $request = AccountDeletionRequest::query()->updateOrCreate(
                ['user_id' => $user->id],
                [
                    'requested_at' => $now,
                    'scheduled_for' => $scheduledFor,
                    'reason' => $reason,
                    'reason_code' => $reasonCode,
                    'executed_at' => null,
                    'reminder_sent_at' => null,
                    'origin' => $operator !== null ? AccountDeletionOrigin::Platform : AccountDeletionOrigin::User,
                    'decided_by_id' => $operator?->id,
                ],
            );

            $user->forceFill(['deletion_requested_at' => $now])->save();

            // Token revocation — user is logged out everywhere immediately.
            // They can re-authenticate to cancel, which mints a fresh token.
            // TCK-617 — les liens d'agenda tombent avec les jetons (point commun).
            app(AccountTokenRevoker::class)->revokeAll($user);

            activity('Account')
                ->performedOn($request)
                ->causedBy($operator ?? $user)
                ->withProperties([
                    'scheduled_for' => $scheduledFor->toIso8601String(),
                    'reason_code' => $reasonCode,
                    // TCK-272 — quel step-up a réellement ouvert la porte.
                    'step_up' => $stepUp,
                ])
                ->event('account.deletion.requested')
                ->log('account.deletion.requested');

            $user->notify(new AccountDeletionRequestedNotification($request));

            // TCK-2164 (P204.01) — les admins de chaque agence où le compte laisse un portefeuille
            // en reçoivent l'inventaire, pour le passer pendant le délai de grâce.
            DB::afterCommit(fn () => app(ErasedMemberPortfolio::class)->notifyAgencies($user, $scheduledFor));

            return $request->fresh();
        });
    }

    /**
     * Cancel a pending request. Returns true on cancel, false if no request
     * existed. Throws 410 (gone) when the grace window has already elapsed
     * — at that point the executor may have already started anonymization.
     *
     * TCK-3908 (P334.04) — un effacement décidé par la plateforme s'annule de même : c'est la contestation. Le journal en
     * garde l'origine, le motif et l'opérateur, qui est prévenu.
     */
    public function cancelDeletion(User $user): bool
    {
        $request = $user->deletionRequest()->first();
        if ($request === null) {
            return false;
        }

        if ($request->executed_at !== null) {
            abort_code(410, 'account_deletion.already_executed');
        }

        // TCK-3482 (ADR-0147) — échue pendant une fenêtre de maintenance, elle s'annule encore jusqu'à son terme repoussé.
        if ($request->terme()?->isPast() === true) {
            abort_code(410, 'account_deletion.grace_expired');
        }

        return DB::transaction(function () use ($user, $request): bool {
            // Relue sous verrou : deux annulations simultanées ne préviennent l'opérateur qu'une fois.
            if (! AccountDeletionRequest::query()->whereKey($request->id)->lockForUpdate()->exists()) {
                return false;
            }

            $parLaPlateforme = $request->decidedByPlatform();
            activity('Account')
                ->performedOn($request)
                ->causedBy($user)
                ->withProperties([
                    'scheduled_for' => $request->scheduled_for?->toIso8601String(),
                ] + ($parLaPlateforme ? [
                    'origin' => AccountDeletionOrigin::Platform->value,
                    'reason' => $request->reason,
                    'decided_by_id' => $request->decided_by_id,
                ] : []))
                ->event('account.deletion.cancelled')
                ->log('account.deletion.cancelled');

            $request->delete();

            $user->forceFill(['deletion_requested_at' => null])->save();

            if ($parLaPlateforme) {
                $this->prevenirDeLaContestation($user, $request);
            }

            return true;
        });
    }

    /** TCK-3908 — l'opérateur qui a décidé, tant qu'il l'est encore : l'avis nomme la personne et ouvre sa fiche de console. */
    private function prevenirDeLaContestation(User $user, AccountDeletionRequest $request): void
    {
        $operateur = $request->decidedBy;
        if ($operateur === null || ! $operateur->hasActivePlatformProfile()) {
            return;
        }

        $params = ['member' => $user->full_name, 'scheduled_for' => $request->scheduled_for?->toDateString()];
        DB::afterCommit(fn () => app(NotificationService::class)->send(
            $operateur,
            NotificationCode::AccountDeletionContested,
            $params,
            NotificationTarget::of('platform_user', (int) $user->id),
        ));
    }

    /**
     * Execute scheduled deletion: anonymizes the user and seals the request.
     * Idempotent — calling on an already-executed request is a no-op.
     *
     * TCK-885 — `$notifier: false` pour un REJEU après une restauration
     * (`account:list-erasures --execute`) : le titulaire a déjà reçu le courriel de l'effacement
     * d'origine, il n'en reçoit pas un second.
     */
    public function executeDeletion(AccountDeletionRequest $request, bool $notifier = true): void
    {
        if ($request->executed_at !== null) {
            return;
        }

        $user = $request->user;
        if ($user === null) {
            $request->forceFill(['executed_at' => now()])->save();

            return;
        }

        // TCK-885 (ADR-0044, amendement du 2026-10-18, § B) — la trace HORS de la base, que la
        // procédure « Après une restauration » relit. Écrite AVANT l'effacement, jamais après son
        // commit : si le disque refuse, l'exception sort avant que rien ne soit fait — ni courriel
        // (il part en synchrone depuis `anonymize()`), ni anonymisation, `executed_at` reste nul —
        // et le passage suivant de `account:execute-deletions` retente (journal + sortie en 1,
        // TCK-741). L'ordre inverse pourrait sceller un effacement sans trace : précisément le
        // compte qu'une restauration ramènerait sans que personne le sache. L'écart qui reste est
        // un objet sans effacement, si la transaction échoue ensuite : la demande est échue, elle
        // sera exécutée au passage suivant, et le rejeu après restauration est idempotent.
        $instant = now();
        app(ErasureLedger::class)->record($user->id, $instant);

        DB::transaction(function () use ($user, $request, $notifier, $instant) {
            $depublies = $this->anonymize($user, $notifier);

            $request->forceFill(['executed_at' => $instant])->save();

            activity('Account')
                ->performedOn($request)
                ->causedBy($user)
                // TCK-600 — les biens retirés du site faute de contact (`ErasedAccountListings`).
                ->withProperties(['unpublished_property_ids' => $depublies])
                ->event('account.deletion.executed')
                ->log('account.deletion.executed');
        });

        // Notify after the transaction commits — the user row still has a
        // routable email address right up until the soft-delete inside
        // anonymize(), but Laravel uses the in-memory instance and the
        // notification is dispatched against the (already saved) anonymized
        // record. We rely on the original `notifiable->routeNotificationFor`
        // having been resolved earlier; instead we send the notification
        // before the row mutation by using the original email captured by
        // the notification constructor (see notification class).
    }

    /**
     * TCK-2744 (d2) — bien → visite → utilisateur (`takussan-api/CLAUDE.md`, « Migrations — les
     * pièges PostgreSQL ») : les biens des visites que l'effacement détache et ceux dont le compte
     * est l'agent principal, en UNE passe par identifiant croissant ; puis ces visites ; puis le
     * compte.
     *
     * TCK-2744 (d3) — et TOUT bien que l'effacement écrit ensuite, une écriture verrouillant sa
     * ligne comme un `for update` : ceux qu'il peut dépublier faute de contact
     * ({@see ErasedAccountListings::candidates()}) et ceux qu'il délie de l'invitation de bailleur
     * qu'il révoque ({@see TitulaireALaSaisie::biensLies()}), par les requêtes mêmes qui les écrivent.
     * Appelée AVANT le brouillage : l'adresse d'origine désigne encore les invitations.
     */
    private function lockInGlobalOrder(User $user): void
    {
        $visites = $this->visitsTouchedBy($user);
        $biens = array_values(array_unique(array_merge(
            array_map('intval', $visites()->distinct()->pluck('property_id')->all()),
            app(AgencyMemberRemovalService::class)->markedPropertyIds($user, null),
            array_map('intval', ErasedAccountListings::candidates($user)->pluck('properties.id')->all()),
            array_map('intval', TitulaireALaSaisie::biensLies($this->invitationsDeBailleurOuvertes($user, $user->email)->pluck('invitable_id'))->pluck('id')->all()),
        )));
        sort($biens);
        if ($biens !== []) {
            Property::withTrashed()->whereIn('id', $biens)->orderBy('id')->lockForUpdate()->pluck('id');
        }
        $visites()->orderBy('id')->lockForUpdate()->pluck('id');
        User::withTrashed()->whereKey($user->id)->lockForUpdate()->pluck('id');
    }

    /**
     * TCK-1060 (P57.04) — les invitations en cours qui visent le compte, par son identifiant ou par
     * son adresse d'origine. Une requête neuve à chaque appel.
     *
     * @return Builder<Invitation>
     */
    private function invitationsOuvertes(User $user, ?string $originalEmail): Builder
    {
        return Invitation::query()
            ->where('status', InvitationStatus::Sent->value)
            ->where(fn ($query) => $query
                ->where('invited_user_id', $user->id)
                ->orWhere('email', CaseInsensitive::fold(trim((string) $originalEmail))));
    }

    /**
     * TCK-1000 (Q2) — celles d'un bailleur, dont {@see TitulaireALaSaisie::delier()} délie les biens.
     *
     * @return Builder<Invitation>
     */
    private function invitationsDeBailleurOuvertes(User $user, ?string $originalEmail): Builder
    {
        return $this->invitationsOuvertes($user, $originalEmail)->where('invitable_type', OwnerProfile::class);
    }

    /**
     * Les visites que l'effacement écrit : celles qu'il a demandées (`visitor_id`), et celles à venir
     * qu'il accompagne comme agent (cf. les deux `update` d'`anonymize`).
     *
     * @return \Closure(): Builder<PropertyVisit>
     */
    private function visitsTouchedBy(User $user): \Closure
    {
        return fn () => PropertyVisit::query()->where(fn ($q) => $q
            ->where('visitor_id', $user->id)
            ->orWhere(fn ($q) => $q
                ->where('agent_id', $user->id)
                ->whereIn('status', [VisitStatus::Scheduled->value, VisitStatus::Confirmed->value])));
    }

    /**
     * Anonymize a user IN PLACE. Public so admin tooling can call it
     * directly via a separate audited route (out of scope here).
     *
     * @param  bool  $notifier  TCK-885 — `false` pour un rejeu après une restauration
     * @return list<int> TCK-600 — les biens dépubliés faute de contact
     */
    public function anonymize(User $user, bool $notifier = true): array
    {
        $originalEmail = $user->email;
        // TCK-1013 (P57.01) — relevés avant le `forceFill`, qui les efface.
        $originalPhones = $this->phoneVariants([$user->phone, $user->secondary_phone]);
        // TCK-1025 (P57.05) — le contact VÉRIFIÉ du compte, lu comme `claim()` le lit : un numéro
        // ou une adresse non vérifiés peuvent être ceux d'un tiers.
        $verifiedEmail = $user->email_verified_at !== null ? $user->email : null;
        $verifiedPhones = $this->verifiedPhones($user);

        // Notify BEFORE we scramble the email so the mail still routes.
        // The notification is queueable and reads `routeNotificationForMail`
        // at dispatch time, hence the order matters.
        if ($notifier) {
            $request = $user->deletionRequest()->first();
            $user->notify(new AccountDeletionExecutedNotification($request));
        }

        // TCK-2744 (d2) — les lignes que l'effacement écrit, verrouillées AVANT toute écriture et
        // dans l'ordre global du dépôt : bien → visite → utilisateur. Il écrivait les visites (sans
        // leur bien), puis le compte, puis verrouillait les biens marqués : l'inverse de la
        // confirmation d'une visite (bien → visite → agent), d'où un interblocage possible.
        $this->lockInGlobalOrder($user);

        // TCK-3200 (P260.03) — lues avant de détacher ses fiches, qui seules désignent les dossiers dont il est le client.
        $piecesDeDossier = app(ErasedAccountDocuments::class)->inAgencyFiles($user);

        // Dissociate customers (preserve CRM history).
        Customer::query()->where('user_id', $user->id)->update(['user_id' => null]);

        // TCK-2578 (ADR-0101 § 7) — AVANT de détacher `visitor_id` (ci-dessous), qui seul désigne
        // ses visites : la note libre des comptes rendus est vidée, les codes restent à l'agence.
        VisitReportService::forgetNotesOfVisitor((int) $user->id);

        // TCK-1014 (P57.02) — de même pour les visites demandées en étant connecté : le compte
        // n'étant que soft-deleted, la FK `visitor_id` en `nullOnDelete` ne joue pas. Le contact
        // de la visite (`visitor_name`, `visitor_email`, `visitor_phone`) reste à l'agence
        // (décision du porteur, 2026-10-19).
        PropertyVisit::query()->where('visitor_id', $user->id)->update(['visitor_id' => null]);

        // TCK-2011 (P175.02) — les visites à venir que le compte accompagnait comme agent
        // retombent dans « non attribuées » (`filter[unassigned]`), pour qu'un collègue les prenne
        // en charge ; les visites passées gardent leur agent, pour l'historique (décision du
        // porteur, 2026-10-23).
        PropertyVisit::query()
            ->where('agent_id', $user->id)
            ->whereIn('status', [VisitStatus::Scheduled->value, VisitStatus::Confirmed->value])
            ->update(['agent_id' => null]);

        // Tokens already revoked at request time, but in case the user
        // signed back in to cancel and let the request lapse, revoke now.
        // TCK-2887 (ADR-0121 § 4), TCK-617 — les liens d'agenda meurent avec le compte, et leur copie
        // chiffrée avec eux (la ligne de l'utilisateur est gardée, la cascade ne joue pas) : point commun.
        app(AccountTokenRevoker::class)->revokeAll($user);

        // TCK-688 (P19.01) — anonymiser sans journaliser : `User` journalise `email`, `phone`, les
        // noms et `username` en `logOnlyDirty()`, et la ligne `updated` recopierait l'identité
        // d'origine sous `attribute_changes.old`. La trace de l'effacement est la ligne
        // `account.deletion.executed`, sans diff, écrite par `executeDeletion()`.
        $user->disableLogging();

        $user->forceFill([
            // first_name/last_name are NOT NULL on the schema — write empty
            // strings rather than nulls to preserve the constraint while
            // still scrubbing personal data.
            'first_name' => '',
            'last_name' => '',
            'phone' => null,
            'phone_verified_at' => null,
            // TCK-633 (lot C) — le second numéro et les cases WhatsApp sont des données
            // personnelles au même titre que `phone`. `terms_accepted_at` / `terms_version`
            // restent : la trace datée d'un consentement, qui n'identifie personne.
            'phone_whatsapp' => null,
            'secondary_phone' => null,
            'secondary_phone_verified_at' => null,
            'secondary_phone_whatsapp' => false,
            'secondary_phone_on_listings' => false,
            'bio' => null,
            'username' => null,
            // TCK-2519 — le slug de fiche est tiré du NOM (`sokhna-gueye`) : il s'efface avec lui.
            // Sinon le nom survit à l'effacement, et reste réservé à jamais par
            // `PublicSlugService::pris()`, qui lit aussi les comptes supprimés. Ses anciennes formes
            // (`metadata.previous_public_slugs`) partent avec `metadata`, plus bas.
            'public_slug' => null,
            'google_id' => null,
            'facebook_id' => null,
            'apple_id' => null,
            'two_factor_enabled' => false,
            'two_factor_secret' => null,
            'two_factor_recovery_codes' => null,
            // TCK-2926 (ADR-0124 § 5) — la dernière connexion (famille d'appareil, ville) et la date de la 2FA.
            'two_factor_enabled_at' => null,
            'last_login_device' => null,
            'last_login_city' => null,
            'metadata' => null,
            // TCK-1141 (P83.02) — la ville et les intentions déclarées (`city`, `search_intent`,
            // `entry_intent`). `timezone` et `preferred_language` restent : ils n'identifient personne.
            'preferences' => null,
            'status' => UserStatus::Deleted->value,
            'email' => sprintf('deleted-%d@takussan.local', $user->id),
            'email_verified_at' => null,
        ])->save();

        // Drop avatar/photo media — those are personal data.
        $user->clearMediaCollection('avatar');
        $user->clearMediaCollection('avatars');
        $user->clearMediaCollection('photos');

        // TCK-2172 (P204.05) — les extinctions du retrait, par sa méthode : délégations révoquées,
        // marques d'agent principal ôtées, dans toutes les agences. AVANT la suppression : l'avis
        // de révocation lit encore le délégué (`$delegation->user`), déjà anonymisé et `deleted`,
        // que les avis écartent.
        app(AgencyMemberRemovalService::class)->dropDelegationsAndMarks($user, null, $user);

        // Soft-delete the row. Auth queries use the default scope so the
        // user can no longer log in.
        $user->delete();

        $user->enableLogging();

        // TCK-688 (P19.01) — les lignes déjà écrites sur ce compte (création, modifications)
        // portent ses valeurs d'origine dans leur diff : il est effacé, la ligne reste.
        Activity::query()
            ->where('subject_type', $user->getMorphClass())
            ->where('subject_id', $user->getKey())
            ->whereNotNull('attribute_changes')
            ->update(['attribute_changes' => null]);

        // TCK-691 (P19.02) — chaque envoi SMS ou WhatsApp garde le numéro du destinataire dans
        // `notification_delivery_attempts.to`. Le compte n'étant que soft-deleted, la FK en
        // `cascadeOnDelete` ne joue pas : le numéro est effacé, la tentative reste.
        NotificationDeliveryAttempt::query()
            ->whereIn('app_notification_id', $user->appNotifications()->select('id'))
            ->whereNotNull('to')
            ->update(['to' => null]);

        // TCK-1013 (P57.01) — depuis TCK-799, un SMS envoyé sans notification (code de
        // vérification, step-up, signature de bail) écrit sa tentative sans `app_notification_id` :
        // le filtre ci-dessus ne la voit pas. Elle se retrouve par le numéro, ceux du compte au
        // moment de l'effacement ; un ancien numéro remplacé n'y figure plus (décision du porteur :
        // ni migration ni colonne `user_id`).
        if ($originalPhones !== []) {
            NotificationDeliveryAttempt::query()
                ->whereNull('app_notification_id')
                ->whereIn('to', $originalPhones)
                ->update(['to' => null]);
        }

        // TCK-3183 (P263.06, ADR-0132, amendement du 2026-12-23) — le pont n'attend pas ses 90 jours. `toBase()` :
        // `updated_at` date l'accord d'une invitation (TCK-3099). Un relais sans compte (fiche invitée, prospect) ne
        // se retrouve que par un numéro VÉRIFIÉ : un autre peut être celui d'un tiers.
        MessageRelay::query()
            ->whereNotNull('phone')
            ->where(fn ($query) => $query
                ->where('user_id', $user->id)
                ->orWhere(fn ($q) => $q->whereNull('user_id')->whereIn('phone', $verifiedPhones)))
            ->toBase()
            ->update(['phone' => null]);
        ActionLink::query()->where('user_id', $user->id)->whereNull('used_at')->whereNull('revoked_at')->update(['revoked_at' => now()]);
        ActionLink::query()->where('user_id', $user->id)->whereNotNull('phone')->update(['phone' => null]);

        // TCK-1015 (P57.03) — `password_reset_tokens` a l'e-mail pour clé, et la réinitialisation y
        // écrit l'adresse du compte : la ligne de l'adresse d'origine part avec elle. Les deux jeux
        // de jetons (`users`, `activations`) partagent la table.
        DB::table((string) config('auth.passwords.users.table', 'password_reset_tokens'))
            ->where('email', $originalEmail)
            ->delete();

        // P387.01 (TCK-4087) — les règles d'alerte de la console gardent des adresses en clair, sans clé étrangère.
        DestinatairesPartis::retirer((string) $originalEmail);

        // TCK-1060 (P57.04) — une invitation en cours qui vise le compte, par son identifiant ou
        // par son adresse d'origine, reste acceptable par la boîte et garde l'adresse en clair :
        // elle est révoquée et son adresse masquée comme `users.email`, sans être effacée (la
        // contrainte `invitations_email_or_phone_check` exige un destinataire) ; son numéro, s'il
        // en a un, part, l'adresse masquée suffisant à la contrainte. Décision du
        // porteur, 2026-10-20. Par requête : aucun champ journalisé de l'invitation ne porte
        // l'adresse.
        $ouvertes = $this->invitationsOuvertes($user, $originalEmail);
        // TCK-1000 (Q2) — révoquée, l'invitation d'un bailleur laisse à l'agence les biens saisis pour lui.
        TitulaireALaSaisie::delier($this->invitationsDeBailleurOuvertes($user, $originalEmail)->pluck('invitable_id'));
        $ouvertes
            ->update([
                'status' => InvitationStatus::Revoked->value,
                'revoked_at' => now(),
                'email' => sprintf('deleted-%d@takussan.local', $user->id),
                'phone' => null,
                'updated_at' => now(),
            ]);

        // TCK-1139 (P77.01) — l'archive d'export RGPD porte le profil en clair, et le compte n'étant
        // que soft-deleted, la FK `data_exports.user_id` en cascade ne joue pas : l'archive part,
        // la ligne reste et passe à `expired`, comme le fait `PurgeExpiredDataExports`. Un export
        // encore en file échoue de lui-même : `DataExportBuilder` ne trouve plus le compte.
        DataExport::query()
            ->where('user_id', $user->id)
            ->where(fn ($query) => $query
                ->where('status', DataExportStatus::Ready)
                ->orWhereNotNull('archive_path'))
            ->get()
            ->each(function (DataExport $export): void {
                if ($export->archive_path) {
                    Storage::disk('local')->delete($export->archive_path);
                }
                $export->update(['status' => DataExportStatus::Expired, 'archive_path' => null]);
            });

        // TCK-1061 (P64.02) — les profils du compte reçoivent une date de fin (`deleted_at`), d'où
        // partira la purge à « fin + 5 ans » de la politique (TCK-537). Leurs pièces restent,
        // mais le nom de fichier choisi par la personne, sur la pièce et sur ses médias, cède la
        // place au type. Les profils déjà terminés (agent retiré de l'agence) comptent aussi.
        // Décision du porteur, 2026-10-20.
        // TCK-2166 (P204.02) — l'agence dont le compte était le seul administrateur, ou
        // l'administrateur principal : inactive, ou titre transmis. Avant la fin des profils, qui
        // les rend inactifs.
        app(ErasedAgencyAdmin::class)->settle($user);

        // TCK-2168 (P204.03) — tâches et interventions qui restent au compte : libérées.
        app(ErasedMemberPortfolio::class)->release($user);

        $this->endProfiles($user);
        app(ErasedAccountDocuments::class)->settle($user, $piecesDeDossier);
        $this->erasePayoutMethods($user);

        // TCK-1025 (P57.05) — le contact WhatsApp et les alertes sans compte du contact vérifié
        // partent avec le compte (décision du porteur, 2026-10-19). Les recherches des alertes
        // suivent par la FK en cascade.
        if ($verifiedPhones !== []) {
            WhatsappContact::query()->whereIn('phone', $verifiedPhones)->delete();
        }
        // TCK-2430 — sous toutes les clés reconnues : une alerte écrite avant une rotation d'`APP_KEY` part aussi.
        $alertHashes = array_merge(...array_map(
            fn (string $phone) => AlertSubscriber::contactHashes(AlertSubscriber::CHANNEL_WHATSAPP, $phone),
            array_values($verifiedPhones),
        ));
        if ($verifiedEmail !== null && $verifiedEmail !== '') {
            $alertHashes = [...$alertHashes, ...AlertSubscriber::contactHashes(AlertSubscriber::CHANNEL_EMAIL, $verifiedEmail)];
        }
        if ($alertHashes !== []) {
            AlertSubscriber::query()->whereIn('contact_hash', $alertHashes)->delete();
        }

        unset($originalEmail);

        // TCK-600 — APRÈS le `delete()` : avant, `owner` et `collaborators.user` résolvent encore
        // le compte, qui resterait le contact de ses biens (`ErasedAccountListings`).
        return app(ErasedAccountListings::class)->handle($user);
    }

    /**
     * TCK-1147 (P81.04) — les baux en cours qui bloquent l'effacement : ceux que
     * `Lease::ONGOING_STATUSES` juge en cours (préavis compris), et ceux qui attendent
     * leur signature. Une vente conclue n'en est plus un (TCK-3782, `Lease::scopeSaufVentesConclues()`).
     *
     * @return list<string>
     */
    private static function openLeaseStatuses(): array
    {
        return Lease::OPEN_STATUSES;
    }

    /**
     * TCK-3081 — les obligations qui retiennent l'effacement, comptées pour le registre des demandes de droits :
     * la MÊME liste que le refus de la plateforme ({@see self::collectOpenObligations()}), une seule fonction.
     *
     * P345.07 (TCK-3985) — un compte par famille : baux, sommes dues par la personne, reversements qui lui sont dus ou que son
     * agence doit à un tiers, réservations.
     *
     * @return array{open_leases: int, payments_due: int, payouts_due: int, open_bookings: int}
     */
    public function obligationCounts(User $user): array
    {
        $types = array_column($this->collectOpenObligations($user, parLaPlateforme: true), 'type');

        return array_map(static fn (array $famille): int => count(array_intersect($types, $famille)), self::FAMILLES_D_OBLIGATIONS);
    }

    /**
     * Anti-escalade: list outstanding obligations preventing deletion.
     * Returned shape is consumable by the FormRequest as a 422 payload.
     *
     * @param  bool  $parLaPlateforme  TCK-3725 (P313.02 ; ADR-0048, amendement du 2026-12-25, point 1) — l'effacement
     *                                 vient de la console : la succession n'est pas opposée, un compte bloqué ne
     *                                 pouvant nommer personne. L'agence passe `inactive` à l'exécution : ce qu'elle
     *                                 doit à un tiers retient donc l'effacement (P345.06).
     * @return array<int,array{type:string,id:int,reference:?string,label:string}>
     */
    public function collectOpenObligations(User $user, bool $parLaPlateforme = false): array
    {
        return array_map(static fn (array $o): array => Arr::except($o, ['agency_id', 'role']), $this->relever($user, $parLaPlateforme));
    }

    /**
     * P345.05 (TCK-3987) — les mêmes obligations, dites à l'opérateur : l'agence, le rôle du compte et le geste attendu.
     *
     * @return list<array{type: string, id: int, reference: ?string, label: string, role: string, gesture: string, agency: array{id: int, name: string, needs_administrator: bool}|null}>
     */
    public function obligationsPourLaConsole(User $user): array
    {
        return app(IssueDesObligations::class)->de($this->relever($user, parLaPlateforme: true));
    }

    /** @return list<array{type: string, id: int, reference: ?string, label: string, agency_id: ?int, role: string}> */
    private function relever(User $user, bool $parLaPlateforme): array
    {
        $obligations = [];

        // Active leases as landlord. TCK-2275 (P232.05) — bailleur au sens de `BailleurDuBien` : le
        // bail d'un bien qu'il a saisi comme agent, actif compris, n'est pas son obligation.
        $activeLandlordLeases = BailleurDuBien::restreindre(Lease::query(), $user, 'landlord_id')
            ->whereIn('status', self::openLeaseStatuses())
            ->saufVentesConclues()
            ->get(['id', 'reference_number', 'agency_id']);
        foreach ($activeLandlordLeases as $lease) {
            $obligations[] = [
                'type' => 'lease',
                'id' => $lease->id,
                'reference' => $lease->reference_number,
                'label' => __('account.deletion.obligations.lease_active', [
                    'reference' => $lease->reference_number ?? '#'.$lease->id,
                ]),
                'agency_id' => $lease->agency_id, 'role' => 'landlord',
            ];
        }

        // Active leases as tenant (via Customer link).
        $tenantCustomerIds = Customer::query()
            ->where('user_id', $user->id)
            ->pluck('id');
        if ($tenantCustomerIds->isNotEmpty()) {
            $tenantLeases = Lease::query()
                ->whereIn('tenant_id', $tenantCustomerIds)
                ->whereIn('status', self::openLeaseStatuses())
                ->saufVentesConclues()
                ->get(['id', 'reference_number', 'agency_id', 'landlord_id'])
                ->reject(fn (Lease $bail): bool => $this->plusPersonneNeSolde($bail->agency_id, $bail->landlord_id));
            foreach ($tenantLeases as $lease) {
                $obligations[] = [
                    'type' => 'lease',
                    'id' => $lease->id,
                    'reference' => $lease->reference_number,
                    'label' => __('account.deletion.obligations.lease_active', [
                        'reference' => $lease->reference_number ?? '#'.$lease->id,
                    ]),
                    'agency_id' => $lease->agency_id, 'role' => 'tenant',
                ];
            }

            // Pending lease payments due by the user (as Customer payer).
            // TCK-595 (H-2) — une restitution de caution en attente est due AU locataire, pas par lui :
            // elle ne bloque pas la suppression de son compte.
            $pendingLeasePayments = LeasePayment::query()
                ->whereIn('payer_id', $tenantCustomerIds)
                ->whereIn('status', [PaymentStatus::Pending->value, PaymentStatus::Late->value, PaymentStatus::PartiallyPaid->value])
                ->exceptDepositRefunds()
                ->with(['lease' => fn ($bail) => $bail->withTrashed()->select(['id', 'agency_id', 'landlord_id'])])
                ->get(['id', 'reference_number', 'lease_id'])
                ->reject(fn (LeasePayment $echeance): bool => $this->plusPersonneNeSolde($echeance->lease?->agency_id, $echeance->lease?->landlord_id));
            foreach ($pendingLeasePayments as $payment) {
                $obligations[] = [
                    'type' => 'lease_payment',
                    'id' => $payment->id,
                    'reference' => $payment->reference_number,
                    'label' => __('account.deletion.obligations.payment_pending', [
                        'reference' => $payment->reference_number ?? '#'.$payment->id,
                    ]),
                    'agency_id' => $payment->lease?->agency_id, 'role' => 'tenant',
                ];
            }

            // Pending invoices billed to a customer linked to the user.
            $pendingInvoices = Invoice::query()
                ->whereIn('customer_id', $tenantCustomerIds)
                ->whereIn('status', [InvoiceStatus::Sent->value, InvoiceStatus::Overdue->value])
                ->get(['id', 'reference_number', 'agency_id', 'invoiceable_type', 'invoiceable_id'])
                ->reject(fn (Invoice $facture): bool => $this->plusPersonneNeSolde($facture->agency_id, $facture->invoiceable_type === Lease::class
                    ? Lease::withTrashed()->whereKey($facture->invoiceable_id)->value('landlord_id')
                    : null));
            foreach ($pendingInvoices as $invoice) {
                $obligations[] = [
                    'type' => 'invoice',
                    'id' => $invoice->id,
                    'reference' => $invoice->reference_number,
                    'label' => __('account.deletion.obligations.invoice_pending', [
                        'reference' => $invoice->reference_number ?? '#'.$invoice->id,
                    ]),
                    'agency_id' => $invoice->agency_id, 'role' => $invoice->invoiceable_type === Lease::class ? 'tenant' : 'customer',
                ];
            }
        }

        // P345.01 (TCK-3979 ; ADR-0048, amendement du 2026-12-26, point 1) — une réservation ouverte retient son client. Sans
        // fiche reliée à un compte, elle retient son auteur, sauf s'il est ou a été du personnel de l'agence du bien.
        $openBookings = Booking::query()
            ->where(fn ($q) => $q
                ->whereIn('customer_id', $tenantCustomerIds)
                ->orWhere(fn ($auteur) => $auteur
                    ->where('created_by_id', $user->id)
                    ->whereDoesntHave('customer', fn ($fiche) => $fiche->whereNotNull('user_id'))
                    ->whereDoesntHave('property', fn ($bien) => $bien->withTrashed()->whereIn('agency_id', $this->agencesDontIlAEteDuPersonnel($user)))))
            ->whereIn('status', [BookingStatus::Pending->value, BookingStatus::Confirmed->value])
            ->with(['property' => fn ($bien) => $bien->withTrashed()->select(['id', 'agency_id'])])
            ->get(['id', 'reference_number', 'property_id']);
        foreach ($openBookings as $booking) {
            $obligations[] = [
                'type' => 'booking',
                'id' => $booking->id,
                'reference' => $booking->reference_number,
                'label' => __('account.deletion.obligations.booking_open', [
                    'reference' => $booking->reference_number ?? '#'.$booking->id,
                ]),
                'agency_id' => $booking->property?->agency_id, 'role' => 'customer',
            ];
        }

        // TCK-2015 (P175.03) — ce que l'agence doit encore au compte : un reversement en cours, et
        // les pièces encaissées qu'aucun reversement ne retient (décision du porteur, 2026-10-23).
        // Effacé, le bailleur ne pourrait plus recevoir sa préparation.
        $upcomingPayouts = Payout::query()
            ->where('landlord_id', $user->id)
            ->whereIn('status', array_map(fn (PayoutStatus $s) => $s->value, PayoutStatus::upcoming()))
            ->get(['id', 'reference_number', 'agency_id']);
        foreach ($upcomingPayouts as $payout) {
            $obligations[] = [
                'type' => 'payout',
                'id' => $payout->id,
                'reference' => $payout->reference_number,
                'label' => __('account.deletion.obligations.payout_upcoming', [
                    'reference' => $payout->reference_number ?? '#'.$payout->id,
                ]),
                'agency_id' => $payout->agency_id, 'role' => 'landlord',
            ];
        }

        foreach ($this->agenciesOwingPayout($user) as $agency) {
            $obligations[] = [
                'type' => 'payout_due',
                'id' => $agency->id,
                'reference' => null,
                'label' => __('account.deletion.obligations.payout_due', ['agency' => $agency->name]),
                'agency_id' => $agency->id, 'role' => 'landlord',
            ];
        }

        array_push($obligations, ...$this->argentDuAuxTiers($user, $parLaPlateforme));

        // TCK-2166 (P204.02) — une agence qui garde du personnel sans autre administrateur : le
        // compte nomme d'abord un autre administrateur (décision du porteur, 2026-10-24).
        foreach ($parLaPlateforme ? [] : app(ErasedAgencyAdmin::class)->successionsDue($user) as $agency) {
            $obligations[] = [
                'type' => 'agency_admin_succession',
                'id' => $agency->id,
                'reference' => null,
                'label' => __('account.deletion.obligations.agency_admin_succession', ['agency' => $agency->name]),
                'agency_id' => $agency->id, 'role' => 'agency_admin',
            ];
        }

        return $obligations;
    }

    /**
     * P345.03 (TCK-3981 ; ADR-0048, amendement du 2026-12-26, point 3) — l'agence est fermée et vide, et le bailleur du bail ne
     * peut plus agir : personne ne peut encaisser ni clore, le locataire n'est plus retenu. Les lignes comptables restent.
     */
    private function plusPersonneNeSolde(?int $agence, ?int $bailleur): bool
    {
        return PresenceDansLAgence::fermeeSansPersonnel($agence)
            && ($bailleur === null || ! MembresJoignables::profils(AgencyRoleBaseType::Owner, (int) $agence)->where('user_id', $bailleur)->exists());
    }

    /** @return list<int> les agences où le compte est, ou a été, agent ou administrateur : un retrait clôt le profil. */
    private function agencesDontIlAEteDuPersonnel(User $user): array
    {
        return collect([AgentProfile::class, AgencyAdminProfile::class])
            ->flatMap(fn (string $classe) => $classe::withTrashed()->where('user_id', $user->id)->pluck('agency_id'))
            ->filter()->unique()->values()->all();
    }

    /**
     * TCK-3728 (P318.02 ; ADR-0048, amendement du 2026-12-25, point 3) — ce que l'agence qui fermerait avec le compte doit à
     * un tiers, nommé : une pièce que rien ne porte encore, ou un reversement préparé et pas encore versé. Fermée, plus
     * personne n'y préparerait ni n'y enverrait rien. Jugé à la demande : l'exécution ne le rejuge pas.
     *
     * Une agence `individual` ne reverse qu'à son hôte ({@see BeneficiaireDuReversement::verifierPour()}) : une pièce au nom
     * d'un tiers n'y retient rien, l'hôte n'ayant aucun geste pour la solder.
     *
     * @return list<array{type: string, id: int, reference: ?string, label: string, agency_id: ?int, role: string}>
     */
    private function argentDuAuxTiers(User $user, bool $parLaPlateforme): array
    {
        $obligations = [];
        foreach (app(ErasedAgencyAdmin::class)->closing($user, $parLaPlateforme) as $agency) {
            $creanciers = $agency->kind?->isIndividual() ? collect() : app(PiecesNonReversees::class)->creanciers((int) $agency->id, (int) $user->id);
            foreach ($creanciers as $tiers) {
                $obligations[] = [
                    'type' => 'third_party_payout_due',
                    'id' => $tiers->id,
                    'reference' => null,
                    'label' => __('account.deletion.obligations.third_party_payout_due', [
                        'agency' => $agency->name,
                        'name' => $tiers->nameWithoutContact(),
                    ]),
                    'agency_id' => $agency->id, 'role' => 'agency_admin',
                ];
            }

            $reversements = Payout::query()
                ->where('agency_id', $agency->id)
                ->where('landlord_id', '!=', $user->id)
                ->whereIn('status', array_map(fn (PayoutStatus $s) => $s->value, PayoutStatus::upcoming()))
                ->with(['landlord', 'lease.tenant'])
                ->orderBy('id')
                ->get();
            foreach ($reversements as $payout) {
                $nom = $payout->payee_role === PayeeRole::Tenant
                    ? trim((string) $payout->lease?->tenant?->full_name)
                    : (string) $payout->landlord?->nameWithoutContact();
                $obligations[] = [
                    'type' => 'third_party_payout',
                    'id' => $payout->id,
                    'reference' => $payout->reference_number,
                    'label' => __('account.deletion.obligations.third_party_payout', [
                        'reference' => $payout->reference_number ?? '#'.$payout->id,
                        'name' => $nom !== '' ? $nom : '—',
                    ]),
                    'agency_id' => $agency->id, 'role' => 'agency_admin',
                ];
            }

            // ADR-0048, amendement du 2026-12-26 (« une somme payée deux fois »), point 1 — agence `individual` comprise : son hôte
            // a le geste pour le rendre. Ce que la plateforme a encaissé ne retient pas.
            foreach (DoublonsNonRendus::encaissesParLAgence((int) $agency->id) as $piece) {
                $payeur = DoublonsNonRendus::payeur($piece);
                if ($payeur?->user_id !== null && (int) $payeur->user_id === (int) $user->id) {
                    continue;
                }
                $nom = trim((string) $payeur?->full_name);
                $obligations[] = [
                    'type' => 'duplicate_refund_due',
                    'id' => (int) $piece->getKey(),
                    'reference' => $piece->reference_number,
                    'label' => __('account.deletion.obligations.duplicate_refund_due', [
                        'amount' => app(CurrencyFormatter::class)->format((float) DuplicatePayments::totalARendre($piece->metadata, false), $piece->currency ?? Currency::XOF, app()->getLocale()),
                        'name' => $nom !== '' ? $nom : '—',
                        'agency' => $agency->name,
                    ]),
                    'agency_id' => $agency->id, 'role' => 'agency_admin',
                ];
            }
        }

        return $obligations;
    }

    /**
     * TCK-2015 (P175.03) — les agences qui détiennent pour le bailleur une pièce reversable : celles
     * que {@see PayoutCalculator} rendrait à la préparation d'un reversement, sans période.
     *
     * TCK-997 (P232.05, P232.07) — et où le compte est bénéficiaire d'un reversement
     * ({@see BeneficiaireDuReversement}) : l'agent suspendu ou retiré qui a saisi un bien loué n'est
     * plus un créancier de l'agence, le bailleur de tout statut le reste.
     *
     * TCK-3726 (P318.01 ; ADR-0048, amendement du 2026-12-25, point 3) — hors l'agence dont le compte est l'administrateur
     * et le seul personnel actif : il se devrait un reversement que personne n'a le droit de préparer (ADR-0039 § 4).
     *
     * @return Collection<int, Agency>
     */
    private function agenciesOwingPayout(User $user): Collection
    {
        $pieces = app(PiecesNonReversees::class);
        $administrees = AgencyAdminProfile::query()->where('user_id', $user->id)->active()->pluck('agency_id')
            ->map(fn ($id): int => (int) $id)->all();
        $agencyIds = Lease::query()->where('landlord_id', $user->id)->whereNotNull('agency_id')->distinct()->pluck('agency_id')
            ->merge(Booking::query()
                ->join('properties', 'properties.id', '=', 'bookings.property_id')
                ->where('properties.user_id', $user->id)
                ->whereNotNull('bookings.agency_id')
                ->distinct()
                ->pluck('bookings.agency_id'))
            ->unique()
            ->reject(fn ($agencyId) => in_array((int) $agencyId, $administrees, true)
                && ! PresenceDansLAgence::reste((int) $agencyId, (int) $user->id))
            // TCK-2753 — la règle est partagée avec le départ d'un bailleur ({@see PiecesNonReversees}).
            ->filter(fn ($agencyId) => $pieces->existe($user, (int) $agencyId))
            ->values();

        return Agency::query()->whereIn('id', $agencyIds)->orderBy('id')->get(['id', 'name']);
    }

    /**
     * Convenience: count requests due for the J-N reminder, used by the
     * scheduled command. `before` lets the scheduler look ahead.
     *
     * @return Collection<int,AccountDeletionRequest>
     */
    public function dueForReminder(?Carbon $now = null): Collection
    {
        $now ??= now();
        $reminderDays = (int) config('auth.account_deletion.reminder_days_before', 7);
        $threshold = $now->copy()->addDays($reminderDays);

        return AccountDeletionRequest::query()
            ->whereNull('executed_at')
            ->whereNull('reminder_sent_at')
            ->where('scheduled_for', '<=', $threshold)
            ->where('scheduled_for', '>', $now)
            ->get();
    }

    /**
     * TCK-3482 (P294.02, ADR-0147) — écrit le terme repoussé des demandes échues pendant une fenêtre de maintenance
     * finie. Conditionnel à l'ancien terme : une demande annulée ou déjà repoussée ne prend aucune ligne.
     *
     * Une demande en échec n'arrête pas les suivantes ; elle ne s'efface pas avant son terme pour autant, que
     * {@see dueForExecution()} relit par `terme()`.
     *
     * @return int le nombre de demandes en échec
     */
    public function rendreLeTempsDeMaintenance(): int
    {
        $echecs = new EchecsIsoles;
        AccountDeletionRequest::query()
            ->whereNull('executed_at')
            ->where('scheduled_for', '<=', now())
            ->get()
            ->each(function (AccountDeletionRequest $request) use ($echecs): void {
                $echecs->isoler(['account_deletion_request_id' => $request->id], function () use ($request): void {
                    $terme = $request->terme();
                    if ($terme != $request->scheduled_for) {
                        AccountDeletionRequest::query()
                            ->whereKey($request->getKey())
                            ->whereNull('executed_at')
                            ->where('scheduled_for', $request->scheduled_for)
                            ->update(['scheduled_for' => $terme, 'updated_at' => now()]);
                    }
                });
            });

        return $echecs->nombre();
    }

    /**
     * Convenience: requests ready to execute.
     *
     * @return Collection<int,AccountDeletionRequest>
     */
    public function dueForExecution(?Carbon $now = null): Collection
    {
        $now ??= now();

        // TCK-741 — la plus ancienne échéance d'abord : l'ordre ne dépend plus du moteur.
        return AccountDeletionRequest::query()
            ->whereNull('executed_at')
            ->where('scheduled_for', '<=', $now)
            ->orderBy('scheduled_for')
            ->orderBy('id')
            ->get()
            ->filter(fn (AccountDeletionRequest $request): bool => $request->terme() <= $now)
            ->values();
    }

    /**
     * TCK-537 (AC2) — les moyens de versement du compte : l'IBAN ou le numéro (`account_identifier`,
     * NOT NULL, chiffré : vidé par le cast), le titulaire et le relevé bancaire déposé partent ; la
     * forme masquée (`masked_identifier`, « •••• 4567 ») reste, que les reversements passés affichent.
     * Puis la ligne est terminée (`deleted_at`). Le modèle n'est pas journalisé.
     */
    private function erasePayoutMethods(User $user): void
    {
        PayoutMethod::withTrashed()->where('user_id', $user->id)->orderBy('id')->get()
            ->each(function (PayoutMethod $method): void {
                $method->clearMediaCollection(PayoutMethod::BANK_STATEMENT_COLLECTION);
                $method->forceFill(['account_identifier' => '', 'account_holder_name' => null])->save();
                if (! $method->trashed()) {
                    $method->delete();
                }
            });
    }

    /**
     * TCK-537 (AC2) — les colonnes qui IDENTIFIENT la personne sur chacun de ses profils, effacées à
     * la suppression du compte : la politique (§ 6) et les CGU (art. 17.1) promettent « les données
     * d'identification du compte ET DES PROFILS effacées ou anonymisées ». Le reste du profil (agence,
     * statut, dates, taux) demeure : les paiements, factures et reversements s'y rattachent 10 ans
     * (OHADA), détachés de l'identité. `metadata` porte, selon le profil, le nom et le numéro d'un
     * prestataire ou les pièces déclarées d'un agent : elle part entière.
     *
     * @var array<class-string, list<string>>
     */
    public const IDENTIFYING_PROFILE_COLUMNS = [
        OwnerProfile::class => ['rib', 'tax_id', 'id_document_type', 'id_document_number', 'monthly_income', 'employer', 'metadata'],
        AgentProfile::class => ['license_number', 'metadata'],
        AgencyAdminProfile::class => ['metadata'],
        ServiceProviderProfile::class => ['insurance_policy_id', 'certifications', 'metadata'],
        PlatformProfile::class => ['notes'],
    ];

    /**
     * TCK-1061 (P64.02) — termine les profils du compte et retire le nom d'origine de leurs pièces.
     *
     * TCK-537 (AC2) — et efface leurs colonnes identifiantes ({@see self::IDENTIFYING_PROFILE_COLUMNS}),
     * profils déjà terminés compris, par une requête de masse : ni événement ni journal d'activité,
     * qui recopieraient l'ancienne valeur ailleurs.
     */
    private function endProfiles(User $user): void
    {
        foreach (Document::PROFILE_TYPES as $profileClass) {
            $ids = $profileClass::withTrashed()->where('user_id', $user->id)->pluck('id');
            if ($ids->isEmpty()) {
                continue;
            }

            app(ErasedAccountDocuments::class)->keepWithoutName($user, Document::withTrashed()
                ->where('documentable_type', $profileClass)
                ->whereIn('documentable_id', $ids));

            $profileClass::withTrashed()->whereIn('id', $ids)->update(
                array_fill_keys(self::IDENTIFYING_PROFILE_COLUMNS[$profileClass] ?? [], null),
            );

            $profileClass::query()->whereIn('id', $ids)->get()->each->delete();
        }
    }

    /**
     * TCK-1025 — les numéros VÉRIFIÉS du compte, en E.164 (forme de `whatsapp_contacts.phone` et de
     * l'empreinte des alertes). Un numéro qui n'a pas cette forme n'a pu être écrit ni par l'une
     * ni par l'autre.
     *
     * @return list<string>
     */
    private function verifiedPhones(User $user): array
    {
        $phones = [];
        foreach ([[$user->phone, $user->phone_verified_at], [$user->secondary_phone, $user->secondary_phone_verified_at]] as [$phone, $verifiedAt]) {
            $clean = preg_replace('/\s+/', '', (string) $phone) ?? '';
            if ($verifiedAt !== null && PhoneNumber::isValid($clean)) {
                $phones[] = $clean;
            }
        }

        return array_values(array_unique($phones));
    }

    /**
     * TCK-1013 — les numéros du compte, tels qu'enregistrés et sans espaces : le routeur SMS
     * écrit `to` normalisé par `PhoneNumber::normalize()`, qui ne retire que les espaces.
     *
     * @param  list<?string>  $phones
     * @return list<string>
     */
    private function phoneVariants(array $phones): array
    {
        $variants = [];
        foreach ($phones as $phone) {
            if ($phone === null || trim($phone) === '') {
                continue;
            }
            $variants[] = $phone;
            $variants[] = preg_replace('/\s+/', '', $phone) ?? $phone;
        }

        return array_values(array_unique($variants));
    }
}
