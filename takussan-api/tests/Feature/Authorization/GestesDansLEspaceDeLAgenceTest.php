<?php

namespace Tests\Feature\Authorization;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\Guarantor;
use App\Models\Invitation;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Invitation\InvitationRenewalRequests;
use Closure;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;

/**
 * TCK-3327 (P273.05) — un geste sur l'objet d'une agence exige l'espace ouvert de cette agence : l'administrateur de A,
 * aussi agent de B, prend 403 depuis B et passe depuis A.
 */
class GestesDansLEspaceDeLAgenceTest extends ApiTestCase
{
    use RefreshDatabase;

    private Agency $a;

    private User $double;

    private AgencyAdminProfile $dansA;

    private AgentProfile $dansB;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        [$this->a, $b] = Agency::factory()->count(2)->create()->all();
        $this->double = User::factory()->withTwoFactor()->create();
        $this->dansA = AgencyAdminProfile::factory()->create(['user_id' => $this->double->id, 'agency_id' => $this->a->id]);
        $this->dansB = AgentProfile::factory()->create(['user_id' => $this->double->id, 'agency_id' => $b->id]);
    }

    private function bien(): Property
    {
        return Property::factory()->create([
            'agency_id' => $this->a->id, 'user_id' => $this->double->id,
            'visibility' => PropertyVisibility::Public, 'published_at' => now(),
        ]);
    }

    private function invitation(): Invitation
    {
        return Invitation::factory()->create([
            'agency_id' => $this->a->id, 'invited_by' => $this->double->id, 'status' => InvitationStatus::Sent, 'role' => 'agent',
        ]);
    }

    /** @return array<string, array{Closure(self): array{string, string, array<string, mixed>}}> le verbe, l'URL et le corps */
    public static function gestes(): array
    {
        return [
            'dépublier un bien' => [fn (self $t) => ['POST', "/api/properties/{$t->bien()->id}/unpublish", []]],
            'supprimer un bien' => [fn (self $t) => ['DELETE', "/api/properties/{$t->bien()->id}", []]],
            'changer le titulaire' => [function (self $t) {
                $bailleur = User::factory()->create();
                OwnerProfile::factory()->create(['user_id' => $bailleur->id, 'agency_id' => $t->a->id]);

                return ['PUT', "/api/properties/{$t->bien()->id}/owner", ['owner_id' => $bailleur->id]];
            }],
            'relancer une invitation' => [fn (self $t) => ['POST', "/api/invitations/{$t->invitation()->id}/resend", []]],
            'révoquer une invitation' => [fn (self $t) => ['POST', "/api/invitations/{$t->invitation()->id}/revoke", []]],
            'taux de commission' => [fn (self $t) => ['PATCH', '/api/profiles/'.AgentProfile::factory()->create(['agency_id' => $t->a->id])->id.'/commission-rate', ['commission_rate' => 40]]],
            'pièce d\'un client' => [fn (self $t) => ['GET', '/api/customers/'.Customer::factory()->create(['agency_id' => $t->a->id])->id.'/sensitive', []]],
            'pièce d\'un garant' => [fn (self $t) => ['GET', '/api/guarantors/'.Guarantor::factory()->create(['agency_id' => $t->a->id])->id.'/sensitive', []]],
            'revenu d\'une réservation' => [fn (self $t) => ['GET', '/api/bookings/'.Booking::factory()->create(['agency_id' => $t->a->id])->id.'/sensitive', []]],
        ];
    }

    private function jouer(array $geste, string $espace): TestResponse
    {
        $this->app['auth']->forgetGuards();
        $this->actingAsWithStepUp($this->double->fresh());

        return $this->json($geste[0], $geste[1], $geste[2], ['X-Profile-Id' => $espace]);
    }

    #[DataProvider('gestes')]
    public function test_le_geste_exige_l_espace_de_l_agence_de_l_objet(Closure $geste): void
    {
        // Un objet par appel : la relance d'une même invitation est bornée, refus compris.
        $this->jouer($geste($this), "agent:{$this->dansB->id}")->assertForbidden();
        $this->jouer($geste($this), "agency_admin:{$this->dansA->id}")->assertSuccessful();
    }

    /** Juger qui PEUT renvoyer une invitation (les avis de TCK-2726) ne dépend pas de l'espace qu'un tiers a ouvert. */
    public function test_un_membre_de_deux_agences_reste_destinataire_des_avis_d_invitation(): void
    {
        $this->app->instance('request', Request::create('/'));

        $this->assertSame([$this->double->id], app(InvitationRenewalRequests::class)->recipients($this->invitation())->pluck('id')->all());
    }
}
