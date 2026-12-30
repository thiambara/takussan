<?php

namespace Database\Seeders\Support;

use App\Models\BankStatementLine;
use App\Models\BookingPayment;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\BankStatementLineMatchStatus;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\BoostKind;
use App\Models\Enums\ContractType;
use App\Models\Enums\CustomerPipelineStage;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\PlatformPayout;
use App\Models\Property;
use App\Services\Accounting\DoublonsARapprocher;
use App\Services\Credits\CreditLedger;
use App\Services\Reporting\PlatformMetricsSnapshotter;
use App\Support\Search\PropertyLabels;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Juge le jeu de données semé — et ne le corrige JAMAIS (TCK-2376).
 *
 * La version précédente « réparait » : un bien `rented` sans bail recevait un bail daté de deux
 * mois, au loyer égal au prix du bien, et ses paiements ; un client sans activité recevait une
 * réservation `completed` créée trois jours plus tôt. Mesuré le 2026-10-25 : 66 % des loyers
 * encaissés de la base semée venaient de ces baux, dont 40 sur des biens À VENDRE au loyer moyen
 * de 53,6 M XOF. *Un correctif silencieux déplace le défaut du seeder vers les chiffres* : chaque
 * invariant ci-dessous se tient désormais à la source, dans le seeder qui écrit la donnée, et ce
 * vérificateur fait échouer `db:seed` en nommant ce qui ne tient pas.
 *
 * Il juge le jeu RÉALISTE : `YearOfActivitySeeder` le joue avant les cas limites et la couverture
 * des filtres, qui violent certains de ces invariants exprès (un loyer de 301 M XOF, un bien loué
 * sans bail).
 */
class ReferentialIntegrityChecker
{
    /** Écart toléré entre le loyer d'un bail et le prix affiché du bien loué, dans les deux sens. */
    public const ECART_LOYER_PRIX = 3;

    /**
     * Lève si un invariant ne tient pas. N'écrit rien.
     *
     * @throws RuntimeException
     */
    public function assertIntegrity(): void
    {
        $violations = array_filter($this->violations());

        if ($violations === []) {
            return;
        }

        $lignes = array_map(
            fn (string $invariant, int $nombre) => "  · {$invariant} : {$nombre}",
            array_keys($violations),
            $violations,
        );

        throw new RuntimeException(
            "Le jeu semé viole ses invariants — corrige le seeder qui écrit la donnée, pas ce vérificateur :\n"
            .implode("\n", $lignes),
        );
    }

