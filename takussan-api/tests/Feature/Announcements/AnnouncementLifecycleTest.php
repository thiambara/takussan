<?php

namespace Tests\Feature\Announcements;

use App\Models\Announcement;
use App\Models\AnnouncementDismissal;
use App\Models\Enums\AnnouncementSeverity;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3054 — la vie d'une annonce dans la console : brouillon par défaut, wolof facultatif,
 * état dérivé (`draft | scheduled | live | ended | stopped`), arrêt et relance, « fermée par N »,
 * et les routes réservées au super-admin.
 */
class AnnouncementLifecycleTest extends TestCase
{
    use OperateursPlateforme, RefreshDatabase;

    /** AC1 — sans `is_active`, la création est un brouillon. */
    public function test_une_annonce_creee_sans_is_active_est_un_brouillon(): void
    {
        $this->actingAsRole('super_admin');

        $id = $this->postJson('/api/admin/announcements', $this->corps())
            ->assertCreated()
            ->assertJsonPath('data.is_active', false)
            ->assertJsonPath('data.state', 'draft')
            ->json('data.id');

        $this->assertFalse(Announcement::query()->findOrFail($id)->is_active);

        $this->actingAsRole('customer');
        $this->getJson('/api/announcements/active')->assertOk()->assertJsonCount(0, 'data');
    }

    /** AC2 — sans wolof : 201, et le bandeau en wolof rend le français. */
    public function test_sans_wolof_le_bandeau_reprend_le_francais(): void
    {
        $this->actingAsRole('super_admin');
        $id = $this->postJson('/api/admin/announcements', [...$this->corps(), 'is_active' => true])
            ->assertCreated()
            ->json('data.id');
        // La console rend le texte tel qu'enregistré : le formulaire ne réenregistre pas le français en wolof.
        $this->getJson('/api/admin/announcements')->assertOk()->assertJsonPath('data.0.title.wo', null);

        // Un `wo` vide envoyé par le formulaire vaut absent.
        $this->patchJson("/api/admin/announcements/{$id}", ['body' => ['fr' => 'Corps', 'en' => 'Body', 'wo' => '']])->assertOk();

        $this->actingAsRole('customer');
        $this->withHeader('Accept-Language', 'wo')
            ->getJson('/api/announcements/active')
            ->assertOk()
            ->assertJsonPath('data.0.title.wo', 'Maintenance ce soir')
            ->assertJsonPath('data.0.body.wo', 'Corps')
            ->assertJsonPath('data.0.title.en', 'Maintenance tonight');
    }

    /** AC6 — l'état, dérivé au serveur. */
    #[DataProvider('etats')]
    public function test_l_etat_est_derive_au_serveur(array $attributs, string $etat): void
    {
        $this->actingAsRole('super_admin');
        $annonce = $this->annonce($attributs);

        $this->getJson('/api/admin/announcements')->assertOk()->assertJsonPath('data.0.id', $annonce->id)->assertJsonPath('data.0.state', $etat);
    }

    /** @return array<string, array{0: array<string,mixed>, 1: string}> */
    public static function etats(): array
    {
        return [
            'brouillon' => [['is_active' => false], 'draft'],
            'programmée' => [['starts_at' => now()->addDay(), 'ends_at' => now()->addDays(2)], 'scheduled'],
            'en diffusion' => [[], 'live'],
            'terminée' => [['starts_at' => now()->subDays(2), 'ends_at' => now()->subDay()], 'ended'],
            'arrêtée' => [['is_active' => false, 'stopped_at' => now()->subHour()], 'stopped'],
        ];
    }

