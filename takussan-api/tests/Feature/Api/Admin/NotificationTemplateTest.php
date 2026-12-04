<?php

namespace Tests\Feature\Api\Admin;

use App\Domain\Notifications\EditableNotificationEvents;
use App\Domain\Notifications\NotificationCode;
use App\Models\Booking;
use App\Models\NotificationTemplate;
use App\Models\User;
use App\Notifications\CodedNotification;
use App\Services\Booking\BookingNotificationParams;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

class NotificationTemplateTest extends TestCase
{
    use RefreshDatabase;

    public function test_super_admin_can_update_and_preview_template(): void
    {
        $this->actingAsRole('super_admin');

        $this->patchJson('/api/admin/notification-templates/booking_confirmed/email', [
            'is_active' => true,
            'templates' => [
                'fr' => [
                    'subject' => 'Réservation {{ booking.code }}',
                    'body' => 'Bonjour {{ user.first_name }}, {{ property.title }} est confirmée.',
                ],
            ],
        ])->assertOk()
            ->assertJsonPath('data.templates.fr.subject', 'Réservation {{ booking.code }}');

        $this->postJson('/api/admin/notification-templates/booking_confirmed/email/preview', [
            'locale' => 'fr',
        ])->assertOk()
            ->assertJsonPath('data.subject', 'Réservation BK-2026-001')
            ->assertJsonPath('data.body', 'Bonjour Awa, Villa Almadies est confirmée.');

        $this->assertTrue(Activity::query()->where('event', 'super_admin_notification_template_updated')->exists());
    }

