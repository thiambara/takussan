<?php

namespace App\Http\Controllers\Api\Auth;

use App\Exceptions\ApiError;
use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Auth\RequestAccountDeletionRequest;
use App\Models\Agency;
use App\Models\Enums\AccountDeletionOrigin;
use App\Models\User;
use App\Notifications\LeaseSignatureCodeNotification;
use App\Services\Account\AccountDeletionService;
use App\Services\Account\DeletionStepUpService;
use App\Services\Account\ErasedAgencyAdmin;
use App\Services\Account\NaturesDesObligations;
use App\Services\Account\SommesDuesAuCompte;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * TCK-080 — self-service RGPD account deletion endpoints. Strictly
 * scoped to the authenticated user — admin deletion runs through a
 * separate, audited path (out of scope of this ticket).
 */
class AccountDeletionController extends Controller
{
    public function __construct(private readonly AccountDeletionService $service) {}

    /**
     * GET /api/auth/me/deletion-request
     */
    public function show(Request $request): JsonResponse
    {
        $deletionRequest = $request->user()->deletionRequest()->first();

        if ($deletionRequest === null) {
            return $this->json(['data' => null]);
        }

        return $this->json([
            'data' => [
                'id' => $deletionRequest->id,
                'requested_at' => $this->instant($deletionRequest->requested_at),
                'scheduled_for' => $this->instant($deletionRequest->terme()),
                // TCK-3908 — qui l'a décidé : le bandeau ne dit pas « votre demande » d'une décision de la plateforme.
                'origin' => $deletionRequest->decidedByPlatform() ? AccountDeletionOrigin::Platform->value : AccountDeletionOrigin::User->value,
                'reason' => $deletionRequest->reason,
                'reason_code' => $deletionRequest->reason_code,
                'days_remaining' => $deletionRequest->daysRemaining(),
                'executed_at' => $this->instant($deletionRequest->executed_at),
            ],
        ]);
    }

    /**
     * GET /api/auth/me/deletion-request/closing-agencies
     *
     * P318.05 (TCK-3680) — à part de `show()`, que chaque page de l'application relit pour son bandeau.
     */
    public function closingAgencies(Request $request, ErasedAgencyAdmin $agencies): JsonResponse
    {
        return $this->json([
            'data' => $agencies->closing($request->user())->map(fn (Agency $agency) => [
                'id' => $agency->id,
                'name' => $agency->name,
                'kind' => $agency->kind?->value,
            ]),
        ]);
    }

    /**
     * GET /api/auth/me/deletion-request/sums-due
     *
     * P352.06 — ce qui doit encore être rendu à la personne, annoncé avant qu'elle confirme : rien n'y est retenu.
     */
    public function sumsDue(Request $request, SommesDuesAuCompte $sommes): JsonResponse
    {
        return $this->json(['data' => $sommes->de($request->user())]);
    }

    /**
     * POST /api/auth/me/deletion-request
     *
     * 202 + scheduled_for on success, 422 + obligations[] when the user
     * has open leases / payments / bookings.
     */
    public function store(RequestAccountDeletionRequest $request): JsonResponse
    {
        $deletionRequest = $this->service->requestDeletion(
            $request->user(),
            $request->input('reason'),
            $request->input('reason_code'),
            $request->stepUpMode(),
        );

        return $this->json([
            'data' => [
                'id' => $deletionRequest->id,
                'requested_at' => $this->instant($deletionRequest->requested_at),
                'scheduled_for' => $this->instant($deletionRequest->scheduled_for),
                'days_remaining' => $deletionRequest->daysRemaining(),
            ],
        ], 202);
    }

    /**
     * GET /api/auth/me/deletion-request/step-up
     *
     * P339.07 (TCK-4013) — par où partira le code, pour que l'écran l'annonce avant l'envoi. `null` : ce compte n'en reçoit pas,
     * il a un mot de passe ou aucun canal.
     */
    public function stepUpChannel(Request $request, DeletionStepUpService $stepUp): JsonResponse
    {
        $user = $request->user();

        return $this->json(['data' => $user->hasUsablePassword() ? null : $stepUp->voie($user)]);
    }

    /**
     * POST /api/auth/me/deletion-request/step-up
     *
     * TCK-272 — émet le code à 6 chiffres qui remplace le mot de passe pour
     * les comptes dont le hash en base est une valeur machine. Le backend
     * est seul arbitre du mode : un compte QUI A un mot de passe utilisable
     * se voit refuser cette voie (422), on n'ouvre pas une seconde porte,
     * plus faible, à des comptes qui n'en ont pas besoin.
     *
     * Réponse invariante en 202 dès lors que la voie est la bonne — y
     * compris quand le cooldown de renvoi court encore : le temps de
     * réponse ne doit rien apprendre à un porteur de jeton volé.
     *
     * P296.04 (TCK-3598) — sauf quand aucun code ne peut partir : ni adresse, ni numéro vérifié. Le
     * profil le dit déjà au porteur du jeton, et le 202 promettait un message que personne n'envoie.
     *
     * P339.01 (TCK-4007) — ni quand une obligation retient l'effacement : le refus en donne les seules natures.
     */
    public function sendStepUpCode(Request $request, DeletionStepUpService $stepUp): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        if ($user->hasUsablePassword()) {
            return $this->json([
                'message' => __('account.deletion.errors.step_up_not_applicable'),
            ], 422);
        }

        abort_code_unless($stepUp->peutRecevoirUnCode($user), 422, 'account_deletion.no_channel');

        $natures = NaturesDesObligations::de($this->service->collectOpenObligations($user));
        if ($natures !== []) {
            throw (new ApiError(422, 'account_deletion.step_up_obligations'))->with(['natures' => $natures]);
        }

        $stepUp->sendCode($user);

        // P339.07 (TCK-4013) — le canal réel et sa destination masquée : ceux du compte, qu'un code soit parti ou non.
        $voie = $stepUp->voie($user);
        $texte = $voie['channel'] === LeaseSignatureCodeNotification::CHANNEL_SMS ? 'code_sent_sms' : 'code_sent';

        return $this->json([
            'message' => __("account.deletion.step_up.{$texte}", ['destination' => $voie['destination']]),
            ...$voie,
            'expires_in_seconds' => DeletionStepUpService::CODE_TTL_SECONDS,
        ], 202);
    }

    /**
     * DELETE /api/auth/me/deletion-request
     */
    public function destroy(Request $request): JsonResponse
    {
        $cancelled = $this->service->cancelDeletion($request->user());

        if (! $cancelled) {
            return $this->json(['message' => __('account.deletion.errors.no_pending_request')], 404);
        }

        return $this->json(null, 204);
    }
}
