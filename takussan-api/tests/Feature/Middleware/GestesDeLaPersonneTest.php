<?php

namespace Tests\Feature\Middleware;

use App\Models\Agency;
use App\Models\Conversation;
use App\Models\Customer;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\ConversationType;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Message;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Support\Security\GestesDeLaPersonne;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\Route as Routes;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\FabriqueDemandesEtVisites;
use Tests\Support\LeaseDueFixture;
use Tests\TestCase;

/**
 * TCK-3314 (P276.02 et P276.06 ; ADR-0048 et ADR-0004, amendements du 2026-12-23) — ce qui est à la personne passe,
 * que son agence soit suspendue (423 `agency.suspended`) ou qu'elle en soit écartée (409 `profile.no_longer_active`).
 *
 * L'acteur est un agent de A qui loue un logement géré par l'agence B, active, où il n'a aucun profil.
 */
class GestesDeLaPersonneTest extends TestCase
{
    use FabriqueDemandesEtVisites, LeaseDueFixture, RefreshDatabase;

    /** Chaque écriture authentifiée de l'API, rangée : `personne`, `objet` (selon l'objet visé) ou `agence`. */
    private const REGISTRE = __DIR__.'/../../fixtures/ecritures-rangees.txt';

    private Agency $a;

    private AgentProfile $profil;

    private User $agent;

    /** @var array<string, mixed> le bail de B dont l'agent est le locataire, son échéance, l'agence B et un agent de B */
    private array $chezB;

    protected function setUp(): void
    {
        parent::setUp();
        $this->a = $this->agence();
        $this->agent = $this->personnel($this->a);
        $this->profil = AgentProfile::query()->where('user_id', $this->agent->id)->sole();
        $this->chezB = $this->louer($this->agent);
    }

    /** @return array<string, array{string}> */
    public static function gestes(): array
    {
        $gestes = ['payer', 'verifier', 'preavis', 'message', 'lu', 'non_lu', 'sourdine', 'archiver', 'favori', 'recherche', 'notifications', 'visite_du_site'];

        return array_combine($gestes, array_map(fn (string $g) => [$g], $gestes));
    }

    #[DataProvider('gestes')]
    public function test_un_geste_de_la_personne_passe_quand_son_agence_est_suspendue(string $geste): void
    {
        $fil = $this->filPersonnel($this->agent);
        $this->suspendre($this->a);
        Sanctum::actingAs($this->agent);

        $this->jouer($geste, $fil)->assertSuccessful();
        // Témoin : le verrou tient toujours pour l'agence.
        $this->postJson('/api/properties', ['title' => 'Villa'])->assertStatus(423)->assertJsonPath('code', 'agency.suspended');
    }

    #[DataProvider('gestes')]
    public function test_un_geste_de_la_personne_passe_sous_l_indice_d_un_profil_perdu(string $geste): void
    {
        $fil = $this->filPersonnel($this->agent);
        $this->ecarterDeA();

        $this->sousA()->jouer($geste, $fil)->assertSuccessful();
        $this->sousA()->postJson('/api/customers', [])->assertStatus(409)->assertJsonPath('code', 'profile.no_longer_active');
    }

    public function test_signaler_une_panne_chez_soi_suit_l_agence_de_son_logement(): void
    {
        $this->suspendre($this->a);
        Sanctum::actingAs($this->agent);

        $this->panne($this->chezB['lease'])->assertCreated();
        // Le bien d'un autre : l'agence jugée reste celle du profil.
        $this->panne(Lease::factory()->create())->assertStatus(423);

        $this->suspendre($this->chezB['agency']);
        $this->panne($this->chezB['lease'])->assertStatus(423)->assertJsonPath('code', 'agency.suspended');
        $this->assertSame(1, MaintenanceRequest::query()->count());
    }

    public function test_ouvrir_un_espace_et_accepter_une_invitation_ne_sont_pas_verrouilles(): void
    {
        $this->suspendre($this->a);
        Sanctum::actingAs($this->agent);

        foreach (['/api/host/individual/onboard', '/api/owner/onboard/complete', '/api/service-provider/onboard/complete',
            '/api/invitations/jeton-inconnu/accept', '/api/public/invitations/jeton-inconnu/verify'] as $adresse) {
            $this->assertNotSame(423, $this->postJson($adresse)->status(), $adresse);
        }
    }

