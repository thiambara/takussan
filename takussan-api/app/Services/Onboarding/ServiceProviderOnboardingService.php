<?php

namespace App\Services\Onboarding;

use App\Models\Enums\CollaborationStatus;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\ServiceProviderProfileStatus;
use App\Models\Invitation;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\User;
use App\Services\Auth\PhoneVerificationService;
use App\Services\Maintenance\ProviderEligibility;
use App\Services\Model\MaintenanceRequestService;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * TCK-261 — orchestrates the post-acceptance Service Provider onboarding.
 *
 *  1. Validate phone OTP (mirror HostIndividualOnboardingService — verified
 *     **before** the transaction so a wrong code never touches the DB).
 *  2. Activate (or assert active) the SP profile + flip every previously
 *     paused collaboration to active.
 *  3. Caller sets the `active_profile_id` cookie pointing at the SP.
 *  4. Activity log : `sp_phone_verified`, `sp_onboarding_completed`.
 *
 * Trades, zones, rates, KYC and availability are persisted by the
 * dedicated `Me\ServiceProviderProfileController` endpoints during the
 * wizard — by the time `complete()` is called they're already on disk.
 */
class ServiceProviderOnboardingService
{
    /** Les états où le lien profond assigne encore : rien n'a commencé. */
    private const DEEP_LINK_ASSIGNABLE = [MaintenanceStatus::Open, MaintenanceStatus::Acknowledged];

    public function __construct(private readonly PhoneVerificationService $phoneVerification) {}

    /**
     * @return array{
     *     sp_profile: ServiceProviderProfile,
     *     activated_collaborations: int,
     *     redirect_to_maintenance_request_id: ?int,
     * }
     *
     * @throws ValidationException When the OTP is rejected.
     */
    public function complete(ServiceProviderProfile $sp, User $user, array $payload): array
    {
        // TCK-592 — une suspension posée par la plateforme ne se lève pas par le prestataire : la fin
        // d'onboarding est REJOUABLE (aucune garde « déjà fait », OTP sauté si le téléphone est
        // vérifié), et chaque appel repassait le profil à `active`. Refus AVANT toute écriture.
        abort_code_if(
            $sp->status === ServiceProviderProfileStatus::Suspended,
            403,
            'onboarding.service_provider_suspended',
        );

        // P305.01 (TCK-3585) — la fin d'assistant est rejouable : elle ne relève pas un profil que l'agence a fermé.
        // Même refus que l'acceptation (TCK-2192), AVANT toute écriture, vérification du code comprise.
        abort_code_unless(
            in_array($sp->status, [ServiceProviderProfileStatus::Draft, ServiceProviderProfileStatus::Active], true),
            409,
            'invitation.profile_unavailable',
        );

        // P305.08 (TCK-3591) — l'intervention que l'ÉCRAN a montrée, et elle seule : refusée si aucune invitation acceptée
        // de ce profil ne la porte, avant toute écriture. Sans identifiant, rien ne s'assigne ni ne se consomme.
        $maintenanceRequestId = isset($payload['maintenance_request_id']) ? (int) $payload['maintenance_request_id'] : null;
        if ($maintenanceRequestId !== null && $this->invitationsQuiPortent($sp, $maintenanceRequestId)->isEmpty()) {
            throw ValidationException::withMessages([
                'maintenance_request_id' => [__('validation.exists', ['attribute' => 'maintenance_request_id'])],
            ]);
        }

        // OTP gate. Bypass when the user is already phone-verified — the
        // wizard pre-verifies in step 1 and may re-submit on retries.
        $code = (string) data_get($payload, 'phone_otp.code');
        if ($user->phone_verified_at === null) {
            if (! $this->verifyOtp($user, $code)) {
                throw ValidationException::withMessages([
                    'phone_otp.code' => [__('service_providers.onboarding.errors.invalid_otp')],
                ])->status(422);
            }
        }

        return DB::transaction(function () use ($sp, $user, $maintenanceRequestId): array {
            // Defensive ownership check inside the transaction — the
            // caller (controller) already gates, but routing changes
            // could leak past the gate later.
            if ((int) $sp->user_id !== (int) $user->id) {
                abort(403);
            }

            if ($sp->status !== ServiceProviderProfileStatus::Active) {
                $sp->forceFill(['status' => ServiceProviderProfileStatus::Active->value])->save();
            }

            // TCK-592 — seules les collaborations d'une INVITATION EN ATTENTE s'activent ici :
            // `paused` sans `metadata.paused_by`. Une pause posée par l'agence porte `paused_by`
            // et ne se lève que par l'agence (`ServiceProviderCollaborationService`).
            $activated = ServiceProviderAgencyCollaboration::query()
                ->where('service_provider_profile_id', $sp->id)
                ->where('status', CollaborationStatus::Paused->value)
                ->whereNull('metadata->paused_by')
                ->update(['status' => CollaborationStatus::Active->value]);

            $this->markPhoneVerified($user);

            $this->assignDeepLinkedRequest($sp, $maintenanceRequestId, $user);

            activity('Onboarding')
                ->performedOn($sp)
                ->causedBy($user)
                ->withProperties([
                    'service_provider_profile_id' => $sp->id,
                    'activated_collaborations' => (int) $activated,
                    'from_maintenance_request_id' => $maintenanceRequestId,
                ])
                ->event('sp_onboarding_completed')
                ->log('sp_onboarding_completed');

            return [
                'sp_profile' => $sp->refresh(),
                'activated_collaborations' => (int) $activated,
                'redirect_to_maintenance_request_id' => $maintenanceRequestId,
            ];
        });
    }

