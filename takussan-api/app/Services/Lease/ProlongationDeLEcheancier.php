<?php

namespace App\Services\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\LeaseRentReview;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Model\NotificationService;
use App\Services\Property\PrimaryPropertyContact;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3627 (P299.03 ; ADR-0039, amendement du 2026-12-25) — un bail sans date de fin garde douze mois de loyers à venir.
 * L'activation en écrit douze et rien ne les suivait : au treizième mois, plus d'échéance, donc ni relance, ni lien de
 * paiement, ni impayé.
 *
 * Un bail déjà à court reprend au mois courant. Les mois passés sans loyer ne sont jamais créés d'office : ils sont
 * signalés une fois à l'agence, et tracés sur le bail (`lease_schedule_gap`), trace qui empêche un second avis. L'agence émet
 * ceux qui sont dus ({@see LoyersManquants}, TCK-3758).
 */
class ProlongationDeLEcheancier
{
    public const MOIS_A_VENIR = 12;

    public const TRACE_DU_TROU = 'lease_schedule_gap';

    public function __construct(private readonly NotificationService $notifications) {}

    /**
     * Les baux dont un loyer manque peut-être avant l'horizon ; chacun est rejugé sous son verrou.
     *
     * @return Builder<Lease>
     */
    public function candidats(): Builder
    {
        $dernierMoisCouvert = LeasePayment::withTrashed()
            ->selectRaw('MAX(COALESCE(period_end, due_date))')
            ->whereColumn('lease_id', 'leases.id')
            ->where('payment_type', LeasePaymentType::Rent->value);

        return Lease::query()
            ->whereIn('status', Lease::ONGOING_STATUSES)
            ->where('type', '!=', LeaseType::Sale->value)
            ->whereNull('end_date')
            ->where('monthly_rent', '>', 0)
            // La règle de `GestesDuBail::echeancierEmis` : un bail sans échéancier attend sa génération, pas sa suite.
            ->whereHas('payments', fn (Builder $q) => $q
                ->where('payment_type', LeasePaymentType::Rent->value)
                ->where('status', '!=', PaymentStatus::Cancelled->value))
            ->where($dernierMoisCouvert, '<', $this->horizon()->toDateString());
    }

    /** @return int le nombre de loyers écrits */
    public function prolonger(int $bailId): int
    {
        [$ecrits, $bail, $manquants] = DB::transaction(function () use ($bailId): array {
            $bail = $this->candidats()->whereKey($bailId)->lockForUpdate()->first();
            if ($bail === null) {
                return [0, null, []];
            }
            $couverts = self::moisCouverts($bail);
            $ecrits = $this->ecrireLaSuite($bail, $couverts);

            return [$ecrits, $bail, $this->tracerLeTrou($bail, $couverts)];
        });

        // Après le COMMIT : un avis qui échoue est rapporté, il n'annule pas les loyers écrits.
        if ($manquants !== []) {
            rescue(fn () => $this->signaler($bail, $manquants));
        }

        return $ecrits;
    }

    /** @param  list<string>  $couverts */
    private function ecrireLaSuite(Lease $bail, array $couverts): int
    {
        $periode = EcheanceDuMois::moisParPeriode($bail);
        $moisCourant = CarbonImmutable::today()->startOfMonth();
        $fin = BauxEnCours::finEffective($bail);
        $debut = CarbonImmutable::parse(end($couverts))->addMonth();
        $ecrits = 0;

        for (; ; $debut = $debut->addMonths($periode)) {
            $suivante = $debut->addMonths($periode);
            if ($suivante->lte($moisCourant)) {
                continue;
            }
            // Une période déjà entamée ne facture que ses mois restants : les autres sont signalés, pas créés.
            $premierMois = $debut->max($moisCourant);
            $jour = $premierMois->day(min(LeaseDefaults::jourDePaiement($bail), $premierMois->daysInMonth));
            if ($jour->gte($this->horizon()) || ($fin !== null && $jour->gt($fin))) {
                return $ecrits;
            }
            $dernierMois = $suivante->subMonth();
            if ($fin !== null) {
                $dernierMois = $dernierMois->min(CarbonImmutable::parse($fin)->startOfMonth());
            }

            EcheanceDuMois::ecrire(
                $bail,
                // Jamais dû avant d'avoir été demandé : la pénalité et les relances comptent depuis cette date.
                $jour->max(CarbonImmutable::today()),
                $premierMois,
                (int) $premierMois->diffInMonths($dernierMois) + 1,
                self::loyerEnVigueurLe($bail, $premierMois),
            );
            $ecrits++;
        }
    }