    /**
     * Témoin : une écriture dans l'agence suspendue rend 423, quel que soit le profil actif et qui que soit l'appelant.
     * Se désengager reste ouvert : `SeDesengagerSousSuspensionTest`.
     */
    public function test_toute_ecriture_dans_l_agence_suspendue_rend_423_sauf_ce_qui_reste_ouvert(): void
    {
        $this->suspendre($this->chezB['agency']);
        $bail = $this->chezB['lease'];

        foreach (['locataire, agent de A' => $this->agent, 'personnel de B' => $this->chezB['agent']] as $qui => $acteur) {
            Sanctum::actingAs($acteur);
            foreach ([
                $this->patchJson("/api/leases/{$bail->id}", []),
                $this->postJson("/api/lease-payments/{$this->chezB['payment']->id}/mark-paid", ['payment_method' => 'cash']),
                $this->postJson('/api/conversations/'.$this->filDuBail($acteur, $bail)->id.'/messages', ['content' => 'Bonjour']),
            ] as $i => $reponse) {
                $this->assertSame([423, 'agency.suspended'], [$reponse->status(), $reponse->json('code')], "{$qui}, geste {$i}");
            }
        }

        $this->fakeWave();
        // Le personnel de B n'est pas le payeur : l'exception n'est pas pour lui.
        $this->postJson($this->paiement('initiate'), ['provider' => 'wave'])->assertStatus(423);
        Sanctum::actingAs($this->agent);
        $this->postJson($this->paiement('initiate'), ['provider' => 'wave'])->assertOk();
        $this->postJson($this->paiement('verify'))->assertOk();
    }

    /** L'agence jugée est celle de l'objet : le personnel de A et de B travaille dans B sous son espace de A, suspendue. */
    public function test_l_agence_jugee_est_celle_de_l_objet_ecrit(): void
    {
        AgentProfile::factory()->create(['user_id' => $this->agent->id, 'agency_id' => $this->chezB['agency']->id]);
        $bienDeB = $this->bienDe($this->chezB['agency'], $this->agent);
        $bienDeA = $this->bienDe($this->a, $this->agent);
        $this->suspendre($this->a);
        Sanctum::actingAs($this->agent->fresh());
        $this->withHeader('X-Profile-Id', "agent:{$this->profil->id}");

        $this->patchJson("/api/properties/{$bienDeB->id}", ['title' => 'Repris'])->assertOk();
        $this->patchJson("/api/properties/{$bienDeA->id}", ['title' => 'Repris'])->assertStatus(423);
    }

    /** Le locataire, le payeur, le participant à titre personnel — et personne d'autre. */
    public function test_sous_un_profil_perdu_les_gestes_selon_l_objet_restent_refuses_a_qui_n_y_est_pas_a_titre_personnel(): void
    {
        $b = $this->chezB['agency'];
        AgentProfile::factory()->create(['user_id' => $this->agent->id, 'agency_id' => $b->id]);
        $dUnAutre = $this->louer($this->client(), $b);
        $this->ecarterDeA();
        $fil = $this->filDuBail($this->agent, $dUnAutre['lease']);

        foreach ([
            'payer' => $this->sousA()->postJson("/api/lease-payments/{$dUnAutre['payment']->id}/initiate", ['provider' => 'wave']),
            'préavis' => $this->sousA()->preavis($dUnAutre['lease']),
            'message' => $this->sousA()->postJson("/api/conversations/{$fil->id}/messages", ['content' => 'Bonjour']),
            'panne' => $this->sousA()->panne($this->chezB['lease']),
            'échéance inconnue' => $this->sousA()->postJson('/api/lease-payments/99999999/initiate', ['provider' => 'wave']),
        ] as $geste => $reponse) {
            $this->assertSame([409, 'profile.no_longer_active'], [$reponse->status(), $reponse->json('code')], $geste);
        }
        // Le même fil, pour SON bail : il y est à titre personnel, bien qu'il ait un profil dans B.
        $this->sousA()->postJson('/api/conversations/'.$this->filDuBail($this->agent, $this->chezB['lease'])->id.'/messages', ['content' => 'Bonjour'])
            ->assertCreated();
    }

    /** La console ne se juge jamais sur l'espace actif, ni sur l'agence qu'elle modère (ADR-0144). */
    public function test_la_console_n_est_pas_verrouillee(): void
    {
        $this->suspendre($this->a);
        $this->actingAsRole('super_admin');

        $this->postJson("/api/admin/agencies/{$this->a->id}/reinstate", ['reason' => 'Dossier régularisé'])->assertOk();
    }

    /**
     * Garde — chaque écriture authentifiée est rangée dans le registre, et le code la range de même. Une route neuve
     * est refusée par défaut (`agence`) et rougit ici tant que son rang n'a pas été choisi.
     */
    public function test_chaque_ecriture_authentifiee_est_rangee(): void
    {
        $attendu = [];
        foreach (Routes::getRoutes() as $route) {
            /** @var Route $route */
            if (! str_starts_with($route->uri(), 'api/') || str_starts_with($route->uri(), 'api/admin')
                || ! in_array('auth:sanctum', $route->gatherMiddleware(), true)) {
                continue;
            }
            foreach (array_diff($route->methods(), ['GET', 'HEAD', 'OPTIONS']) as $methode) {
                $attendu[] = GestesDeLaPersonne::rang($route)." {$methode} ".$route->uri();
            }
        }
        sort($attendu);
        $registre = array_values(array_filter(array_map('trim', file(self::REGISTRE)), fn (string $l) => $l !== '' && $l[0] !== '#'));

        $this->assertSame([], array_values(array_diff($attendu, $registre)), 'Écritures non rangées, ou rangées autrement, dans tests/fixtures/ecritures-rangees.txt.');
        $this->assertSame([], array_values(array_diff($registre, $attendu)), 'Lignes de tests/fixtures/ecritures-rangees.txt sans route correspondante.');
    }

