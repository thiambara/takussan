<?php

namespace Tests\Feature\Validation;

use App\Domain\Notifications\NotificationCode;
use App\Http\Middleware\RetirerLOctetNul;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Document;
use App\Models\DocumentShareLink;
use App\Models\Message;
use App\Models\PropertyContactLead;
use App\Models\SavedSearch;
use App\Models\User;
use App\Models\WizardDraft;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Route as Routes;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Support\SceneDuPont;

/**
 * TCK-3651 (P301.04) — l'octet nul est retiré de toute entrée. PostgreSQL coupait le texte à cet octet, en silence, et
 * refusait l'écriture d'un `jsonb` : l'avis d'une demande de contact ne partait pas, une recherche rendait 500.
 *
 * Un mot de passe, lui, est refusé (422), et un webhook signé reste tel que reçu : son lecteur nettoie ce qu'il garde.
 */
class OctetNulRecuTest extends ApiTestCase
{
    use RefreshDatabase, SceneDuPont;

    protected function setUp(): void
    {
        parent::setUp();
        $this->monterLePont();
    }

    public function test_un_message_garde_son_texte_entier(): void
    {
        $this->actingAs($this->auteur)
            ->postJson("/api/conversations/{$this->fil->id}/messages", ['content' => "Avant\0apres"])
            ->assertCreated()->assertJsonPath('data.content', 'Avantapres');

        $this->assertSame('Avantapres', Message::query()->where('sender_id', $this->auteur->id)->latest('id')->value('content'));
    }

    public function test_un_client_garde_son_nom_et_ses_notes(): void
    {
        $id = $this->actingAs($this->auteur)
            ->postJson('/api/customers', ['first_name' => "Di\0op", 'last_name' => 'Awa', 'phone' => '+221771234599', 'notes' => "un\0deux"])
            ->assertCreated()->json('data.id');

        $client = Customer::query()->findOrFail($id);
        $this->assertSame(['Diop', 'undeux'], [$client->first_name, $client->notes]);
    }

    public function test_une_demande_de_contact_est_entiere_et_l_agent_est_prevenu(): void
    {
        $this->bien->forceFill(['status' => 'available', 'visibility' => 'public'])->save();

        $this->postJson("/api/public/properties/{$this->bien->slug}/contact-lead", [
            'name' => 'Awa Diop', 'phone' => '+221771234567', 'message' => "Bonjour\0, ce bien est-il encore disponible ?",
        ])->assertCreated();

        $demande = PropertyContactLead::query()->sole();
        $this->assertSame('Bonjour, ce bien est-il encore disponible ?', $demande->message);
        $this->assertSame(1, AppNotification::query()->where('user_id', $demande->recipient_user_id)->where('code', NotificationCode::LeadReceived->value)->count());
    }

    public function test_une_recherche_enregistree_et_un_brouillon_s_ecrivent(): void
    {
        $this->actingAs($this->auteur)
            ->postJson('/api/saved-searches', ['name' => "Alma\0dies", 'criteria' => ['location' => "Alma\0dies", "price\0_min" => 200000]])
            ->assertCreated();
        $recherche = SavedSearch::query()->sole();
        $this->assertSame(['Almadies', 'Almadies'], [$recherche->name, $recherche->criteria['location']]);

        // Le brouillon échappe au trim, pas à ce middleware. Une clé porte aussi l'octet.
        $this->actingAs($this->auteur)
            ->putJson('/api/me/wizard-drafts/owner-onboarding-12', ['step' => 1, 'data' => ["ru\0e" => " Al\0ma ", 'vide' => '']])
            ->assertCreated();
        $this->assertEquals(['rue' => ' Alma ', 'vide' => ''], WizardDraft::query()->sole()->data);
    }

    /** L'URL et le formulaire, pas le seul JSON. */
    public function test_l_url_et_le_formulaire_sont_nettoyes(): void
    {
        Routes::post('/essai-octet-nul', fn (Request $request) => $request->all());

        $this->post('/essai-octet-nul?q=a%00b', ['nom' => "Di\0op", 'liste' => ["x\0y", 3]])
            ->assertExactJson(['q' => 'ab', 'nom' => 'Diop', 'liste' => ['xy', 3]]);
    }