    /**
     * Les mois qu'un loyer couvre, annulé ou supprimé compris : l'agence l'a retiré, la tâche ne le remet pas.
     *
     * @return list<string> premiers jours de mois, du plus ancien au plus récent
     */
    public static function moisCouverts(Lease $bail): array
    {
        $mois = [];
        $loyers = $bail->payments()->withTrashed()
            ->where('payment_type', LeasePaymentType::Rent->value)
            ->get(['id', 'due_date', 'period_start', 'period_end']);
        foreach ($loyers as $loyer) {
            $dernier = CarbonImmutable::parse($loyer->period_end ?? $loyer->due_date)->startOfMonth();
            for ($m = CarbonImmutable::parse($loyer->period_start ?? $loyer->due_date)->startOfMonth(); $m->lte($dernier); $m = $m->addMonth()) {
                $mois[$m->toDateString()] = true;
            }
        }
        ksort($mois);

        return array_keys($mois);
    }

    /**
     * Le loyer du bail, sauf pour une période antérieure à la date d'effet d'une révision déjà enregistrée : la règle de
     * `RentReviewService::rewriteUpcomingRentPayments`, relue dans `lease_rent_reviews`.
     */
    public static function loyerEnVigueurLe(Lease $bail, CarbonImmutable $debutDePeriode): float
    {
        $loyer = (float) $bail->monthly_rent;
        $revisions = LeaseRentReview::query()->where('lease_id', $bail->id)->orderByDesc('id')->get(['id', 'effective_date', 'old_rent']);
        foreach ($revisions as $revision) {
            if ($revision->effective_date->toDateString() <= $debutDePeriode->toDateString()) {
                break;
            }
            $loyer = (float) $revision->old_rent;
        }

        return $loyer;
    }

    /**
     * Les mois passés sans loyer, entre le premier loyer connu et le mois courant, pas encore signalés.
     *
     * @param  list<string>  $couverts
     * @return list<string> des mois `Y-m`
     */
    private function tracerLeTrou(Lease $bail, array $couverts): array
    {
        $passes = [];
        $moisCourant = CarbonImmutable::today()->startOfMonth();
        for ($m = CarbonImmutable::parse($couverts[0]); $m->lt($moisCourant); $m = $m->addMonth()) {
            $passes[] = $m->toDateString();
        }
        // ADR-0152 — un mois déclaré réglé avant Takussan n'est pas un mois sans loyer.
        $regleJusquA = RepriseDuBail::dernierMoisRegle($bail);
        $passes = array_values(array_filter($passes, fn (string $jour): bool => $regleJusquA === null || $jour > $regleJusquA->toDateString()));
        $manquants = array_map(fn (string $jour): string => substr($jour, 0, 7), array_values(array_diff($passes, $couverts)));
        $dejaDits = $bail->unbilled_months ?? [];
        $neufs = array_values(array_diff($manquants, $dejaDits));
        if ($neufs !== []) {
            // TCK-4093 (P393.02, ADR-0175) — sur le bail, sans événement : la ligne du journal, purgée, ne sert plus que d'historique.
            $bail->forceFill(['unbilled_months' => [...$dejaDits, ...$neufs]])->saveQuietly();
            activity('Lease')->performedOn($bail)->withProperties(['months' => $neufs])->event(self::TRACE_DU_TROU)->log(self::TRACE_DU_TROU);
        }

        return $neufs;
    }

    /** @param  list<string>  $manquants */
    private function signaler(Lease $bail, array $manquants): void
    {
        $bail->loadMissing(['property', 'landlord']);
        $destinataires = AdminsDeLAgence::destinataires($bail->agency_id);
        // Un bail sans agence n'a que son bailleur pour le lire.
        if ($bail->agency_id === null && PrimaryPropertyContact::joignable($bail->landlord)) {
            $destinataires = collect([$bail->landlord]);
        }

        foreach ($destinataires as $destinataire) {
            $this->notifications->send($destinataire, NotificationCode::LeaseScheduleGap, [
                'count' => count($manquants),
                'reference' => $bail->reference_number,
                'property' => $bail->property?->title,
                'from' => $manquants[0],
                'to' => end($manquants),
            ], NotificationTarget::of('lease', $bail->id));
        }
    }

    private function horizon(): CarbonImmutable
    {
        return CarbonImmutable::today()->addMonthsNoOverflow(self::MOIS_A_VENIR);
    }
}
