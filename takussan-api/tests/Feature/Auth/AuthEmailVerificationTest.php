<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Notifications\RegistrationConfirmationNotification as VerifyEmail;
use Illuminate\Auth\Events\Verified;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\URL;
use Tests\TestCase;

class AuthEmailVerificationTest extends TestCase
{
    use RefreshDatabase;

    public function test_user_can_verify_email_with_valid_signed_url(): void
    {
        $user = User::factory()->unverified()->create();
        $token = $user->createToken('test')->plainTextToken;

        $verificationUrl = URL::temporarySignedRoute(
            'verification.verify',
            now()->addMinutes(60),
            ['id' => $user->id, 'hash' => sha1($user->email)],
            false
        );

        // Extract path from URL for the request
        $path = $verificationUrl;

        $response = $this->withToken($token)->postJson($path);

        $response->assertStatus(200)
            ->assertJson(['message' => __('messages.email_verified')]);

        $this->assertNotNull($user->fresh()->email_verified_at);
    }

    public function test_verification_fails_with_invalid_signature(): void
    {
        $user = User::factory()->unverified()->create();
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)
            ->postJson("/api/auth/verify-email/{$user->id}/invalidsignature");

        $response->assertStatus(403);
    }

    public function test_already_verified_user_gets_success_message(): void
    {
        $user = User::factory()->create(); // verified by default in factory
        $token = $user->createToken('test')->plainTextToken;

        $verificationUrl = URL::temporarySignedRoute(
            'verification.verify',
            now()->addMinutes(60),
            ['id' => $user->id, 'hash' => sha1($user->email)],
            false
        );

        $path = $verificationUrl;

        $response = $this->withToken($token)->postJson($path);

        $response->assertStatus(200)
            ->assertJson(['message' => __('messages.email_already_verified')]);
    }

    /** TCK-624 — ouvert sur un autre appareil, sans session : le lien suffit. */
    public function test_le_lien_verifie_sans_session(): void
    {
        $user = User::factory()->unverified()->create();
        $path = URL::temporarySignedRoute(
            'verification.verify',
            now()->addMinutes(60),
            ['id' => $user->id, 'hash' => sha1($user->email)],
            false
        );

        $this->postJson($path)->assertOk()->assertJson(['message' => __('messages.email_verified')]);
        $this->assertNotNull($user->fresh()->email_verified_at);
    }

    /**
     * TCK-3184 (P264.04) — ouvrir le lien ne vérifie rien : une passerelle de messagerie qui l'inspecte le
     * faisait à la place du titulaire. Le même lien, confirmé, vérifie : ceux déjà envoyés servent encore.
     */
    public function test_ouvrir_le_lien_ne_verifie_rien(): void
    {
        Event::fake([Verified::class]);
        $user = User::factory()->unverified()->create();
        $path = URL::temporarySignedRoute(
            'verification.verify',
            now()->addMinutes(60),
            ['id' => $user->id, 'hash' => sha1($user->email)],
            false
        );

        foreach (['GET', 'HEAD'] as $methode) {
            $this->call($methode, $path)->assertStatus(405);
            $this->assertNull($user->fresh()->email_verified_at, $methode);
        }
        Event::assertNotDispatched(Verified::class);

        $this->postJson($path)->assertOk();
        $this->assertNotNull($user->fresh()->email_verified_at);
        Event::assertDispatchedTimes(Verified::class, 1);
    }

    /** TCK-624 — un lien émis pour l'ancienne adresse ne vérifie pas la nouvelle. */
    public function test_un_lien_d_une_autre_adresse_est_refuse(): void
    {
        $user = User::factory()->unverified()->create();
        $path = URL::temporarySignedRoute(
            'verification.verify',
            now()->addMinutes(60),
            ['id' => $user->id, 'hash' => sha1('ancienne@example.com')],
            false
        );

        $this->postJson($path)->assertForbidden();
        $this->assertNull($user->fresh()->email_verified_at);
    }

    /** TCK-624 — sans session, la signature reste exigée. */
    public function test_sans_session_la_signature_reste_exigee(): void
    {
        $user = User::factory()->unverified()->create();

        $this->postJson("/api/auth/verify-email/{$user->id}/".sha1($user->email))->assertForbidden();
        $this->assertNull($user->fresh()->email_verified_at);
    }

    public function test_user_can_resend_verification_email(): void
    {
        Notification::fake();

        $user = User::factory()->unverified()->create();
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)
            ->postJson('/api/auth/email/resend');

        $response->assertStatus(200)
            ->assertJson(['message' => __('messages.verification_email_resent')]);

        Notification::assertSentTo($user, VerifyEmail::class);
    }

    public function test_verification_email_points_to_frontend_with_api_signature(): void
    {
        config(['app.frontend_url' => 'http://localhost:3000']);

        $user = User::factory()->unverified()->create();
        $notification = new VerifyEmail;
        $actionUrl = $notification->toMail($user)->actionUrl;

        $this->assertStringStartsWith(
            'http://localhost:3000/auth/verify-email/'.$user->id.'/'.sha1($user->email),
            $actionUrl
        );
        $this->assertStringContainsString('signature=', $actionUrl);

        $apiPath = str_replace(
            'http://localhost:3000/auth/verify-email',
            '/api/auth/verify-email',
            $actionUrl
        );

        $this->withToken($user->createToken('test')->plainTextToken)
            ->postJson($apiPath)
            ->assertOk();

        $this->assertNotNull($user->fresh()->email_verified_at);
    }

    public function test_resend_fails_if_email_already_verified(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        $response = $this->withToken($token)
            ->postJson('/api/auth/email/resend');

        $response->assertStatus(422);
    }
}
