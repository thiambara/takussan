<?php

namespace Tests\Unit\Policies;

use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\Property;
use App\Models\User;
use App\Policies\MediaPolicy;
use App\Support\Plateforme\ConsoleCourante;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

class MediaPolicyTest extends TestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake(config('media-library.disk_name'));
    }

    private function createSetup(): array
    {
        $admin = User::factory()->create();
        $agency = Agency::factory()->create(['primary_admin_id' => $admin->id]);
        // TCK-587 — un profil ADMIN : `agency_id` seul fabrique un bailleur, qui n'est pas du
        // personnel de l'agence (ADR-0031) même désigné `primary_admin_id`.
        $this->materializeRoleProfile($admin, 'agency_admin', $agency);

        $property = Property::factory()->create([
            'agency_id' => $agency->id,
            'user_id' => $admin->id,
        ]);

        $media = $property->addMedia(UploadedFile::fake()->image('photo.jpg'))
            ->usingFileName('photo.jpg')
            ->toMediaCollection('photos');

        return [$admin, $agency, $property, $media];
    }

    public function test_super_admin_can_view_raw_in_the_console_only(): void
    {
        [, , , $media] = $this->createSetup();

        $superAdmin = User::factory()->create();
        $this->materializeRoleProfile($superAdmin, 'super_admin');

        $policy = new MediaPolicy;
        // ADR-0144 — dans la console seulement.
        $this->assertTrue(ConsoleCourante::pendant(fn () => $policy->viewRaw($superAdmin, $media)));
        $this->assertFalse($policy->viewRaw($superAdmin, $media), 'hors de la console, aucun court-circuit');
    }

    public function test_primary_admin_can_view_raw(): void
    {
        [$admin, , , $media] = $this->createSetup();

        $policy = new MediaPolicy;
        $this->assertTrue($policy->viewRaw($admin, $media));
    }

    /**
     * TCK-278 — le trou que la suite laissait ouvert.
     *
     * Les trois autres cas couvrent le super_admin, le `primary_admin_id` et
     * un admin d'une AUTRE agence. Aucun ne couvre l'`agency_admin` de
     * l'agence propriétaire qui n'est PAS le `primary_admin_id` — c'est-à-dire
     * précisément la branche qui dépend de la capacité.
     *
     * Avant le cutover, le rôle spatie `agency_admin` portait
     * `properties.update` (RolesAndPermissionsSeeder, 33ce4f69^) et cet admin
     * accédait à l'original non-filigrané. Après le cutover, la policy testait
     * encore `can('properties.update')` — une chaîne qui n'est **aucun** cas de
     * `Capability` : la Gate n'était jamais définie, et une ability non définie
     * ne lève pas, elle refuse. Retrait d'accès silencieux, invisible sur 2056
     * tests verts.
     */
    public function test_non_primary_agency_admin_of_owning_agency_can_view_raw(): void
    {
        [, $agency, , $media] = $this->createSetup();

        $secondAdmin = User::factory()->create();
        $this->materializeRoleProfile($secondAdmin, 'agency_admin', $agency);

        $this->assertNotSame(
            $agency->primary_admin_id,
            $secondAdmin->id,
            'le cas testé exige un agency_admin qui N’est PAS le primary_admin',
        );

        $policy = new MediaPolicy;
        $this->assertTrue($policy->viewRaw($secondAdmin, $media));
    }

    public function test_agent_other_agency_cannot_view_raw(): void
    {
        [, , , $media] = $this->createSetup();

        $otherAdmin = User::factory()->create();
        $otherAgency = Agency::factory()->create(['primary_admin_id' => $otherAdmin->id]);
        $otherAdmin->update(['agency_id' => $otherAgency->id]);

        $policy = new MediaPolicy;
        $this->assertFalse($policy->viewRaw($otherAdmin, $media));
    }

    /**
     * TCK-1496 (P116.06), TCK-3696 — signer l'URL du média d'un bien se juge par la règle d'écriture du bien
     * (`PropertyPolicy::update`), et non par « être admin de l'agence ». La règle se lit ici depuis que la route de
     * suppression générique, qui la portait, est retirée.
     */
    public function test_sign_follows_the_write_rule_of_the_property(): void
    {
        [, $agency, , $media] = $this->createSetup();

        $this->assertFalse($this->adminWithout($agency, Capability::PropertiesUpdateAny)->can('sign', $media));
        $this->assertTrue($this->agentWith($agency, Capability::PropertiesUpdateAny)->can('sign', $media));
        $this->assertTrue($this->agencyAdmin($agency)->can('sign', $media));
        $this->assertFalse($this->agencyAdmin(Agency::factory()->create())->can('sign', $media));
    }

    /** ADR-0144 — hors de la console, le super-admin ne tient pas le média d'un autre. */
    public function test_a_user_signs_only_their_own_media(): void
    {
        $owner = User::factory()->create();
        $media = $owner->addMedia(UploadedFile::fake()->image('photo.jpg'))->toMediaCollection('photos');
        $superAdmin = User::factory()->create();
        $this->materializeRoleProfile($superAdmin, 'super_admin');

        $this->assertTrue($owner->can('sign', $media));
        $this->assertFalse(User::factory()->create()->can('sign', $media));
        $this->assertFalse($superAdmin->can('sign', $media));
    }
}
