<?php

namespace App\Services\Webhooks;

use App\Models\Integration;
use App\Models\IntegrationWebhookLog;
use App\Models\LeasePayment;
use App\Services\Payments\Drivers\LemonSqueezyDriver;
use App\Services\Payments\Dto\PaymentEvent;
use App\Services\Payments\Dto\WebhookAuthority;
use App\Services\Payments\PaymentDates;
use App\Services\Payments\PaymentGatewayService;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\Eloquent\Builder;

/**
 * TCK-3486 (P294.01, ADR-0147, point 3) — les échéances dont un paiement a été reçu, authentifié, et n'est pas traité : elles
 * ne prennent ni pénalité ni relance. Refusé par un arrêt complet ({@see WebhookJournal::authenticated()}), jusqu'à son
 * rejeu ; en échec pour tout autre motif (TCK-3737, P315.03, amendement du 2026-12-25), pendant {@see self::JOURS_PROTEGES}
 * jours après sa première réception : une ligne jamais rejouée ne protège pas sans fin.
 *
 * L'échéance est celle que le rejeu solderait : même rapprochement, même autorité ({@see PaymentGatewayService}).
 */
class PaiementsEnAttenteDeRejeu
{
    public const JOURS_PROTEGES = 7;

    private const REFUS_POUR_MAINTENANCE = 'maintenance.in_progress';

    public function __construct(private readonly PaymentGatewayService $gateway) {}

    /** @return list<int> */
    public function echeances(): array
    {
        $ids = [];
        $depuis = now()->subDays(self::JOURS_PROTEGES);
        $lignes = IntegrationWebhookLog::query()
            ->where('channel', IntegrationWebhookLog::CHANNEL_PAYMENT)
            ->where('status', IntegrationWebhookLog::STATUS_FAILED)
            ->where(fn (Builder $q) => $q->where('error_code', self::REFUS_POUR_MAINTENANCE)->orWhere('created_at', '>', $depuis))
            ->where('event_type', PaymentEvent::TYPE_PAID)
            ->whereNotNull('authenticated_at')
            ->whereNotNull('external_id')
            ->orderBy('id')
            ->with('integration')
            ->lazy(100);

        foreach ($lignes as $ligne) {
            if (! $ligne->integration instanceof Integration) {
                continue;
            }
            $autorite = WebhookAuthority::of($ligne->integration);
            // Chaque nouvel essai du fournisseur ouvre une ligne : les sept jours courent de la première.
            if ($ligne->error_code !== self::REFUS_POUR_MAINTENANCE
                && PaymentDates::firstReceivedAt($ligne->provider, PaymentEvent::TYPE_PAID, (string) $ligne->external_id, $autorite)->lte($depuis)) {
                continue;
            }
            $evenement = (new PaymentEvent($ligne->provider, PaymentEvent::TYPE_PAID, (string) $ligne->external_id, [
                'custom_data' => $this->customData($ligne),
            ]))->authenticatedBy($autorite);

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
