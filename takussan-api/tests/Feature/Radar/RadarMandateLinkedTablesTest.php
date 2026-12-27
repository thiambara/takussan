<?php

namespace Tests\Feature\Radar;

use App\Models\Document;
use App\Models\Property;
use App\Models\Task;
use App\Services\Radar\ClaimLinks;
use App\Services\Radar\RadarMandateTakeBack;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\FakeSmsRouter;
use Tests\Support\FixturesDuMandatRadar;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3237 (P265.07 ; ADR-0079, amendement du 2026-12-23, § 3) — un document ou une tâche sur le bien renvoie la reprise au
 * support, et toute table liée à un bien est classée : ce que devient sa ligne à la reprise se décide en l'ajoutant.
 */
class RadarMandateLinkedTablesTest extends TestCase
{
    use FixturesDuMandatRadar;
    use OperateursPlateforme;
    use RefreshDatabase;

    /** `takeBack()` réécrit la ligne, ou la transmet par son job ; l'engagement est tenu par le fil, qui suit le bien. */
    private const SUIT = ['commitments.object_id', 'conversations.property_id', 'media_fingerprints.property_id', 'property_contact_leads.property_id', 'property_visits.property_id'];

    /** `takeBack()` la retire. */
    private const RETIREE = ['property_collaborators.property_id'];

    /** La ligne se lit par le bien, et passe avec lui (un avis naît d'une réservation ou d'un bail, qui renvoient déjà au support). */
    private const SE_LIT_PAR_LE_BIEN = [
        'addresses.addressable_id', 'embeddings.embeddable_id', 'favorites.property_id', 'media.model_id', 'property_contacts.property_id',
        'property_daily_views.property_id', 'property_price_histories.property_id', 'property_unavailabilities.property_id',
        'reviews.reviewable_id', 'taggables.taggable_id',
    ];

    /** Une fiche ou un réglage de l'espace des mandats, qui y reste ; la vitrine relit ses biens par leur espace. */
    private const RESTE_DANS_L_ESPACE = ['agencies.showcase_property_ids', 'customers.interested_property_id'];

    /** Un dossier de la plateforme, ou une trace : ni l'espace ni l'annonceur ne le tient. */
    private const PLATEFORME_OU_TRACE = [
        'activity_log.subject_id', 'ai_calls.subject_id', 'ai_suggestions.subject_id', 'alert_triggers.subject_id', 'app_notifications.referenceable_id',
        'duplicate_suspicions.matched_property_id', 'duplicate_suspicions.property_id', 'property_reports.property_id',
        'radar_listings.duplicate_of_property_id', 'radar_listings.property_id',
    ];

    /** Un lien polymorphe qui ne vise jamais un bien. */
    private const JAMAIS_UN_BIEN = [
        'action_links.subject_id', 'activity_log.causer_id', 'bank_statement_lines.matched_payment_id', 'conversations.subject_id',
        'document_vault_archives.profile_id', 'invitations.invitable_id', 'invoices.invoiceable_id', 'kyc_dossiers.subject_id',
        'lemon_squeezy_customers.billable_id', 'lemon_squeezy_orders.billable_id', 'lemon_squeezy_subscriptions.billable_id',
        'market_index_snapshots.place_id', 'payout_clawbacks.refunded_payment_id', 'payout_credits.payment_id', 'payouts.refunded_payment_id',
        'personal_access_tokens.tokenable_id', 'place_texts.place_id', 'reconciliation_ignored_payments.payable_id', 'reviews.context_id',
    ];

    private FakeSmsRouter $sms;

    /** @return list<string> ce qui renvoie au support, lu dans le service */
    private static function renvoieAuSupport(): array
    {
        return [
            'properties.parent_id',
            ...array_map(fn (string $table): string => "{$table}.property_id", RadarMandateTakeBack::MANAGEMENT_TABLES),
            ...array_map(fn (string $table, string $lien): string => "{$table}.{$lien}_id", array_keys(RadarMandateTakeBack::MANAGEMENT_MORPHS), RadarMandateTakeBack::MANAGEMENT_MORPHS),
        ];
    }

