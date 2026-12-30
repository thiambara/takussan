<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\CancellationBy;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-4026 (P348.02) — le motif d'une annulation faite par l'agence ou le bailleur se partage avec le client : la feuille
 * le lui annonce, la réservation en garde la marque, et l'avis du client le porte. Sans la marque (une annulation
 * d'avant, un refus), l'API ne sert plus au client le motif d'un autre.
 */
class MotifDAnnulationPartageTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private const MOTIF = 'Dégât des eaux dans le logement.';

    private User $agent;

    private User $bailleur;

    private User $client;

    private Booking $demande;

    protected function setUp(): void
    {
        parent::setUp();
        $agence = Agency::factory()->create();
        $this->agent = $this->agencyAdmin($agence);
        $this->bailleur = User::factory()->withOwnerProfile($agence)->create();
        $this->client = User::factory()->create(['preferred_language' => 'fr']);
        $this->demande = Booking::factory()->create([
            'agency_id' => $agence->id, 'status' => BookingStatus::Pending,
            'property_id' => Property::factory()->create(['agency_id' => $agence->id, 'user_id' => $this->bailleur->id, 'title' => 'Studio Yoff'])->id,
            'customer_id' => Customer::factory()->create(['agency_id' => $agence->id, 'user_id' => $this->client->id])->id,
        ]);
    }

    private function annuler(User $qui, ?string $motif = self::MOTIF): void
    {
        $this->actingAsApi($qui);
        $this->apiPost("/api/bookings/{$this->demande->id}/cancel", ['reason' => $motif])->assertOk();
    }

    /** @return array{?string, ?string} le motif et l'auteur lus sur la fiche ; la liste dit la même chose */
    private function lu(User $qui): array
    {
        $this->actingAsApi($qui);
        $fiche = $this->apiGet("/api/bookings/{$this->demande->id}")->assertOk()->json('data');
        $ligne = collect($this->apiGet('/api/bookings')->assertOk()->json('data'))->firstWhere('id', $this->demande->id);
        if ($ligne !== null) {
            $this->assertSame($fiche['cancellation_reason'], $ligne['cancellation_reason'], 'la liste et la fiche');
        }

        return [$fiche['cancellation_reason'], $fiche['cancellation_by']];
    }

    private function avis(User $qui): AppNotification
    {
        return AppNotification::query()->where('user_id', $qui->id)->where('code', 'booking.cancelled')->sole();
    }

    public function test_l_annulation_de_l_agence_ou_du_bailleur_donne_son_motif_au_client(): void
    {
        foreach ([[$this->agent, 'agent'], [$this->bailleur, 'owner']] as [$auteur, $au]) {
            $this->demande->refresh()->forceFill(['status' => BookingStatus::Pending, 'metadata' => null, 'cancellation_reason' => null])->save();
            AppNotification::query()->delete();
            $this->annuler($auteur);

            foreach ([$this->agent, $this->bailleur, $this->client] as $lecteur) {
                $this->assertSame([self::MOTIF, $au], $this->lu($lecteur));
            }
            $this->assertStringContainsString('Motif : '.self::MOTIF, (string) $this->avis($this->client)->body);
            // Au client seul : l'avis d'une autre partie ne change pas.
            foreach (AppNotification::query()->where('user_id', '!=', $this->client->id)->get() as $autre) {
                $this->assertStringNotContainsString(self::MOTIF, (string) $autre->body);
            }
        }
    }

    public function test_une_annulation_d_avant_ne_montre_au_client_que_son_auteur(): void
    {
        $this->demande->forceFill([
            'status' => BookingStatus::Cancelled, 'cancelled_at' => now(), 'cancellation_by' => CancellationBy::Agent, 'cancellation_reason' => self::MOTIF,
        ])->save();

        $this->assertSame([null, 'agent'], $this->lu($this->client));
        $this->assertStringNotContainsString('eaux', $this->apiGet("/api/bookings/{$this->demande->id}")->getContent());
        $this->assertSame([self::MOTIF, 'agent'], $this->lu($this->agent));
        $this->assertSame([self::MOTIF, 'agent'], $this->lu($this->bailleur));
    }

    public function test_le_client_relit_son_propre_motif_et_rien_n_est_marque(): void
    {
        $this->annuler($this->client, 'Je ne viens plus.');

        $this->assertSame(['Je ne viens plus.', 'customer'], $this->lu($this->client));
        $this->assertSame(['Je ne viens plus.', 'customer'], $this->lu($this->agent));
        $this->assertFalse($this->demande->refresh()->motifDAnnulationPartage());
        $this->assertStringNotContainsString('Je ne viens plus.', (string) $this->avis($this->bailleur)->body);
    }

    public function test_un_refus_garde_son_motif_au_personnel_et_au_bailleur(): void
    {
        $this->actingAsApi($this->agent);
        $this->apiPost("/api/bookings/{$this->demande->id}/reject", ['reason' => self::MOTIF])->assertOk();

        $this->assertNull($this->lu($this->client)[0]);
        $this->assertSame(self::MOTIF, $this->lu($this->agent)[0]);
        $this->assertSame(self::MOTIF, $this->lu($this->bailleur)[0]);
    }

    public function test_sans_motif_ni_marque_ni_motif_dans_l_avis(): void
    {
        $this->annuler($this->agent, null);

        $this->assertSame([null, 'agent'], $this->lu($this->client));
        $this->assertFalse($this->demande->refresh()->motifDAnnulationPartage());
        $this->assertStringNotContainsString('Motif', (string) $this->avis($this->client)->body);
    }
}
