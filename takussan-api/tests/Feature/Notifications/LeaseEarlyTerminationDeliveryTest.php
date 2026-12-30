<?php

namespace Tests\Feature\Notifications;

use App\Domain\Notifications\NotificationTarget;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;
use App\Models\User;
use App\Notifications\LeaseEarlyTerminationNotification;
use App\Services\Lease\EarlyTerminationService;
use App\Services\Lease\RentReviewService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\ScenesDeSalles;
use Tests\TestCase;

/**
 * TCK-1129 (P75.04) — la résiliation anticipée et la révision de loyer écrivent leurs lignes de
 * cloche chez qui doit les lire, sans `Notification::fake()` : les classes qui exercent ces
 * services posaient la façade en faux et n'assertaient aucun envoi, si bien qu'un changement de
 * destinataire (`NotifyOnEarlyTermination`, `NotifyTenantOfRentReview`), de titre à clé dynamique
 * ou de cible ne rougissait rien.
 *
 * Résiliation : le locataire (s'il a un compte) et le bailleur, puis (TCK-3747, P321.04) l'agent du bail, à défaut les
 * administrateurs actifs de son agence, sauf l'auteur du geste, pour chacune des trois transitions. Un bail sans agence
 * n'avise que ses parties. Révision : le locataire seul.
 */
class LeaseEarlyTerminationDeliveryTest extends TestCase
{
    use CreatesAgencyMembers, RefreshDatabase, ScenesDeSalles;

    /** @return array{0: Lease, 1: User, 2: User} */
    private function bail(): array
    {
        $bailleur = User::factory()->create();
        $locataire = User::factory()->create();
        $bien = Property::factory()->create(['user_id' => $bailleur->id]);
        $client = Customer::factory()->create(['user_id' => $locataire->id]);
        $bail = Lease::factory()->active()->create([
            'landlord_id' => $bailleur->id,
            'property_id' => $bien->id,
            'tenant_id' => $client->id,
            'start_date' => now()->subMonths(6)->toDateString(),
            'end_date' => now()->addMonths(6)->toDateString(),
            'monthly_rent' => 400_000,
            'deposit_amount' => 800_000,
        ]);

        return [$bail, $bailleur, $locataire];
    }

    /**
     * Les lignes de cloche du bail pour la clé de titre donnée : une par destinataire attendu, ni
     * plus ni moins, chacune titrée et menant au bail.
     *
     * @param  list<User>  $destinataires
     */
    private function assertCloche(Lease $bail, string $cleTitre, array $destinataires): void
    {
        $params = ['reference' => $bail->reference_number ?? '#'.$bail->id];
        // Le titre est écrit dans la langue du destinataire, pas dans celle du test.
        $titres = array_map(fn (string $langue) => __($cleTitre, $params, $langue), ['fr', 'en']);
        $this->assertNotContains($cleTitre, $titres, 'la clé de titre se traduit');
        $lignes = AppNotification::query()->whereIn('title', $titres)->get();

        $attendus = array_map(fn (User $u) => $u->id, $destinataires);
        sort($attendus);
        $recus = $lignes->pluck('user_id')->map(fn ($id) => (int) $id)->sort()->values()->all();
        $this->assertSame($attendus, $recus, "destinataires de « {$cleTitre} »");

        foreach ($lignes as $ligne) {
            $destinataire = User::query()->findOrFail($ligne->user_id);
            $this->assertSame(__($cleTitre, $params, $destinataire->preferredLocale() ?? 'fr'), $ligne->title);
            $cible = NotificationTarget::forRow($ligne);
            $this->assertNotNull($cible);
            $this->assertSame('lease', $cible->kind);
            $this->assertSame($bail->id, $cible->id);
        }
    }

    public function test_la_demande_puis_l_annulation_vont_au_locataire_et_au_bailleur(): void
    {
        [$bail, $bailleur, $locataire] = $this->bail();
        $service = app(EarlyTerminationService::class);

        $service->request($bail, $bailleur, ['effective_date' => now()->addDays(45)->toDateString(), 'reason' => 'Mutation']);
        $this->assertCloche($bail, 'notifications.lease_early_termination.requested.subject', [$bailleur, $locataire]);

        // P374.04 — la demande aussi dit de qui elle vient, dans la cloche et par courriel.
        $demande = 'Une demande de résiliation anticipée a été faite par le bailleur sur le bail '.$bail->reference_number.'.';
        $this->assertStringStartsWith($demande, (string) AppNotification::query()->where('user_id', $locataire->id)->latest('id')->value('body'));
        app()->setLocale('fr');
        $courriel = new LeaseEarlyTerminationNotification($bail->fresh(), LeaseEarlyTerminationNotification::TRANSITION_REQUESTED, null, 'landlord');
        $this->assertStringStartsWith($demande, $courriel->toMail($locataire)->introLines[0]);

        $service->cancel($bail->fresh(), $bailleur);
        $this->assertCloche($bail, 'notifications.lease_early_termination.cancelled.subject', [$bailleur, $locataire]);

        // TCK-3902 (P334.01) — l'avis d'annulation dit qui a annulé, dans la cloche et par courriel.
        $attendu = __('notifications.lease_early_termination.cancelled.intro_by', ['reference' => $bail->reference_number, 'author' => 'le bailleur'], 'fr');
        $this->assertStringContainsString('par le bailleur', $attendu);
        $this->assertSame($attendu, AppNotification::query()->where('user_id', $locataire->id)->latest('id')->value('body'));
        app()->setLocale('fr');
        $avis = new LeaseEarlyTerminationNotification($bail->fresh(), LeaseEarlyTerminationNotification::TRANSITION_CANCELLED, null, 'landlord');
        $this->assertContains($attendu, $avis->toMail($locataire)->introLines);

        $this->assertSame(4, AppNotification::query()->count(), 'un bail sans agence n\'avise que ses parties');
    }

