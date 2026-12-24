<?php

namespace App\Services\Webhooks;

use App\Models\Integration;
use App\Models\IntegrationWebhookLog;
use App\Models\LeasePayment;
use App\Services\Payments\Drivers\LemonSqueezyDriver;
use App\Services\Payments\Dto\PaymentEvent;
use App\Services\Payments\Dto\WebhookAuthority;
use App\Services\Payments\PaymentGatewayService;
use Illuminate\Contracts\Encryption\DecryptException;

/**
 * TCK-3486 (P294.01, ADR-0147, point 3) — les échéances dont un paiement a été reçu, authentifié, puis refusé par un arrêt
 * complet ({@see WebhookJournal::authenticated()}) : tant que la ligne attend son rejeu, elles ne prennent ni pénalité ni
 * relance.
 *
 * L'échéance est celle que le rejeu solderait : même rapprochement, même autorité ({@see PaymentGatewayService}).
 */
class PaiementsEnAttenteDeRejeu
{
    public function __construct(private readonly PaymentGatewayService $gateway) {}

    /** @return list<int> */
    public function echeances(): array
    {
        $ids = [];
        $lignes = IntegrationWebhookLog::query()
            ->where('channel', IntegrationWebhookLog::CHANNEL_PAYMENT)
            ->where('status', IntegrationWebhookLog::STATUS_FAILED)
            ->where('error_code', 'maintenance.in_progress')
            ->where('event_type', PaymentEvent::TYPE_PAID)
            ->whereNotNull('external_id')
            ->orderBy('id')
            ->with('integration')
            ->lazy(100);

        foreach ($lignes as $ligne) {
            if (! $ligne->integration instanceof Integration) {
                continue;
            }
            $evenement = (new PaymentEvent($ligne->provider, PaymentEvent::TYPE_PAID, (string) $ligne->external_id, [
                'custom_data' => $this->customData($ligne),
            ]))->authenticatedBy(WebhookAuthority::of($ligne->integration));

            foreach ($this->gateway->payablesDesignesPar($evenement) as $payable) {
                if ($payable instanceof LeasePayment) {
                    $ids[] = (int) $payable->getKey();
                }
            }
        }

        return array_values(array_unique($ids));
    }

    /**
     * Le seul fournisseur qui désigne le payable dans le corps. Un corps que la clé d'aujourd'hui ne déchiffre plus ne se
     * rejoue pas : il ne désigne rien.
     *
     * @return array<string, mixed>
     */
    private function customData(IntegrationWebhookLog $ligne): array
    {
        if ($ligne->provider !== LemonSqueezyDriver::PROVIDER) {
            return [];
        }
        try {
            $corps = json_decode((string) $ligne->body, true);
        } catch (DecryptException) {
            return [];
        }

        return is_array($corps) ? LemonSqueezyDriver::customData($corps) : [];
    }
}
