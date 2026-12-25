<?php

namespace App\Services\Maintenance;

use App\Models\Enums\PayoutStatus;
use App\Models\Enums\ServiceProviderBillStatus;
use App\Models\Payout;
use App\Models\ServiceProviderBill;
use App\Models\User;
use App\Policies\ServiceProviderBillPolicy;

/**
 * P257.12 (TCK-3135, ADR-0139) — ce que le lecteur peut faire MAINTENANT d'une facture d'intervention : la
 * valider, la rejeter, payer son prestataire, changer sa refacturation au bailleur (`recharge`, TCK-3704), et
 * pour son prestataire l'envoyer ou, rejetée, la renvoyer (`submit`, TCK-3706). L'écran le refaisait sur le seul statut : il offrait « Payer »
 * sur une facture déjà en reversement (409), et « Valider » à l'admin qui en est le prestataire (403).
 *
 * Le verdict est celui de l'écriture (`ServiceProviderBillController::decide`, `PayoutService::createForBill`),
 * qui rejuge sous verrou avec les mêmes sources : la policy ({@see ServiceProviderBillPolicy::manage()}), le
 * prestataire qui ne tient aucun geste sur sa facture (ADR-0039 § 4), le travail rendu
 * ({@see ServiceProviderBill::scopeWhereRequestBillable()}) et le reversement vivant
 * ({@see PayoutStatus::holdingItems()}). `GestesDeLaFactureDInterventionTest` compare les deux, état par état.
 */
final class GestesDeLaFactureDIntervention
{
    /** @return array{validate: bool, reject: bool, pay: bool, recharge: bool, submit: bool} */
    public function pour(User $lecteur, ServiceProviderBill $facture): array
    {
        $id = (int) $facture->getKey();

        return $this->pourLaPage($lecteur, [$id])[$id];
    }

    /**
     * Les factures sont relues par leur clé : la ligne d'une liste réduite (`fields[service_provider_bills]=…`)
     * ne porte pas forcément les colonnes dont le verdict dépend.
     *
     * @param  list<int>  $ids
     * @return array<int, array{validate: bool, reject: bool, pay: bool, recharge: bool, submit: bool}>
     */
    public function pourLaPage(User $lecteur, array $ids): array
    {
        $aucun = ['validate' => false, 'reject' => false, 'pay' => false, 'recharge' => false, 'submit' => false];
        $gestes = array_fill_keys($ids, $aucun);

        $aEnvoyer = ServiceProviderBill::query()->whereKey($ids)->where('provider_id', $lecteur->id)->whereRequestBillable()
            ->where(fn ($q) => $q->where('status', ServiceProviderBillStatus::Draft->value)
                ->orWhere(fn ($q) => $q->where('status', ServiceProviderBillStatus::Rejected->value)->whereNot(fn ($q) => $q->whereReplaced())))
            ->pluck('id');
        foreach ($aEnvoyer as $id) {
            $gestes[(int) $id]['submit'] = true;
        }

        // La capacité ne dépend que de l'agence : jugée une fois par agence de la page.
        $gerees = [];
        $aJuger = ServiceProviderBill::query()->whereKey($ids)
            ->whereIn('status', [ServiceProviderBillStatus::PendingValidation->value, ...array_column(ServiceProviderBill::CHARGED_TO_LANDLORD_STATUSES, 'value')])
            ->where(fn ($q) => $q->whereNull('provider_id')->orWhere('provider_id', '!=', $lecteur->id))
            ->get(['id', 'agency_id', 'status', 'imputed_payout_id'])
            ->filter(function (ServiceProviderBill $facture) use ($lecteur, &$gerees): bool {
                return $gerees[(int) $facture->agency_id] ??= $lecteur->can('manage', $facture);
            });
        if ($aJuger->isEmpty()) {
            return $gestes;
        }

        $travailRendu = ServiceProviderBill::query()->whereKey($aJuger->modelKeys())->whereRequestBillable()->pluck('id')->flip();
        $enReversement = Payout::query()->whereIn('service_provider_bill_id', $aJuger->modelKeys())
            ->whereIn('status', array_map(fn (PayoutStatus $s) => $s->value, PayoutStatus::holdingItems()))
            ->pluck('service_provider_bill_id')->flip();

        foreach ($aJuger as $facture) {
            $id = (int) $facture->id;
            $enAttente = $facture->status === ServiceProviderBillStatus::PendingValidation;
            $gestes[$id] = [
                'validate' => $enAttente && $travailRendu->has($id),
                'reject' => $enAttente,
                'pay' => $facture->status === ServiceProviderBillStatus::Validated && $travailRendu->has($id) && ! $enReversement->has($id),
                'recharge' => ! $enAttente && $facture->imputed_payout_id === null,
                'submit' => false,
            ];
        }

        return $gestes;
    }
}