    /** @return array<string, array{string, string, string, array<string, mixed>}> la méthode, la route, le champ, le reste du corps */
    public static function motsDePasse(): array
    {
        return [
            'inscription' => ['POST', '/api/auth/register', 'password', ['email' => 'neuf@example.test', 'terms_accepted' => true]],
            'réinitialisation' => ['POST', '/api/auth/reset-password', 'password', ['email' => 'neuf@example.test', 'token' => 'jeton', 'password_confirmation' => "Azerty\x00123"]],
            'connexion' => ['POST', '/api/auth/login', 'password', ['email' => 'neuf@example.test']],
            'double facteur éteint' => ['POST', '/api/auth/two-factor/disable', 'password', []],
            'compte connecté détaché' => ['DELETE', '/api/auth/me/linked-accounts/google', 'current_password', []],
            'suppression du compte' => ['POST', '/api/auth/me/deletion-request', 'password', []],
        ];
    }

    /** @param array<string, mixed> $reste */
    #[DataProvider('motsDePasse')]
    public function test_un_mot_de_passe_a_octet_nul_est_refuse(string $methode, string $route, string $champ, array $reste): void
    {
        $compte = User::factory()->create(['password' => Hash::make('Azerty123')]);
        if (! in_array($route, ['/api/auth/register', '/api/auth/reset-password', '/api/auth/login'], true)) {
            $this->actingAs($compte);
        }

        $this->json($methode, $route, [$champ => "Azerty\x00123"] + $reste)
            ->assertStatus(422)
            ->assertJsonPath("errors.{$champ}", [__('validation.rules.password_null_byte')]);
        $this->assertTrue(Hash::check('Azerty123', $compte->fresh()->password));
    }

    public function test_le_mot_de_passe_d_un_lien_de_partage_est_refuse_a_la_pose_et_a_l_ouverture(): void
    {
        $document = Document::factory()->create(['uploaded_by' => $this->auteur->id, 'documentable_type' => User::class, 'documentable_id' => $this->auteur->id]);
        $this->withHeader('Accept-Language', 'fr');
        $refus = [__('validation.rules.password_null_byte', locale: 'fr')];

        $this->actingAs($this->auteur)->postJson("/api/documents/{$document->id}/share", ['password' => "sec\0ret", 'expires_at' => now()->addDay()->toIso8601String()])
            ->assertStatus(422)->assertJsonPath('errors.password', $refus);
        $this->assertSame(0, DocumentShareLink::query()->count());

        $lien = DocumentShareLink::query()->create([
            'document_id' => $document->id, 'created_by_id' => $this->auteur->id, 'token' => 'jeton-3651',
            'expires_at' => now()->addDay(), 'downloads_count' => 0, 'password_hash' => bcrypt('secret'),
        ]);
        $this->postJson("/api/share/{$lien->token}", ['password' => "sec\0ret"])
            ->assertStatus(422)->assertJsonPath('errors.password', $refus);
    }

    /** La signature porte sur le corps reçu : il passe tel quel, et c'est le message écrit qui est nettoyé. */
    public function test_un_message_whatsapp_a_octet_nul_garde_sa_signature_et_son_texte(): void
    {
        $this->ecrireUnMessage('Bonjour', fil: $this->fil);

        $this->recevoir([$this->texte('wamid.N1', self::TEL_BAILLEUR, "Un\0Deux")])->assertOk();

        $this->assertSame('UnDeux', Message::query()->where('sender_id', $this->bailleur->id)->latest('id')->value('content'));
    }

    /** Toute route journalisée est un webhook pour le middleware, qui juge par le chemin ; et nulle autre route. */
    public function test_le_middleware_laisse_tous_les_webhooks_et_eux_seuls(): void
    {
        $webhooks = 0;
        foreach (Routes::getRoutes()->getRoutes() as $route) {
            /** @var Route $route */
            $journalisee = collect($route->gatherMiddleware())->contains(fn ($m) => is_string($m) && str_starts_with($m, 'webhook.journal'));
            $laissee = RetirerLOctetNul::estUnWebhook(Request::create('/'.ltrim(preg_replace('/\{[^}]+\}/', 'x', $route->uri()), '/'), 'POST'));
            // La poignée de main de Meta (même adresse, en `GET`) et l'ancienne URL de paiement (410) n'écrivent rien.
            if (! $journalisee && (in_array('GET', $route->methods(), true) || $route->getName() === 'payments.webhook.gone')) {
                continue;
            }
            $this->assertSame($journalisee, $laissee, $route->uri());
            $webhooks += (int) $journalisee;
        }
        $this->assertGreaterThanOrEqual(8, $webhooks);
    }
}
