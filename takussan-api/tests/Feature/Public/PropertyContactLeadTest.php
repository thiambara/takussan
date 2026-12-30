<?php

namespace Tests\Feature\Public;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\AppNotification;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\Capability;
use App\Models\Enums\CollaboratorRole;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\PropertyContactLead;
use App\Models\PropertyVisit;
use App\Models\RoleDelegation;
use App\Models\User;
use App\Notifications\CodedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\Support\EnvoisParCode;
use Tests\Support\FabriqueDemandesEtVisites;
use Tests\TestCase;

class PropertyContactLeadTest extends TestCase
{
    use EnvoisParCode;
    use FabriqueDemandesEtVisites;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        RateLimiter::clear('throttle:5,10|127.0.0.1');
    }

    public function test_anonymous_visitor_can_send_contact_lead(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->published()->create(['user_id' => $owner->id]);

        $response = $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Awa Diop',
            'email' => 'awa@example.com',
            'phone' => '+221 77 123 45 67',
            'message' => 'Bonjour, je suis intéressée par ce bien — disponibilité ?',
        ]);

        $response->assertCreated()->assertJson(['data' => ['accepted' => true]]);

        $this->assertDatabaseHas('property_contact_leads', [
            'property_id' => $property->id,
            'recipient_user_id' => $owner->id,
            'name' => 'Awa Diop',
            'email' => 'awa@example.com',
        ]);
    }

    public function test_lead_routes_to_primary_agent_when_collaborator_exists(): void
    {
        $owner = User::factory()->create();
        $agent = User::factory()->create();
        $property = Property::factory()->published()->create(['user_id' => $owner->id]);
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $property->agency_id]);
        PropertyCollaborator::create([
            'property_id' => $property->id,
            'user_id' => $agent->id,
            'role' => CollaboratorRole::Agent->value,
        ]);

        $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Mamadou Sarr',
            'email' => 'mamadou@example.com',
            'message' => 'Je veux visiter ce week-end.',
        ])->assertCreated();

        $this->assertDatabaseHas('property_contact_leads', [
            'property_id' => $property->id,
            'recipient_user_id' => $agent->id,
        ]);

        // TCK-590 — plus de titre figé « Nouveau lead anonyme » : le titre nomme le visiteur et
        // le moyen de le joindre, dans la langue de l'agent.
        $notification = AppNotification::query()->where('user_id', $agent->id)->sole();
        $this->assertStringContainsString('Mamadou Sarr', $notification->title);
        $this->assertStringContainsString('mamadou@example.com', $notification->title);
    }

    public function test_invalid_email_returns_422(): void
    {
        $property = Property::factory()->published()->create();

        $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Test',
            'email' => 'not-an-email',
            'message' => 'Message valide ici.',
        ])->assertStatus(422)->assertJsonValidationErrors(['email']);
    }

    public function test_honeypot_silently_accepts_without_persisting(): void
    {
        $property = Property::factory()->published()->create();

        $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Spammer',
            'email' => 'spam@example.com',
            'message' => 'spam content here',
            'company' => 'evil-corp',
        ])->assertCreated();

        $this->assertDatabaseMissing('property_contact_leads', [
            'property_id' => $property->id,
        ]);
    }

    public function test_rate_limits_per_ip(): void
    {
        $property = Property::factory()->published()->create();
        $payload = [
            'name' => 'Loop',
            'email' => 'loop@example.com',
            'message' => 'Message valide ici.',
        ];

        for ($i = 0; $i < 5; $i++) {
            $this->postJson("/api/public/properties/{$property->slug}/contact-lead", $payload)
                ->assertCreated();
        }

        $this->postJson("/api/public/properties/{$property->slug}/contact-lead", $payload)
            ->assertStatus(429);

        $this->assertSame(5, PropertyContactLead::query()->count());
    }

    // ── TCK-590 ─────────────────────────────────────────────────────────────────────────────

    /** TCK-3547 (P301.01) — un numéro copié avec ses marques invisibles rendait 422, sans rien qui l'explique. */
    public function test_un_numero_colle_avec_une_marque_invisible_est_accepte(): void
    {
        $property = Property::factory()->published()->create(['user_id' => User::factory()->create()->id]);

        $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Awa Diop',
            'phone' => "\u{202A}+221 77 123\u{2011}45\u{2011}67\u{202C}",
            'message' => 'Disponible ce samedi ?',
        ])->assertCreated();

        $this->assertSame('+221771234567', PropertyContactLead::query()->sole()->phone);
    }

    /** AC3 — le téléphone seul suffit ; ni téléphone ni e-mail → 422 ; un numéro sans indicatif → 422. */
    public function test_un_telephone_seul_suffit_et_il_faut_l_un_des_deux(): void
    {
        $property = Property::factory()->published()->create();
        $url = "/api/public/properties/{$property->slug}/contact-lead";

        $this->postJson($url, ['name' => 'Awa Diop', 'phone' => '+221771234567', 'message' => 'Disponible ce samedi ?'])
            ->assertCreated();
        $this->assertDatabaseHas('property_contact_leads', ['phone' => '+221771234567', 'email' => null, 'channel' => 'form']);

        $this->postJson($url, ['name' => 'Awa Diop', 'message' => 'Disponible ce samedi ?'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['phone', 'email']);

        // Relevé de TCK-588 : le format national est ramené à E.164, plus refusé ni gardé tel quel.
        $this->postJson($url, ['name' => 'Moussa Fall', 'phone' => '78 765 43 21', 'message' => 'Disponible ce samedi ?'])
            ->assertCreated();
        $this->assertDatabaseHas('property_contact_leads', ['name' => 'Moussa Fall', 'phone' => '+221787654321']);

        $this->postJson($url, ['name' => 'Awa Diop', 'phone' => '77 123 45', 'message' => 'Disponible ce samedi ?'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['phone']);
    }

    /** Vérification adverse (m6) — « +77 … » n'est pas un « +7 » : 422, rien d'écrit. */
    public function test_un_indicatif_manquant_est_refuse(): void
    {
        $url = '/api/public/properties/'.Property::factory()->published()->create()->slug.'/contact-lead';
        foreach (['+77 123 45 67', '00 77 123 45 67'] as $faux) {
            $this->postJson($url, ['name' => 'Awa Diop', 'phone' => $faux, 'message' => 'Disponible ce samedi ?'])
                ->assertUnprocessable()
                ->assertJsonValidationErrors(['phone']);
        }
        $this->assertDatabaseMissing('property_contact_leads', ['phone' => '+771234567']);
    }

    /**
     * Les numéros déjà enregistrés au format national — visites et pistes — sont rattrapés en
     * E.164 ; un numéro qu'aucune forme connue n'explique reste tel quel.
     */
    public function test_la_migration_rattrape_les_telephones_au_format_national(): void
    {
        $property = $this->bienDe($this->agence());
        $piste = fn (string $phone) => DB::table('property_contact_leads')->insertGetId([
            'property_id' => $property->id, 'name' => 'Ancienne', 'phone' => $phone, 'message' => 'Antérieure',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $nationale = $piste('77 123 45 67');
        $inconnue = $piste('61 234 56 78');
        $visite = PropertyVisit::factory()->create(['property_id' => $property->id, 'visitor_id' => null]);
        DB::table('property_visits')->where('id', $visite->id)->update(['visitor_phone' => '00221 78 765 43 21']);

        (require database_path('migrations/2026_10_07_150200_normaliser_les_telephones_saisis.php'))->up();

        $this->assertSame('+221771234567', DB::table('property_contact_leads')->where('id', $nationale)->value('phone'));
        $this->assertSame('61 234 56 78', DB::table('property_contact_leads')->where('id', $inconnue)->value('phone'));
        $this->assertSame('+221787654321', DB::table('property_visits')->where('id', $visite->id)->value('visitor_phone'));
    }

    /** AC15 (R) — une piste de bien porte l'agence du bien. */
    public function test_la_piste_d_un_bien_porte_l_agence_du_bien(): void
    {
        $agency = $this->agence();
        $agent = $this->personnel($agency);
        $property = $this->bienDe($agency);
        $this->collaborateur($property, $agent);

        $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Awa Diop', 'phone' => '+221771234567', 'message' => 'Disponible ce samedi ?',
        ])->assertCreated();

        $this->assertSame($agency->id, PropertyContactLead::query()->sole()->agency_id);
    }

    /** AC15 (R) — la migration rattrape l'agence des pistes de bien déjà enregistrées. */
    public function test_la_migration_rattrape_l_agence_des_pistes_existantes(): void
    {
        $agency = $this->agence();
        $property = $this->bienDe($agency);
        $migration = require database_path('migrations/2026_10_07_150000_alter_property_contact_leads_for_inbox.php');

        $migration->down();
        DB::table('property_contact_leads')->insert([
            'property_id' => $property->id, 'agency_id' => null, 'name' => 'Ancienne', 'email' => 'a@example.com',
            'message' => 'Piste antérieure au ticket', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $migration->up();

        $this->assertSame($agency->id, (int) DB::table('property_contact_leads')->value('agency_id'));
        $this->assertSame('form', DB::table('property_contact_leads')->value('channel'));
    }

    /**
     * AC18 (R) — un propriétaire qui a supprimé son compte laisse un bien d'agence sans
     * collaborateur : les admins de l'agence reçoivent la piste, qui porte l'agence.
     */
    public function test_sans_destinataire_les_admins_de_l_agence_recoivent_la_piste(): void
    {
        Notification::fake();
        $agency = $this->agence();
        $admin = $this->personnel($agency, 'agency_admin');
        $owner = $this->bailleur($agency);
        $property = $this->bienDe($agency, $owner);

        // TCK-600 — `DELETE /api/auth/account` (effacement immédiat) n'existe plus : le compte parti
        // est supprimé en douceur directement, SANS `ErasedAccountListings` (qui dépublierait le
        // bien et rendrait sans objet ce que ce test éprouve, le repli de la demande).
        $owner->delete();

        $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Awa Diop', 'phone' => '+221771234567', 'message' => 'Disponible ce samedi ?',
        ])->assertCreated();

        $lead = PropertyContactLead::query()->sole();
        $this->assertSame($agency->id, $lead->agency_id);
        $this->assertNull($lead->recipient_user_id);
        Notification::assertSentTo($admin, CodedNotification::class, self::deCode(NotificationCode::LeadReceived));
    }

    /** AC18 (R) — même bien SANS agence : 409 `contact_unavailable`, et rien n'est écrit. */
    public function test_sans_destinataire_ni_agence_la_demande_est_refusee_sans_rien_ecrire(): void
    {
        $owner = User::factory()->create();
        $property = $this->bienDe(null, $owner);

        // TCK-600 — `DELETE /api/auth/account` (effacement immédiat) n'existe plus : le compte parti
        // est supprimé en douceur directement, SANS `ErasedAccountListings` (qui dépublierait le
        // bien et rendrait sans objet ce que ce test éprouve, le repli de la demande).
        $owner->delete();

        $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Awa Diop', 'phone' => '+221771234567', 'message' => 'Disponible ce samedi ?',
        ])->assertStatus(409)->assertJsonPath('code', 'lead.contact_unavailable');

        $this->assertDatabaseCount('property_contact_leads', 0);
    }

    /**
     * AC19c — l'accusé de réception part vers l'e-mail donné, une fois, sans recopier le message ;
     * avec un téléphone seul, aucun envoi au visiteur.
     */
    public function test_l_accuse_de_reception_part_par_e_mail_seulement(): void
    {
        Notification::fake();
        $property = Property::factory()->published()->create();
        $url = "/api/public/properties/{$property->slug}/contact-lead";
        $message = 'Message confidentiel du visiteur, à ne pas relayer.';

        $this->postJson($url, ['name' => 'Awa Diop', 'email' => 'awa@example.com', 'message' => $message])->assertCreated();

        $envois = self::envoisALaDemande(NotificationCode::LeadAcknowledged);
        $this->assertCount(1, $envois);
        [$n, $channels, $to] = $envois->first();
        $mail = $n->toMail($to);
        $texte = implode(' ', [...$mail->introLines, ...$mail->outroLines, $mail->subject]);
        $this->assertSame(['mail'], $channels);
        $this->assertSame(['mail' => 'awa@example.com'], $to->routes);
        $this->assertStringContainsString((string) $property->title, $texte);
        $this->assertStringNotContainsString($message, $texte);
        $this->assertStringNotContainsString('Awa Diop', $texte);
        Notification::assertSentOnDemandTimes(CodedNotification::class, 1);

        $this->postJson($url, ['name' => 'Moussa Fall', 'phone' => '+221771234567', 'message' => 'Rappelez-moi svp.'])->assertCreated();
        $this->assertCount(1, self::envoisALaDemande(NotificationCode::LeadAcknowledged));
        Notification::assertSentOnDemandTimes(CodedNotification::class, 1);
    }

    /** AC17 (R) — un agent en anglais reçoit un titre anglais qui contient le téléphone du visiteur. */
    public function test_l_agent_anglophone_recoit_un_titre_anglais_avec_le_telephone(): void
    {
        $agent = User::factory()->create(['preferred_language' => 'en']);
        $property = Property::factory()->published()->create(['user_id' => $agent->id]);

        $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Awa Diop', 'phone' => '+221771234567', 'message' => 'Is it still available?',
        ], ['Accept-Language' => 'fr'])->assertCreated();

        $title = AppNotification::query()->where('user_id', $agent->id)->sole()->title;
        $this->assertStringStartsWith('New request from', $title);
        $this->assertStringContainsString('+221771234567', $title);
    }

    /**
     * TCK-1218 (P108.01) — la demande garde l'agent qui l'a portée (« User-agent source —
     * anti-abus », `models-spec.md`). Le front le relaie depuis l'action serveur ; l'API l'écrit
     * tel qu'elle le reçoit, borné à 255 caractères.
     */
    public function test_l_agent_de_la_requete_est_ecrit_sur_la_demande(): void
    {
        $property = Property::factory()->published()->create();
        $firefox = 'Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0';

        $this->withHeaders(['User-Agent' => $firefox])
            ->postJson("/api/public/properties/{$property->slug}/contact-lead", [
                'name' => 'Awa Diop', 'phone' => '+221771234567', 'message' => 'Disponible ce samedi ?',
            ])->assertCreated();

        $this->assertSame($firefox, PropertyContactLead::query()->latest('id')->value('user_agent'));

        $this->withHeaders(['User-Agent' => str_repeat('a', 300)])
            ->postJson("/api/public/properties/{$property->slug}/contact-lead", [
                'name' => 'Awa Diop', 'phone' => '+221771234567', 'message' => 'Et dimanche ?',
            ])->assertCreated();

        $this->assertSame(str_repeat('a', 255), PropertyContactLead::query()->latest('id')->value('user_agent'));
    }

    /** AC21 — la source d'arrivée accompagne la piste. */
    public function test_la_source_d_arrivee_est_enregistree(): void
    {
        $property = Property::factory()->published()->create();

        $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Awa Diop', 'phone' => '+221771234567', 'message' => 'Vu sur WhatsApp, disponible ?',
            'source' => 'whatsapp', 'medium' => 'share',
        ])->assertCreated();

        $this->assertDatabaseHas('property_contact_leads', ['source' => 'whatsapp', 'medium' => 'share']);

        $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Awa Diop', 'phone' => '+221771234567', 'message' => 'Vu sur WhatsApp, disponible ?',
            'source' => 'Une phrase entière',
        ])->assertUnprocessable()->assertJsonValidationErrors(['source']);
    }

    /**
     * Décision de la session (vérification adverse, m3) — une agence sans admin actif ni contact
     * joignable : personne ne lirait la demande. 409 `contact_unavailable` avant toute écriture,
     * pour la piste comme pour la visite — jamais un 201 pour une demande que personne ne lira.
     */
    public function test_une_agence_sans_personne_pour_lire_refuse_la_demande(): void
    {
        $agency = $this->agence();
        AgencyAdminProfile::query()->where('agency_id', $agency->id)->delete();
        // Passe 2 (n3) — un agent qui ne lit QUE ses demandes (sans `crm.view_all`) n'est pas un lecteur.
        $this->personnel($agency, agencyRole: AgencyRole::factory()->for($agency)
            ->withCapabilities([Capability::PropertiesCreate])->create());
        $owner = User::factory()->create(['status' => 'blocked']);
        $property = $this->bienDe($agency, $owner);

        $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Awa Diop', 'phone' => '+221771234567', 'message' => 'Disponible ce samedi ?',
        ])->assertStatus(409)->assertJsonPath('code', 'lead.contact_unavailable')
            ->assertJsonPath('message', __('errors.lead.contact_unavailable'));

        $this->postJson("/api/public/properties/{$property->slug}/visit-request", [
            'visitor_name' => 'Awa Diop', 'visitor_phone' => '+221771234567', 'scheduled_at' => $this->creneau(),
        ])->assertStatus(409)->assertJsonPath('code', 'lead.contact_unavailable');

        $this->assertDatabaseCount('property_contact_leads', 0);
        $this->assertDatabaseCount('property_visits', 0);
    }

    /**
     * Passe 2 (n3) — une agence sans admin actif, mais dont un agent actif détient `crm.view_all` :
     * il lit toute la boîte, la demande lui arrive (201), et la visite demandée aussi.
     */
    public function test_sans_admin_le_personnel_qui_lit_toute_la_boite_recoit_la_demande(): void
    {
        Notification::fake();
        $agency = $this->agence();
        AgencyAdminProfile::query()->where('agency_id', $agency->id)->delete();
        $lecteur = $this->personnel($agency);
        $this->assertTrue($lecteur->canActAt(Capability::CrmViewAll, $agency));
        $property = $this->bienDe($agency, User::factory()->create(['status' => 'blocked']));

        $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Awa Diop', 'phone' => '+221771234567', 'message' => 'Disponible ce samedi ?',
        ])->assertCreated();
        $this->postJson("/api/public/properties/{$property->slug}/visit-request", [
            'visitor_name' => 'Awa Diop', 'visitor_phone' => '+221771234567', 'scheduled_at' => $this->creneau(),
        ])->assertCreated();

        $lead = PropertyContactLead::query()->latest('id')->firstOrFail();
        Notification::assertSentTo($lecteur, CodedNotification::class, self::deCode(NotificationCode::LeadReceived));
        Notification::assertSentTo($lecteur, CodedNotification::class, self::deCode(NotificationCode::VisitRequested));

        Sanctum::actingAs($lecteur);
        $this->getJson("/api/contact-leads/{$lead->id}")->assertOk();
        $this->assertContains($lead->id, collect($this->getJson('/api/contact-leads')->json('data'))->pluck('id')->all());
    }

    /**
     * Passe 3 (n3′) — les lecteurs de la boîte suivent la MÊME résolution que `isStaffAt` : une
     * délégation active du rôle `agency_admin` compte. Agence dont le seul admin est délégué, bien
     * sans contact éligible (sonde P3-D1) : la demande était refusée en 409 alors que le délégué
     * lit la boîte. Elle est acceptée, et le délégué la reçoit.
     */
    public function test_n3prime_le_seul_admin_delegue_recoit_la_demande(): void
    {
        Notification::fake();
        $agency = $this->agence();
        AgencyAdminProfile::query()->where('agency_id', $agency->id)->delete();
        $property = $this->bienDe($agency, User::factory()->create(['status' => 'blocked']));
        $delegue = $this->bailleur($agency, ['phone' => '+221770000016']);
        RoleDelegation::factory()->create([
            'user_id' => $delegue->id, 'delegator_id' => $this->personnel($agency)->id, 'agency_id' => $agency->id,
            'role' => 'agency_admin', 'status' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(5),
        ]);

        $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Awa Diop', 'phone' => '+221771231001', 'message' => 'Disponible ce samedi ?',
        ])->assertCreated();
        $this->postJson("/api/public/properties/{$property->slug}/visit-request", [
            'visitor_name' => 'Awa Diop', 'visitor_phone' => '+221771231001', 'scheduled_at' => $this->creneau(),
        ])->assertCreated();

        Notification::assertSentTo($delegue, CodedNotification::class, self::deCode(NotificationCode::LeadReceived));
        Notification::assertSentTo($delegue, CodedNotification::class, self::deCode(NotificationCode::VisitRequested));
    }

    /** Passe 3 (n3′) — une délégation RÉVOQUÉE ou échue ne fait pas un lecteur : 409, comme avant. */
    public function test_n3prime_une_delegation_revoquee_ou_echue_ne_compte_pas(): void
    {
        $agency = $this->agence();
        AgencyAdminProfile::query()->where('agency_id', $agency->id)->delete();
        $property = $this->bienDe($agency, User::factory()->create(['status' => 'blocked']));
        // L'auteur est du personnel, sans lire la boîte lui-même : seul le statut écarte la délégation.
        $auteur = $this->personnel($agency, agencyRole: AgencyRole::factory()->ofType(AgencyRoleBaseType::Agent)
            ->withCapabilities([])->create(['agency_id' => $agency->id]));
        foreach ([['status' => 'revoked', 'ends_at' => now()->addDays(5)], ['status' => 'active', 'ends_at' => now()->subMinute()]] as $d) {
            RoleDelegation::factory()->create($d + [
                'user_id' => $this->bailleur($agency)->id, 'delegator_id' => $auteur->id,
                'agency_id' => $agency->id, 'role' => 'agency_admin', 'starts_at' => now()->subDays(2),
            ]);
        }

        $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Awa Diop', 'phone' => '+221771231002', 'message' => 'Disponible ce samedi ?',
        ])->assertStatus(409)->assertJsonPath('code', 'lead.contact_unavailable');
    }

    /** Un rôle personnalisé d'admin ou d'agent, aux seules capacités données. */
    private function roleAvec(Agency $agency, AgencyRoleBaseType $type, Capability ...$capacites): AgencyRole
    {
        return AgencyRole::factory()->ofType($type)->withCapabilities($capacites)->create(['agency_id' => $agency->id]);
    }

    private function deposer(Property $property): TestResponse
    {
        return $this->postJson("/api/public/properties/{$property->slug}/contact-lead", [
            'name' => 'Awa Diop', 'phone' => '+221771234567', 'message' => 'Disponible ce samedi ?',
        ]);
    }

    /**
     * TCK-3439 (P291.03) AC1, AC4 — un admin qui ne peut pas lire la demande n'est pas un destinataire :
     * l'agent qui la lit est prévenu à sa place. La visite, que tout le personnel traite, va toujours à l'admin.
     */
    public function test_tck3439_la_demande_va_a_l_agent_qui_la_lit_et_non_a_l_admin_qui_ne_le_peut_pas(): void
    {
        Notification::fake();
        $agency = $this->agence();
        $admin = $this->personnel($agency, 'agency_admin', $this->roleAvec($agency, AgencyRoleBaseType::AgencyAdmin, Capability::AgencyUpdate));
        $agent = $this->personnel($agency);
        $property = $this->bienDe($agency, User::factory()->create(['status' => 'blocked']));

        $this->deposer($property)->assertCreated();

        $lead = PropertyContactLead::query()->sole();
        $this->assertNull($lead->recipient_user_id);
        Notification::assertSentTo($agent, CodedNotification::class, self::deCode(NotificationCode::LeadReceived));
        Notification::assertNotSentTo($admin, CodedNotification::class, self::deCode(NotificationCode::LeadReceived));
        Sanctum::actingAs($agent);
        $this->getJson("/api/contact-leads/{$lead->id}")->assertOk();
        Sanctum::actingAs($admin);
        $this->getJson("/api/contact-leads/{$lead->id}")->assertForbidden();

        $this->postJson("/api/public/properties/{$property->slug}/visit-request", [
            'visitor_name' => 'Awa Diop', 'visitor_phone' => '+221771234567', 'scheduled_at' => $this->creneau(),
        ])->assertCreated();
        Notification::assertSentTo($admin, CodedNotification::class, self::deCode(NotificationCode::VisitRequested));
        Notification::assertNotSentTo($agent, CodedNotification::class, self::deCode(NotificationCode::VisitRequested));
    }

    /** TCK-3439 AC2 — personne ne la lirait : 409, rien d'écrit ; la visite reste acceptée. */
    public function test_tck3439_un_admin_qui_ne_lit_pas_les_demandes_ne_suffit_pas_a_l_accepter(): void
    {
        $agency = $this->agence();
        $this->personnel($agency, 'agency_admin', $this->roleAvec($agency, AgencyRoleBaseType::AgencyAdmin, Capability::AgencyUpdate));
        $this->personnel($agency, agencyRole: $this->roleAvec($agency, AgencyRoleBaseType::Agent, Capability::PropertiesCreate));
        $property = $this->bienDe($agency, User::factory()->create(['status' => 'blocked']));

        $this->deposer($property)->assertStatus(409)->assertJsonPath('code', 'lead.contact_unavailable');
        $this->assertDatabaseCount('property_contact_leads', 0);

        $this->postJson("/api/public/properties/{$property->slug}/visit-request", [
            'visitor_name' => 'Awa Diop', 'visitor_phone' => '+221771234567', 'scheduled_at' => $this->creneau(),
        ])->assertCreated();
    }

    /**
     * TCK-3439 AC3 — `crm.assign` seule fait un lecteur, admin ou agent, comme dans
     * `PropertyContactLeadPolicy::view` ; un admin qui lit garde la priorité sur les agents.
     */
    public function test_tck3439_qui_attribue_les_demandes_est_un_lecteur(): void
    {
        Notification::fake();
        $agency = $this->agence();
        $admin = $this->personnel($agency, 'agency_admin', $this->roleAvec($agency, AgencyRoleBaseType::AgencyAdmin, Capability::CrmAssign));
        $agent = $this->personnel($agency, agencyRole: $this->roleAvec($agency, AgencyRoleBaseType::Agent, Capability::CrmAssign));
        $property = $this->bienDe($agency, User::factory()->create(['status' => 'blocked']));

        $this->deposer($property)->assertCreated();
        Notification::assertSentTo($admin, CodedNotification::class, self::deCode(NotificationCode::LeadReceived));
        Notification::assertNotSentTo($agent, CodedNotification::class, self::deCode(NotificationCode::LeadReceived));
        Sanctum::actingAs($admin);
        $this->getJson('/api/contact-leads/'.PropertyContactLead::query()->sole()->id)->assertOk();

        AgencyAdminProfile::query()->where('agency_id', $agency->id)->delete();
        $this->deposer($property)->assertCreated();
        Notification::assertSentTo($agent, CodedNotification::class, self::deCode(NotificationCode::LeadReceived));
    }

    /** P124.03 (TCK-1256) — même borne, en caractères, sur le formulaire de contact. */
    public function test_un_agent_utilisateur_multioctet_a_la_borne_est_coupe_sur_un_caractere(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->published()->create(['user_id' => $owner->id]);

        $this->withHeader('User-Agent', str_repeat('a', 254).'éé')
            ->postJson("/api/public/properties/{$property->slug}/contact-lead", [
                'name' => 'Awa Diop',
                'email' => 'awa@example.com',
                'phone' => '+221 77 123 45 67',
                'message' => 'Bonjour, ce bien est-il disponible ?',
            ])->assertCreated();

        $ua = PropertyContactLead::query()->sole()->user_agent;
        $this->assertSame(str_repeat('a', 254).'é', $ua);
        $this->assertTrue(mb_check_encoding($ua, 'UTF-8'));
    }
}