    private function jouer(string $geste, Conversation $fil): TestResponse
    {
        if (in_array($geste, ['payer', 'verifier'], true)) {
            $this->fakeWave();
        }
        if ($geste === 'verifier') {
            $this->postJson($this->paiement('initiate'), ['provider' => 'wave'])->assertOk();
        }
        $bien = $this->bienDe($this->chezB['agency']);

        return match ($geste) {
            'payer' => $this->postJson($this->paiement('initiate'), ['provider' => 'wave']),
            'verifier' => $this->postJson($this->paiement('verify')),
            'preavis' => $this->preavis($this->chezB['lease']),
            'message' => $this->postJson("/api/conversations/{$fil->id}/messages", ['content' => 'Bonjour']),
            'lu' => $this->putJson("/api/conversations/{$fil->id}/read"),
            'non_lu' => $this->putJson("/api/conversations/{$fil->id}/unread"),
            'sourdine' => $this->putJson("/api/conversations/{$fil->id}/mute", ['is_muted' => true]),
            'archiver' => $this->putJson("/api/conversations/{$fil->id}/archive"),
            'favori' => $this->postJson('/api/favorites', ['property_id' => $bien->id]),
            'recherche' => $this->postJson('/api/saved-searches', ['name' => 'Studio à Mermoz', 'criteria' => ['type' => 'apartment']]),
            'notifications' => $this->postJson('/api/notifications/read-all'),
            'visite_du_site' => $this->postJson("/api/public/properties/{$bien->slug}/visit-request", ['scheduled_at' => $this->creneau()]),
        };
    }

    private function paiement(string $geste): string
    {
        return "/api/lease-payments/{$this->chezB['payment']->id}/{$geste}";
    }

    private function preavis(Lease $bail): TestResponse
    {
        return $this->postJson("/api/leases/{$bail->id}/early-termination", ['effective_date' => now()->addMonths(3)->toDateString()]);
    }

    private function panne(Lease $bail): TestResponse
    {
        return $this->postJson('/api/maintenance-requests', ['property_id' => $bail->property_id, 'title' => 'Fuite', 'category' => 'plumbing']);
    }

    /** @return array<string, mixed> un bail d'une agence active dont `$locataire` a la fiche, et son échéance */
    private function louer(User $locataire, ?Agency $agence = null): array
    {
        $ctx = $this->leaseDue(payment: ['status' => PaymentStatus::Pending, 'late_fee_amount' => 0, 'late_fee_applied_at' => null]);
        Customer::query()->whereKey($ctx['lease']->tenant_id)->update(['user_id' => $locataire->id]);
        $agence ??= $ctx['agency'];
        $ctx['lease']->forceFill([
            'agency_id' => $agence->id, 'property_id' => $this->bienDe($agence)->id,
            'start_date' => now()->subMonths(6)->toDateString(), 'end_date' => now()->addMonths(18)->toDateString(),
        ])->save();

        return ['agency' => $agence, 'lease' => $ctx['lease']->fresh()] + $ctx;
    }

    private function filPersonnel(User $user): Conversation
    {
        return $this->fil($user, []);
    }

    private function filDuBail(User $user, Lease $bail): Conversation
    {
        return $this->fil($user, ['type' => ConversationType::Group, 'lease_id' => $bail->id]);
    }

    /** @param  array<string, mixed>  $attributs */
    private function fil(User $user, array $attributs): Conversation
    {
        $autre = User::factory()->create();
        $fil = Conversation::factory()->create($attributs + ['created_by' => $autre->id]);
        $fil->participants()->attach([$user->id => ['joined_at' => now()], $autre->id => ['joined_at' => now()]]);
        Message::factory()->create(['conversation_id' => $fil->id, 'sender_id' => $autre->id]);

        return $fil;
    }

    private function suspendre(Agency $agence): void
    {
        $agence->forceFill(['status' => AgencyStatus::Suspended])->save();
    }

    private function ecarterDeA(): void
    {
        $this->profil->forceFill(['status' => 'suspended'])->save();
        Sanctum::actingAs($this->agent->fresh());
    }

    private function sousA(): static
    {
        return $this->withHeaders(['X-Active-Profile-Hint' => "agent:{$this->profil->id}"]);
    }
}
