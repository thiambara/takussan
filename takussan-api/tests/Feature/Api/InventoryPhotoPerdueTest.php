<?php

namespace Tests\Feature\Api;

use App\Models\Enums\InventoryStatus;
use App\Models\Inventory;
use App\Models\User;
use App\Notifications\LeaseSignatureCodeNotification;
use Closure;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Tests\ApiTestCase;
use Tests\Support\RemoteDiskFake;
use Tests\Support\SceneDuLienDAction;
use Tests\Support\ScenesDeSalles;

/**
 * TCK-3553 (P289.02, ADR-0098, amendement du 2026-12-24 § 1) — les photos se lisent TOUTES à la soumission et avant
 * chaque signature, avant de consommer le code SMS. Photo absente : 422 `inventory.photo_missing`, qui nomme la
 * pièce. Disque en panne : 503 `inventory.photos_unavailable`, et le même code sert au nouvel essai. Jamais 500,
 * jamais l'empreinte d'un fichier vide. Depuis P339.04 (TCK-4011), elles se lisent aussi avant l'envoi du code.
 */
class InventoryPhotoPerdueTest extends ApiTestCase
{
    use RefreshDatabase, SceneDuLienDAction, ScenesDeSalles;

    private const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAvMBAOeufn4AAAAASUVORK5CYII=';

    /** @var array<string, mixed> */
    private array $scene;

    private Inventory $etat;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        RemoteDiskFake::install();