    /**
     * Nombre de lignes fautives par invariant (0 = tenu).
     *
     * @return array<string, int>
     */
    public function violations(): array
    {
        return [
            'bail_de_location_sur_un_bien_a_vendre' => $this->bauxDeLocation()
                ->where('p.contract_type', ContractType::Sale->value)
                ->count(),
            'bail_residentiel_sur_un_bien_qui_n_est_pas_une_habitation' => $this->bauxDeLocation()
                ->where('l.type', LeaseType::ResidentialRent->value)
                ->whereNotIn('p.type', self::typesDeLaFamille(PropertyLabels::FAMILLE_HABITATION))
                ->count(),
            'loyer_hors_de_proportion_avec_le_prix_du_bien' => $this->bauxDeLocation()
                ->where('p.contract_type', ContractType::Rent->value)
                ->where('p.price', '>', 0)
                ->where(fn (Builder $q) => $q
                    ->whereRaw('l.monthly_rent > p.price * ?', [self::ECART_LOYER_PRIX])
                    ->orWhereRaw('l.monthly_rent < p.price / ?', [self::ECART_LOYER_PRIX]))
                ->count(),
            'facture_payee_sur_une_echeance_non_payee' => DB::table('invoices as i')
                ->join('lease_payments as lp', function ($join) {
                    $join->on('lp.lease_id', '=', 'i.invoiceable_id')
                        ->where('lp.payment_type', LeasePaymentType::Rent->value)
                        ->whereRaw("date_trunc('month', lp.period_start) = date_trunc('month', i.issue_date)");
                })
                ->where('i.invoiceable_type', (new Lease)->getMorphClass())
                ->where('i.status', InvoiceStatus::Paid->value)
                ->where('lp.status', '!=', PaymentStatus::Paid->value)
                ->count(),
            'reservation_terminee_avant_son_debut' => DB::table('bookings')
                ->where('status', BookingStatus::Completed->value)
                ->where('start_date', '>', now()->toDateString())
                ->count(),
            // TCK-2703 — une location porte sa période (`Property::avecPeriodeParDefaut`) : sans elle,
            // le bien sort de l'occupation et des filtres « au mois ».
            'bien_en_location_sans_periode' => DB::table('properties')
                ->where('contract_type', ContractType::Rent->value)
                ->whereNull('rent_period')
                ->count(),
            'bien_loue_sans_bail_actif' => DB::table('properties as p')
                ->where('p.status', PropertyStatus::Rented->value)
                ->whereNotExists(fn (Builder $q) => $q->from('leases as l')
                    ->whereColumn('l.property_id', 'p.id')
                    ->where('l.status', LeaseStatus::Active->value))
                ->count(),
            'bail_actif_sur_un_bien_qui_n_est_pas_loue' => DB::table('leases as l')
                ->join('properties as p', 'p.id', '=', 'l.property_id')
                ->where('l.status', LeaseStatus::Active->value)
                ->whereIn('l.type', self::typesDeLocation())
                ->where('p.status', '!=', PropertyStatus::Rented->value)
                ->count(),
            // TCK-2377 — le parcours se lit dans l'ordre du temps, et l'occupation d'un bien aussi.
            'bien_occupe_par_deux_baux_qui_se_chevauchent' => DB::table('leases as a')
                ->join('leases as b', fn ($join) => $join->on('b.property_id', '=', 'a.property_id')->whereColumn('b.id', '>', 'a.id'))
                ->where('a.status', '!=', LeaseStatus::Draft->value)
                ->where('b.status', '!=', LeaseStatus::Draft->value)
                ->whereRaw('a.start_date <= COALESCE(b.terminated_at::date, b.end_date)')
                ->whereRaw('b.start_date <= COALESCE(a.terminated_at::date, a.end_date)')
                ->distinct()
                ->count('a.property_id'),
            'bail_anterieur_a_son_bien' => DB::table('leases as l')
                ->join('properties as p', 'p.id', '=', 'l.property_id')
                ->whereRaw('l.start_date < p.created_at::date')
                ->count(),
            'visite_anterieure_a_son_bien' => DB::table('property_visits as v')
                ->join('properties as p', 'p.id', '=', 'v.property_id')
                ->whereColumn('v.scheduled_at', '<', 'p.created_at')
                ->count(),
            'reservation_anterieure_a_son_bien' => DB::table('bookings as b')
                ->join('properties as p', 'p.id', '=', 'b.property_id')
                ->whereColumn('b.created_at', '<', 'p.created_at')
                ->count(),
            'bail_expire_dont_la_fin_est_a_venir' => DB::table('leases')
                ->where('status', LeaseStatus::Expired->value)
                ->where('end_date', '>=', now()->toDateString())
                ->count(),
            'bail_actif_dont_la_fin_est_passee' => DB::table('leases')
                ->where('status', LeaseStatus::Active->value)
                ->where('end_date', '<', now()->toDateString())
                ->count(),
            'bail_renouvele_sans_successeur' => DB::table('leases as a')
                ->where('a.status', LeaseStatus::Renewed->value)
                ->whereNotExists(fn (Builder $q) => $q->from('leases as b')->whereColumn('b.renewed_from_lease_id', 'a.id'))
                ->count(),
            'locataire_qui_n_est_pas_converti' => DB::table('leases as l')
                ->join('customers as c', 'c.id', '=', 'l.tenant_id')
                ->where('l.status', '!=', LeaseStatus::Draft->value)
                ->where('c.pipeline_stage', '!=', CustomerPipelineStage::Converted->value)
                ->distinct()
                ->count('c.id'),
            'lead_qui_a_un_bail' => DB::table('leases as l')
                ->join('customers as c', 'c.id', '=', 'l.tenant_id')
                ->where('c.pipeline_stage', CustomerPipelineStage::Lead->value)
                ->distinct()
                ->count('c.id'),
            'avis_ecrit_par_le_personnel_ou_le_bailleur' => DB::table('reviews as r')
                ->join('properties as p', 'p.id', '=', 'r.reviewable_id')
                ->where('r.reviewable_type', (new Property)->getMorphClass())
                ->where(fn (Builder $q) => $q
                    ->whereColumn('r.author_id', 'p.user_id')
                    ->orWhereExists(fn (Builder $e) => $e->from('agent_profiles as ap')
                        ->whereColumn('ap.user_id', 'r.author_id')->whereColumn('ap.agency_id', 'p.agency_id'))
                    ->orWhereExists(fn (Builder $e) => $e->from('agency_admin_profiles as aa')
                        ->whereColumn('aa.user_id', 'r.author_id')->whereColumn('aa.agency_id', 'p.agency_id')))
                ->count(),
            'impaye_de_plus_de_90_jours_sur_un_bail_actif' => DB::table('lease_payments as lp')
                ->join('leases as l', 'l.id', '=', 'lp.lease_id')
                ->where('l.status', LeaseStatus::Active->value)
                ->where('lp.status', PaymentStatus::Late->value)
                ->where('lp.due_date', '<', now()->subDays(90)->toDateString())
                ->count(),
            'maintenance_sur_un_bien_non_bati' => DB::table('maintenance_requests as m')
                ->join('properties as p', 'p.id', '=', 'm.property_id')
                ->whereIn('p.type', self::typesDeLaFamille(PropertyLabels::FAMILLE_FONCIER))
                ->count(),
            'maintenance_demandee_ni_par_le_locataire_ni_par_le_bailleur' => DB::table('maintenance_requests as m')
                ->join('properties as p', 'p.id', '=', 'm.property_id')
                ->whereColumn('m.requester_id', '!=', 'p.user_id')
                ->whereNotExists(fn (Builder $q) => $q->from('leases as l')
                    ->join('customers as c', 'c.id', '=', 'l.tenant_id')
                    ->whereColumn('l.property_id', 'm.property_id')
                    ->whereColumn('c.user_id', 'm.requester_id'))
                ->count(),
            // TCK-2378 — un agent n'agit qu'entre son arrivée et son départ ; une agence individuelle
            // est une personne seule.
            'visite_menee_par_un_agent_absent' => $this->parUnAgentAbsent('property_visits', 'agent_id', 'scheduled_at'),
            'bail_suivi_par_un_agent_absent' => $this->parUnAgentAbsent('leases', 'agent_id', 'created_at'),
            'reservation_saisie_par_un_agent_absent' => $this->parUnAgentAbsent('bookings', 'created_by_id', 'created_at'),
            'agence_individuelle_avec_un_agent' => DB::table('agent_profiles as ap')
                ->join('agencies as a', 'a.id', '=', 'ap.agency_id')
                ->where('a.kind', AgencyKind::Individual->value)
                ->count(),
            // TCK-2379 — les tables des fonctionnalités livrées tiennent les règles de leur service.
            'lot_de_credits_hors_du_grand_livre' => count(app(CreditLedger::class)->invariantViolations()),
            'solde_de_credits_different_de_ses_mouvements' => DB::table('credit_lots as l')
                ->groupBy('l.agency_id')
                ->havingRaw('SUM(l.remaining_amount) <> (SELECT COALESCE(SUM(m.amount), 0) FROM credit_movements m WHERE m.agency_id = l.agency_id)')
                ->pluck('l.agency_id')
                ->count(),
            'commission_qui_ne_se_recalcule_pas' => DB::table('commission_entries as e')
                ->join('leases as l', 'l.id', '=', 'e.lease_id')
                ->where(fn ($q) => $q->whereColumn('e.base_amount', '<>', 'l.commission_amount')
                    ->orWhereRaw('e.amount <> FLOOR(ROUND(e.base_amount * e.share_percent / 100, 6))'))
                ->count(),
            'commission_sur_un_renouvellement' => DB::table('commission_entries as e')
                ->join('leases as l', 'l.id', '=', 'e.lease_id')
                ->whereNotNull('l.renewed_from_lease_id')
                ->count(),
            'bail_fige_sans_ses_deux_signatures' => DB::table('leases as l')
                ->whereNotNull('l.contract_sha256')
                ->whereNull('l.renewed_from_lease_id')
                ->where('l.status', '<>', LeaseStatus::Draft->value)
                ->whereRaw('(SELECT COUNT(DISTINCT s.role) FROM lease_signatures s WHERE s.lease_id = l.id AND s.document_sha256 = l.contract_sha256) < 2')
                ->count(),
            'signature_sur_un_brouillon' => DB::table('lease_signatures as s')
                ->join('leases as l', 'l.id', '=', 's.lease_id')
                ->where('l.status', LeaseStatus::Draft->value)
                ->count(),
            'vedette_dont_les_tranches_ne_font_pas_le_total' => DB::table('property_boosts as b')
                ->where('b.kind', BoostKind::Featured->value)
                ->whereRaw('((SELECT COUNT(*) FROM property_boost_tranches t WHERE t.property_boost_id = b.id) = 0
                    OR b.price_credits <> (SELECT COALESCE(SUM(t.price_credits), 0) FROM property_boost_tranches t WHERE t.property_boost_id = b.id)
                    OR b.duration_days <> (SELECT COALESCE(SUM(t.duration_days), 0) FROM property_boost_tranches t WHERE t.property_boost_id = b.id))')
                ->count(),
            // Une ligne par jour, sans trou, de son premier jour à la veille (ou à sa fin) ; aucune hors de
            // sa période. Le dernier jour peut manquer : un seed qui passe minuit l'a écrit la veille, comme
            // l'application avant le versement de la nuit — mesuré le 2026-10-26, 4 Vedettes en cours.
            // « Aujourd'hui » est celui de l'application (`now()`), comme partout ici, jamais `CURRENT_DATE`
            // (ni dans l'invariant suivant) :
            // sous une horloge figée, PostgreSQL rend la vraie date et le seed n'a pas pu écrire ces jours-là
            // (TCK-2396 : 16 violations au 2026-10-27 pour un seed figé au 2026-10-25).
            'vedette_sans_une_statistique_par_jour' => DB::table('property_boosts as b')
                ->leftJoinSub(
                    DB::table('property_boost_daily_stats')->selectRaw('property_boost_id, COUNT(*) AS n, MIN(date) AS lo, MAX(date) AS hi')->groupBy('property_boost_id'),
                    's', 's.property_boost_id', '=', 'b.id',
                )
                ->where('b.kind', BoostKind::Featured->value)
                ->whereRaw('CASE WHEN s.n IS NULL
                    THEN LEAST(COALESCE(b.ended_at::date, CAST(? AS date) - 1), CAST(? AS date) - 1) > b.starts_at::date
                    ELSE s.lo <> b.starts_at::date OR s.n <> s.hi - s.lo + 1
                        OR s.hi < LEAST(COALESCE(b.ended_at::date, CAST(? AS date) - 1), CAST(? AS date) - 1) - 1
                    END', array_fill(0, 4, now()->toDateString()))
                ->count(),
            'statistique_hors_de_la_periode_de_sa_vedette' => DB::table('property_boost_daily_stats as d')
                ->join('property_boosts as b', 'b.id', '=', 'd.property_boost_id')
                ->where(fn ($q) => $q->whereRaw('d.date < b.starts_at::date')->orWhereRaw('d.date > COALESCE(b.ended_at::date, CAST(? AS date))', [now()->toDateString()]))
                ->count(),
            'indisponibilite_sur_une_reservation_confirmee' => DB::table('property_unavailabilities as u')
                ->join('bookings as b', 'b.property_id', '=', 'u.property_id')
                ->where('b.status', BookingStatus::Confirmed->value)
                // TCK-2579 (ADR-0102 §3) — seul un SÉJOUR occupe des nuits : la règle que tient
                // `PropertyAvailabilityService` (et le blocage manuel qui la lit). Une candidature
                // confirmée datée n'empêche plus de bloquer ces dates.
                ->where('b.kind', BookingKind::Stay->value)
                ->whereColumn('b.start_date', '<', 'u.ends_on')
                ->whereColumn('b.end_date', '>', 'u.starts_on')
                ->count(),
            'demande_convertie_apres_sa_fiche' => DB::table('property_contact_leads as d')
                ->join('customers as c', 'c.id', '=', 'd.customer_id')
                ->whereColumn('d.created_at', '>', 'c.created_at')
                ->count(),
            'reversement_vers_une_destination_non_verifiee' => DB::table('payouts as p')
                ->whereNotNull('p.payout_method_id')
                ->whereNotExists(fn ($q) => $q->select(DB::raw(1))->from('payout_method_verifications as v')
                    ->whereColumn('v.payout_method_id', 'p.payout_method_id')
                    ->whereColumn('v.agency_id', 'p.agency_id'))
                ->count(),
            // TCK-2381 — le rapprochement, la reprise et la métrique plateforme se recalculent depuis
            // ce qu'ils désignent.
            'ligne_rapprochee_sans_paiement_du_meme_montant' => $this->lignesRapprocheesFausses(),
            'reprise_superieure_a_ce_que_le_reversement_a_pris' => $this->reprisesHorsDuReversement(),
            'metrique_du_jour_qui_ne_se_recalcule_pas' => $this->metriquesFausses(),
        ];
    }

    /** Écart toléré entre la date d'une ligne de relevé et celle du paiement qu'elle rapproche, en jours. */
    public const ECART_RAPPROCHEMENT_JOURS = 7;

    /**
     * Les lignes de relevé confirmées dont le paiement désigné n'existe pas, n'a pas le montant que la
     * ligne porte (celui que `ReconciliationManager` attend : `expectedBankAmount()`, le net d'un
     * reversement), est daté à plus de {@see self::ECART_RAPPROCHEMENT_JOURS} jours, ou ne désigne pas
     * la ligne en retour.
     */
    private function lignesRapprocheesFausses(): int
    {
        $fausses = 0;
        BankStatementLine::query()
            ->where('match_status', BankStatementLineMatchStatus::Confirmed->value)
            ->with('matchedPayment')
            ->chunkById(500, function ($lignes) use (&$fausses): void {
                foreach ($lignes as $ligne) {
                    $paiement = $ligne->matchedPayment;
                    $tardive = $ligne->matched_part === LeasePayment::PART_LATE_FEE;
                    $doublon = DoublonsARapprocher::entree($paiement, $ligne->matched_part);
                    [$attendu, $date, $retour] = match (true) {
                        $doublon !== null => [(float) $doublon['amount'], $doublon['at'], $doublon['bank_statement_line_id'] ?? null],
                        $paiement instanceof LeasePayment && $tardive => [$paiement->expectedLateFeeBankAmount(), $paiement->late_fee_paid_at, $paiement->late_fee_bank_statement_line_id],
                        $paiement instanceof LeasePayment => [$paiement->expectedBankAmount(), $paiement->paid_at, $paiement->bank_statement_line_id],
                        $paiement instanceof Payout, $paiement instanceof PlatformPayout => [(float) $paiement->net_amount, $paiement->processed_at, $paiement->bank_statement_line_id],
                        $paiement instanceof Invoice => [(float) $paiement->total_amount, $paiement->issue_date, $paiement->bank_statement_line_id],
                        $paiement !== null => [(float) $paiement->amount, $paiement->paid_at, $paiement->bank_statement_line_id],
                        default => [null, null, null],
                    };
                    if ($attendu === null || $date === null
                        || abs((float) $ligne->amount - $attendu) >= 0.01
                        || abs($ligne->posted_at->startOfDay()->diffInDays(Carbon::parse($date)->startOfDay())) > self::ECART_RAPPROCHEMENT_JOURS
                        || (int) $retour !== (int) $ligne->id) {
                        $fausses++;
                    }
                }
            });

        return $fausses;
    }

    /**
     * Les reprises dont la base dépasse ce que leur reversement source a pris de la pièce remboursée :
     * la copie de la ligne au pivot (part `payment`), ou celle de la pénalité (part `late_fee`) — et
     * celles dont la pièce n'est pas portée par ce reversement.
     */
    private function reprisesHorsDuReversement(): int
    {
        $pris = fn (string $pivot, string $colonne, string $classe) => fn (Builder $q) => $q->select(DB::raw(1))->from("{$pivot} as x")
            ->whereColumn('x.payout_id', 'c.source_payout_id')
            ->whereColumn("x.{$colonne}", 'c.refunded_payment_id')
            ->where('c.refunded_payment_type', $classe)
            ->whereRaw('x.amount >= (SELECT SUM(c2.refund_amount) FROM payout_clawbacks c2 WHERE c2.source_payout_id = c.source_payout_id AND c2.refunded_payment_type = c.refunded_payment_type AND c2.refunded_payment_id = c.refunded_payment_id AND c2.part = c.part)');

        return DB::table('payout_clawbacks as c')
            ->where(fn (Builder $q) => $q
                ->where(fn (Builder $p) => $p->where('c.part', 'payment')
                    ->whereNotExists($pris('payout_lease_payment', 'lease_payment_id', LeasePayment::class))
                    ->whereNotExists($pris('payout_booking_payment', 'booking_payment_id', BookingPayment::class))
                    // P355.01 — une facture reversée porte sa copie, sans pivot.
                    ->whereNotExists(fn (Builder $x) => $x->select(DB::raw(1))->from('invoices as i')
                        ->where('c.refunded_payment_type', Invoice::class)
                        ->whereColumn('i.id', 'c.refunded_payment_id')
                        ->whereColumn('i.landlord_payout_id', 'c.source_payout_id')
                        ->whereRaw('i.landlord_payout_amount >= c.refund_amount')))
                ->orWhere(fn (Builder $p) => $p->where('c.part', 'late_fee')
                    ->whereNotExists(fn (Builder $x) => $x->select(DB::raw(1))->from('lease_payments as lp')
                        ->whereColumn('lp.id', 'c.refunded_payment_id')
                        ->whereColumn('lp.late_fee_payout_id', 'c.source_payout_id')
                        ->whereRaw('lp.late_fee_payout_amount >= c.refund_amount'))))
            ->count();
    }

    /** Les instantanés dont l'encaissé ou les frais du jour ne se recalculent pas depuis les paiements semés. */
    private function metriquesFausses(): int
    {
        $snapshotter = app(PlatformMetricsSnapshotter::class);

        return DB::table('platform_metrics_daily')->orderBy('date')->get(['date', 'gmv_amount', 'platform_fees_amount'])
            ->filter(function (object $ligne) use ($snapshotter): bool {
                $jour = Carbon::parse($ligne->date)->startOfDay();
                $flux = $snapshotter->flowsBetween($jour, $jour->copy()->endOfDay());

                return abs($flux['gmv'] - (float) $ligne->gmv_amount) >= 0.01
                    || abs($flux['fees'] - (float) $ligne->platform_fees_amount) >= 0.01;
            })
            ->count();
    }

    /** Les lignes de `$table` dont l'agent n'était pas encore arrivé, ou déjà parti, à leur date. */
    private function parUnAgentAbsent(string $table, string $colonneAgent, string $colonneDate): int
    {
        return DB::table("{$table} as t")
            ->join('users as u', 'u.id', '=', "t.{$colonneAgent}")
            ->where(fn (Builder $q) => $q
                ->whereColumn('u.created_at', '>', "t.{$colonneDate}")
                ->orWhereExists(fn (Builder $e) => $e->from('agent_profiles as ap')
                    ->whereColumn('ap.user_id', 'u.id')
                    ->where('ap.status', AgentProfileStatus::Suspended->value)
                    ->whereColumn('ap.updated_at', '<=', "t.{$colonneDate}")))
            ->count();
    }

    private function bauxDeLocation(): Builder
    {
        return DB::table('leases as l')
            ->join('properties as p', 'p.id', '=', 'l.property_id')
            ->whereIn('l.type', self::typesDeLocation());
    }

    /** @return list<string> */
    private static function typesDeLocation(): array
    {
        return [LeaseType::ResidentialRent->value, LeaseType::CommercialRent->value, LeaseType::SeasonalRent->value];
    }

    /** @return list<string> */
    public static function typesDeLaFamille(string $famille): array
    {
        return array_keys(array_filter(PropertyLabels::FAMILLES, fn (string $f) => $f === $famille));
    }
}
