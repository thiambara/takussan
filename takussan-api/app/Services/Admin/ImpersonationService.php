<?php

namespace App\Services\Admin;

use App\Domain\Notifications\NotificationCode;
use App\Http\Resources\Bases\BaseResource;
use App\Models\Enums\ImpersonationEndReason;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\UserStatus;
use App\Models\ImpersonationSession;
use App\Models\User;
use App\Services\Model\NotificationService;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * TCK-600 (ADR-0055) — l'impersonation, refaite : une session de LECTURE de 15 minutes, motivée,
 * journalisée, notifiée à la cible, portée par un jeton dédié qui ne quitte jamais le BFF.
 *
 * Le jeton n'est PAS émis par `SessionTokenIssuer` et ne porte jamais `two_factor_verified_at` :
 * toute action sous step-up lui est donc refusée par construction (`RequireRecentTwoFactor`), en
 * plus du refus explicite d'`EnforceImpersonationReadOnly`.
 */
class ImpersonationService
{
    public const TOKEN_NAME = 'impersonation';

    public const ABILITY = 'impersonation:read';

    public function __construct(
        private readonly NotificationService $notifications,
    ) {}

    /** Le jeton appartient-il au mécanisme d'impersonation (par son nom OU sa capacité) ? */
    public static function isImpersonationToken(PersonalAccessToken $token): bool
    {
        return $token->name === self::TOKEN_NAME
            || in_array(self::ABILITY, (array) $token->abilities, true);
    }

    /**
     * TCK-3081 — LES gardes de la cible, en une fonction : `start` refuse par elle, et la fiche de la console annonce
     * par elle si la consultation est possible (`can_impersonate`, `impersonation_refusal`). `null` : rien ne s'y oppose.
     *
     * @return 'target_self'|'target_operator'|'target_inactive'|null
     */
    public function refusal(User $operator, User $target): ?string
    {
        return match (true) {
            (int) $operator->id === (int) $target->id => 'target_self',
            $target->hasActivePlatformProfile() => 'target_operator',
            $target->status !== UserStatus::Active => 'target_inactive',
            default => null,
        };
    }

    /**
     * TCK-3178 (P254.06) — une seule session ouverte par opérateur. Les lignes de l'opérateur et de la cible sont
     * verrouillées d'abord, dans l'ordre des identifiants : deux ouvertures ensemble ne lisent plus chacune
     * « aucune session », et une ouverture ne croise plus le blocage de la cible.
     *
     * @return array{session: ImpersonationSession, token: string}
     */
    public function start(User $operator, User $target, string $reason): array
    {
        return DB::transaction(function () use ($operator, $target, $reason): array {
            $target = User::query()->orderBy('id')->lockForUpdate()
                ->findOrFail([$operator->id, $target->id])
                ->firstOrFail('id', $target->id);
            $refus = $this->refusal($operator, $target);
            abort_code_if($refus !== null, 422, 'impersonation.'.$refus);

            $this->closeForOperator($operator, ImpersonationEndReason::Stopped);

            $expiresAt = now()->addMinutes(ImpersonationSession::TTL_MINUTES);
            $jeton = $target->createToken(self::TOKEN_NAME, [self::ABILITY], $expiresAt);

            $session = ImpersonationSession::query()->create([
                'impersonator_id' => $operator->id,
                'target_user_id' => $target->id,
                'personal_access_token_id' => $jeton->accessToken->id,
                'reason' => $reason,
                'started_at' => now(),
                'expires_at' => $expiresAt,
            ]);

            activity('User')
                ->performedOn($target)
                ->causedBy($operator)
                ->withProperties([
                    'session_id' => $session->id,
                    'reason' => $reason,
                    'expires_at' => BaseResource::instantOnWire($expiresAt),
                ])
                ->event('super_admin_impersonation_started')
                ->log('super_admin_impersonation_started');

            return ['session' => $session, 'token' => $jeton->plainTextToken];
        });
    }