        $this->scene = $this->sceneDuBail();
        $this->scene['tenant']->forceFill(['phone' => '+221771234567', 'phone_verified_at' => now()])->save();
        $this->etat = Inventory::factory()->pendingSignature()->create([
            'lease_id' => $this->scene['lease']->id,
            'property_id' => $this->scene['property']->id,
            'tenant_id' => $this->scene['customer']->id,
            'conducted_by' => $this->scene['agent']->id,
        ]);
    }

    private function photo(string $piece): Media
    {
        return $this->etat->addMedia(UploadedFile::fake()->image('photo.jpg', 60, 40))
            ->withCustomProperties(['room_name' => $piece])
            ->toMediaCollection('room_photos');
    }

    private function perdre(Media $photo): void
    {
        Storage::disk($photo->disk)->delete($photo->getPathRelativeToRoot());
    }

    private function signer(User $qui, string $role, ?string $code = null): TestResponse
    {
        Sanctum::actingAs($qui);

        return $this->postJson("/api/inventories/{$this->etat->id}/sign", array_filter(['role' => $role, 'signature' => self::SIGNATURE, 'code' => $code]));
    }

    private function codeEnvoye(): string
    {
        Sanctum::actingAs($this->scene['agent']);
        $this->postJson("/api/inventories/{$this->etat->id}/sign/onsite-code")->assertStatus(202);
        $code = '';
        Notification::assertSentTo($this->scene['tenant'], LeaseSignatureCodeNotification::class, function (LeaseSignatureCodeNotification $n) use (&$code): bool {
            $code = $n->code;

            return true;
        });

        return $code;
    }

    /** @return array<string, array{Closure}> le disque qui lève (R2), et celui qui rend `null` (`local`) */
    public static function disques(): array
    {
        return [
            'disque qui lève' => [fn () => null],
            'disque qui rend null' => [function (): void {
                Storage::fake('local');
                config(['media-library.disk_name' => 'local']);
            }],
        ];
    }

    #[DataProvider('disques')]
    public function test_une_photo_absente_refuse_les_deux_signatures_en_nommant_les_pieces(Closure $poserLeDisque): void
    {
        $poserLeDisque();
        $this->photo('Living room');
        $perdue = $this->photo('Kitchen');

        $this->signer($this->scene['landlord'], 'landlord')->assertOk();
        $this->perdre($perdue);

        $this->signer($this->scene['tenant'], 'tenant')->assertStatus(422)
            ->assertJsonPath('code', 'inventory.photo_missing')
            ->assertJsonPath('params.rooms', ['Kitchen']);
        $this->assertNull($this->etat->fresh()->traceability_hash);
        $this->assertFalse($this->etat->fresh()->tenant_signed);

        // La première signature est refusée de même : elle bloquait le dossier au lieu de le dire.
        Inventory::query()->whereKey($this->etat->id)->update(['owner_signed' => false]);
        $this->signer($this->scene['landlord'], 'landlord')->assertStatus(422)->assertJsonPath('code', 'inventory.photo_missing');
    }

    public function test_la_soumission_refuse_une_photo_absente_et_dit_la_panne(): void
    {
        Inventory::query()->whereKey($this->etat->id)->update(['status' => InventoryStatus::Draft]);
        $perdue = $this->photo('Kitchen');
        $chemin = "/api/inventories/{$this->etat->id}/submit";
        Sanctum::actingAs($this->scene['agent']);

        RemoteDiskFake::pendantUnePanne(fn () => $this->postJson($chemin)->assertStatus(503)->assertJsonPath('code', 'inventory.photos_unavailable'));
        $this->perdre($perdue);
        $this->postJson($chemin)->assertStatus(422)->assertJsonPath('code', 'inventory.photo_missing');
        $this->assertSame(InventoryStatus::Draft, $this->etat->fresh()->status);

        // La sortie : la photo perdue se retire du brouillon, une autre la remplace.
        $this->deleteJson("/api/inventories/{$this->etat->id}/room-photos/{$perdue->id}")->assertNoContent();
        $this->photo('Kitchen');
        $this->postJson($chemin)->assertOk()->assertJsonPath('data.status', 'pending_signature');
    }

    /** @return array<string, array{bool}> */
    public static function pannes(): array
    {
        return ['la présence ne se lit pas non plus' => [false], 'le disque dit encore que la photo existe' => [true]];
    }

    #[DataProvider('pannes')]
    public function test_une_panne_du_disque_rend_503_et_le_meme_code_signe_ensuite(bool $presenceLisible): void
    {
        $this->photo('Kitchen');
        $code = $this->codeEnvoye();

        RemoteDiskFake::pendantUnePanne(
            fn () => $this->signer($this->scene['agent'], 'tenant', $code)->assertStatus(503)->assertJsonPath('code', 'inventory.photos_unavailable'),
            presenceLisible: $presenceLisible,
        );
        $this->assertFalse($this->etat->fresh()->tenant_signed);

        $this->signer($this->scene['agent'], 'tenant', $code)->assertOk()->assertJsonPath('data.tenant_signed', true);
    }

    public function test_une_photo_absente_ne_consomme_pas_le_code_sur_place(): void
    {
        $photo = $this->photo('Kitchen');
        $octets = Storage::disk($photo->disk)->get($photo->getPathRelativeToRoot());
        $code = $this->codeEnvoye();

        $this->perdre($photo);
        $this->signer($this->scene['agent'], 'tenant', $code)->assertStatus(422)->assertJsonPath('code', 'inventory.photo_missing');

        Storage::disk($photo->disk)->put($photo->getPathRelativeToRoot(), $octets);
        $this->signer($this->scene['agent'], 'tenant', $code)->assertOk();
    }

    /** P339.04 (TCK-4011 ; ADR-0098, amendement du 2026-12-26) — le code ne part pas pour une signature impossible ; la photo remise, il part. */
    public function test_sur_place_une_photo_absente_ou_une_panne_refuse_l_envoi_du_code(): void
    {
        $photo = $this->photo('Kitchen');
        $octets = Storage::disk($photo->disk)->get($photo->getPathRelativeToRoot());
        $chemin = "/api/inventories/{$this->etat->id}/sign/onsite-code";
        Sanctum::actingAs($this->scene['agent']);

        RemoteDiskFake::pendantUnePanne(fn () => $this->postJson($chemin)->assertStatus(503)->assertJsonPath('code', 'inventory.photos_unavailable'));
        $this->perdre($photo);
        $this->postJson($chemin)->assertStatus(422)
            ->assertJsonPath('code', 'inventory.photo_missing')
            ->assertJsonPath('params.rooms', ['Kitchen']);
        Notification::assertNothingSent();

        Storage::disk($photo->disk)->put($photo->getPathRelativeToRoot(), $octets);
        $this->postJson($chemin)->assertStatus(202);
    }

    /** P339.04 — par lien, qui le tient n'a rien prouvé : la pièce n'est nommée ni dans les paramètres, ni dans la phrase. */
    public function test_par_lien_une_photo_absente_ou_une_panne_refuse_l_envoi_du_code_sans_nommer_la_piece(): void
    {
        $photo = $this->photo('Kitchen');
        $octets = Storage::disk($photo->disk)->get($photo->getPathRelativeToRoot());
        [$jeton, $lien] = $this->lien($this->scene['tenant'], 'inventory.sign', $this->etat, '+221770007788');
        $chemin = "/api/a/{$jeton}/code";

        RemoteDiskFake::pendantUnePanne(fn () => $this->postJson($chemin)->assertStatus(503)->assertJsonPath('code', 'inventory.photos_unavailable'));
        $this->perdre($photo);
        $refus = $this->postJson($chemin)->assertStatus(422)
            ->assertJsonPath('code', 'inventory.photo_missing')
            ->assertJsonPath('message', __('errors.inventory.photo_missing_unnamed'));
        $this->assertStringNotContainsString('Kitchen', (string) $refus->getContent());
        Notification::assertNothingSent();
        $this->assertNull($lien->fresh()->used_at);

        Storage::disk($photo->disk)->put($photo->getPathRelativeToRoot(), $octets);
        $this->postJson($chemin)->assertOk();
    }

    /** Un lien d'action essayait le code AVANT la signature : la panne le consommait aussi. */
    public function test_par_lien_la_panne_ne_consomme_ni_le_code_ni_le_lien(): void
    {
        $this->photo('Kitchen');
        [$jeton, $lien] = $this->lien($this->scene['tenant'], 'inventory.sign', $this->etat, '+221770007788');
        $this->postJson("/api/a/{$jeton}/code")->assertOk();
        $code = '';
        Notification::assertSentOnDemand(LeaseSignatureCodeNotification::class, function (LeaseSignatureCodeNotification $n) use (&$code): bool {
            $code = $n->code;

            return true;
        });
        $corps = ['signature' => self::SIGNATURE, 'code' => $code];

        RemoteDiskFake::pendantUnePanne(fn () => $this->postJson("/api/a/{$jeton}", $corps)->assertStatus(503)->assertJsonPath('code', 'inventory.photos_unavailable'));
        $this->assertNull($lien->fresh()->used_at);

        $this->postJson("/api/a/{$jeton}", $corps)->assertOk();
        $this->assertTrue($this->etat->fresh()->tenant_signed);
    }

    /** L'empreinte figée ne change pas : celle des octets, comme avant (TCK-596). */
    public function test_les_photos_lues_sont_celles_de_l_empreinte(): void
    {
        $photo = $this->photo('Kitchen');
        $this->signer($this->scene['landlord'], 'landlord')->assertOk();
        $this->signer($this->scene['tenant'], 'tenant')->assertOk()->assertJsonPath('data.status', 'signed');

        $signe = $this->etat->fresh();
        $empreinte = hash('sha256', (string) json_encode([
            'id' => $signe->id,
            'property_id' => $signe->property_id,
            'lease_id' => $signe->lease_id,
            'type' => $signe->type->value,
            'conducted_at' => $signe->conducted_at->toIso8601String(),
            'rooms' => $signe->rooms,
            'tenant_signature_hash' => $signe->tenant_signature_hash,
            'owner_signature_hash' => $signe->owner_signature_hash,
            'owner_signed_by_user_id' => $signe->owner_signed_by_user_id,
            'owner_signed_on_behalf_of_user_id' => $signe->owner_signed_on_behalf_of_user_id,
            'room_photos' => [[
                'room_name' => 'Kitchen',
                'sha256' => hash('sha256', (string) Storage::disk($photo->disk)->get($photo->getPathRelativeToRoot())),
            ]],
        ], JSON_UNESCAPED_UNICODE));
        $this->assertSame($empreinte, $signe->traceability_hash);
    }
}
