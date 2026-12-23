<?php

namespace Tests\Feature\Api\Agency;

use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\User;
use App\Rules\ProfilGoogleBusiness;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * TCK-3033 (ADR-0141 § 7) — le profil Google Business d'une agence : écrit par qui configure l'agence,
 * en liste fermée d'hôtes, rendu par la fiche publique (que le front émet en `sameAs`).
 */
class AgencyGoogleBusinessUrlTest extends TestCase
{
    use RefreshDatabase;

    /** @return array{User, Agency} */
    private function admin(): array
    {
        $admin = User::factory()->create();
        $agency = Agency::factory()->create(['primary_admin_id' => $admin->id, 'status' => AgencyStatus::Active]);

        return [$admin, $agency];
    }

    /** @return array<string, array{string}> */
    public static function adressesAdmises(): array
    {
        return [
            'g.page' => ['https://g.page/r/CabcDEF123/review'],
            'maps.app.goo.gl' => ['https://maps.app.goo.gl/AbCdEf123'],
            'business.google.com' => ['https://business.google.com/dashboard/l/123'],
            'google.com' => ['https://google.com/maps/place/Dakar+Immo'],
            'www.google.com' => ['https://www.google.com/maps?cid=123456'],
            'maps.google.com' => ['https://maps.google.com/?cid=123456'],
            'hôte en majuscules' => ['https://G.PAGE/dakar-immo'],
        ];
    }

    #[DataProvider('adressesAdmises')]
    public function test_ac1_une_adresse_google_s_ecrit_et_sort_sur_la_fiche_publique(string $adresse): void
    {
        [$admin, $agency] = $this->admin();
        Sanctum::actingAs($admin);

        $this->patchJson("/api/agencies/{$agency->id}", ['google_business_url' => $adresse])->assertOk();
        $this->assertSame($adresse, $agency->refresh()->google_business_url);

        $this->getJson("/api/public/agencies/{$agency->slug}")
            ->assertOk()
            ->assertJsonPath('data.google_business_url', $adresse);
    }

    /** @return array<string, array{string}> */
    public static function adressesRefusees(): array
    {
        return [
            'un autre site' => ['https://exemple.com'],
            'suffixe trompeur' => ['https://google.com.exemple.com/x'],
            'http' => ['http://g.page/x'],
            'sans schéma' => ['g.page/x'],
            'nom voisin' => ['https://notgoogle.com/x'],
            'sous-domaine de g.page' => ['https://x.g.page/y'],
            'identifiants' => ['https://g.page@exemple.com/x'],
            'barre inverse' => ['https://exemple.com\\@g.page/x'],
            'google en paramètre' => ['https://exemple.com/?u=https://g.page/x'],
            'port' => ['https://g.page:8443/x'],
            'google.sn' => ['https://google.sn/maps'],
            'étiquette vide' => ['https://.google.com/x'],
            'trop longue' => ['https://g.page/'.str_repeat('a', 250)],
        ];
    }

    #[DataProvider('adressesRefusees')]
    public function test_ac1_une_adresse_hors_de_la_liste_est_refusee_et_rien_n_est_ecrit(string $adresse): void
    {
        [$admin, $agency] = $this->admin();
        Sanctum::actingAs($admin);

        $this->patchJson("/api/agencies/{$agency->id}", ['google_business_url' => $adresse])
            ->assertStatus(422)
            ->assertJsonValidationErrors('google_business_url');

        $this->assertNull($agency->refresh()->google_business_url);
    }

    public function test_vider_le_champ_le_retire_de_la_fiche_publique(): void
    {
        [$admin, $agency] = $this->admin();
        $agency->forceFill(['google_business_url' => 'https://g.page/dakar-immo'])->save();
        Sanctum::actingAs($admin);

        $this->patchJson("/api/agencies/{$agency->id}", ['google_business_url' => null])->assertOk();
        $this->assertNull($agency->refresh()->google_business_url);

        $this->getJson("/api/public/agencies/{$agency->slug}")
            ->assertOk()
            ->assertJsonMissingPath('data.google_business_url');
    }

    public function test_seul_qui_configure_l_agence_l_ecrit(): void
    {
        [, $agency] = $this->admin();
        Sanctum::actingAs(User::factory()->create());

        $this->patchJson("/api/agencies/{$agency->id}", ['google_business_url' => 'https://g.page/x'])->assertForbidden();
        $this->assertNull($agency->refresh()->google_business_url);
    }

    /** Une valeur écrite hors de la requête (base, import) ne sort pas non plus : la lecture rejuge. */
    public function test_une_valeur_hors_liste_deja_en_base_ne_sort_pas_sur_la_fiche(): void
    {
        [, $agency] = $this->admin();
        $agency->forceFill(['google_business_url' => 'https://exemple.com'])->save();

        $this->getJson("/api/public/agencies/{$agency->slug}")
            ->assertOk()
            ->assertJsonMissingPath('data.google_business_url');
    }

    public function test_la_console_relit_le_champ(): void
    {
        [$admin, $agency] = $this->admin();
        $agency->forceFill(['google_business_url' => 'https://g.page/dakar-immo'])->save();
        Sanctum::actingAs($admin);

        $this->getJson("/api/agencies/{$agency->id}?fields[agencies]=id,google_business_url")
            ->assertOk()
            ->assertJsonPath('data.google_business_url', 'https://g.page/dakar-immo');
    }

    public function test_le_predicat_et_la_liste(): void
    {
        $this->assertSame(['google.com', 'g.page', 'maps.app.goo.gl'], ProfilGoogleBusiness::HOTES);
        $this->assertFalse(ProfilGoogleBusiness::estAdmise(null));
        $this->assertFalse(ProfilGoogleBusiness::estAdmise('https://g.page/a b'));
        $this->assertTrue(ProfilGoogleBusiness::estAdmise('https://g.page'));
    }
}
