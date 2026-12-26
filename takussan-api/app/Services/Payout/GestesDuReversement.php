<?php

namespace App\Services\Payout;

use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PayoutStatus;
use App\Models\Payout;
use App\Models\User;
use App\Policies\PayoutPolicy;
use App\Services\Model\PayoutService;
use App\Support\SegregationOfDuties;

/**
 * P257.11 (TCK-3209, ADR-0139) — les gestes d'un reversement : pour chacun, « possible MAINTENANT pour ce
 * lecteur », policy, état ET quatre yeux compris. La fiche et la file « À approuver » les lisent ; elles
 * combinaient deux capacités, le statut et l'identité, et n'offraient pas d'annuler un reversement en échec.
 *
 * Les prédicats d'état sont relus par {@see PayoutService} sur la ligne VERROUILLÉE. Le « qui » est celui de
 * {@see PayoutPolicy} ; les quatre yeux, ceux de {@see SegregationOfDuties} (ADR-0039 § 4).
 *
 * Un geste que SEULS les quatre yeux retiennent est nommé par {@see self::retenu()} : l'écran le garde, grisé,
 * et dit pourquoi, au lieu de le cacher. Ce qui dépend du corps envoyé (moyen, référence, destination) ou d'une
 * pièce remboursée depuis reste jugé à l'écriture, avec son message.
 */
final class GestesDuReversement
{
    /** Les clés d'`abilities`, dans leur ordre de service. */
    public const GESTES = ['approve', 'pay', 'cancel', 'mark_failed'];

    public function __construct(private readonly PayoutApprovers $approbateurs) {}

    /** @return array<string, bool> une clé par {@see self::GESTES} */
    public function pour(User $lecteur, Payout $reversement): array
    {
        $retenu = $this->retenu($lecteur, $reversement);

        return [
            'approve' => $retenu === null && $this->approuverait($lecteur, $reversement),
            'pay' => $retenu === null && $this->paierait($lecteur, $reversement),
            'cancel' => self::annulable($reversement) && $lecteur->can('update', $reversement),
            'mark_failed' => self::echouable($reversement) && $lecteur->can('update', $reversement),
        ];
    }

    /** Le geste que ce lecteur ferait s'il n'avait pas tenu le précédent : `approve`, `pay`, ou aucun. */
    public function retenu(User $lecteur, Payout $reversement): ?string
    {
        return match (true) {
            self::est($lecteur, $reversement->issued_by_id) && $this->approuverait($lecteur, $reversement) => 'approve',
            self::est($lecteur, $reversement->approved_by_id) && $this->paierait($lecteur, $reversement) => 'pay',
            default => null,
        };
    }

    /**
     * Les gestes d'une page de liste (`include=abilities`). Les lignes sont relues par leur clé : celle d'une
     * liste réduite (`fields[payouts]=…`) ne porte pas forcément les colonnes dont le verdict dépend.
     *
     * @param  list<int>  $ids
     * @return array<int, array{abilities: array<string, bool>, held_by_segregation: ?string}>
     */
    public function pourLaPage(User $lecteur, array $ids): array
    {
        return Payout::query()->whereKey($ids)->with('lease.tenant')->get()
            ->mapWithKeys(fn (Payout $p): array => [(int) $p->id => $this->projection($lecteur, $p)])
            ->all();
    }

    /** @return array{abilities: array<string, bool>, held_by_segregation: ?string} */
    public function projection(User $lecteur, Payout $reversement): array
    {
        return [
            'abilities' => $this->pour($lecteur, $reversement),
            'held_by_segregation' => $this->retenu($lecteur, $reversement),
        ];
    }

    /**
     * P293.02, P293.03 (TCK-3451) — personne ne peut approuver ce reversement aujourd'hui, et ce qui le débloque. Un
     * constat, pas une règle : rien n'est refusé. Dit au seul personnel qui administre les reversements, jamais au
     * bénéficiaire ; `[]` pour tout autre lecteur et tout autre statut.
     *
     * `other_preparer_available` : ce lecteur l'approuverait s'il ne l'avait pas préparé, et un autre membre que le
     * bailleur payé peut le préparer à sa place.
     *
     * @return array{no_approver_left?: bool, other_preparer_available?: bool}
     */
    public function approbateurManquant(User $lecteur, Payout $reversement): array
    {
        if (! self::approuvable($reversement)
            || self::est($lecteur, $reversement->beneficiaryUserId())
            || ! $lecteur->can('update', $reversement)) {
            return [];
        }

        $agence = Agency::query()->find($reversement->agency_id);
        if ($agence === null) {
            return [];
        }

        $personne = $this->approbateurs->othersFor($reversement, $agence)->isEmpty();

        return [
            'no_approver_left' => $personne,
            'other_preparer_available' => $personne
                && $reversement->payee_role === PayeeRole::Landlord
                && $this->retenu($lecteur, $reversement) === 'approve'
                && $this->approbateurs->othersFor($reversement, $agence, Capability::PayoutsCreate)->isNotEmpty(),
        ];
    }

    /** Approuver : en attente d'approbation, et rien d'autre (`payout.not_awaiting_approval`). */
    public static function approuvable(Payout $reversement): bool
    {
        return $reversement->status === PayoutStatus::AwaitingApproval;
    }

    /** Payer : à payer, programmé ou en cours (`payout.cannot_process`). */
    public static function payable(Payout $reversement): bool
    {
        return in_array($reversement->status, [PayoutStatus::Pending, PayoutStatus::Scheduled, PayoutStatus::Processing], true);
    }

    /**
     * P346.02 (TCK-4008 ; ADR-0039, amendement du 2026-10-24, point 2.6) — net nul : le reversement passe par les mêmes
     * gestes, mais aucun argent ne part, donc ni moyen, ni référence, ni destination, ni fournisseur.
     */
    public static function sansVersement(Payout $reversement): bool
    {
        return round((float) $reversement->net_amount, 2) === 0.0;
    }

    /** Marquer en échec : ce qui pouvait se payer ; un échec ne se déclare pas deux fois (`payout.cannot_fail`). */
    public static function echouable(Payout $reversement): bool
    {
        return self::payable($reversement);
    }

    /** Annuler : tout sauf un reversement payé ou déjà annulé, échec compris (`payout.cannot_cancel`). */
    public static function annulable(Payout $reversement): bool
    {
        return ! in_array($reversement->status, [PayoutStatus::Completed, PayoutStatus::Cancelled], true);
    }

    private function approuverait(User $lecteur, Payout $reversement): bool
    {
        return self::approuvable($reversement)
            && ! self::est($lecteur, $reversement->beneficiaryUserId())
            && $lecteur->can('approve', $reversement);
    }

    private function paierait(User $lecteur, Payout $reversement): bool
    {
        return self::payable($reversement)
            && ! self::est($lecteur, $reversement->beneficiaryUserId())
            && $lecteur->can('update', $reversement);
    }

    private static function est(User $lecteur, int|string|null $id): bool
    {
        return $id !== null && (int) $id === (int) $lecteur->id;
    }
}
