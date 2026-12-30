<?php

namespace Tests\Feature\Notifications;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\PreferenceCatalog;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\CollaborationStatus;
use App\Models\Enums\KycDossierStatus;
use App\Models\KycDossier;
use App\Models\NotificationPreference;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\User;
use App\Services\Kyc\KycWorkflowService;
use App\Services\Notifications\PreferenceResolver;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * TCK-2863 (AC4) — le catalogue des préférences : la rangée imposée « Vérification d'identité ·
 * Toujours envoyée », et, pour chaque événement, les personas qui le reçoivent.
 */
class NotificationPreferencesCatalogTest extends TestCase
{
    use RefreshDatabase;

    /** @return array<string, array<string, mixed>> */
    private function catalog(string $query = ''): array
    {
        Sanctum::actingAs(User::factory()->create());

        return collect($this->getJson('/api/me/notification-preferences'.$query)->assertOk()->json('data.catalog'))
            ->keyBy('event_type')->all();
    }

    public function test_ac4_identity_verification_est_imposee_avec_ses_canaux_fixes(): void
    {
        $row = $this->catalog()['identity_verification'] ?? null;

        $this->assertNotNull($row);
        $this->assertTrue($row['locked']);
        $this->assertSame('always_sent', $row['reason']);
        $this->assertSame(['inapp', 'email'], $row['channels']);
        // La matrice réglable, elle, ne change pas : la rangée imposée n'a pas d'interrupteur.
        $this->assertNotContains('identity_verification', PreferenceResolver::EVENTS);
    }

    public function test_la_rangee_imposee_dit_vrai_le_verdict_kyc_part_malgre_une_preference_coupee(): void
    {
        $user = User::factory()->create();
        $imposed = PreferenceCatalog::IMPOSED['identity_verification'];
        foreach ($imposed['channels'] as $channel) {
            NotificationPreference::query()->create(['user_id' => $user->id, 'event_type' => $imposed['event_type'], 'channel' => $channel, 'enabled' => false]);
        }

        foreach ($imposed['channels'] as $channel) {
            $this->assertTrue(app(PreferenceResolver::class)->shouldSend($user, $imposed['event_type'], $channel), $channel);
        }
        // Et c'est bien l'événement des codes KYC.
        $this->assertSame($imposed['event_type'], NotificationCode::KycVerified->preferenceEvent());
    }

    public function test_ac4_un_agent_ne_voit_pas_les_evenements_reserves_au_locataire(): void
    {
        $agent = $this->catalog('?persona=agent');

        $this->assertArrayNotHasKey('lease_payment_due', $agent);
        $this->assertArrayNotHasKey('invoice_reminder_sent', $agent);
        $this->assertArrayHasKey('visit_reminder', $agent);
        // TCK-3877 — le verdict KYC va à l'administration de l'agence, jamais à l'agent.
        $this->assertArrayNotHasKey('identity_verification', $agent);

        $locataire = $this->catalog('?persona=locataire');
        $this->assertArrayHasKey('lease_payment_due', $locataire);
        $this->assertArrayNotHasKey('task_due_reminder', $locataire);
    }

    /**
     * TCK-3877 (P335.04) — une ligne imposée dit « Toujours envoyée » : le verdict parti pour de vrai, chaque
     * persona qui a la ligne l'a reçu, et aucune autre. Une ligne imposée neuve doit nommer ici son émetteur.
     */
    public function test_chaque_persona_d_une_ligne_imposee_recoit_vraiment_l_avis(): void
    {
        $emetteurs = ['identity_verification' => fn (string $persona): bool => $this->recoitLeVerdictKyc($persona)];
        $this->assertSame(array_keys(PreferenceCatalog::IMPOSED), array_keys($emetteurs));

        foreach (PreferenceCatalog::IMPOSED as $ligne => $imposed) {
            $recues = array_values(array_filter(PreferenceCatalog::PERSONAS, $emetteurs[$ligne]));
            $this->assertEqualsCanonicalizing($recues, $imposed['personas'], $ligne);
        }
    }

    /** Le verdict d'un dossier d'agence, rendu par le vrai service, arrive-t-il à cette persona de l'agence ? */
    private function recoitLeVerdictKyc(string $persona): bool
    {
        Notification::fake();
        $agency = Agency::factory()->create(['kind' => $persona === 'hote' ? AgencyKind::Individual : AgencyKind::Standard]);
        $user = User::factory()->create();
        $attributs = ['user_id' => $user->id, 'agency_id' => $agency->id];
        match ($persona) {
            'client', 'locataire' => null,
            'bailleur' => OwnerProfile::factory()->create($attributs),
            'agent' => AgentProfile::factory()->create($attributs),
            'admin-agence' => AgencyAdminProfile::factory()->create($attributs),
            'hote' => [AgencyAdminProfile::factory()->create($attributs), OwnerProfile::factory()->create($attributs)],
            'prestataire' => ServiceProviderAgencyCollaboration::query()->create([
                'service_provider_profile_id' => ServiceProviderProfile::factory()->create(['user_id' => $user->id])->id,
                'agency_id' => $agency->id,
                'status' => CollaborationStatus::Active,
                'started_at' => now()->subMonth()->toDateString(),
            ]),
        };
        $dossier = KycDossier::query()->create([
            'subject_type' => Agency::class,
            'subject_id' => $agency->id,
            'status' => KycDossierStatus::Submitted,
            'submitted_at' => now(),
        ]);

        app(KycWorkflowService::class)->reject($dossier, User::factory()->create(), 'Pièce illisible');

        return AppNotification::query()->where('user_id', $user->id)->where('code', NotificationCode::KycRejected->value)->exists();
    }

    public function test_une_persona_inconnue_est_refusee(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->getJson('/api/me/notification-preferences?persona=pirate')->assertStatus(422);
    }

    public function test_chaque_evenement_reglable_a_sa_ligne_de_personas_et_rien_d_autre(): void
    {
        $this->assertEqualsCanonicalizing(PreferenceResolver::EVENTS, array_keys(PreferenceCatalog::EVENT_PERSONAS));
        foreach ([...PreferenceCatalog::EVENT_PERSONAS, ...array_column(PreferenceCatalog::IMPOSED, 'personas')] as $event => $personas) {
            $this->assertNotEmpty($personas, (string) $event);
            $this->assertSame([], array_values(array_diff($personas, PreferenceCatalog::PERSONAS)), (string) $event);
        }
    }
}
