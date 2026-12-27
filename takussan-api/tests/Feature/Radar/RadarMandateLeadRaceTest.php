<?php

namespace Tests\Feature\Radar;

use App\Exceptions\ApiError;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Enums\ContactLeadChannel;
use App\Models\Enums\UserStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Property;
use App\Models\PropertyContactLead;
use App\Models\RadarAdvertiser;
use App\Models\User;
use App\Services\Lead\ContactLeadService;
use App\Services\Property\PrimaryPropertyContact;
use App\Services\Radar\RadarMandateTakeBack;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Tests\Support\FixturesDuMandatRadar;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3239 (P265.08 ; ADR-0079, amendement du 2026-10-30, § 3) — une demande ou un clic en cours pendant la reprise suit le
 * bien. L'entrelacement est joué dans un seul processus : bien lu, reprise confirmée, puis écriture depuis le bien lu.
 */
class RadarMandateLeadRaceTest extends TestCase
{
    use FixturesDuMandatRadar;
    use OperateursPlateforme;
    use RefreshDatabase;

    private const DEMANDE = ['name' => 'Moussa', 'email' => null, 'phone' => '+221770001122', 'message' => 'Toujours disponible ?'];

    private Property $lu;

    private User $titulaire;

    private Agency $sien;

    protected function setUp(): void
    {
        parent::setUp();
        $this->installerLeMandat();
        $this->lu = Property::query()->with(PrimaryPropertyContact::eagerLoads())->findOrFail($this->biens[0]);
        // La requête du visiteur tient encore le bien de l'espace des mandats quand l'annonceur confirme.
        $this->titulaire = User::factory()->create(['first_name' => 'Awa', 'phone' => self::NUMERO_ANNONCEUR, 'phone_verified_at' => now()]);
        $this->sien = Agency::factory()->create(['primary_admin_id' => $this->titulaire->id, 'kind' => 'individual']);
        AgencyAdminProfile::factory()->create(['user_id' => $this->titulaire->id, 'agency_id' => $this->sien->id]);
        app(RadarMandateTakeBack::class)->takeBack(RadarAdvertiser::query()->findOrFail($this->annonceur->id), $this->titulaire, $this->sien);
    }

    public function test_ac1_la_demande_va_a_l_annonceur_et_lui_seul_est_prevenu(): void
    {
        $verrous = [];
        DB::listen(function ($requete) use (&$verrous): void {
            if (str_contains($requete->sql, 'for share')) {
                $verrous[] = $requete->bindings;
            }
        });

        $demande = app(ContactLeadService::class)->forProperty($this->lu, self::DEMANDE, Request::create('/'));

        $this->assertSame([$this->sien->id, $this->titulaire->id], [(int) $demande->agency_id, (int) $demande->recipient_user_id]);
        $prevenus = AppNotification::query()->where('code', 'lead.received')->pluck('user_id')->map(fn ($id) => (int) $id)->all();
        $this->assertSame([$this->titulaire->id], $prevenus);
        // Le verrou partagé : une reprise en cours finit avant l'écriture, une reprise qui commence attend le commit.
        $this->assertSame([[$this->biens[0]]], $verrous);
    }

    public function test_ac2_le_clic_aussi(): void
    {
        $clic = app(ContactLeadService::class)->recordClick($this->lu, ContactLeadChannel::Whatsapp, null, null, Request::create('/'));

        $this->assertSame([$this->sien->id, $this->titulaire->id], [(int) $clic->agency_id, (int) $clic->recipient_user_id]);
    }

    public function test_ac3_sans_personne_pour_la_lire_apres_la_relecture_la_demande_est_refusee(): void
    {
        $this->titulaire->forceFill(['status' => UserStatus::Blocked])->save();

        $this->assertThrows(
            fn () => app(ContactLeadService::class)->forProperty($this->lu, self::DEMANDE, Request::create('/')),
            fn (ApiError $e): bool => $e->errorCode === 'lead.contact_unavailable' && $e->getStatusCode() === 409,
        );
        $this->assertSame(0, PropertyContactLead::query()->count());
    }
}
