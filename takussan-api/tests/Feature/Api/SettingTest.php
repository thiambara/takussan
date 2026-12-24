<?php

namespace Tests\Feature\Api;

use App\Models\Activity;
use App\Models\Agency;
use App\Models\Enums\SettingScope;
use App\Models\Setting;
use App\Models\User;
use App\Services\Settings\AgencySettingWriter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

class SettingTest extends TestCase
{
    use RefreshDatabase;

    /**
     * TCK-651 (ADR-0065) — la route brute règle la portée d'une agence ; le global se règle au catalogue
     * (`GenericSettingsCatalogueBypassTest`). ADR-0144 — c'est l'admin de l'agence qui la règle : le
     * super-admin n'y a plus de vue plateforme hors console (`SettingIndexAccessTest`).
     */
    public function test_agency_admin_can_manage_agency_settings(): void
    {
        $agency = Agency::factory()->create();
        $agencyAdmin = User::factory()->create(['agency_id' => $agency->id]);
        $this->materializeRoleProfile($agencyAdmin, 'agency_admin', $agency);

        Sanctum::actingAs($agencyAdmin);

        // TCK-964 (P47.04) — une ligne d'agence ne se pose que pour un réglage métier du catalogue.
        $response = $this->postJson('/api/settings', [
            'key' => 'lease.rent_review_max_pct',
            'value' => ['value' => 8],
            'scope' => SettingScope::Agency->value,
        ])->assertCreated()
            ->assertJsonPath('data.key', 'lease.rent_review_max_pct')
            ->assertJsonPath('data.scope_id', $agency->id);

        $settingId = $response->json('data.id');

        $this->putJson("/api/settings/{$settingId}", [
            'value' => ['value' => 9],
        ])->assertOk()
            ->assertJsonPath('data.value.value', 9);

        $this->getJson('/api/settings')
            ->assertOk()
            ->assertJsonCount(1, 'data');

        $this->deleteJson("/api/settings/{$settingId}")
            ->assertNoContent();
    }

    public function test_list_accepts_value_in_sparse_fieldset(): void
    {
        // Regression (review): the frontend admin UI requests
        // `fields[settings]=id,key,value,scope,...` — the `value` column
        // must be in the model's allowedFields list or spatie returns 400.
        $agency = Agency::factory()->create();
        $admin = User::factory()->create(['agency_id' => $agency->id]);
        $this->materializeRoleProfile($admin, 'agency_admin', $agency);

        Sanctum::actingAs($admin);

        Setting::query()->create(['key' => 'invoice_prefix', 'value' => ['name' => 'Takussan'], 'scope' => SettingScope::Agency, 'scope_id' => $agency->id]);

        $this->getJson('/api/settings?fields[settings]=id,key,value,scope,scope_id,updated_by_id,updated_at')
            ->assertOk()
            ->assertJsonPath('data.0.value.name', 'Takussan');
    }

    public function test_regular_agent_cannot_manage_settings(): void
    {
        $agency = Agency::factory()->create();
        $agent = User::factory()->create(['agency_id' => $agency->id]);
        $this->materializeRoleProfile($agent, 'agent', $agency);

        Sanctum::actingAs($agent);

        $this->postJson('/api/settings', [
            'key' => 'invoice_prefix',
            'value' => ['prefix' => 'INV-'],
            'scope' => SettingScope::Agency->value,
        ])->assertForbidden();
    }

    private function adminDe(Agency $agency): User
    {
        $admin = User::factory()->create(['agency_id' => $agency->id]);
        $this->materializeRoleProfile($admin, 'agency_admin', $agency);

        return $admin;
    }

    /** @return list<array<string, mixed>> les réglages changés, tels que le journal de l'agence les rend (du plus ancien au plus récent) */
    private function reglagesAuJournal(): array
    {
        return collect($this->getJson('/api/activity-log?filter[event]=agency_setting_updated')->assertOk()->json('data'))
            ->sortBy('id')->values()->all();
    }

    /**
     * TCK-3379 (P283.06) — créer, modifier, supprimer une ligne d'agence : trois activités, que l'administrateur
     * de l'agence lit avec l'ancienne et la nouvelle valeur déballées, et que celui d'une autre ne lit pas.
     */
    public function test_les_trois_gestes_se_lisent_au_journal_de_l_agence(): void
    {
        $agency = Agency::factory()->create();
        $admin = $this->adminDe($agency);
        Sanctum::actingAs($admin);

        $id = $this->postJson('/api/settings', ['key' => 'late_fees.cap_percent', 'value' => ['value' => 8], 'scope' => 'agency'])
            ->assertCreated()->json('data.id');
        $this->putJson("/api/settings/{$id}", ['value' => ['value' => 12.5]])->assertOk();
        $this->deleteJson("/api/settings/{$id}")->assertNoContent();

        $lignes = $this->reglagesAuJournal();
        $this->assertEquals([
            ['key' => 'late_fees.cap_percent', 'old_value' => null, 'new_value' => 8],
            ['key' => 'late_fees.cap_percent', 'old_value' => 8, 'new_value' => 12.5],
            ['key' => 'late_fees.cap_percent', 'old_value' => 12.5, 'new_value' => null],
        ], array_column($lignes, 'properties'));
        foreach ($lignes as $ligne) {
            $this->assertSame('Agency', $ligne['log_name']);
            $this->assertSame([Agency::class, $agency->id], [$ligne['subject_type'], $ligne['subject_id']]);
            $this->assertSame($admin->id, $ligne['causer_id']);
        }

        Sanctum::actingAs($this->adminDe(Agency::factory()->create()));
        $this->assertSame([], $this->reglagesAuJournal());
    }

