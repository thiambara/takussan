<?php

namespace App\Services\Payout;

use App\Models\BookingPayment;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Models\User;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Property\BailleurDuBien;
use Illuminate\Contracts\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3982 (P342.01 ; ADR-0036, amendement du 2026-12-26, point 3) — l'argent d'un bien GARDÉ PAR L'AGENCE dont le
 * titulaire est aussi bailleur. Deux règles, écrites ici une fois :
 *
 *  - **le reversement** suit la règle du personnel ({@see BeneficiaireDuReversement}) : une pièce gardée n'est reversable
 *    qu'à un titulaire du personnel ACTIF. Son profil de bailleur, qui le rend bénéficiaire de tout statut pour ses
 *    propres biens, n'ouvre pas ces pièces : {@see self::sansPersonnel()} ;
 *  - **le relevé d'un bailleur** ne les porte pas, ni en encaissé, ni en versé, ni en solde. Un titulaire qui n'a jamais
 *    été bailleur de l'agence garde son relevé (amendement du 2026-10-25) : {@see self::horsDuReleve()}. Le versé les
 *    retranche d'un reversement qui en porte ({@see self::partSql()}) : sans cela le solde (`net − versé`) deviendrait
 *    une dette du bailleur.
 *
 * Une pièce de séjour suit le bien : gardé, ou passé depuis à un autre que le bénéficiaire du reversement — un bien ne
 * quitte jamais un bailleur, il était donc gardé.
 */
final class PiecesGardees
{
    /** Le titulaire `%1$s` a-t-il, ou a-t-il eu, un profil de bailleur dans l'agence `%2$s` ? */
    private const BAILLEUR_SQL = 'EXISTS (SELECT 1 FROM owner_profiles og WHERE og.user_id = %1$s AND og.agency_id = %2$s)';

    /** Les pièces d'un reversement `payouts`, une ligne chacune : gardée ou non, et son net (la copie du reversement). */
    private const PIECES_SQL = <<<'SQL'
        SELECT lg.held_by_agency AS gardee, COALESCE(gl.amount, 0) - COALESCE(gl.commission_amount, 0) AS net
        FROM payout_lease_payment gl
        JOIN lease_payments lpg ON lpg.id = gl.lease_payment_id
        JOIN leases lg ON lg.id = lpg.lease_id
        WHERE gl.payout_id = payouts.id
        UNION ALL
        SELECT lg.held_by_agency, COALESCE(lpg.late_fee_payout_amount, 0) - ROUND(
            COALESCE(lpg.late_fee_payout_amount, 0) * COALESCE(lpg.late_fee_payout_commission_rate, 0) / 100,
            CASE WHEN payouts.currency IN ('XOF', 'XAF') THEN 0 ELSE 2 END)
        FROM lease_payments lpg
        JOIN leases lg ON lg.id = lpg.lease_id
        WHERE lpg.late_fee_payout_id = payouts.id
        UNION ALL
        SELECT lg.held_by_agency, COALESCE(ig.landlord_payout_amount, 0) - COALESCE(ig.landlord_payout_commission_amount, 0)
        FROM invoices ig
        JOIN leases lg ON lg.id = ig.invoiceable_id
        WHERE ig.landlord_payout_id = payouts.id
        UNION ALL
        SELECT (pg.held_by_agency OR pg.user_id IS DISTINCT FROM payouts.landlord_id), COALESCE(gb.amount, 0) - COALESCE(gb.commission_amount, 0)
        FROM payout_booking_payment gb
        JOIN booking_payments bpg ON bpg.id = gb.booking_payment_id
        JOIN bookings bg ON bg.id = bpg.booking_id
        JOIN properties pg ON pg.id = bg.property_id
        WHERE gb.payout_id = payouts.id
        UNION ALL
        SELECT (pg.held_by_agency OR pg.user_id IS DISTINCT FROM payouts.landlord_id), -fg.amount
        FROM service_provider_bills fg
        JOIN properties pg ON pg.id = fg.property_id
        WHERE fg.imputed_payout_id = payouts.id
        SQL;

    /**
     * La part gardée du net d'un reversement `payouts` (avant reprise), à retrancher du versé d'un bailleur : 0 pour un
     * bénéficiaire qui n'a jamais été bailleur de l'agence.
     */
    public static function partSql(): string
    {
        return 'CASE WHEN '.sprintf(self::BAILLEUR_SQL, 'payouts.landlord_id', 'payouts.agency_id')
            .' THEN COALESCE((SELECT SUM(pieces.net) FROM ('.self::PIECES_SQL.') pieces WHERE pieces.gardee), 0) ELSE 0 END';
    }

    /**
     * TCK-4104 — {@see self::horsReversementsGardes()} ET `part_gardee` ({@see self::partSql()}) en UNE lecture des pièces par
     * reversement : sur tout le passé d'un carnet, chacun relisait les cinq mêmes tables. La requête lit `payouts` sous son nom.
     */
    public static function avecLaPartGardee(Builder $query): Builder
    {
        $bailleur = sprintf(self::BAILLEUR_SQL, 'payouts.landlord_id', 'payouts.agency_id');

        return $query
            ->joinLateral(DB::query()->selectRaw('COALESCE(SUM(pieces.net) FILTER (WHERE pieces.gardee), 0) AS part, COALESCE(bool_and(pieces.gardee), false) AS rien_que_gardees')
                ->fromRaw('('.self::PIECES_SQL.') pieces'), 'pieces_gardees')
            ->selectRaw("CASE WHEN {$bailleur} THEN pieces_gardees.part ELSE 0 END AS part_gardee")
            ->whereRaw("NOT ({$bailleur} AND pieces_gardees.rien_que_gardees)");
    }

