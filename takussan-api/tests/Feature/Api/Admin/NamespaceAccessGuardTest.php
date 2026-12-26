<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\AgencyUpgradeRequest;
use App\Models\AiModel;
use App\Models\AlertRule;
use App\Models\AlertTrigger;
use App\Models\Announcement;
use App\Models\BoostProduct;
use App\Models\Conversation;
use App\Models\DataExport;
use App\Models\Enums\BoostKind;
use App\Models\Enums\BoostStatus;
use App\Models\Enums\DataExportStatus;
use App\Models\GeoNeighborhood;
use App\Models\Integration;
use App\Models\IntegrationWebhookLog;
use App\Models\Invitation;
use App\Models\KycDossier;
use App\Models\Lease;
use App\Models\Plan;
use App\Models\PlatformPayout;
use App\Models\PrivacyRequest;
use App\Models\Property;
use App\Models\PropertyBoost;
use App\Models\RadarAdvertiser;
use App\Models\RadarConsent;
use App\Models\RadarListing;
use App\Models\RadarOutreach;
use App\Models\RadarTarget;
use App\Models\RadarTargetRevision;
use App\Models\SearchAlias;
use App\Models\Tag;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * TCK-144 — Defense-in-depth guard for the entire `/api/admin/*` namespace.
 * Iterates every registered route under the prefix and asserts that an
 * authenticated `agency_admin` is rejected with 403, regardless of the
 * specific endpoint. New routes added under the prefix automatically join
 * the guarded set — no per-route test maintenance.
 *
 * TCK-3015 (ADR-0140 § 4) — le recensement du refus par espace : il balaie aussi l'agent, le bailleur et le
 * locataire, et remplace les « l'admin d'agence reçoit 403 » recopiés route par route dans `Api/Admin/*`.
 */
class NamespaceAccessGuardTest extends TestCase
{
    use RefreshDatabase;

    /** @return array<string, array{string}> */
    public static function acteursHorsPlateforme(): array
    {
        return [
            'admin d\'agence' => ['agency_admin'],
            'agent' => ['agent'],
            'bailleur' => ['owner'],
            'locataire' => ['tenant'],
        ];
    }

