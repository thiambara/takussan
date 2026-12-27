<?php

namespace App\Observers;

use App\Models\Enums\Currency;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\ServiceProviderBillStatus;
use App\Models\MaintenanceRequest;
use App\Models\ServiceProviderBill;
use App\Services\Maintenance\CurrencyUnit;
use App\Services\Maintenance\ReopenedRequestBills;
use Illuminate\Contracts\Events\ShouldHandleEventsAfterCommit;
use Illuminate\Support\Str;

/**
 * TCK-594 (ADR-0039 §8) — une intervention terminée par un prestataire produit sa facture.
 *
 * Au passage à `completed`, avec un prestataire assigné et un montant > 0 — le coût réel s'il est
 * fourni, sinon le devis APPROUVÉ (décidé, sans motif de rejet) —, une facture
 * `pending_validation`. Sans exception attendue (piège PostgreSQL n° 1) : `insertOrIgnore` contre
 * l'index unique partiel `sp_bills_one_open_per_request`, si bien qu'un second passage par
 * `completed` n'en crée pas de seconde. Après le commit : une transaction annulée ne facture rien.
 *
 * TCK-2270 (P224.01 à P224.03, ADR-0039 § 8, amendement du 2026-10-25) — la facture suit le
 * travail rendu : quand la demande QUITTE `completed`/`closed` (contestation) ou ENTRE en
 * `cancelled`, sa facture ouverte est annulée ou, déjà engagée, gardée avec un avis à l'agence
 * ({@see ReopenedRequestBills}). Le second passage par `completed` ne trouve donc plus de facture
 * ouverte non engagée : il en fait naître une neuve, au coût et au prestataire du moment.
 */
class MaintenanceRequestObserver implements ShouldHandleEventsAfterCommit
{
    public function updated(MaintenanceRequest $request): void
    {
        if (! $request->wasChanged('status')) {
            return;
        }

        if ($request->status === MaintenanceStatus::Completed) {
            $this->bill($request);

            return;
        }

        if ($this->leftTheRenderedWork($request) || $request->status === MaintenanceStatus::Cancelled) {
            app(ReopenedRequestBills::class)->settle($request);
        }
    }

    private function leftTheRenderedWork(MaintenanceRequest $request): bool
    {
        $previous = $request->getPrevious()['status'] ?? null;
        $previous = $previous instanceof MaintenanceStatus ? $previous : MaintenanceStatus::tryFrom((string) $previous);

        return in_array($previous, ServiceProviderBill::BILLABLE_REQUEST_STATUSES, true)
            && ! in_array($request->status, ServiceProviderBill::BILLABLE_REQUEST_STATUSES, true);
    }

    public function created(MaintenanceRequest $request): void
    {
        if ($request->status === MaintenanceStatus::Completed) {
            $this->bill($request);
        }
    }

    private function bill(MaintenanceRequest $request): void
    {
        if ($request->assigned_to === null) {
            return;
        }

        $quote = $request->quote_decision_at !== null && $request->quote_rejection_reason === null
            ? (float) ($request->quote_amount ?? 0)
            : 0.0;
        $actual = (float) ($request->actual_cost ?? 0);
        $amount = $actual > 0 ? $actual : $quote;
        if ($amount <= 0) {
            return;
        }

        // TCK-3249 — corbeille comprise : la facture d'un bien supprimé garde son agence.
        $property = $request->property()->withTrashed()->first(['id', 'agency_id']);
        $now = now();
        $currency = CurrencyUnit::of($request)->value;

        ServiceProviderBill::query()->insertOrIgnore([
            'maintenance_request_id' => $request->id,
            'agency_id' => $property?->agency_id,
            'property_id' => $property?->id,
            'provider_id' => $request->assigned_to,
            'reference_number' => 'SPB-'.$now->format('Ym').'-'.strtoupper(Str::random(8)),
            // VERIF-594 m-3 — à l'unité de la devise, comme `PayoutCalculator::round` : 60 000,6 XOF
            // payés au prestataire et 60 001 débités au bailleur divergeaient.
            'amount' => round($amount, Currency::decimalPlacesOf($currency), PHP_ROUND_HALF_UP),
            'currency' => $currency,
            'exceeds_quote' => $quote > 0 && $actual > $quote,
            // TCK-2911 (ADR-0120 § 1) — « À facturer » : le prestataire l'envoie par « Facturer ».
            'status' => ServiceProviderBillStatus::Draft->value,
            'rechargeable_to_landlord' => true,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }
}
