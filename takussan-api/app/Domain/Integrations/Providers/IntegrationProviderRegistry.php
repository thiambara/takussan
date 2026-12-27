<?php

namespace App\Domain\Integrations\Providers;

class IntegrationProviderRegistry
{
    /** @var list<string> */
    public const GENERIC_KEYS = ['sms_orange', 'sms_mtarget', 'sms_lafricamobile', 'whatsapp_cloud', 'mailgun'];

    /**
     * TCK-3450 (P292.06) — l'état rendu pour une ligne dont la clé n'est plus au registre (`sms`, `mail`) : aucun code
     * ne la lit, donc ni « saine » ni « en échec ». Un état de sortie : `integrations.health_status` ne change pas.
     */
    public const RETIRED_STATUS = 'provider_retired';

    public function has(string $provider): bool
    {
        return array_key_exists($provider, $this->all());
    }

    /** Le refus commun à la console et à l'agence : ni test, ni identifiants neufs pour un fournisseur retiré. */
    public function refuseIfRetired(string $provider): void
    {
        abort_code_unless($this->has($provider), 422, 'integration.provider_retired');
    }

    /** @return list<string> */
    public function keys(): array
    {
        return array_keys($this->all());
    }

    /**
     * @return array<string,IntegrationProvider>
     */
    public function all(): array
    {
        $providers = [
            new WaveProvider,
            new OrangeMoneyProvider,
            new LemonSqueezyProvider,
            new StripeProvider,
            // P98.07 (TCK-1170) — `mail` et `sms` ont quitté le registre : aucun pilote ne lisait
            // leur ligne (le courriel lit `MAIL_*`, le SMS les clés `sms_*`). Une ligne déjà
            // enregistrée sous ces clés reste lisible par le schéma générique de `get()`.
        ];
        // TCK-602 — les fournisseurs que les pilotes et l'écran d'intégration désignent sans
        // schéma propre : servis comme avant par `GenericProvider`, mais NOMMÉS, puisque la
        // création d'une intégration borne `provider` aux clés de ce registre.
        foreach (self::GENERIC_KEYS as $key) {
            $providers[] = new GenericProvider($key);
        }

        return collect($providers)->mapWithKeys(fn (IntegrationProvider $provider) => [$provider->key() => $provider])->all();
    }

    public function get(string $provider): IntegrationProvider
    {
        return $this->all()[$provider] ?? new GenericProvider($provider);
    }
}
