<?php

namespace App\Http\Controllers\Api\Admin;

use App\Domain\Notifications\NotificationCode;
use App\Exceptions\ApiError;
use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Admin\BlockUserRequest;
use App\Http\Requests\Admin\EraseUserRequest;
use App\Http\Requests\Admin\ReactivateUserRequest;
use App\Models\Enums\UserStatus;
use App\Models\User;
use App\Services\Account\AccountDeletionService;
use App\Services\Admin\ImpersonationService;
use App\Services\Auth\AccountTokenRevoker;
use App\Services\Model\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/**
 * TCK-600 — le cycle de vie d'un compte, depuis la console plateforme.
 *
 * Bloquer et réactiver sont des gestes du `support` (ADR-0047) ; effacer, du seul `super_admin`.
 * Un opérateur actif ne se bloque ni ne s'efface par ici : on le RETIRE d'abord
 * (`super-admins/{user}/revoke`), sans quoi bloquer le dernier `super_admin` contournerait la
 * garde du retrait. Le refus par requête d'un jeton de compte bloqué est la clause de statut
 * d'`AccessTokenGate` (TCK-589) ; ici, les jetons du moment sont supprimés en plus.
 *
 * L'effacement n'a qu'un chemin, `AccountDeletionService` : obligations (sauf la succession, TCK-3725), délai de grâce,
 * notification — l'opérateur en est le causeur.
 */
class UserLifecycleController extends Controller
{
    public function __construct(
        private readonly AccountDeletionService $deletion,
        private readonly NotificationService $notifications,
    ) {}

    public function block(BlockUserRequest $request, User $user): JsonResponse
    {
        $this->refuserSoiEtOperateur($request->user(), $user, 'user.cannot_block_self');
        $reason = (string) $request->validated('reason');

        // TCK-3178 (P254.06) — comme `reactivate` : la condition se juge en base, sur la ligne verrouillée. Un second
        // blocage journalisait et prévenait deux fois.
        $bloque = DB::transaction(function () use ($request, $user, $reason): ?User {
            $ligne = User::query()
                ->whereKey($user->getKey())
                ->where('status', '!=', UserStatus::Blocked->value)
                ->lockForUpdate()
                ->first();
            if ($ligne === null) {
                return null;
            }

            $ligne->forceFill(['status' => UserStatus::Blocked])->save();
            // ADR-0055 §4 — les sessions d'impersonation qui visent ce compte se ferment, avec LEUR cause : avant la
            // révocation des jetons, qui les fermerait avec la sienne.
            app(ImpersonationService::class)->closeForTarget($ligne);
            // TCK-2887 (ADR-0121 § 4), TCK-617 — jetons et liens d'agenda, par le point commun.
            app(AccountTokenRevoker::class)->revokeAll($ligne);

            $this->journaliser($request->user(), $ligne, 'super_admin_user_blocked', $reason);

            return $ligne;
        });
        abort_code_if($bloque === null, 422, 'user.already_blocked');
        $user = $bloque;
        $this->notifications->send($user, NotificationCode::AccountBlocked, ['reason' => $reason]);

        return $this->json(['data' => ['id' => $user->id, 'status' => $user->status->value]]);
    }

    public function reactivate(ReactivateUserRequest $request, User $user): JsonResponse
    {
        abort_code_unless($user->status === UserStatus::Blocked, 422, 'user.not_blocked');
        $reason = (string) $request->validated('reason');

        // P211.07 (TCK-2195) — la condition `status = blocked` se juge en base, dans la transaction,
        // sur la ligne verrouillée : deux réactivations ensemble journalisaient et prévenaient deux
        // fois. L'écriture passe par le modèle, pour garder le journal du statut (`User` audité).
        $reactive = DB::transaction(function () use ($request, $user, $reason): ?User {
            $ligne = User::query()
                ->whereKey($user->getKey())
                ->where('status', UserStatus::Blocked->value)
                ->lockForUpdate()
                ->first();
            if ($ligne === null) {
                return null;
            }

            $ligne->forceFill(['status' => UserStatus::Active])->save();
            $this->journaliser($request->user(), $ligne, 'super_admin_user_reactivated', $reason);

            return $ligne;
        });
        abort_code_if($reactive === null, 422, 'user.not_blocked');
        $user = $reactive;
        $this->notifications->send($user, NotificationCode::AccountReactivated, ['reason' => $reason]);

        return $this->json(['data' => ['id' => $user->id, 'status' => $user->status->value]]);
    }

    public function erase(EraseUserRequest $request, User $user): JsonResponse
    {
        $operateur = $request->user();
        $this->refuserSoiEtOperateur($operateur, $user, 'user.cannot_erase_self');
        $reason = (string) $request->validated('reason');

        $obligations = $this->deletion->collectOpenObligations($user, parLaPlateforme: true);
        if ($obligations !== []) {
            throw (new ApiError(422, 'account_deletion.has_obligations'))->with(['obligations' => $obligations]);
        }

        $demande = DB::transaction(function () use ($operateur, $user, $reason) {
            $demande = $this->deletion->requestDeletion($user, $reason, null, 'operator', $operateur);
            $this->journaliser($operateur, $user, 'super_admin_user_erasure_requested', $reason, [
                'scheduled_for' => $this->instant($demande->scheduled_for),
            ]);

            return $demande;
        });

        return $this->json(['data' => [
            'id' => $demande->id,
            'user_id' => $user->id,
            'scheduled_for' => $this->instant($demande->scheduled_for),
        ]], 202);
    }

    private function refuserSoiEtOperateur(User $acteur, User $cible, string $codeSoi): void
    {
        abort_code_if((int) $acteur->id === (int) $cible->id, 422, $codeSoi);
        abort_code_if($cible->hasActivePlatformProfile(), 422, 'platform.revoke_operator_first');
    }

    /** @param  array<string, mixed>  $extra */
    private function journaliser(User $operateur, User $cible, string $event, string $reason, array $extra = []): void
    {
        activity('User')
            ->performedOn($cible)
            ->causedBy($operateur)
            ->withProperties(['reason' => $reason] + $extra)
            ->event($event)
            ->log($event);
    }
}