    #[DataProvider('acteursHorsPlateforme')]
    public function test_un_acteur_hors_plateforme_est_refuse_sur_chaque_route_admin(string $role): void
    {
        $this->actingAsRole($role);

        $agency = Agency::factory()->create();
        $alertRule = AlertRule::create([
            'event' => 'super_admin_setting_updated',
            'channels_json' => ['email'],
            'recipients_json' => ['emails' => ['ops@example.test']],
            'is_active' => true,
        ]);
        $user = User::factory()->create();
        // TCK-3034 — le journal des alertes.
        $alertTrigger = AlertTrigger::factory()->create();
        $integration = Integration::factory()->create();
        $dossier = KycDossier::create([
            'subject_type' => Agency::class,
            'subject_id' => $agency->id,
            'status' => 'pending',
        ]);
        $plan = Plan::create([
            'code' => 'test',
            'label' => 'Test Plan',
            'monthly_price_xof' => 0,
            'limits' => [],
            'is_active' => true,
        ]);
        $announcement = Announcement::create([
            'title' => ['fr' => 'Test'],
            'body' => ['fr' => 'Test'],
            'severity' => 'info',
            'starts_at' => now(),
            'ends_at' => now()->addDay(),
        ]);
        $payout = PlatformPayout::create([
            'agency_id' => $agency->id,
            'period_start' => now(),
            'period_end' => now(),
            'gross_amount' => 0,
            'platform_fee_amount' => 0,
            'net_amount' => 0,
            'currency' => 'XOF',
            'status' => 'pending',
        ]);
        // TCK-268 — `SubstituteBindings` resolves {upgradeRequest} *before*
        // EnsureSuperAdmin runs, so without a real row the test would 404
        // long before the namespace guard gets a chance to 403.
        $upgradeRequest = AgencyUpgradeRequest::factory()->pending()->create([
            'agency_id' => $agency->id,
        ]);
        // TCK-367 — même motif que la ligne ci-dessus, sur les routes de cycle de vie de la
        // cooptation (`super-admins/invitations/{invitation}/resend|revoke`). Sans cette ligne,
        // le repli « {param} non résolu -> 1 » tombait sur une invitation inexistante et le test
        // lisait 404 là où il vérifie 403. Ce n'est PAS une fuite : pour un identifiant qui
        // n'existe pas, tout le monde reçoit 404 — c'est la garde qui n'était pas atteinte.
        $invitation = Invitation::factory()->create([
            'invitable_type' => User::class,
            'invitable_id' => $user->id,
        ]);

        // TCK-602 — même motif, sur le journal des webhooks (`webhook-logs/{webhookLog}` et son
        // rejeu) : sans ligne réelle, le repli « 1 » rendait 404 avant la garde.
        $webhookLog = IntegrationWebhookLog::query()->create(['provider' => 'wave', 'direction' => 'incoming', 'status' => 'failed', 'payload' => []]);
        // TCK-601 — même motif : `{privacyRequest}` est lié avant la garde.
        $privacyRequest = PrivacyRequest::query()->create([
            'type' => 'access', 'channel' => 'email', 'requester_name' => 'Témoin', 'received_at' => now(),
        ]);

        // TCK-633 — même motif, sur les boosts (`boosts/{boost}/cancel`), le boost offert
        // (`properties/{property}/offered-boost`), le catalogue (`boost-products/{boostProduct}`),
        // la modération des quartiers (`geo/neighborhoods/{neighborhood}/…`) et des étiquettes
        // (`tags/{tag}/…`) : liés avant la garde, un « 1 » qui n'existe pas rendait 404 là où le
        // test vérifie 403.
        $property = Property::factory()->published()->create(['agency_id' => $agency->id]);
        $boost = PropertyBoost::query()->create([
            'property_id' => $property->id, 'agency_id' => $agency->id, 'kind' => BoostKind::Bump,
            'price_credits' => 5, 'duration_days' => 0, 'starts_at' => now(), 'status' => BoostStatus::Ended,
        ]);
        $boostProduct = BoostProduct::query()->firstOrFail();
        $neighborhood = GeoNeighborhood::factory()->create();
        $tag = Tag::factory()->create();
        // TCK-2386 — même motif, sur la fiche du Radar (`radar/listings/{listing}`).
        $listing = RadarListing::factory()->create();
        // TCK-2389 — idem, sur une photo de la réserve (`radar/listings/{listing}/photos/{media}`).
        $photo = $listing->addMediaFromString('x')->usingFileName('p.jpg')->toMediaCollection('radar_photos');
        // TCK-2388 — même motif, sur la fiche annonceur (`radar/advertisers/{advertiser}`).
        $advertiser = RadarAdvertiser::factory()->create();
        // Idem, sur le message d'accord (`radar/outreaches/{outreach}`).
        $outreach = RadarOutreach::factory()->create();
        // TCK-3191 — idem, sur une réponse reçue (`radar/consents/{consent}/settle`).
        $consent = RadarConsent::factory()->create();

        // TCK-2448 — le catalogue des modèles (`ai/models/{model}`).
        $aiModel = AiModel::factory()->create();
        // TCK-2468 / TCK-2470 — une cible (`radar/targets/{target}`) et une révision de la demande
        // (`radar/targets/revisions/{revision}/revert`), liées avant la garde.
        $radarTarget = RadarTarget::query()->create(['name' => 'Cible', 'origin' => 'operator', 'status' => 'active', 'criteria' => ['type' => ['apartment']], 'criteria_signature' => str_repeat('a', 64)]);
        $radarRevision = RadarTargetRevision::query()->create(['signals_signature' => str_repeat('b', 64)]);
        // TCK-2476 — une variante d'écriture (`search/aliases/{alias}`), liée avant la garde.
        $searchAlias = SearchAlias::query()->create(['alias' => 'wakam', 'target_kind' => 'neighborhood', 'target_value' => 'Ouakam']);
        // TCK-3051 — un fil signalé (`conversation-reports/conversations/{conversation}/handle`), lié avant la garde.
        $conversation = Conversation::factory()->create();
        // TCK-3090 — le téléchargement d'un export par la console (`data-exports/{dataExport}/download`), lié avant la garde.
        $dataExport = DataExport::query()->create(['user_id' => $user->id, 'requested_by' => $user->id, 'status' => DataExportStatus::Ready, 'requested_at' => now()]);

        // P345.02 — la fin d'un bail par la console (`leases/{lease}/end`), lié avant la garde.
        $lease = Lease::factory()->create();

        $routes = collect(Route::getRoutes())
            ->filter(fn ($r) => str_starts_with($r->uri(), 'api/admin'));

        $this->assertGreaterThan(0, $routes->count(), 'No /api/admin/* routes registered.');

        foreach ($routes as $route) {
            foreach ($route->methods() as $method) {
                if (in_array($method, ['HEAD', 'OPTIONS'], true)) {
                    continue;
                }

                $resolved = '/'.strtr($route->uri(), [
                    '{outreach}' => (string) $outreach->id,
                    '{consent}' => (string) $consent->id,
                    '{agency}' => (string) $agency->id,
                    '{alertRule}' => (string) $alertRule->id,
                    '{alertTrigger}' => (string) $alertTrigger->id,
                    '{integration}' => (string) $integration->id,
                    '{user}' => (string) $user->id,
                    '{dossier}' => (string) $dossier->id,
                    '{plan}' => (string) $plan->id,
                    '{announcement}' => (string) $announcement->id,
                    '{payout}' => (string) $payout->id,
                    '{upgradeRequest}' => (string) $upgradeRequest->id,
                    '{invitation}' => (string) $invitation->id,
                    '{webhookLog}' => (string) $webhookLog->id,
                    '{privacyRequest}' => (string) $privacyRequest->id,
                    '{property}' => (string) $property->id,
                    '{boost}' => (string) $boost->id,
                    '{boostProduct}' => (string) $boostProduct->id,
                    '{neighborhood}' => (string) $neighborhood->id,
                    '{tag}' => (string) $tag->id,
                    '{listing}' => (string) $listing->id,
                    '{media}' => (string) $photo->id,
                    '{advertiser}' => (string) $advertiser->id,
                    '{model}' => (string) $aiModel->id,
                    '{alias}' => (string) $searchAlias->id,
                    '{target}' => (string) $radarTarget->id,
                    '{revision}' => (string) $radarRevision->id,
                    // TCK-3051
                    '{conversation}' => (string) $conversation->id,
                    // TCK-3090
                    '{dataExport}' => (string) $dataExport->id,
                    // P345.02
                    '{lease}' => (string) $lease->id,
                    // TCK-3027 — les textes d'un lieu : `{type}` et `{locale}` sont contraints par la route.
                    '{type}' => 'neighborhood',
                    '{locale}' => 'fr',
                ]);

                // Replace any remaining unresolved {param} with a dummy id so
                // route-model binding doesn't fail with a 404 before the guard runs.
                $resolved = preg_replace('/\{[a-zA-Z_]+\}/', '1', $resolved);

                $payload = $method === 'POST' ? ['user_id' => $user->id] : [];

                $response = $this->json($method, $resolved, $payload);

                $this->assertSame(
                    403,
                    $response->status(),
                    "Expected 403 for $role from $method $resolved, got {$response->status()}: {$response->getContent()}",
                );
            }
        }
    }
}