    private function installer(): void
    {
        $this->withoutMiddleware(ThrottleRequests::class);
        $this->sms = FakeSmsRouter::install();
        $this->installerLeMandat();
        $this->app['auth']->forgetGuards();
    }

    private function lien(): string
    {
        return '/api/radar/claims/'.app(ClaimLinks::class)->token($this->annonceur, $this->message->created_at);
    }

    /** @return array<string, array{\Closure(int): mixed}> */
    public static function gestions(): array
    {
        return [
            'un document' => [fn (int $bien) => Document::factory()->create(['documentable_type' => Property::class, 'documentable_id' => $bien])],
            'une tâche' => [fn (int $bien) => Task::factory()->create(['taskable_type' => Property::class, 'taskable_id' => $bien])],
        ];
    }

    #[DataProvider('gestions')]
    public function test_ac1_un_document_ou_une_tache_renvoie_au_support_avant_tout_sms(\Closure $poser): void
    {
        $this->installer();
        $objet = $poser($this->biens[1]);

        $this->getJson($this->lien())->assertOk()->assertJsonPath('data.account.state', 'mandate_support');
        $this->postJson($this->lien().'/otp')->assertStatus(409)->assertJsonPath('code', 'radar.claim.mandate_support_required');

        $this->assertSame([], $this->sms->sentTo(self::NUMERO_ANNONCEUR));
        $this->assertSame([$this->espace->id], Property::query()->whereIn('id', $this->biens)->distinct()->pluck('agency_id')->map(fn ($id) => (int) $id)->all());
        $this->assertTrue($this->annonceur->fresh()->underMandate());
        $this->assertModelExists($objet);
    }

    /** Un document ou une tâche d'ailleurs, sur un autre bien ou un autre objet au même identifiant, ne retient rien. */
    public function test_ac2_un_bien_sans_gestion_se_reprend(): void
    {
        $this->installer();
        Document::factory()->create(['documentable_type' => Property::class, 'documentable_id' => Property::factory()->create()->id]);
        DB::table('tasks')->where('id', Task::factory()->create()->id)->update(['taskable_type' => 'App\Models\Lease', 'taskable_id' => $this->biens[0]]);

        $this->getJson($this->lien())->assertOk()->assertJsonPath('data.account.state', 'new');
        $this->postJson($this->lien().'/otp')->assertStatus(202);
    }

    /**
     * Le schéma réel : les clés étrangères vers `properties`, les colonnes qui nomment un bien, et tout couple polymorphe
     * `x_type` / `x_id`. Une table neuve rougit ici ; la réponse est de la classer, et de traiter la reprise si besoin.
     */
    public function test_ac3_toute_table_liee_a_un_bien_est_classee(): void
    {
        $liees = array_column(DB::select(<<<'SQL'
            SELECT con.conrelid::regclass::text || '.' || a.attname AS colonne
            FROM pg_constraint con
            JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = ANY (con.conkey)
            WHERE con.contype = 'f' AND con.confrelid = 'properties'::regclass
            UNION
            SELECT table_name || '.' || column_name FROM information_schema.columns
            WHERE table_schema = current_schema() AND column_name ~ 'property_ids?$'
            UNION
            SELECT t.table_name || '.' || i.column_name FROM information_schema.columns t
            JOIN information_schema.columns i ON i.table_schema = t.table_schema AND i.table_name = t.table_name
                AND i.column_name = regexp_replace(t.column_name, '_type$', '_id')
            WHERE t.table_schema = current_schema() AND t.column_name ~ '_type$'
            SQL), 'colonne');
        $classees = [
            ...self::renvoieAuSupport(), ...self::SUIT, ...self::RETIREE, ...self::SE_LIT_PAR_LE_BIEN,
            ...self::RESTE_DANS_L_ESPACE, ...self::PLATEFORME_OU_TRACE, ...self::JAMAIS_UN_BIEN,
        ];

        $this->assertSame([], array_values(array_diff($liees, $classees)), 'Liées à un bien et non classées : dire ce que la reprise d\'un mandat en fait (ADR-0079).');
        $this->assertSame([], array_values(array_diff($classees, $liees)), 'Classées, mais plus dans le schéma.');
        $this->assertSame($classees, array_values(array_unique($classees)), 'Une colonne a deux classements.');
    }
}