    /** AC6 — arrêter, puis relancer ; un brouillon ne s'arrête ni ne se relance en « stopped ». */
    public function test_arreter_puis_relancer(): void
    {
        $operateur = $this->actingAsRole('super_admin');
        $enCours = $this->annonce();
        $brouillon = $this->annonce(['is_active' => false]);
        $future = $this->annonce(['starts_at' => now()->addDay(), 'ends_at' => now()->addDays(3)]);

        $this->postJson("/api/admin/announcements/{$enCours->id}/deactivate")
            ->assertOk()
            ->assertJsonPath('data.state', 'stopped')
            ->assertJsonPath('data.is_active', false)
            ->assertJsonPath('data.stopped_by_id', $operateur->id);
        $this->assertNotNull($enCours->fresh()->stopped_at);
        $this->assertTrue(Activity::query()->where('event', 'super_admin_announcement_stopped')->exists());

        // Un brouillon jamais publié reste un brouillon, et ne se « relance » pas.
        $this->getJson('/api/admin/announcements?filter[is_active]=false&sort=id')->assertOk();
        $this->postJson("/api/admin/announcements/{$brouillon->id}/deactivate")->assertOk()->assertJsonPath('data.state', 'draft');
        $this->assertNull($brouillon->fresh()->stopped_at);
        $this->postJson("/api/admin/announcements/{$brouillon->id}/resume")->assertStatus(409);

        $this->postJson("/api/admin/announcements/{$enCours->id}/resume")
            ->assertOk()
            ->assertJsonPath('data.state', 'live')
            ->assertJsonPath('data.stopped_at', null);
        $this->assertTrue(Activity::query()->where('event', 'super_admin_announcement_resumed')->exists());

        $this->postJson("/api/admin/announcements/{$future->id}/deactivate")->assertOk();
        $this->postJson("/api/admin/announcements/{$future->id}/resume")->assertOk()->assertJsonPath('data.state', 'scheduled');
    }

    /** Remettre en diffusion par la modification lève l'arrêt : jamais `stopped` en diffusion. */
    public function test_remettre_en_diffusion_par_la_modification_leve_l_arret(): void
    {
        $this->actingAsRole('super_admin');
        $annonce = $this->annonce();
        $this->postJson("/api/admin/announcements/{$annonce->id}/deactivate")->assertOk();

        $this->patchJson("/api/admin/announcements/{$annonce->id}", ['is_active' => true])
            ->assertOk()
            ->assertJsonPath('data.state', 'live')
            ->assertJsonPath('data.stopped_at', null);
    }

    /** AC7 — « fermée par N » : `include=dismissalsCount`. */
    public function test_le_nombre_de_fermetures(): void
    {
        $this->actingAsRole('super_admin');
        $annonce = $this->annonce();
        foreach (User::factory()->count(3)->create() as $user) {
            AnnouncementDismissal::query()->create(['announcement_id' => $annonce->id, 'user_id' => $user->id, 'dismissed_at' => now()]);
        }

        $this->getJson('/api/admin/announcements?include=dismissalsCount')
            ->assertOk()
            ->assertJsonPath('data.0.dismissals_count', 3);
    }

    /** AC8 — `support` et `viewer` : 403 partout, compte d'audience compris. */
    public function test_support_et_viewer_sont_refuses_partout(): void
    {
        $annonce = $this->annonce();

        foreach ([PlatformProfileLevel::Support, PlatformProfileLevel::Viewer] as $niveau) {
            $this->agirEnOperateur($niveau);

            // Le code dit POURQUOI : un niveau de console sans le geste, pas un compte hors console.
            $this->getJson('/api/admin/announcements')->assertForbidden()->assertJsonPath('code', 'auth.super_admin_required');
            $this->postJson('/api/admin/announcements', $this->corps())->assertForbidden();
            $this->postJson('/api/admin/announcements/audience', ['segment' => []])->assertForbidden()->assertJsonPath('code', 'auth.super_admin_required');
            $this->patchJson("/api/admin/announcements/{$annonce->id}", ['severity' => 'info'])->assertForbidden();
            $this->postJson("/api/admin/announcements/{$annonce->id}/deactivate")->assertForbidden();
            $this->postJson("/api/admin/announcements/{$annonce->id}/resume")->assertForbidden();
        }
    }

    /** @return array<string,mixed> */
    private function corps(): array
    {
        return [
            'title' => ['fr' => 'Maintenance ce soir', 'en' => 'Maintenance tonight'],
            'body' => ['fr' => 'Une intervention est prévue.', 'en' => 'Maintenance is planned.'],
            'severity' => 'warning',
            'starts_at' => now()->subMinute()->toIso8601String(),
            'ends_at' => now()->addDay()->toIso8601String(),
        ];
    }

    /** @param  array<string,mixed>  $attributs */
    private function annonce(array $attributs = []): Announcement
    {
        return Announcement::query()->create([
            'title' => ['fr' => 'Maintenance', 'en' => 'Maintenance', 'wo' => null],
            'body' => ['fr' => 'Ce soir.', 'en' => 'Tonight.', 'wo' => null],
            'severity' => AnnouncementSeverity::Info,
            'segment' => [],
            'starts_at' => now()->subMinute(),
            'ends_at' => now()->addDay(),
            'is_active' => true,
            ...$attributs,
        ]);
    }
}