    /** TCK-3379 — un second `POST` sur la même clé est une modification : l'ancienne valeur est celle de la ligne. */
    public function test_un_post_sur_une_cle_deja_reglee_se_journalise_comme_une_modification(): void
    {
        Sanctum::actingAs($this->adminDe(Agency::factory()->create()));
        $corps = ['key' => 'invoice.reminder_offsets_days', 'scope' => 'agency'];

        $this->postJson('/api/settings', $corps + ['value' => ['value' => [3, 7, 15]]])->assertCreated();
        $this->postJson('/api/settings', $corps + ['value' => ['value' => [30]]])->assertOk();

        $this->assertEquals(
            [[null, [3, 7, 15]], [[3, 7, 15], [30]]],
            array_map(fn (array $l) => [$l['properties']['old_value'], $l['properties']['new_value']], $this->reglagesAuJournal()),
        );
    }

    /** @return array<string, array{string, mixed, mixed}> */
    public static function valeursIdentiques(): array
    {
        return [
            'nombre' => ['lease.late_fee_percent', 5, 5.0],
            'nombre en chaîne' => ['lease.late_fee_percent', 5, '5.00'],
            'liste' => ['invoice.reminder_offsets_days', [3, 7], ['3', '7']],
            'booléen' => ['lease.require_signature', true, 1],
            'aucun plafond' => ['late_fees.cap_percent', null, null],
        ];
    }

    /** TCK-3379 — réenvoyer la valeur en vigueur, par l'une ou l'autre route, n'ajoute rien au journal. */
    #[DataProvider('valeursIdentiques')]
    public function test_une_valeur_identique_n_ecrit_rien_au_journal(string $cle, mixed $valeur, mixed $renvoyee): void
    {
        Sanctum::actingAs($this->adminDe(Agency::factory()->create()));
        $id = $this->postJson('/api/settings', ['key' => $cle, 'value' => ['value' => $valeur], 'scope' => 'agency'])->assertCreated()->json('data.id');

        $this->putJson("/api/settings/{$id}", ['value' => ['value' => $renvoyee]])->assertOk();
        $this->postJson('/api/settings', ['key' => $cle, 'value' => ['value' => $renvoyee], 'scope' => 'agency'])->assertOk();

        $this->assertCount(1, $this->reglagesAuJournal(), 'La création seule est au journal.');
    }

    /** TCK-3379 — « aucun plafond » (`null`) et 0 (« aucune pénalité ») sont deux réglages contraires. */
    public function test_passer_d_aucun_plafond_a_zero_se_journalise(): void
    {
        Sanctum::actingAs($this->adminDe(Agency::factory()->create()));
        $id = $this->postJson('/api/settings', ['key' => 'late_fees.cap_percent', 'value' => ['value' => null], 'scope' => 'agency'])->assertCreated()->json('data.id');
        $this->putJson("/api/settings/{$id}", ['value' => ['value' => 0]])->assertOk();

        $this->assertSame([[null, null], [null, 0]], array_map(
            fn (array $l) => [$l['properties']['old_value'], $l['properties']['new_value']],
            $this->reglagesAuJournal(),
        ));
    }

    /** TCK-3379 — l'écriture et sa trace tiennent ou tombent ensemble : une activité qui échoue laisse le réglage tel quel. */
    public function test_sans_sa_trace_le_reglage_ne_change_pas(): void
    {
        Sanctum::actingAs($this->adminDe(Agency::factory()->create()));
        $corps = fn (int $v): array => ['key' => 'lease.late_fee_percent', 'value' => ['value' => $v], 'scope' => 'agency'];
        $id = $this->postJson('/api/settings', $corps(5))->assertCreated()->json('data.id');

        Activity::creating(function (Activity $activity): void {
            throw_if($activity->event === 'agency_setting_updated', new RuntimeException('journal indisponible'));
        });

        $this->putJson("/api/settings/{$id}", ['value' => ['value' => 9]])->assertServerError();
        $this->assertEquals(['value' => 5], Setting::query()->findOrFail($id)->value);
        $this->deleteJson("/api/settings/{$id}")->assertServerError();
        $this->assertModelExists(Setting::query()->findOrFail($id));
        $this->postJson('/api/settings', ['key' => 'lease.late_fee_grace_days'] + $corps(4))->assertServerError();
        $this->assertSame(1, Setting::query()->where('scope', SettingScope::Agency)->count());
    }

    /** TCK-3379 — l'ancienne valeur est celle que l'écriture remplace, pas celle que la requête avait lue avant une autre. */
    public function test_l_ancienne_valeur_se_relit_a_l_ecriture(): void
    {
        $admin = $this->adminDe(Agency::factory()->create());
        Sanctum::actingAs($admin);
        $writer = app(AgencySettingWriter::class);
        $lue = $writer->put('lease.late_fee_percent', $admin->agency_id, ['value' => 5], $admin);
        $writer->update(Setting::query()->findOrFail($lue->id), ['value' => 9], $admin);

        $writer->update($lue, ['value' => 3], $admin);
        $writer->delete($lue, $admin);
        $writer->delete($lue, $admin);

        $this->assertSame([[null, 5], [5, 9], [9, 3], [3, null]], array_map(
            fn (array $l) => [$l['properties']['old_value'], $l['properties']['new_value']],
            $this->reglagesAuJournal(),
        ));
    }
}
