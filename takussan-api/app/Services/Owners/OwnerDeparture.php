<?php

namespace App\Services\Owners;

use App\Models\Agency;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PayoutStatus;
use App\Models\Lease;
use App\Models\Payout;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Payout\OwnerStatementService;
use App\Services\Payout\PiecesGardees;
use App\Services\Payout\PiecesNonReversees;
use Illuminate\Database\Eloquent\Builder;

/**
 * TCK-2753 (ADR-0108 § 1 à 4) — ce qu'un bailleur laisse encore dans une agence, et qui empêche son
 * départ. UNE méthode compte, pour les trois lecteurs : la lecture avant le geste
 * (`GET /api/owners/{id}/departure`), la garde du geste sous verrou et le corps de son refus
 * (`OwnerDepartureService`) — comme `AgentPortfolio` pour le retrait d'un agent.
 *
 *  - `properties` : ses biens non supprimés de l'agence (`properties.user_id`, au sens de
 *    `BailleurDuBien`), de TOUT statut, archivé et vendu compris (§ 1) ;
 *  - `leases` : ses baux de l'agence (`leases.landlord_id`) en brouillon, en attente de signature, en
 *    cours ou en préavis, MÊME sur un bien supprimé : la suppression d'un bien ne regarde pas ses baux
 *    (§ 2). Un brouillon abandonné (supprimé, TCK-2764) ne compte plus, ni une vente conclue
 *    (TCK-3782) ;
 *  - `positive_balance` : 1 si le SOLDE cumulé au jour lui est dû (`OwnerStatementService::balance()`,
 *    TCK-2760), jamais le reste d'une période (§ 3), dans l'une ou l'autre devise (P268.01) ;
 *  - `upcoming_payouts` : ses reversements de l'agence en cours (`PayoutStatus::upcoming()`) ;
 *  - `unpaid_out_pieces` : ses pièces reversables qu'aucun reversement ne porte
 *    ({@see PiecesNonReversees}, la règle de l'effacement d'un compte).
 *
 * TCK-3982 (P342.01) — un bien, un bail ou une pièce gardés par l'agence ne sont pas à lui : ils ne comptent pas ici,
 * mais dans son portefeuille de membre du personnel (`AgentPortfolio`).
 *
 * Ce qu'il DOIT à l'agence ne bloque pas (§ 3) : la reprise en attente et le trop-versé se lisent à
 * part, pour le journal du départ (`OwnerDepartureService`).
 */
final class OwnerDeparture
{
    /** Les clés du refus, dans l'ordre d'ADR-0108 § 4. */
    public const CLES = ['properties', 'leases', 'positive_balance', 'upcoming_payouts', 'unpaid_out_pieces'];

    /** @var list<LeaseStatus> les baux « en cours ou à venir » (§ 2) */
    public const BAUX_EN_COURS = [LeaseStatus::Draft, LeaseStatus::PendingSignature, LeaseStatus::Active, LeaseStatus::Terminating];

    public function __construct(
        private readonly OwnerStatementService $statements,
        private readonly PiecesNonReversees $pieces,
    ) {}

    /**
     * L'inventaire et le solde, pour un profil rattaché à un compte. Le solde est lu au jour, sans le
     * mémo de requête du carnet (`OwnerDirectory::soldesDeLaRequete`, réservé aux `GET`) : la garde
     * recompte dans la transaction du geste.
     *
     * @return array{blocking: array{properties: int, leases: int, positive_balance: int, upcoming_payouts: int, unpaid_out_pieces: int}, balance: array{remaining_to_pay: float, as_of: string, other_currencies?: list<array{currency: string, remaining_to_pay: float}>}}
     */
    public function inventory(OwnerProfile $profile): array
    {
        $agency = Agency::query()->findOrFail((int) $profile->agency_id);
        $landlord = User::withTrashed()->findOrFail((int) $profile->user_id);
        $agencyId = (int) $agency->id;
        $balance = $this->statements->balance($agency, $landlord);

        return [
            'blocking' => [
                'properties' => Property::query()
                    ->where('agency_id', $agencyId)
                    ->where('user_id', $landlord->id)
                    ->where('held_by_agency', false)
                    ->count(),
                'leases' => Lease::query()
                    ->where('agency_id', $agencyId)
                    ->where('landlord_id', $landlord->id)
                    ->where('held_by_agency', false)
                    ->whereIn('status', array_map(fn (LeaseStatus $s): string => $s->value, self::BAUX_EN_COURS))
                    ->saufVentesConclues()
                    ->count(),
                'positive_balance' => OwnerStatementService::owes($balance) ? 1 : 0,
                'upcoming_payouts' => Payout::query()
                    ->where('agency_id', $agencyId)
                    ->where('landlord_id', $landlord->id)
                    ->where('payee_role', PayeeRole::Landlord->value)
                    ->whereIn('status', array_map(fn (PayoutStatus $s): string => $s->value, PayoutStatus::upcoming()))
                    ->tap(fn (Builder $q) => PiecesGardees::horsReversementsGardes($q))
                    ->count(),
                'unpaid_out_pieces' => $this->pieces->compte($landlord, $agencyId, commeBailleur: true),
            ],
            'balance' => $balance,
        ];
    }

    /** @param  array<string, int>  $blocking */
    public static function estVide(array $blocking): bool
    {
        return array_sum($blocking) === 0;
    }
}
