<?php

namespace Tests\Support;

use App\Domain\Features\Flag;
use App\Models\Agency;
use App\Models\FeatureFlag;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Admin\PlatformSettingService;

/**
 * P265 — un annonceur publié sous mandat (ADR-0079) : l'espace des mandats, son gérant au numéro vérifié (il peut publier),
 * le drapeau allumé, et deux biens en ligne nés de la publication réelle.
 */
trait FixturesDuMandatRadar
{
    use FixturesDePublicationRadar;

    private Agency $espace;

    private User $gerant;

    /** @var list<int> */
    private array $biens;

    protected function installerLeMandat(): void
    {
        $this->installerLaPublication();
        $this->gerant = User::factory()->create([
            'first_name' => 'Équipe', 'phone' => '+221770000009', 'phone_verified_at' => now(), 'terms_accepted_at' => now(),
        ]);
        $this->espace = Agency::factory()->create(['name' => 'Takussan — diffusion', 'primary_admin_id' => $this->gerant->id]);
        AgencyAdminProfile::factory()->create(['user_id' => $this->gerant->id, 'agency_id' => $this->espace->id]);
        app(PlatformSettingService::class)->bulkUpdate(['radar.mandate_agency_id' => $this->espace->id], $this->operateur);
        FeatureFlag::query()->create(['key' => Flag::RadarMandate->value, 'label' => Flag::RadarMandate->value, 'enabled' => true, 'segments_json' => []]);

        $ids = [$this->annonceConsentie()->id, $this->annonceConsentie()->id];
        $this->biens = array_map('intval', array_column(
            $this->postJson("/api/admin/radar/advertisers/{$this->annonceur->id}/publish-mandate", ['listing_ids' => $ids])->assertCreated()->json('data.properties'),
            'id',
        ));
    }

    private function bien(int $rang = 0): Property
    {
        return Property::query()->findOrFail($this->biens[$rang]);
    }

    /** Le STOP, par le geste de l'opérateur. */
    private function revoquerLAnnonceur(): void
    {
        $this->app['auth']->forgetGuards();
        $this->actingAsWithStepUp($this->operateur);
        $this->postJson("/api/admin/radar/advertisers/{$this->annonceur->id}/revoke", ['reason' => 'STOP reçu par WhatsApp'])->assertOk();
    }
}