    public function test_unknown_placeholder_is_rejected(): void
    {
        $this->actingAsRole('super_admin');

        $this->patchJson('/api/admin/notification-templates/booking_confirmed/email', [
            'templates' => [
                'fr' => ['subject' => 'Test', 'body' => 'Bonjour {{ unknown }}'],
            ],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('templates.fr.body');
    }

    public function test_sms_longer_than_six_segments_is_rejected(): void
    {
        $this->actingAsRole('super_admin');

        $this->patchJson('/api/admin/notification-templates/booking_confirmed/sms', [
            'templates' => [
                'fr' => ['body' => str_repeat('a', 961)],
            ],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('templates.fr.body');
    }

    public function test_booking_mail_uses_active_template_and_falls_back_when_disabled(): void
    {
        $booking = Booking::factory()->create(['reference_number' => 'BK-1']);
        $user = User::factory()->create(['first_name' => 'Awa']);

        NotificationTemplate::create([
            'event' => 'booking_confirmed',
            'channel' => 'email',
            'locale' => 'fr',
            'subject' => 'Sujet {{ booking.code }}',
            'body' => 'Corps {{ user.first_name }}',
            'is_active' => true,
        ]);

        // TCK-1053 — le gabarit `booking_confirmed` est lu par le code `booking.confirmed`, seul
        // envoi réel de la confirmation ; `NewBookingNotification`, sans émetteur, est retirée.
        $notification = new CodedNotification(
            NotificationCode::BookingConfirmed,
            BookingNotificationParams::for($booking, NotificationCode::BookingConfirmed),
        );

        app()->setLocale('fr');
        $mail = $notification->toMail($user);
        $this->assertSame('Sujet BK-1', $mail->subject);
        $this->assertStringContainsString('Corps Awa', implode("\n", $mail->introLines));

        NotificationTemplate::query()->update(['is_active' => false]);
        $fallback = $notification->toMail($user);
        $this->assertNotSame('Sujet BK-1', $fallback->subject);
    }

    /**
     * TCK-748 (P06.07) — chaque langue est pré-remplie depuis `lang/{locale}`, et l'enregistrement
     * ne persiste que les langues modifiées. Avant, `fallbackBody()` rendait le corps français pour
     * les trois langues, et la première sauvegarde écrivait ce français dans les lignes `en` et `wo`.
     */
    public function test_each_locale_is_prefilled_from_its_lang_file(): void
    {
        $this->actingAsRole('super_admin');

        foreach (['booking_confirmed', 'payment_received', 'maintenance_created'] as $event) {
            $templates = $this->getJson("/api/admin/notification-templates/{$event}/email")
                ->assertOk()
                ->json('data.templates');

            $this->assertSame(__("notifications.editable_templates.{$event}.body", [], 'fr'), $templates['fr']['body']);
            $this->assertSame(__("notifications.editable_templates.{$event}.body", [], 'en'), $templates['en']['body']);
            $this->assertSame(__("notifications.editable_templates.{$event}.subject", [], 'en'), $templates['en']['subject']);
            $this->assertNotSame($templates['fr']['body'], $templates['en']['body'], $event);
            $this->assertNotSame($templates['fr']['subject'], $templates['en']['subject'], $event);
        }
    }

    public function test_only_modified_locales_are_persisted(): void
    {
        $this->actingAsRole('super_admin');

        $templates = $this->getJson('/api/admin/notification-templates/booking_confirmed/email')
            ->json('data.templates');
        $englishBody = $templates['en']['body'];
        $templates['fr']['body'] = 'Bonjour {{ user.first_name }}, c\'est confirmé.';

        $this->patchJson('/api/admin/notification-templates/booking_confirmed/email', [
            'is_active' => true,
            'templates' => $templates,
        ])->assertOk()
            ->assertJsonPath('data.templates.fr.body', 'Bonjour {{ user.first_name }}, c\'est confirmé.')
            ->assertJsonPath('data.templates.en.body', $englishBody);

        $this->assertSame(
            ['fr'],
            NotificationTemplate::query()->where('event', 'booking_confirmed')->where('channel', 'email')
                ->pluck('locale')->all(),
        );

        // Une langue ajoutée ensuite s'écrit seule, et la ligne `fr` garde son texte.
        $templates['en']['body'] = 'Hello {{ user.first_name }}, confirmed.';
        $this->patchJson('/api/admin/notification-templates/booking_confirmed/email', [
            'is_active' => true,
            'templates' => $templates,
        ])->assertOk();

        $this->assertEqualsCanonicalizing(
            ['fr', 'en'],
            NotificationTemplate::query()->where('event', 'booking_confirmed')->where('channel', 'email')
                ->pluck('locale')->all(),
        );
    }

    public function test_deactivating_an_untouched_template_is_kept(): void
    {
        $this->actingAsRole('super_admin');

        $templates = $this->getJson('/api/admin/notification-templates/payment_received/sms')
            ->json('data.templates');

        $this->patchJson('/api/admin/notification-templates/payment_received/sms', [
            'is_active' => false,
            'templates' => $templates,
        ])->assertOk()
            ->assertJsonPath('data.is_active', false);
    }

    /**
     * TCK-2114 (P214.02) — `is_active` absent du `PATCH` garde l'état que la lecture rend : un appel
     * qui ne porte que `templates` réactivait un gabarit coupé (`?? true`).
     */
    public function test_un_patch_sans_is_active_garde_un_gabarit_coupe(): void
    {
        $this->actingAsRole('super_admin');
        $url = '/api/admin/notification-templates/payment_received/sms';
        $templates = $this->getJson($url)->json('data.templates');

        $this->patchJson($url, ['is_active' => false, 'templates' => $templates])
            ->assertOk()
            ->assertJsonPath('data.is_active', false);

        $templates['fr']['body'] = 'Paiement reçu.';
        $this->patchJson($url, ['templates' => $templates])
            ->assertOk()
            ->assertJsonPath('data.is_active', false)
            ->assertJsonPath('data.templates.fr.body', 'Paiement reçu.');

        $this->assertFalse(NotificationTemplate::query()
            ->where('event', 'payment_received')->where('channel', 'sms')
            ->where('is_active', true)->exists());
    }

    public function test_un_patch_sans_is_active_sur_un_gabarit_jamais_ecrit_le_garde_actif(): void
    {
        $this->actingAsRole('super_admin');

        $this->patchJson('/api/admin/notification-templates/booking_confirmed/email', [
            'templates' => ['fr' => ['subject' => 'Sujet', 'body' => 'Corps']],
        ])->assertOk()
            ->assertJsonPath('data.is_active', true);
    }

    /**
     * TCK-3058 (AC1, AC2) — l'aperçu rend la SAISIE : « Bonjour » corrigé sans enregistrer, alors que la version
     * enregistrée dit « Bonjuor ». Rien n'est écrit sur `notification_templates` (compte, `updated_at`, requêtes).
     */
    public function test_l_apercu_rend_la_saisie_sans_rien_ecrire(): void
    {
        $this->actingAsRole('super_admin');
        $url = '/api/admin/notification-templates/booking_confirmed/email';
        $this->patchJson($url, ['is_active' => true, 'templates' => ['fr' => [
            'subject' => 'Sujet {{ booking.code }}',
            'body' => 'Bonjuor {{ user.first_name }}',
        ]]])->assertOk();
        $avant = NotificationTemplate::query()->orderBy('id')->get(['id', 'body', 'updated_at'])->toArray();

        $ecritures = [];
        DB::listen(function ($query) use (&$ecritures): void {
            if (preg_match('/^\s*(insert|update|delete)\b.*notification_templates/is', $query->sql)) {
                $ecritures[] = $query->sql;
            }
        });

        $this->postJson("{$url}/preview", ['locale' => 'fr', 'subject' => 'Réservation {{ booking.code }}', 'body' => 'Bonjour {{ user.first_name }}'])
            ->assertOk()
            ->assertJsonPath('data.subject', 'Réservation BK-2026-001')
            ->assertJsonPath('data.body', 'Bonjour Awa');

        // Le corps seul : le sujet reste celui de la version enregistrée.
        $this->postJson("{$url}/preview", ['locale' => 'fr', 'body' => 'Bonjour {{ user.first_name }}'])
            ->assertOk()
            ->assertJsonPath('data.subject', 'Sujet BK-2026-001')
            ->assertJsonPath('data.body', 'Bonjour Awa');

        $this->assertSame([], $ecritures);
        $this->assertSame($avant, NotificationTemplate::query()->orderBy('id')->get(['id', 'body', 'updated_at'])->toArray());
    }

    /** TCK-3058 (AC2) — sans `body` ni `subject`, la version enregistrée (comportement d'avant, gardé). */
    public function test_l_apercu_sans_saisie_rend_la_version_enregistree(): void
    {
        $this->actingAsRole('super_admin');
        $url = '/api/admin/notification-templates/booking_confirmed/sms';
        $this->patchJson($url, ['is_active' => true, 'templates' => ['fr' => ['body' => 'Bonjuor {{ user.first_name }}']]])->assertOk();

        $this->postJson("{$url}/preview", ['locale' => 'fr'])
            ->assertOk()
            ->assertJsonPath('data.body', 'Bonjuor Awa');
    }

    /**
     * TCK-3058 — la PRÉSENCE de la clé décide, pas sa valeur : un corps effacé (`""`, que `ConvertEmptyStringsToNull`
     * rend `null`) s'affiche vide, et non comme la version enregistrée.
     */
    public function test_l_apercu_d_un_corps_efface_le_rend_vide(): void
    {
        $this->actingAsRole('super_admin');

        $this->postJson('/api/admin/notification-templates/booking_confirmed/sms/preview', ['locale' => 'fr', 'body' => ''])
            ->assertOk()
            ->assertJsonPath('data.body', '');
    }

    /** TCK-3058 — les bornes de l'enregistrement valent pour la saisie : l'erreur se lit sous le champ avant d'enregistrer. */
    public function test_l_apercu_de_la_saisie_garde_les_bornes_de_l_enregistrement(): void
    {
        $this->actingAsRole('super_admin');
        $url = '/api/admin/notification-templates/booking_confirmed/sms/preview';

        $this->postJson($url, ['locale' => 'fr', 'body' => 'Bonjour {{ inconnue }}'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('templates.fr.body');
        $this->postJson($url, ['locale' => 'fr', 'body' => str_repeat('a', 961)])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('templates.fr.body');
        $this->postJson('/api/admin/notification-templates/booking_confirmed/email/preview', ['locale' => 'fr', 'subject' => str_repeat('a', 256)])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('subject');
    }

    /**
     * TCK-3058 (AC5) — la liste dit sa portée en CODES : `total` est le nombre de cas de l'énumération, `editable` celui
     * des codes dont le gabarit est ouvert ici. Rien n'est un littéral : le calcul est éprouvé sur une liste fabriquée
     * (un événement éditable qui couvre deux codes compte 2 ; un code de plus change `total`).
     */
    public function test_la_liste_dit_sa_portee_en_codes(): void
    {
        $this->actingAsRole('super_admin');
        $codes = NotificationCode::cases();
        $editables = array_filter($codes, fn (NotificationCode $c) => $c->templateEvent() !== null && EditableNotificationEvents::has($c->templateEvent()));

        $this->getJson('/api/admin/notification-templates')
            ->assertOk()
            ->assertJsonPath('meta.total', count($codes))
            ->assertJsonPath('meta.editable', count($editables));

        $this->assertSame(['editable' => 2, 'total' => 3], EditableNotificationEvents::scopeOf(['payment_received', 'payment_received', null]));
        $this->assertSame(['editable' => 2, 'total' => 4], EditableNotificationEvents::scopeOf(['payment_received', 'payment_received', null, null]));
        $this->assertSame(['editable' => 0, 'total' => 1], EditableNotificationEvents::scopeOf(['lease_overdue']), 'un événement non ouvert ne compte pas');
    }

    /**
     * TCK-3058 (AC7) — `customized` : un gabarit actif existe (« Texte personnalisé »). Revenir au texte par défaut
     * (`is_active = false`) le rend `false` et garde le texte saisi en base.
     */
    public function test_customized_dit_si_un_gabarit_actif_existe(): void
    {
        $this->actingAsRole('super_admin');
        $url = '/api/admin/notification-templates/booking_confirmed/email';
        $this->getJson($url)->assertJsonPath('data.customized', false)->assertJsonPath('data.is_active', true);

        $this->patchJson($url, ['is_active' => true, 'templates' => ['fr' => ['subject' => 'S', 'body' => 'Mon texte']]])
            ->assertOk()
            ->assertJsonPath('data.customized', true);
        $liste = collect($this->getJson('/api/admin/notification-templates')->json('data'));
        $this->assertTrue($liste->firstWhere(fn ($i) => $i['event'] === 'booking_confirmed' && $i['channel'] === 'email')['customized']);
        $this->assertFalse($liste->firstWhere(fn ($i) => $i['event'] === 'payment_received' && $i['channel'] === 'email')['customized']);

        $saved = $this->getJson($url)->json('data.templates');
        $this->patchJson($url, ['is_active' => false, 'templates' => $saved])
            ->assertOk()
            ->assertJsonPath('data.customized', false);
        $this->assertSame('Mon texte', NotificationTemplate::query()->where('event', 'booking_confirmed')->where('channel', 'email')->where('locale', 'fr')->value('body'));
    }
}