    /**
     * Idempotent : une session déjà fermée n'est ni refermée, ni re-notifiée. La ligne est
     * verrouillée — deux fermetures simultanées (`stop` et la commande d'expiration) n'envoient
     * qu'un avis. Rend vrai quand c'est cet appel qui a fermé la session (TCK-2310, P229.06).
     */
    public function stop(ImpersonationSession $session, ImpersonationEndReason $cause): bool
    {
        $fermee = DB::transaction(function () use ($session, $cause): ?ImpersonationSession {
            /** @var ImpersonationSession|null $ligne */
            $ligne = ImpersonationSession::query()->whereKey($session->id)->lockForUpdate()->first();
            if ($ligne === null || $ligne->ended_at !== null) {
                return null;
            }

            if ($ligne->personal_access_token_id !== null) {
                PersonalAccessToken::query()->whereKey($ligne->personal_access_token_id)->delete();
            }
            $ligne->forceFill(['ended_at' => now(), 'end_reason' => $cause])->save();

            activity('User')
                ->performedOn($ligne->target()->withTrashed()->first() ?? $ligne->target)
                ->causedBy($ligne->impersonator()->withTrashed()->first())
                ->withProperties([
                    'session_id' => $ligne->id,
                    'end_reason' => $cause->value,
                    'duration_seconds' => (int) $ligne->started_at->diffInSeconds($ligne->ended_at),
                ])
                ->event('super_admin_impersonation_stopped')
                ->log('super_admin_impersonation_stopped');

            return $ligne;
        });

        if ($fermee === null) {
            return false;
        }

        // Après la validation : appelée dans la transaction d'un autre geste, une fermeture annulée n'annonce rien.
        DB::afterCommit(fn () => $this->notifierLaCible($fermee));

        return true;
    }

    /** La session ouverte (non fermée, non échue) que porte ce jeton, s'il y en a une. */
    public function openSessionForToken(PersonalAccessToken $token): ?ImpersonationSession
    {
        return ImpersonationSession::query()
            ->where('personal_access_token_id', $token->id)
            ->open()
            ->first();
    }

    /** Un jeton d'impersonation n'est valide que si sa session l'est, et son opérateur aussi. */
    public function tokenIsValid(PersonalAccessToken $token): bool
    {
        $session = $this->openSessionForToken($token);
        if ($session === null) {
            return false;
        }

        $operateur = $session->impersonator;

        return $operateur instanceof User
            && $operateur->status === UserStatus::Active
            && $operateur->activePlatformLevel() === PlatformProfileLevel::SuperAdmin;
    }

    /** Retrait ou blocage d'un opérateur : ses sessions se ferment. */
    public function closeForOperator(User $operator, ImpersonationEndReason $cause = ImpersonationEndReason::OperatorRevoked): void
    {
        foreach (ImpersonationSession::query()->where('impersonator_id', $operator->id)->whereNull('ended_at')->get() as $session) {
            $this->stop($session, $cause);
        }
    }

    /** Blocage d'une cible : les sessions qui la visent se ferment. */
    public function closeForTarget(User $target): void
    {
        foreach (ImpersonationSession::query()->where('target_user_id', $target->id)->whereNull('ended_at')->get() as $session) {
            $this->stop($session, ImpersonationEndReason::TargetBlocked);
        }
    }

    /**
     * TCK-3178 (P254.06) — révocation de jetons : les sessions ouvertes qu'ils portent se ferment à l'heure du geste.
     * À appeler AVANT de supprimer les jetons, dont la suppression détache la session. Rend le nombre de sessions
     * fermées, donc de jetons supprimés ici.
     *
     * @param  list<int>  $tokenIds
     */
    public function closeForTokens(array $tokenIds): int
    {
        $fermees = 0;
        foreach (ImpersonationSession::query()->whereIn('personal_access_token_id', $tokenIds)->whereNull('ended_at')->get() as $session) {
            $fermees += $this->stop($session, ImpersonationEndReason::TokenRevoked) ? 1 : 0;
        }

        return $fermees;
    }

    /**
     * La commande planifiée : toute session ouverte échue. Rend le nombre de sessions que cet appel
     * a fermées, sans celles qu'un `stop` concurrent a fermées depuis la sélection (TCK-2310).
     */
    public function closeExpired(): int
    {
        $echues = ImpersonationSession::query()
            ->whereNull('ended_at')
            ->where('expires_at', '<=', now())
            ->get();
        $fermees = 0;
        foreach ($echues as $session) {
            $fermees += $this->stop($session, ImpersonationEndReason::Expired) ? 1 : 0;
        }

        return $fermees;
    }

    private function notifierLaCible(ImpersonationSession $session): void
    {
        $cible = $session->target;
        if (! $cible instanceof User) {
            return;
        }
        $operateur = $session->impersonator()->withTrashed()->first();

        $this->notifications->send($cible, NotificationCode::ImpersonationEnded, [
            'operator' => $operateur instanceof User ? (trim($operateur->first_name.' '.$operateur->last_name) ?: (string) $operateur->email) : '',
            'reason' => $session->reason,
            'started_at' => BaseResource::instantOnWire($session->started_at),
            'ended_at' => BaseResource::instantOnWire($session->ended_at),
        ]);
    }
}
