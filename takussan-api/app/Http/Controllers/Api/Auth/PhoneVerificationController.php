<?php

namespace App\Http\Controllers\Api\Auth;

use App\Exceptions\ApiError;
use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Auth\ResendPhoneVerificationRequest;
use App\Http\Requests\Auth\VerifyPhoneVerificationRequest;
use App\Models\User;
use App\Services\Auth\AuthRefusal;
use App\Services\Auth\PhoneChangeGuard;
use App\Services\Auth\PhoneSendQuota;
use App\Services\Auth\PhoneVerificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PhoneVerificationController extends Controller
{
    public function __construct(
        private readonly PhoneVerificationService $service,
        private readonly PhoneChangeGuard $phoneChange,
        private readonly PhoneSendQuota $quota,
    ) {}

    public function verify(VerifyPhoneVerificationRequest $request): JsonResponse
    {

        $user = $request->user();
        abort_code_if($user->phone_verified_at !== null, 422, 'phone.already_verified');
        abort_code_unless($user->phone !== null, 422, 'phone.missing');

        abort_code_unless(
            $this->service->verifyOtp($user, $request->input('code')),
            422,
            'phone.code_invalid',
        );

        // TCK-589 — le seul écrivain de `phone_verified_at` : 409 `phone.taken`
        // si un autre compte a déjà vérifié ce numéro.
        $this->service->markVerified($user, (string) $user->phone);

        return $this->json(['data' => ['verified' => true]]);
    }

    public function resend(ResendPhoneVerificationRequest $request): JsonResponse
    {

        $user = $request->user();

        // Onboarding wizards collect the phone in the same step as the OTP
        // send — persist it here (mirroring `MeController::update` semantics)
        // so the user record has the value before we hit the SMS gateway.
        // Changing the phone resets `phone_verified_at`, matching the
        // contract of every other update path.
        if ($request->has('phone')) {
            $incoming = $request->input('phone');
            $incoming = is_string($incoming) ? trim($incoming) : null;
            $incoming = $incoming === '' ? null : $incoming;
            // Vérification adverse M3 — hors des indicatifs servis, rien n'est écrit ni envoyé.
            if ($incoming !== null && ! PhoneVerificationService::countryAllowed($incoming)) {
                return $this->indicatifNonServi();
            }
            // Passe 2 (p2-1) — un numéro vérifié AILLEURS s'écrit aussi, non vérifié, comme par le
            // chemin réel : sinon `GET /auth/me` relisait `phone: null` et trahissait le numéro
            // pris. La branche neutre est jugée plus bas, sur le numéro porté.
            if ($incoming !== null && $incoming !== $user->phone) {
                // P213.02 (TCK-2197) — le délai de renvoi du compte et le quota du numéro ENTRANT se
                // jugent avant toute écriture : un 429 remplaçait le numéro vérifié, et l'annonçait,
                // sans qu'aucun code parte. La branche neutre, elle, reste après l'écriture.
                $ecrire = function () use ($user, $incoming): void {
                    $this->refuseWhileCoolingDown($this->service->resendAvailableIn($user));
                    $this->quota->ensureAvailable($incoming);
                    $user->forceFill([
                        'phone' => $incoming,
                        'phone_verified_at' => null,
                    ])->save();
                };
                // TCK-589 p3-1 — remplacer un numéro VÉRIFIÉ exige une preuve sur le facteur en
                // place. Jugé avant la branche neutre : le refus ne dépend que de l'appelant.
                if ($this->phoneChange->replacesVerified($user, $incoming)) {
                    $ancien = (string) $user->phone;
                    $this->phoneChange->authorize($request, $user, $ecrire);
                    // TCK-3640 (P308.06, ADR-0033) — dès l'écriture, et là seulement : si le SMS au nouveau
                    // numéro échoue, l'ancien titulaire l'apprend quand même, et un second essai ne le redit pas.
                    $this->phoneChange->notifyReplaced($user, $ancien);
                } else {
                    $ecrire();
                }
            }
        }

        abort_code_if($user->phone_verified_at !== null, 422, 'phone.already_verified');
        abort_code_unless($user->phone !== null, 422, 'phone.missing');

        // TCK-589 — ne pas dépenser de SMS pour un numéro qu'un autre compte a déjà
        // vérifié : le code reçu ne pourrait rien vérifier.
        if ($this->service->isVerifiedElsewhere((string) $user->phone, $user)) {
            return $this->neutralSend($user);
        }

        $this->refuseWhileCoolingDown($this->service->resendAvailableIn($user));

        if (! PhoneVerificationService::countryAllowed((string) $user->phone)) {
            return $this->indicatifNonServi();
        }
        $this->quota->ensureAvailable((string) $user->phone);

        // TCK-589 — le code part par SMS, et les tests le lisent par le faux routeur
        // (`debug_code` retiré). Hors production, drapeau allumé, `ExposeOtpPreview`
        // l'ajoute à la réponse (TCK-620, ADR-0060) — jamais ce contrôleur.
        // Le délai de renvoi est jugé plus haut : un `false` ici, c'est le plafond
        // journalier global (M3).
        if (! $this->service->sendOtp($user)) {
            return AuthRefusal::response(503, 'sms_capacity_reached', 'auth.phone.capacity_reached');
        }
        $this->quota->hit((string) $user->phone);

        return $this->sent();
    }

    /**
     * TCK-589 p3-1 — la preuve (a) : un code à l'ANCIEN numéro vérifié, avant de le remplacer.
     * Même porte que tout code (indicatif, plafond global, délai de renvoi par portée).
     */
    public function changeCode(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_code_unless($user->phone_verified_at !== null && $user->phone !== null, 422, 'phone.no_verified_number');
        $this->refuseWhileCoolingDown($this->service->sendToAvailableIn(PhoneChangeGuard::SCOPE, (string) $user->phone));

        if (! PhoneVerificationService::countryAllowed((string) $user->phone)) {
            return AuthRefusal::response(422, 'phone_country_not_allowed', 'auth.phone.country_not_allowed');
        }
        $this->quota->ensureAvailable((string) $user->phone);
        if (! $this->phoneChange->sendCode($user)) {
            return AuthRefusal::response(503, 'sms_capacity_reached', 'auth.phone.capacity_reached');
        }
        $this->quota->hit((string) $user->phone);

        return $this->sent();
    }

    /**
     * Vérification adverse m4 (décision du porteur) — un numéro vérifié par un AUTRE compte
     * reçoit la réponse d'un envoi réel, délai de renvoi compris, sans envoi : `409 phone_taken`
     * disait à tout compte, trois fois par minute, si un numéro est inscrit. Le numéro, lui, est
     * ÉCRIT non vérifié par l'appelant, comme par un envoi réel (passe 2, p2-1) : le profil relu
     * ne distingue pas les deux cas. Le refus ferme reste à la vérification (`markVerified`,
     * 409 `phone.taken`).
     */
    private function neutralSend(User $user): JsonResponse
    {
        $this->refuseWhileCoolingDown($this->service->resendAvailableIn($user));
        // TCK-622 — la borne par numéro compte aussi la réponse neutre : sans quoi un numéro pris
        // ne fermerait jamais, et le quatrième appel trahirait ce que la réponse tait.
        $this->quota->ensureAvailable((string) $user->phone);
        $this->quota->hit((string) $user->phone);
        $this->service->holdResendCooldown($user);

        return $this->sent();
    }

    /** P366.02 (TCK-4066) — le compte peut mettre un autre numéro : le refus nomme les indicatifs qui reçoivent un code. */
    private function indicatifNonServi(): JsonResponse
    {
        return AuthRefusal::response(422, 'phone_country_not_allowed', 'auth.phone.country_not_allowed_account', params: [
            'indicatifs' => PhoneVerificationService::indicatifsServis(),
        ]);
    }

    /** TCK-622 — un envoi réussi dit quand le suivant sera possible (compte à rebours du bouton). */
    private function sent(): JsonResponse
    {
        return $this->json(['data' => ['sent' => true, 'retry_after' => $this->service->retryAfter()]]);
    }

    /**
     * TCK-622 — 429 `phone.resend_too_soon` avec les secondes qui restent : le front l'affichait
     * comme « Trop de tentatives », sans dire qu'il suffisait d'attendre moins d'une minute.
     */
    private function refuseWhileCoolingDown(int $seconds): void
    {
        if ($seconds > 0) {
            throw (new ApiError(429, 'phone.resend_too_soon', ['seconds' => $seconds], ['Retry-After' => (string) $seconds]))
                ->with(['retry_after' => $seconds]);
        }
    }
}