    /**
     * Wrap PhoneVerificationService so tests can stub via the container.
     * TCK-589 — aucun code fixe, dans aucun environnement : le code fixe
     * d'autrefois valait hors `production`, donc pour toute préproduction.
     * Les tests lisent le vrai code par `Tests\Support\FakeSmsRouter`.
     */
    protected function verifyOtp(User $user, string $code): bool
    {
        if ($code === '' || $user->phone === null) {
            return false;
        }

        return $this->phoneVerification->verifyOtp($user, $code);
    }

    protected function markPhoneVerified(User $user): void
    {
        if ($user->phone_verified_at !== null) {
            // Still log the explicit verification event the first time
            // we record it inside the wizard.
            return;
        }

        // TCK-589 — le seul écrivain de `phone_verified_at` : 409 `phone_taken`
        // si un autre compte a déjà vérifié ce numéro (la transaction se défait).
        $this->phoneVerification->markVerified($user, (string) $user->phone);

        activity('Onboarding')
            ->causedBy($user)
            ->performedOn($user)
            ->withProperties(['user_id' => $user->id])
            ->event('sp_phone_verified')
            ->log('sp_phone_verified');
    }

    /**
     * TCK-592 (P18) — la demande du lien profond est ASSIGNÉE au nouveau prestataire (acceptation à
     * venir) : sans cela, le renvoi en fin d'onboarding menait à un 403.
     *
     * La fin d'onboarding est REJOUABLE (verif-592, B1) : rejouée après une réassignation, elle
     * reprenait l'intervention au prestataire en plein travaux. N'assigne donc que si les trois
     * conditions tiennent, sous verrou de la ligne :
     *
     *  - le lien n'a pas encore servi : il est CONSOMMÉ à la première fin d'onboarding
     *    (`metadata.deep_link_consumed_at`), que l'assignation ait lieu ou non. Posée seulement
     *    en cas de succès, la marque laissait un rejeu ultérieur prendre la demande dès qu'elle
     *    était libérée — par-dessus le donneur d'ordre (verif-592 passe 2, N2) ;
     *  - la demande est libre (`assigned_to` nul) et non commencée (`open`, `acknowledged`) ;
     *  - le prestataire y est assignable (collaboration active avec l'agence du bien) —
     *    l'invitation l'a vérifié à l'émission, l'état a pu changer depuis.
     */
    protected function assignDeepLinkedRequest(ServiceProviderProfile $sp, ?int $maintenanceRequestId, User $user): void
    {
        if ($maintenanceRequestId === null) {
            return;
        }

        // Sous verrou des invitations : deux fins d'onboarding simultanées ne consomment qu'une fois. P305.08 — plusieurs
        // invitations acceptées peuvent porter la même intervention : consommées ensemble, un rejeu ne trouve rien.
        $invitations = $this->invitationsQuiPortent($sp, $maintenanceRequestId, sousVerrou: true)
            ->filter(fn (Invitation $invitation): bool => $this->lienNonConsomme($invitation));
        if ($invitations->isEmpty()) {
            return;
        }
        $this->marquer($invitations, 'deep_link_consumed_at');

        $mr = MaintenanceRequest::query()->with('property')->lockForUpdate()->find($maintenanceRequestId);
        if ($mr === null
            || $mr->assigned_to !== null
            || ! in_array($mr->status, self::DEEP_LINK_ASSIGNABLE, true)
            || ! app(ProviderEligibility::class)->isAssignable($user, $mr->property)) {
            return;
        }

        app(MaintenanceRequestService::class)->assign($mr, $user, null);

        $this->marquer($invitations, 'deep_link_assigned_at');
    }

    /** @param  Collection<int, Invitation>  $invitations */
    private function marquer(Collection $invitations, string $cle): void
    {
        foreach ($invitations as $invitation) {
            $invitation->forceFill([
                'metadata' => array_merge($invitation->metadata ?? [], [$cle => now()->toIso8601String()]),
            ])->save();
        }
    }

