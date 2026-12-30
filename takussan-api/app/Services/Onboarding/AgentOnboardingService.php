<?php

namespace App\Services\Onboarding;

use App\Models\Enums\AgentProfileStatus;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Services\Auth\PhoneVerificationService;
use App\Services\Billing\QuotaResolver;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * TCK-259 — orchestrates the post-acceptance Agent onboarding wizard.
 *
 *  1. Validate phone OTP — verified **before** the transaction so a wrong code never touches the DB,
 *     consumed only once it succeeds ({@see PhoneVerificationService::withAccountCode()}).
 *  2. Activate (or assert active) the AgentProfile.
 *  3. Caller sets the `active_profile_id` cookie pointing at the Agent.
 *  4. Activity log : `agent_phone_verified`, `agent_onboarding_completed`.
 *
 * KYC documents + specialization / zones are persisted upstream by the
 * dedicated `Me\AgentProfileController` endpoints during the wizard ;
 * by the time `complete()` is called they're already on disk. KYC
 * submission is **non-blocking** for activation per spec.
 */
class AgentOnboardingService
{
    public function __construct(private readonly PhoneVerificationService $phoneVerification) {}

    /**
     * @return array{
     *     agent_profile: AgentProfile,
     *     first_lead: array<string, mixed>|null,
     * }
     *
     * @throws ValidationException When the OTP is rejected.
     */
    public function complete(AgentProfile $agent, User $user, array $payload): array
    {
        // P305.01 (TCK-3585) — la fin d'assistant est rejouable : elle ne relève pas un profil que l'agence a fermé.
        // Même refus que l'acceptation (TCK-2192), AVANT toute écriture, vérification du code comprise.
        abort_code_unless(
            in_array($agent->status, [AgentProfileStatus::Draft, AgentProfileStatus::Active], true),
            409,
            'invitation.profile_unavailable',
        );

        // Le code du téléphone, sauf numéro déjà vérifié : l'assistant le vérifie d'ordinaire à son premier pas, et se
        // rejoue. TCK-3642 (P308.07) — consommé une fois la transaction réussie : une panne laisse le même code servir.
        $code = (string) data_get($payload, 'phone_otp.code');

        return $this->phoneVerification->withAccountCode($user, $code, __('team.onboarding.errors.invalid_otp'), fn (): array => DB::transaction(function () use ($agent, $user): array {
            // Defensive ownership check inside the transaction — the
            // caller (controller) already gates, but routing changes
            // could leak past the gate later.
            if ((int) $agent->user_id !== (int) $user->id) {
                abort(403);
            }

            if ($agent->status !== AgentProfileStatus::Active) {
                if ($agent->agency_id !== null) {
                    app(QuotaResolver::class)->assertCanAddAgent((int) $agent->agency_id, parLInvite: true);
                }
                $agent->forceFill(['status' => AgentProfileStatus::Active->value])->save();
            }

            $this->markPhoneVerified($user);

            $firstLead = $this->resolveFirstLead($agent);

            activity('Onboarding')
                ->performedOn($agent)
                ->causedBy($user)
                ->withProperties([
                    'agent_profile_id' => $agent->id,
                    'first_lead_customer_id' => $firstLead['id'] ?? null,
                ])
                ->event('agent_onboarding_completed')
                ->log('agent_onboarding_completed');

            return [
                'agent_profile' => $agent->refresh(),
                'first_lead' => $firstLead,
            ];
        }), invite: true);
    }

    protected function markPhoneVerified(User $user): void
    {
        if ($user->phone_verified_at !== null || $this->phoneVerification->codeImpossible($user)) {
            return;
        }

        // TCK-589 — le seul écrivain de `phone_verified_at` : 409 `phone_taken`
        // si un autre compte a déjà vérifié ce numéro (la transaction se défait).
        $this->phoneVerification->markVerified($user, (string) $user->phone);

        activity('Onboarding')
            ->causedBy($user)
            ->performedOn($user)
            ->withProperties(['user_id' => $user->id])
            ->event('agent_phone_verified')
            ->log('agent_phone_verified');
    }

    /**
     * Surface the first pre-assigned lead for the welcome screen.
     * TCK-2942 — la recherche et la projection vivent dans `AgentFirstLead`, partagée avec
     * `GET /api/me/agent-profiles/{id}/first-lead` : les deux réponses portent les mêmes champs.
     *
     * @return array<string, mixed>|null
     */
    protected function resolveFirstLead(AgentProfile $agent): ?array
    {
        return app(AgentFirstLead::class)->for($agent);
    }
}
