<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\DisqueEnPanne;
use Tests\Support\ImageEnTete;
use Tests\TestCase;

class AuthProfileTest extends TestCase
{
    use RefreshDatabase;

    public function test_authenticated_user_can_get_own_profile(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)->getJson('/api/auth/me');

        $response->assertStatus(200)
            ->assertJsonFragment([
                'email' => $user->email,
                'first_name' => $user->first_name,
                'last_name' => $user->last_name,
            ]);
    }

    public function test_authenticated_user_can_update_profile(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)->putJson('/api/auth/profile', [
            'first_name' => 'Updated',
            'last_name' => 'Name',
            'bio' => 'My updated bio.',
        ]);

        $response->assertStatus(200)
            ->assertJsonFragment([
                'first_name' => 'Updated',
                'last_name' => 'Name',
            ]);

        $this->assertDatabaseHas('users', [
            'id' => $user->id,
            'first_name' => 'Updated',
            'last_name' => 'Name',
        ]);
    }

    public function test_profile_update_validates_required_fields(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)->putJson('/api/auth/profile', ['first_name' => '']);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['first_name']);
    }

    /** TCK-623 — un compte ouvert par téléphone n'a pas de nom ; sa bio s'enregistre quand même. */
    public function test_un_compte_sans_nom_enregistre_sa_bio_sans_envoyer_de_nom(): void
    {
        $user = User::factory()->create(['first_name' => '', 'last_name' => '']);
        $token = $user->createToken('test')->plainTextToken;

        $this->withToken($token)->putJson('/api/auth/profile', ['bio' => 'Bailleur à Thiès'])
            ->assertOk()
            ->assertJsonFragment(['bio' => 'Bailleur à Thiès']);
    }

    /** TCK-623 — le prénom suffit : le nom de famille vide s'enregistre vide, pas en erreur. */
    public function test_le_nom_de_famille_est_facultatif(): void
    {
        $user = User::factory()->create(['first_name' => '', 'last_name' => '']);
        $token = $user->createToken('test')->plainTextToken;

        $this->withToken($token)->putJson('/api/auth/profile', ['first_name' => 'Awa', 'last_name' => ''])
            ->assertOk()
            ->assertJsonFragment(['first_name' => 'Awa', 'last_name' => '']);
    }

    public function test_hidden_fields_are_not_returned(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)->getJson('/api/auth/me');

        $response->assertStatus(200);
        $data = $response->json();

        $this->assertArrayNotHasKey('password', $data);
        $this->assertArrayNotHasKey('remember_token', $data);
        $this->assertArrayNotHasKey('two_factor_secret', $data);
        $this->assertArrayNotHasKey('two_factor_recovery_codes', $data);
    }

    public function test_profile_update_accepts_valid_e164_phone(): void
    {
        $user = User::factory()->create(['phone' => null, 'phone_verified_at' => null]);
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)->putJson('/api/auth/profile', [
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'phone' => '+221770000000',
        ]);

        $response->assertStatus(200)
            ->assertJsonFragment(['phone' => '+221770000000']);
    }

    public function test_profile_update_stores_avatar_in_media_collection(): void
    {
        Storage::fake('public');

        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)->post('/api/auth/profile', [
            '_method' => 'PUT',
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'avatar' => UploadedFile::fake()->image('avatar.jpg', 256, 256),
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('avatar_url', fn (?string $url) => filled($url));

        $this->assertCount(1, $user->fresh()->getMedia('avatar'));
    }

    /**
     * TCK-762 (P10.05) — l'avatar vit sur le disque public : réencodé à l'upload, il ne garde
     * aucun EXIF (la position GPS d'un selfie comprise), et l'orientation est appliquée aux pixels
     * avant que le marqueur disparaisse.
     */
    public function test_profile_update_strips_exif_from_the_stored_avatar(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        $this->withToken($token)->post('/api/auth/profile', [
            '_method' => 'PUT',
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'avatar' => ImageEnTete::jpegAvecExif(200, 100, orientation: 6),
        ])->assertStatus(200);

        $media = $user->fresh()->getFirstMedia('avatar');
        $this->assertNotNull($media);
        $original = Storage::disk($media->disk)->get($media->getPathRelativeToRoot());
        $miniature = Storage::disk($media->conversions_disk)->get($media->getPathRelativeToRoot('thumbnail'));

        foreach (['original' => $original, 'thumbnail' => $miniature] as $quoi => $octets) {
            $exif = @exif_read_data('data://image/jpeg;base64,'.base64_encode((string) $octets));
            $this->assertFalse(is_array($exif) && isset($exif['GPSLatitudeRef']), "{$quoi} : la position GPS a survécu");
            $this->assertFalse(is_array($exif) && isset($exif['Orientation']), "{$quoi} : l'EXIF a survécu");
        }

        // Orientation 6 : 200 × 100 tourné d'un quart de tour.
        $this->assertSame([100, 200], array_slice((array) getimagesizefromstring((string) $original), 0, 2));
    }

    /** TCK-762 (P10.05) — `avatar_url` sert la miniature carrée, jamais l'original déposé. */
    public function test_profile_avatar_url_is_the_thumbnail_conversion(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)->post('/api/auth/profile', [
            '_method' => 'PUT',
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'avatar' => UploadedFile::fake()->image('avatar.jpg', 256, 256),
        ])->assertStatus(200);

        $media = $user->fresh()->getFirstMedia('avatar');
        $this->assertSame($media->getUrl('thumbnail'), $response->json('avatar_url'));
        $this->assertNotSame($media->getUrl(), $response->json('avatar_url'));
    }

    /**
     * TCK-677 (P10.02) — l'avatar a lui aussi une miniature synchrone, et il suffit d'un compte
     * pour l'envoyer : au-delà de 20 Mpx, il est refusé sur son en-tête, sans être décodé.
     */
    public function test_profile_update_rejects_avatar_above_twenty_megapixels(): void
    {
        Storage::fake('public');

        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        $this->withToken($token)->post('/api/auth/profile', [
            '_method' => 'PUT',
            'first_name' => $user->first_name,
            'avatar' => ImageEnTete::png(9000, 9000, 'avatar.png'),
        ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['avatar']);

        $this->assertCount(0, $user->fresh()->getMedia('avatar'));
    }

    /** TCK-751 (P10.06) — un avatar HEIC est refusé : servi brut, il n'avait aucune miniature. */
    public function test_profile_update_rejects_a_heic_avatar(): void
    {
        Storage::fake('public');

        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        $this->withToken($token)->post('/api/auth/profile', [
            '_method' => 'PUT',
            'first_name' => $user->first_name,
            'avatar' => ImageEnTete::heic('selfie.heic'),
        ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['avatar']);

        $this->assertCount(0, $user->fresh()->getMedia('avatar'));
    }

    public function test_profile_update_can_remove_avatar(): void
    {
        Storage::fake('public');

        $user = User::factory()->create();
        $user->addMedia(UploadedFile::fake()->image('avatar.jpg'))
            ->toMediaCollection('avatar');
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)->post('/api/auth/profile', [
            '_method' => 'PUT',
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'avatar_remove' => '1',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('avatar_url', null);

        $this->assertCount(0, $user->fresh()->getMedia('avatar'));
    }

    public function test_profile_update_rejects_non_e164_phone(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)->putJson('/api/auth/profile', [
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'phone' => '0770000000',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['phone']);
    }

    /**
     * TCK-574 — le profil enregistrait `+330612345678` (forme E.164, aucun réseau ne l'achemine)
     * et `+2217801437100` (dix chiffres après `+221`) ; `send-otp` refusait ensuite d'y envoyer.
     * Le profil juge désormais par les mêmes règles.
     *
     * @return array<string, array{0: string}>
     */
    public static function numerosInjoignables(): array
    {
        return [
            'préfixe national sous +33' => ['+330612345678'],
            'numéro sénégalais trop long' => ['+2217801437100'],
            'numéro sénégalais trop court' => ['+22178014371'],
        ];
    }

    #[DataProvider('numerosInjoignables')]
    public function test_profile_update_refuse_un_numero_injoignable(string $numero): void
    {
        $user = User::factory()->create(['phone' => null]);
        $token = $user->createToken('test')->plainTextToken;

        $this->withToken($token)->putJson('/api/auth/profile', [
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'phone' => $numero,
        ])->assertStatus(422)->assertJsonValidationErrors(['phone']);

        $this->assertNull($user->fresh()->phone);
    }

    public function test_profile_update_garde_le_zero_significatif_italien_et_l_effacement(): void
    {
        $user = User::factory()->create(['phone' => '+221770000000']);
        $token = $user->createToken('test')->plainTextToken;
        $corps = ['first_name' => $user->first_name, 'last_name' => $user->last_name];

        $this->withToken($token)->putJson('/api/auth/profile', $corps + ['phone' => '+390612345678'])->assertOk();
        $this->assertSame('+390612345678', $user->fresh()->phone);

        $this->withToken($token)->putJson('/api/auth/profile', $corps + ['phone' => ''])->assertOk();
        $this->assertNull($user->fresh()->phone);
    }

    /**
     * TCK-589 p3-1 — remplacer un numéro VÉRIFIÉ exige désormais une preuve
     * (`PhoneChangeGuard`) : le test porte le mot de passe du factory ('password'),
     * et garde son objet, la vérification levée au changement.
     */
    public function test_changing_phone_resets_phone_verified_at(): void
    {
        $user = User::factory()->create([
            'phone' => '+221770000000',
            'phone_verified_at' => now(),
        ]);
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)->putJson('/api/auth/profile', [
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'phone' => '+221780000000',
            'current_password' => 'password',
        ]);

        $response->assertStatus(200)
            ->assertJsonFragment([
                'phone' => '+221780000000',
                'phone_verified_at' => null,
            ]);

        $this->assertDatabaseHas('users', [
            'id' => $user->id,
            'phone' => '+221780000000',
            'phone_verified_at' => null,
        ]);
    }

    public function test_keeping_phone_unchanged_keeps_verification_intact(): void
    {
        $verifiedAt = now()->subDay();
        $user = User::factory()->create([
            'phone' => '+221770000000',
            'phone_verified_at' => $verifiedAt,
        ]);
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)->putJson('/api/auth/profile', [
            'first_name' => 'Same',
            'last_name' => 'Name',
            'phone' => '+221770000000',
        ]);

        $response->assertStatus(200);
        $this->assertNotNull($user->fresh()->phone_verified_at);
    }

    /** TCK-589 p3-1 — retirer un numéro vérifié exige la même preuve que le remplacer. */
    public function test_clearing_phone_with_empty_string_sets_null(): void
    {
        $user = User::factory()->create([
            'phone' => '+221770000000',
            'phone_verified_at' => now(),
        ]);
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)->putJson('/api/auth/profile', [
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'phone' => '',
            'current_password' => 'password',
        ]);

        $response->assertStatus(200);
        $fresh = $user->fresh();
        $this->assertNull($fresh->phone);
        $this->assertNull($fresh->phone_verified_at);
    }

    /**
     * TCK-3264 (P272.10) — l'avatar en panne à sa miniature : ni ligne, ni original oublié sur le disque
     * PUBLIC, qu'aucun balayage ne nettoie ; l'avatar en place reste.
     */
    public function test_a_failed_avatar_leaves_nothing_and_keeps_the_previous_one(): void
    {
        $user = User::factory()->create(['first_name' => 'Awa']);
        $token = $user->createToken('test')->plainTextToken;
        $envoyer = fn (string $prenom) => $this->withToken($token)->post('/api/auth/profile', [
            '_method' => 'PUT',
            'first_name' => $prenom,
            'last_name' => $user->last_name,
            'avatar' => UploadedFile::fake()->image('avatar.jpg', 256, 256),
        ], ['Accept' => 'application/json']);
        $envoyer('Awa')->assertOk();
        $enPlace = $user->fresh()->getFirstMedia('avatar');
        $disque = Storage::disk($enPlace->disk);
        $fichiers = $disque->allFiles();

        foreach ([null, fn (string $chemin) => str_contains($chemin, 'conversions')] as $echoue) {
            $panne = DisqueEnPanne::public($echoue);
            $envoyer('Coumba')->assertServerError();
            $panne->reparer();

            $this->assertSame([$enPlace->id], $user->fresh()->getMedia('avatar')->pluck('id')->all());
            $this->assertSame($fichiers, $disque->allFiles());
            $this->assertSame('Awa', $user->fresh()->first_name);
        }
    }
}