    public function test_la_confirmation_va_au_locataire_et_au_bailleur(): void
    {
        [$bail, $bailleur, $locataire] = $this->bail();
        $service = app(EarlyTerminationService::class);

        $service->request($bail, $bailleur, ['effective_date' => now()->addDays(45)->toDateString()]);
        Invoice::query()->whereKey($bail->fresh()->early_termination_invoice_id)->firstOrFail()
            ->forceFill(['status' => InvoiceStatus::Paid])->save();
        $this->travel(46)->days();
        $service->confirm($bail->fresh(), $bailleur);

        $this->assertCloche($bail, 'notifications.lease_early_termination.confirmed.subject', [$bailleur, $locataire]);
    }

    /** TCK-3747 (P321.04) — donné puis repris par le locataire, confirmé par l'agence : l'agent du bail l'apprend. */
    public function test_l_agent_du_bail_apprend_le_conge_donne_et_repris_par_le_locataire(): void
    {
        $s = $this->sceneDuBail($this->dates());
        $admin = $this->agencyAdmin($s['agency']);
        $service = app(EarlyTerminationService::class);

        $service->request($s['lease'], $s['tenant'], ['effective_date' => now()->addDays(45)->toDateString()]);
        $this->assertCloche($s['lease'], 'notifications.lease_early_termination.requested.subject', [$s['tenant'], $s['landlord'], $s['agent']]);

        $service->cancel($s['lease']->fresh(), $s['tenant']);
        $this->assertCloche($s['lease'], 'notifications.lease_early_termination.cancelled.subject', [$s['tenant'], $s['landlord'], $s['agent']]);
        $this->assertSame(0, AppNotification::query()->where('user_id', $admin->id)->count(), 'l\'agent joignable suffit');
    }

    public function test_l_agent_auteur_du_geste_n_en_recoit_pas_l_avis(): void
    {
        $s = $this->sceneDuBail($this->dates());
        $this->agencyAdmin($s['agency']);
        $service = app(EarlyTerminationService::class);
        $parties = [$s['tenant'], $s['landlord']];

        $service->request($s['lease'], $s['agent'], ['effective_date' => now()->addDays(45)->toDateString()]);
        $this->assertCloche($s['lease'], 'notifications.lease_early_termination.requested.subject', $parties);
        $service->cancel($s['lease']->fresh(), $s['agent']);
        $this->assertCloche($s['lease'], 'notifications.lease_early_termination.cancelled.subject', $parties);

        $s['lease']->forceFill(['status' => LeaseStatus::Terminating, 'early_termination_effective_date' => now()->toDateString()])->save();
        $service->confirm($s['lease']->fresh(), $s['agent']);
        $this->assertCloche($s['lease'], 'notifications.lease_early_termination.confirmed.subject', $parties);
    }

    /** Confirmé par un collègue, l'agent du bail l'apprend ; parti de l'agence, ses administrateurs actifs à sa place. */
    #[TestWith([true])]
    #[TestWith([false])]
    public function test_la_confirmation_va_a_l_agent_ou_a_defaut_aux_administrateurs(bool $agentEnPoste): void
    {
        $s = $this->sceneDuBail([...$this->dates(), 'status' => LeaseStatus::Terminating, 'early_termination_effective_date' => now()->toDateString()]);
        $admin = $this->agencyAdmin($s['agency']);
        if (! $agentEnPoste) {
            AgentProfile::query()->where('user_id', $s['agent']->id)->update(['status' => 'suspended']);
        }

        app(EarlyTerminationService::class)->confirm($s['lease'], $this->agencyAgent($s['agency']));

        $this->assertCloche($s['lease'], 'notifications.lease_early_termination.confirmed.subject', [$s['tenant'], $s['landlord'], $agentEnPoste ? $s['agent'] : $admin]);
    }

    /** @return array<string, mixed> */
    private function dates(): array
    {
        return ['start_date' => now()->subMonths(6)->toDateString(), 'end_date' => now()->addMonths(6)->toDateString(), 'monthly_rent' => 400_000];
    }

    public function test_un_locataire_sans_compte_laisse_le_bailleur_seul_notifie(): void
    {
        [$bail, $bailleur] = $this->bail();
        Customer::query()->whereKey($bail->tenant_id)->update(['user_id' => null]);

        app(EarlyTerminationService::class)->request($bail->fresh(), $bailleur, ['effective_date' => now()->addDays(45)->toDateString()]);

        $this->assertCloche($bail, 'notifications.lease_early_termination.requested.subject', [$bailleur]);
    }

    public function test_la_revision_de_loyer_va_au_locataire_seul(): void
    {
        [$bail, $bailleur, $locataire] = $this->bail();

        app(RentReviewService::class)->review($bail, $bailleur, ['new_rent' => 420_000, 'reason' => 'Indexation annuelle']);

        $this->assertCloche($bail, 'notifications.lease_rent_reviewed.subject', [$locataire]);
        $this->assertSame(1, AppNotification::query()->count());
    }
}
