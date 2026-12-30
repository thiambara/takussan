<?php

namespace App\Http\Resources;

use App\Domain\Integrations\Providers\IntegrationProviderRegistry;
use App\Http\Resources\Bases\BaseResource;
use Illuminate\Http\Request;

class IntegrationResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        // `provider` manque quand `fields[integrations]` ne le demande pas : rien ne se conclut alors.
        $retired = $this->provider !== null && ! app(IntegrationProviderRegistry::class)->has((string) $this->provider);

        return [
            'id' => $this->id,
            'provider' => $this->provider,
            'agency_id' => $this->agency_id,
            'is_active' => $this->is_active,
            'last_used_at' => $this->iso($this->last_used_at),
            'last_health_check_at' => $this->iso($this->last_health_check_at),
            'health_status' => $retired ? IntegrationProviderRegistry::RETIRED_STATUS : $this->health_status,
            'metadata' => $this->metadata,
            'created_at' => $this->iso($this->created_at),
            'updated_at' => $this->iso($this->updated_at),
        ];
    }
}