    /**
     * Les reversements d'un bailleur, sans ceux qui ne portent QUE des pièces gardées. Un reversement sans pièce reste.
     * La requête lit la table `payouts` sous son nom.
     */
    public static function horsReversementsGardes(Builder $query): Builder
    {
        return $query->whereRaw('NOT ('.sprintf(self::BAILLEUR_SQL, 'payouts.landlord_id', 'payouts.agency_id')
            .' AND COALESCE((SELECT bool_and(pieces.gardee) FROM ('.self::PIECES_SQL.') pieces), false))');
    }

    /**
     * Le relevé d'un bailleur : sans les lignes gardées. `$table` porte la marque (`leases`, `properties`), `$titulaire`
     * la colonne de son titulaire.
     */
    public static function horsDuReleve(Builder $query, string $table, string $titulaire): Builder
    {
        return $query->whereRaw("NOT ({$table}.held_by_agency AND ".sprintf(self::BAILLEUR_SQL, "{$table}.{$titulaire}", "{$table}.agency_id").')');
    }

    /** Les factures imputées à un reversement au bailleur, sans celles d'un bien gardé : la règle de {@see self::partSql()}. */
    public static function horsFacturesGardees(Builder $query): Builder
    {
        return $query->whereRaw('NOT EXISTS (SELECT 1 FROM payouts JOIN properties pg ON pg.id = service_provider_bills.property_id'
            .' WHERE payouts.id = service_provider_bills.imputed_payout_id AND (pg.held_by_agency OR pg.user_id IS DISTINCT FROM payouts.landlord_id) AND '
            .sprintf(self::BAILLEUR_SQL, 'payouts.landlord_id', 'payouts.agency_id').')');
    }

    /**
     * Les reprises d'un bailleur (`payout_clawbacks`), sans celles d'une pièce gardée.
     */
    public static function horsReprisesGardees(Builder $query): Builder
    {
        $bail = 'EXISTS (SELECT 1 FROM lease_payments lpg JOIN leases lg ON lg.id = lpg.lease_id WHERE lpg.id = payout_clawbacks.refunded_payment_id AND lg.held_by_agency)';
        $facture = 'EXISTS (SELECT 1 FROM invoices ig JOIN leases lg ON lg.id = ig.invoiceable_id WHERE ig.id = payout_clawbacks.refunded_payment_id AND lg.held_by_agency)';
        $sejour = 'EXISTS (SELECT 1 FROM booking_payments bpg JOIN bookings bg ON bg.id = bpg.booking_id JOIN properties pg ON pg.id = bg.property_id'
            .' WHERE bpg.id = payout_clawbacks.refunded_payment_id AND (pg.held_by_agency OR pg.user_id IS DISTINCT FROM payout_clawbacks.landlord_id))';

        return $query->whereRaw('NOT ('.sprintf(self::BAILLEUR_SQL, 'payout_clawbacks.landlord_id', 'payout_clawbacks.agency_id')
            ." AND ((payout_clawbacks.refunded_payment_type = ? AND {$bail}) OR (payout_clawbacks.refunded_payment_type = ? AND {$sejour}) OR (payout_clawbacks.refunded_payment_type = ? AND {$facture})))",
            [LeasePayment::class, BookingPayment::class, Invoice::class]);
    }

    /**
     * Parmi ces titulaires, ceux qui tiennent des biens ou des baux gardés SANS être du personnel actif : leurs pièces
     * gardées ne se reversent pas. Le personnel ne se juge que pour qui en tient : d'ordinaire personne, en une requête.
     *
     * @param  int|list<int>  $titulaires
     * @return list<int>
     */
    public static function sansPersonnel(int $agencyId, int|array $titulaires): array
    {
        $ids = (array) $titulaires;
        $gardiens = Lease::withTrashed()->where('agency_id', $agencyId)->where('held_by_agency', true)->whereIn('landlord_id', $ids)
            ->select('landlord_id as id')->toBase()
            ->union(Property::withTrashed()->where('agency_id', $agencyId)->where('held_by_agency', true)->whereIn('user_id', $ids)
                ->select('user_id as id')->toBase())
            ->pluck('id');
        if ($gardiens->isEmpty()) {
            return [];
        }

        return User::withTrashed()->whereIn('id', $gardiens)->get()
            ->reject(fn (User $u): bool => app(MembershipCapabilityResolver::class)->isStaffAt($u, $agencyId))
            ->map(fn (User $u): int => (int) $u->id)->values()->all();
    }

    /** La pièce de ce bail, ou de ce bien, est-elle reversable à ce titulaire ? La règle de {@see self::sansPersonnel()}. */
    public static function reversableA(User $titulaire, int $agencyId, Lease|Property $porteur): bool
    {
        return ! BailleurDuBien::gardeParLAgence($porteur)
            || app(MembershipCapabilityResolver::class)->isStaffAt($titulaire, $agencyId);
    }
}