    /**
     * TCK-2613 — la demande d'intervention que l'écran 2 de l'assistant montre AVANT la fin d'onboarding : celle
     * que la fin d'onboarding assignera ({@see assignDeepLinkedRequest()}), et elle seule. `null` dès qu'une des
     * conditions manque, sans dire laquelle :
     *
     *  - le titulaire du profil, et lui seul (le super-admin passe la porte par `Gate::before` : pas ici) ;
     *  - un profil `draft` ou `active`, jamais suspendu ni inactif. ⚠ Pas « `draft` seul » : l'acceptation de
     *    l'invitation passe déjà le profil à `active` (`InvitationService`, P208.02), avant tout écran de
     *    l'assistant — mesuré par le parcours réel, `InterventionDOrigineTest`. Ce qui dit « onboarding pas
     *    encore fini », c'est le lien NON CONSOMMÉ : la première fin d'onboarding le consomme ;
     *  - la demande d'origine d'une invitation ACCEPTÉE, lien non consommé — P305.08 : la plus récente de celles dont
     *    l'intervention est encore à prendre, une seule à la fois ; la suivante se montre une fois celle-ci consommée ;
     *  - une demande d'un bien de l'agence de l'invitation (l'émission le vérifie ; une métadonnée réécrite depuis,
     *    non) ;
     *  - libre et non commencée, et le prestataire assignable dans l'agence : celle que la fin d'onboarding pourrait
     *    encore lui assigner.
     *
     * L'échéance annoncée se lit sur l'invitation rendue avec elle ({@see echeanceDeReponse()}).
     *
     * @return array{demande: MaintenanceRequest, invitation: Invitation}|null
     */
    public function demandeDOrigine(ServiceProviderProfile $sp, User $user): ?array
    {
        if ((int) $sp->user_id !== (int) $user->id
            || ! in_array($sp->status, [ServiceProviderProfileStatus::Draft, ServiceProviderProfileStatus::Active], true)) {
            return null;
        }

        foreach ($this->invitationsAcceptees($sp) as $invitation) {
            $id = $this->interventionJointe($invitation);
            if ($id === null || ! $this->lienNonConsomme($invitation)) {
                continue;
            }

            $mr = MaintenanceRequest::query()->with(['property.address'])->find($id);
            if ($mr?->property !== null
                && (int) $mr->property->agency_id === (int) $invitation->agency_id
                && $mr->assigned_to === null
                && in_array($mr->status, self::DEEP_LINK_ASSIGNABLE, true)
                && $this->seraAssignable($sp, $user, (int) $invitation->agency_id)) {
                return ['demande' => $mr, 'invitation' => $invitation];
            }
        }

        return null;
    }

    /**
     * Le prestataire pourra tenir une intervention de cette agence une fois l'assistant fini : une collaboration active,
     * ou en attente (`paused` sans `paused_by`) que {@see complete()} ouvre — jamais une pause posée par l'agence.
     */
    private function seraAssignable(ServiceProviderProfile $sp, User $user, int $agencyId): bool
    {
        return app(ProviderEligibility::class)->isStaffAt($user, $agencyId)
            || $sp->agencyCollaborations()
                ->where('agency_id', $agencyId)
                ->where(fn ($q) => $q
                    ->where('status', CollaborationStatus::Active->value)
                    ->orWhere(fn ($enAttente) => $enAttente
                        ->where('status', CollaborationStatus::Paused->value)
                        ->whereNull('metadata->paused_by')))
                ->exists();
    }

    /**
     * TCK-2943 (ADR-0122 § 6) — l'échéance de réponse annoncée au prestataire sur la demande d'origine : l'instant de
     * l'invitation (quand l'agence a demandé à CE prestataire) plus le réglage `maintenance_provider_response_hours`
     * de l'agence. `null` quand l'agence n'annonce aucun délai (0). Indicative : rien ne
     * se passe à l'échéance ; une échéance passée est rendue telle quelle.
     */
    public function echeanceDeReponse(Invitation $invitation): ?CarbonInterface
    {
        $agence = $invitation->agency;
        if ($agence === null || $invitation->created_at === null) {
            return null;
        }

        $heures = (int) $agence->setting('maintenance_provider_response_hours');

        return $heures > 0 ? $invitation->created_at->copy()->addHours($heures) : null;
    }

    /**
     * Les invitations ACCEPTÉES de ce profil, la plus récente d'abord. Une invitation envoyée, expirée ou révoquée ne
     * porte aucun lien profond à honorer.
     *
     * @return Collection<int, Invitation>
     */
    private function invitationsAcceptees(ServiceProviderProfile $sp, bool $sousVerrou = false): Collection
    {
        return $sp->invitations()
            ->where('status', InvitationStatus::Accepted->value)
            ->orderByDesc('id')
            ->when($sousVerrou, fn ($q) => $q->lockForUpdate())
            ->get();
    }

    /** @return Collection<int, Invitation> */
    private function invitationsQuiPortent(ServiceProviderProfile $sp, int $maintenanceRequestId, bool $sousVerrou = false): Collection
    {
        return $this->invitationsAcceptees($sp, $sousVerrou)
            ->filter(fn (Invitation $invitation): bool => $this->interventionJointe($invitation) === $maintenanceRequestId)
            ->values();
    }

    private function lienNonConsomme(Invitation $invitation): bool
    {
        return data_get($invitation->metadata, 'deep_link_consumed_at') === null;
    }

    /** L'intervention jointe à l'invitation (`metadata.from_maintenance_request_id`, TCK-260). */
    private function interventionJointe(Invitation $invitation): ?int
    {
        $id = (int) data_get($invitation->metadata, 'from_maintenance_request_id');

        return $id > 0 ? $id : null;
    }
}
