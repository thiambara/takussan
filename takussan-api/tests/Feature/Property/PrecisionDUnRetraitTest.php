<?php

namespace Tests\Feature\Property;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\DuplicateSuspicion;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\PropertyReport;
use App\Models\User;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Property\PropertyModerationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;

/**
 * TCK-4020 (P348.01 ; ADR-0044, amendement du 2026-12-26, point 1) — quand la plateforme masque ou retire un bien, le
 * bailleur et l'agence ne lisent que le motif de la liste : la précision libre n'est ni dans leur avis, ni sur la fiche,
 * ni dans leur journal ou son export. La console la lit toujours. Le motif d'un refus, lui, est écrit pour l'auteur.
 */
class PrecisionDUnRetraitTest extends ApiTestCase
{
    use RefreshDatabase;

    private const PRECISION = 'NOTE-INTERNE soupçon sur Awa';

    private const REFUS = 'Le prix ne correspond pas au quartier annoncé.';

    private Agency $agence;

    private User $bailleur;

    private User $admin;

    private User $operateur;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->agence = Agency::factory()->create();
        $this->bailleur = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $this->bailleur->id, 'agency_id' => $this->agence->id]);
        $this->admin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $this->admin->id, 'agency_id' => $this->agence->id]);
        $this->operateur = User::factory()->withTwoFactor()->create();
        $this->materializeRoleProfile($this->operateur, 'super_admin');
        $this->bien = Property::factory()->published()->create(['agency_id' => $this->agence->id, 'user_id' => $this->bailleur->id]);
    }

    /** @return array<string, array{string, string}> */
    public static function voies(): array
    {
        return [
            'retrait masqué' => ['withdraw', 'hide'],
            'retrait supprimé' => ['withdraw', 'remove'],
            'signalement' => ['property_report', 'hide'],
            'doublon' => ['suspected_duplicate', 'hide'],
        ];
    }

    private function retirer(string $voie, string $decision): void
    {
        $this->actingAsWithStepUp($this->operateur);
        $corps = ['decision' => $decision, 'reason_code' => 'fraud', 'reason' => self::PRECISION];
        $source = match ($voie) {
            'property_report' => PropertyReport::create(['property_id' => $this->bien->id, 'reporter_fingerprint' => str_repeat('a', 64), 'reason' => 'fraud'])->id,
            'suspected_duplicate' => DuplicateSuspicion::create([
                'property_id' => $this->bien->id, 'matched_property_id' => Property::factory()->create()->id,
                'signal' => DuplicateSuspicion::SIGNAL_PHOTO, 'distance' => 1,
            ])->id,
            default => null,
        };
        $this->apiPost($source === null ? "/api/admin/properties/{$this->bien->id}/withdraw" : "/api/admin/moderation/{$voie}:{$source}/decide", $corps)->assertOk();
    }

    private function journalEtExport(): string
    {
        $this->actingAsApi($this->admin);

        return $this->apiGet('/api/audit-log?per_page=100')->assertOk()->getContent()
            .$this->apiGet("/api/audit-log/property/{$this->bien->id}")->assertOk()->getContent()
            .$this->apiGet('/api/activity-logs/export?format=csv')->assertOk()->streamedContent();
    }

    #[DataProvider('voies')]
    public function test_la_precision_reste_a_la_console(string $voie, string $decision): void
    {
        $this->retirer($voie, $decision);

        $code = $decision === 'hide' ? NotificationCode::ModerationPropertyHidden : NotificationCode::ModerationPropertyRemoved;
        foreach ([$this->bailleur, $this->admin] as $destinataire) {
            $avis = AppNotification::query()->where('user_id', $destinataire->id)->where('code', $code->value)->sole();
            $this->assertStringNotContainsString('NOTE-INTERNE', $avis->toJson());
            $this->assertStringContainsString('Motif : Fraude ou arnaque.', (string) $avis->body);
        }

        foreach ([$this->bailleur, $this->admin] as $lecteur) {
            $this->actingAsApi($lecteur);
            $fiche = $this->apiGet("/api/properties/{$this->bien->id}");
            if ($decision === 'remove') {
                $fiche->assertNotFound();

                continue;
            }
            $fiche->assertOk()->assertJsonPath('data.rejection_reason', null)->assertJsonPath('data.platform_hold', ['reason_code' => 'fraud']);
            $this->assertStringNotContainsString('NOTE-INTERNE', $fiche->getContent());
            $this->assertStringNotContainsString('NOTE-INTERNE', $this->apiGet('/api/properties?per_page=100')->assertOk()->getContent());
        }

        $lu = $this->journalEtExport();
        $this->assertStringContainsString('fraud', $lu, 'le motif de la liste, lui, se lit');
        $this->assertStringNotContainsString('NOTE-INTERNE', $lu);

        $this->actingAsWithStepUp($this->operateur);
        $this->assertStringContainsString('NOTE-INTERNE', $this->apiGet('/api/admin/audit?per_page=100')->assertOk()->getContent());
        if ($decision === 'hide') {
            $this->apiGet("/api/admin/properties/{$this->bien->id}")->assertOk()->assertJsonPath('data.hold.reason', self::PRECISION);
        }
    }

    /** Un bien déjà retiré avant la livraison : la précision est en base, la lecture la retient. */
    public function test_un_bien_deja_retire_ne_montre_pas_sa_precision_et_sans_motif_le_dit(): void
    {
        $this->bien->forceFill([
            'status' => 'rejected', 'visibility' => 'private', 'published_at' => null, 'rejected_at' => now()->subMonth(),
            'rejection_reason' => self::PRECISION, 'platform_hold_at' => now()->subMonth(), 'platform_hold_by_id' => $this->operateur->id,
            'platform_hold_reason' => self::PRECISION, // sans code, l'ancien verrou recopiait le texte libre
        ])->saveQuietly();

        $this->actingAsApi($this->admin);
        $fiche = $this->apiGet("/api/properties/{$this->bien->id}")->assertOk()->assertJsonPath('data.platform_hold', ['reason_code' => null]);
        $this->assertStringNotContainsString('NOTE-INTERNE', $fiche->getContent());
        $this->assertSame(self::PRECISION, $this->bien->refresh()->rejection_reason, 'aucune donnée n’est réécrite');
    }

    /** Le second chemin du journal : un membre renvoie le bien, et l'avant/après de SA ligne porte la précision. */
    public function test_le_renvoi_par_l_agence_n_ecrit_pas_la_precision_dans_son_journal(): void
    {
        $this->retirer('withdraw', 'hide');
        $this->actingAsApi($this->admin);
        $this->apiPost("/api/properties/{$this->bien->id}/resubmit")->assertOk();

        $this->assertStringNotContainsString('NOTE-INTERNE', $this->journalEtExport());
    }

    public function test_un_avis_sans_motif_de_la_liste_dit_le_retrait_sans_motif(): void
    {
        $rapport = PropertyReport::create(['property_id' => $this->bien->id, 'reporter_fingerprint' => str_repeat('b', 64), 'reason' => 'fraud']);
        app(PropertyModerationService::class)->resolveReport($rapport, $this->operateur, 'hide', self::PRECISION);

        $avis = AppNotification::query()->where('user_id', $this->bailleur->id)->where('code', NotificationCode::ModerationPropertyHidden->value)->sole();
        $this->assertSame("Votre annonce « {$this->bien->title} » a été retirée du site par la plateforme. Seule la plateforme peut la remettre en ligne.", $avis->body);
        foreach (['fr', 'en', 'wo'] as $langue) {
            foreach ([NotificationCode::ModerationPropertyHidden, NotificationCode::ModerationPropertyRemoved] as $code) {
                $this->assertStringNotContainsString('—', app(NotificationRenderer::class)->render($code, ['property' => 'Villa', 'reason_code' => null], $langue));
            }
        }
    }

    public function test_le_motif_d_un_refus_se_lit_comme_avant(): void
    {
        $this->bien->forceFill(['status' => 'pending_review', 'published_at' => null])->saveQuietly();
        app(PropertyModerationService::class)->reject($this->bien->refresh(), $this->operateur, self::REFUS, 'price');

        $this->actingAsApi($this->bailleur);
        $this->apiGet("/api/properties/{$this->bien->id}")->assertOk()
            ->assertJsonPath('data.rejection_reason', self::REFUS)->assertJsonPath('data.rejection_reason_code', 'price')->assertJsonPath('data.platform_hold', null);
        // Quatre fois en trois lectures : la liste le sert aussi à part, pour la ligne ouverte (TCK-4022).
        $this->assertSame(4, substr_count($this->journalEtExport(), 'correspond pas au quartier'), 'sa ligne le garde, dans les trois lectures');
    }

    /** Un bien verrouillé, renvoyé, puis refusé par la plateforme : ce refus-là est écrit pour l'auteur. */
    public function test_un_refus_ecrit_apres_le_verrou_se_lit(): void
    {
        $this->retirer('withdraw', 'hide');
        $this->travel(5)->minutes();
        $this->bien->refresh()->forceFill(['status' => 'pending_review'])->saveQuietly();
        app(PropertyModerationService::class)->reject($this->bien->refresh(), $this->operateur, self::REFUS);

        $this->actingAsApi($this->bailleur);
        $this->apiGet("/api/properties/{$this->bien->id}")->assertOk()->assertJsonPath('data.rejection_reason', self::REFUS);
    }
}
