<?php

namespace Tests\Feature\Auth;

use App\Models\AccountDeletionRequest;
use App\Models\ActionLink;
use App\Models\AlertSubscriber;
use App\Models\AppNotification;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Customer;
use App\Models\DataExport;
use App\Models\Document;
use App\Models\Enums\DataExportStatus;
use App\Models\Enums\DocumentType;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\UserStatus;
use App\Models\Invitation;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\MessageRelay;
use App\Models\NotificationDeliveryAttempt;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\PropertyVisit;
use App\Models\SavedSearch;
use App\Models\User;
use App\Models\WhatsappContact;
use App\Notifications\AccountDeletionExecutedNotification;
use App\Services\Account\AccountDeletionService;
use App\Services\Notifications\Sms\SmsRouterDriver;
use App\Services\Pont\Canaux\SuiviDesSms;
use App\Services\Privacy\DataExportBuilder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

class AccountDeletionExecuteTest extends TestCase
{
    use RefreshDatabase;

    public function test_execute_anonymizes_user_fields(): void
    {
        Notification::fake();

        $user = User::factory()->create([
            'first_name' => 'Alice',
            'last_name' => 'Doe',
            'phone' => '+221700000000',
            'bio' => 'About me',
            'google_id' => 'g-1',
        ]);
        $request = AccountDeletionRequest::factory()->for($user)->due()->create();

        app(AccountDeletionService::class)->executeDeletion($request);

        $fresh = User::withTrashed()->find($user->id);
        // First/last name are NOT NULL on the schema, hence empty strings.
        $this->assertSame('', $fresh->first_name);
        $this->assertSame('', $fresh->last_name);
        $this->assertNull($fresh->phone);
        $this->assertNull($fresh->bio);
        $this->assertNull($fresh->google_id);
        $this->assertNull($fresh->facebook_id);
        $this->assertNull($fresh->apple_id);
        $this->assertSame('deleted-'.$user->id.'@takussan.local', $fresh->email);
        $this->assertSame(UserStatus::Deleted->value, $fresh->status->value);
        $this->assertNotNull($fresh->deleted_at);

        $this->assertNotNull($request->fresh()->executed_at);
    }

    /**
     * TCK-633 (lot C, vérification adverse S9) — le second numéro et les cases WhatsApp sont des
     * données personnelles posées par le lot C : l'effacement les retire comme `phone`. Les CGU
     * (date et version) restent : c'est la trace d'un consentement, pas une donnée qui identifie.
     */
    public function test_execute_efface_le_second_numero_et_les_cases_whatsapp(): void
    {
        Notification::fake();

        $user = User::factory()->create([
            'phone' => '+221700000971',
            'phone_verified_at' => now(),
            'phone_whatsapp' => true,
        ]);
        $user->forceFill([
            'secondary_phone' => '+221770000972',
            'secondary_phone_verified_at' => now(),
            'secondary_phone_whatsapp' => true,
        ])->save();
        $request = AccountDeletionRequest::factory()->for($user)->due()->create();

        app(AccountDeletionService::class)->executeDeletion($request);

        $fresh = User::withTrashed()->find($user->id);
        $this->assertNull($fresh->secondary_phone);
        $this->assertNull($fresh->secondary_phone_verified_at);
        $this->assertFalse($fresh->secondary_phone_whatsapp);
        $this->assertNull($fresh->phone_whatsapp);
        $this->assertNull($fresh->phone_verified_at);
    }

    public function test_execute_preserves_payments_invoices_leases_bookings(): void
    {
        Notification::fake();

        $user = User::factory()->create();
        $customer = Customer::factory()->create(['user_id' => $user->id]);
        $lease = Lease::factory()->create([
            'landlord_id' => $user->id,
            'tenant_id' => $customer->id,
        ]);
        $leasePayment = LeasePayment::factory()->create([
            'lease_id' => $lease->id,
            'payer_id' => $customer->id,
        ]);
        $booking = Booking::factory()->create(['created_by_id' => $user->id]);
        $bookingPayment = BookingPayment::factory()->create([
            'booking_id' => $booking->id,
            'payer_id' => $customer->id,
        ]);
        $invoice = Invoice::factory()->create(['customer_id' => $customer->id]);

        $request = AccountDeletionRequest::factory()->for($user)->due()->create();

        app(AccountDeletionService::class)->executeDeletion($request);

        // Records still requestable.
        $this->assertNotNull($lease->fresh());
        $this->assertNotNull($leasePayment->fresh());
        $this->assertNotNull($booking->fresh());
        $this->assertNotNull($bookingPayment->fresh());
        $this->assertNotNull($invoice->fresh());
    }

    public function test_execute_dissociates_customer_from_user(): void
    {
        Notification::fake();

        $user = User::factory()->create();
        $customer = Customer::factory()->create(['user_id' => $user->id]);
        $request = AccountDeletionRequest::factory()->for($user)->due()->create();

        app(AccountDeletionService::class)->executeDeletion($request);

        $this->assertNull($customer->fresh()->user_id);
    }

    public function test_execute_logs_activity_transition_and_sends_notification(): void
    {
        Notification::fake();

        $user = User::factory()->create();
        $request = AccountDeletionRequest::factory()->for($user)->due()->create();

        app(AccountDeletionService::class)->executeDeletion($request);

        $log = Activity::query()->where('event', 'account.deletion.executed')->first();
        $this->assertNotNull($log);

        Notification::assertSentTo($user, AccountDeletionExecutedNotification::class);
    }

    /**
     * TCK-688 (P19.01) — l'anonymisation ne recopie pas l'identité d'origine dans `activity_log`,
     * et efface le diff des lignes déjà écrites sur ce compte. La ligne `account.deletion.executed`
     * reste : c'est la trace, sans diff.
     */
    public function test_execute_ne_laisse_pas_l_identite_d_origine_dans_activity_log(): void
    {
        Notification::fake();

        $user = User::factory()->create([
            'first_name' => 'Aminata',
            'last_name' => 'Diallo-P19',
            'email' => 'aminata.p19@example.test',
            'phone' => '+221771230019',
            'username' => 'aminata-p19',
        ]);
        $user->forceFill(['first_name' => 'Aminata-Bis'])->save();
        $request = AccountDeletionRequest::factory()->for($user)->due()->create();

        $avant = Activity::query()
            ->where('subject_type', $user->getMorphClass())
            ->where('subject_id', $user->id)
            ->count();
        $this->assertGreaterThan(0, $avant, 'le test doit partir de lignes journalisées sur ce compte');

        app(AccountDeletionService::class)->executeDeletion($request);

        foreach (['aminata.p19@example.test', '+221771230019', 'Diallo-P19', 'aminata-p19', 'Aminata-Bis'] as $valeur) {
            $this->assertSame(
                0,
                Activity::query()
                    ->whereRaw('coalesce(attribute_changes::text, \'\') like ?', ['%'.$valeur.'%'])
                    ->orWhereRaw('coalesce(properties::text, \'\') like ?', ['%'.$valeur.'%'])
                    ->count(),
                "activity_log porte encore « {$valeur} » après l'anonymisation",
            );
        }

        // Anonymiser n'écrit aucune ligne de diff sur le compte (ni `updated`, ni `deleted`).
        $this->assertSame($avant, Activity::query()
            ->where('subject_type', $user->getMorphClass())
            ->where('subject_id', $user->id)
            ->count());

        $this->assertNotNull(Activity::query()->where('event', 'account.deletion.executed')->first());
    }

    /**
     * TCK-691 (P19.02) — chaque envoi SMS ou WhatsApp garde le numéro du destinataire dans
     * `notification_delivery_attempts.to`. Le compte n'étant que soft-deleted, rien ne cascade :
     * l'anonymisation met `to` à `null` sur les tentatives de ses notifications. Celles d'un autre
     * compte ne bougent pas.
     */
    public function test_execute_efface_le_numero_des_tentatives_d_envoi_du_compte(): void
    {
        Notification::fake();

        $user = User::factory()->create(['phone' => '+221771234567']);
        $autre = User::factory()->create(['phone' => '+221779876543']);
        $tentative = $this->tentativeEnvoyee(AppNotification::factory()->for($user)->create(), '+221771234567');
        $tentativeAutre = $this->tentativeEnvoyee(AppNotification::factory()->for($autre)->create(), '+221779876543');
        $request = AccountDeletionRequest::factory()->for($user)->due()->create();

        app(AccountDeletionService::class)->executeDeletion($request);

        $this->assertSame(
            0,
            NotificationDeliveryAttempt::query()->where('to', '+221771234567')->count(),
            'une tentative d\'envoi porte encore le numéro du compte anonymisé',
        );
        $this->assertModelExists($tentative);
        $this->assertNull($tentative->fresh()->to);
        $this->assertSame('+221779876543', $tentativeAutre->fresh()->to);
    }

    /**
     * TCK-3183 (P263.06, ADR-0132, amendement du 2026-12-23, point 5) — l'effacement n'attend pas les 90 jours du pont :
     * le numéro quitte les relais (sans toucher leur `updated_at`, qui date un accord) et les liens d'action, et les
     * liens encore vivants sont révoqués. Un relais sans compte ne part que pour un numéro VÉRIFIÉ du compte.
     */
    public function test_execute_efface_le_numero_des_relais_et_des_liens_du_pont_et_revoque_les_liens(): void
    {
        Notification::fake();
        $numero = '+221771234567';
        $user = User::factory()->create(['phone' => $numero, 'phone_verified_at' => now(), 'secondary_phone' => '+221771230000', 'secondary_phone_verified_at' => null]);
        $autre = User::factory()->create(['phone' => '+221779876543']);
        $relais = fn (?User $de, string $telephone): MessageRelay => MessageRelay::query()->create([
            'purpose' => MessageRelay::PURPOSE_MESSAGE, 'direction' => MessageRelay::DIRECTION_OUT, 'channel' => 'whatsapp',
            'user_id' => $de?->id, 'phone' => $telephone, 'status' => MessageRelay::STATUS_ACCEPTE,
        ]);
        $sien = $relais($user, $numero);
        $ancienNumero = $relais($user, '+221700001111');
        $sansCompte = $relais(null, $numero);
        $duTiers = $relais($autre, '+221779876543');
        $nonVerifie = $relais(null, '+221771230000');
        MessageRelay::query()->toBase()->update(['updated_at' => '2026-10-01 08:00:00']);
        $lien = fn (User $de, array $etat = []): ActionLink => ActionLink::query()->create($etat + [
            'token_hash' => hash('sha256', uniqid('', true)), 'gesture' => 'property_visit.confirm', 'subject_type' => 'property_visit',
            'subject_id' => 1, 'user_id' => $de->id, 'phone' => $de->phone, 'expires_at' => now()->addDays(5),
        ]);
        $vivant = $lien($user);
        $utilise = $lien($user, ['used_at' => now()->subDay()]);
        $lienDuTiers = $lien($autre);

        app(AccountDeletionService::class)->executeDeletion(AccountDeletionRequest::factory()->for($user)->due()->create());

        $this->assertSame(0, MessageRelay::query()->where('phone', $numero)->count() + ActionLink::query()->where('phone', $numero)->count());
        $this->assertSame([null, null, null], [$sien->fresh()->phone, $ancienNumero->fresh()->phone, $sansCompte->fresh()->phone]);
        $this->assertSame(['+221779876543', '+221771230000'], [$duTiers->fresh()->phone, $nonVerifie->fresh()->phone]);
        $this->assertSame(['2026-10-01 08:00:00'], MessageRelay::query()->toBase()->distinct()->pluck('updated_at')->map(fn ($d) => substr((string) $d, 0, 19))->all());
        $this->assertNotNull($vivant->fresh()->revoked_at);
        $this->assertNull($vivant->fresh()->phone);
        $this->assertSame([null, null], [$utilise->fresh()->phone, $utilise->fresh()->revoked_at]);
        $this->assertSame(['+221779876543', null], [$lienDuTiers->fresh()->phone, $lienDuTiers->fresh()->revoked_at]);
    }

    /** TCK-3183 — un SMS du pont retenu pour la nuit ne part pas vers un compte effacé entre-temps. */
    public function test_un_sms_du_pont_retenu_ne_part_pas_apres_l_effacement(): void
    {
        Notification::fake();
        $user = User::factory()->create(['phone' => '+221771234567', 'phone_verified_at' => now()]);
        $relais = MessageRelay::query()->create([
            'purpose' => MessageRelay::PURPOSE_MESSAGE, 'direction' => MessageRelay::DIRECTION_OUT, 'channel' => 'sms', 'user_id' => $user->id,
            'phone' => '+221771234567', 'provider_message_id' => 'differe:x', 'status' => MessageRelay::STATUS_PROGRAMME,
        ]);
        $this->assertTrue(app(SuiviDesSms::class)->peutPartir('differe:x'));

        app(AccountDeletionService::class)->executeDeletion(AccountDeletionRequest::factory()->for($user)->due()->create());

        $this->assertFalse(app(SuiviDesSms::class)->peutPartir('differe:x'));
        $this->assertSame(MessageRelay::STATUS_NON_ENVOYE, $relais->fresh()->status);
    }

    /**
     * TCK-1013 (P57.01) — depuis TCK-799, un SMS envoyé sans notification (code de vérification,
     * step-up, signature de bail) écrit une tentative sans `app_notification_id`, au numéro du
     * destinataire. L'effacement retire aussi ce numéro quand c'est le `phone` ou le
     * `secondary_phone` du compte ; la tentative d'un autre numéro ne bouge pas.
     */
    public function test_execute_efface_le_numero_des_tentatives_sans_notification(): void
    {
        Notification::fake();

        $user = User::factory()->create(['phone' => '+221771230001']);
        $user->forceFill(['secondary_phone' => '+221771230002'])->save();
        // Le chemin réel d'un SMS sans notification, indépendant du `.env` : routeur, chaîne
        // `log`, heures calmes levées (même réglage que `SmsFailureTraceTest`).
        config()->set('sms.quiet_hours.enabled', false);
        config()->set('sms.fallback_chains', ['default' => ['log']]);
        app(SmsRouterDriver::class)->send('+221771230001', 'code 123456', [
            'event_type' => 'phone_otp',
            'is_otp' => true,
            'bypass_quiet_hours' => true,
        ]);
        $this->assertSame(1, NotificationDeliveryAttempt::query()
            ->whereNull('app_notification_id')->where('to', '+221771230001')->count());
        $secondaire = $this->tentativeSansNotification('+221771230002');
        $autre = $this->tentativeSansNotification('+221779870003');
        $request = AccountDeletionRequest::factory()->for($user)->due()->create();

        app(AccountDeletionService::class)->executeDeletion($request);

        $this->assertSame(
            0,
            NotificationDeliveryAttempt::query()->whereIn('to', ['+221771230001', '+221771230002'])->count(),
            'une tentative sans notification porte encore un numéro du compte anonymisé',
        );
        $this->assertModelExists($secondaire);
        $this->assertSame('+221779870003', $autre->fresh()->to);
    }

    /**
     * TCK-1014 (P57.02) — une visite demandée en étant connecté désigne le compte par
     * `visitor_id`. L'effacement la dissocie comme une fiche client : `visitor_id` à `null`, le
     * contact saisi pour la visite reste à l'agence. La visite d'un autre compte ne bouge pas.
     */
    public function test_execute_dissocie_les_visites_du_compte(): void
    {
        Notification::fake();

        $user = User::factory()->create();
        $autre = User::factory()->create();
        $visite = PropertyVisit::factory()->create([
            'visitor_id' => $user->id,
            'visitor_name' => 'Awa Diop',
            'visitor_email' => 'awa@example.test',
            'visitor_phone' => '+221771230004',
        ]);
        $visiteAutre = PropertyVisit::factory()->create(['visitor_id' => $autre->id]);
        $request = AccountDeletionRequest::factory()->for($user)->due()->create();

        app(AccountDeletionService::class)->executeDeletion($request);

        $this->assertSame(0, PropertyVisit::query()->where('visitor_id', $user->id)->count());
        $visite->refresh();
        $this->assertNull($visite->visitor_id);
        $this->assertSame('Awa Diop', $visite->visitor_name);
        $this->assertSame('awa@example.test', $visite->visitor_email);
        $this->assertSame('+221771230004', $visite->visitor_phone);
        $this->assertSame($autre->id, $visiteAutre->fresh()->visitor_id);
    }

    /**
     * TCK-1015 (P57.03) — `password_reset_tokens` a l'e-mail pour clé : l'effacement retire la
     * ligne de l'adresse d'origine, relevée avant que le `forceFill` la remplace. Celle d'une
     * autre adresse reste.
     */
    public function test_execute_supprime_le_jeton_de_reinitialisation_de_l_adresse_d_origine(): void
    {
        Notification::fake();

        $user = User::factory()->create(['email' => 'origine@example.test']);
        DB::table('password_reset_tokens')->insert([
            ['email' => 'origine@example.test', 'token' => 'h1', 'created_at' => now()],
            ['email' => 'autre@example.test', 'token' => 'h2', 'created_at' => now()],
        ]);
        $request = AccountDeletionRequest::factory()->for($user)->due()->create();

        app(AccountDeletionService::class)->executeDeletion($request);

        $this->assertSame(
            ['autre@example.test'],
            DB::table('password_reset_tokens')->pluck('email')->all(),
        );
    }

    /**
     * TCK-1060 (P57.04) — les invitations en cours qui visent le compte, par son identifiant ou
     * par son adresse d'origine, sont révoquées et leur adresse masquée comme `users.email`.
     * Une invitation acceptée, et celle d'une autre adresse, restent telles quelles.
     */
    public function test_execute_revoque_et_masque_les_invitations_en_cours_du_compte(): void
    {
        Notification::fake();

        $user = User::factory()->create(['email' => 'origine@example.test']);
        $parAdresse = Invitation::factory()->create(['email' => 'origine@example.test']);
        $parCompte = Invitation::factory()->create(['email' => 'ancienne@example.test', 'phone' => '+221770000001', 'invited_user_id' => $user->id]);
        $expiree = Invitation::factory()->expired()->create(['email' => 'origine@example.test']);
        $acceptee = Invitation::factory()->accepted()->create(['email' => 'origine@example.test', 'invited_user_id' => $user->id]);
        $autre = Invitation::factory()->create(['email' => 'autre@example.test']);
        $request = AccountDeletionRequest::factory()->for($user)->due()->create();

        app(AccountDeletionService::class)->executeDeletion($request);

        $masque = sprintf('deleted-%d@takussan.local', $user->id);
        foreach ([$parAdresse, $parCompte, $expiree] as $invitation) {
            $invitation->refresh();
            $this->assertSame(InvitationStatus::Revoked, $invitation->status);
            $this->assertNotNull($invitation->revoked_at);
            $this->assertSame($masque, $invitation->email);
            $this->assertNull($invitation->phone);
        }
        $this->assertSame(0, Invitation::query()
            ->where('status', InvitationStatus::Sent->value)
            ->where(fn ($q) => $q->where('invited_user_id', $user->id)->orWhere('email', 'origine@example.test'))
            ->count());

        $this->assertSame(InvitationStatus::Accepted, $acceptee->fresh()->status);
        $this->assertSame(InvitationStatus::Sent, $autre->fresh()->status);
        $this->assertSame('autre@example.test', $autre->fresh()->email);
    }

    /**
     * TCK-1061 (P64.02) — à l'effacement, chaque profil du compte reçoit une date de fin
     * (`deleted_at`), et ses pièces, comme leurs médias, perdent le nom de fichier d'origine au
     * profit du type. La pièce d'un autre compte garde son nom.
     */
    public function test_execute_termine_les_profils_et_renomme_leurs_pieces(): void
    {
        Notification::fake();

        $user = User::factory()->create();
        $owner = OwnerProfile::factory()->create(['user_id' => $user->id]);
        $agent = AgentProfile::factory()->create(['user_id' => $user->id]);
        Sanctum::actingAs($user);
        $this->postJson("/api/me/owner-profiles/{$owner->id}/kyc/upload", [
            'file' => UploadedFile::fake()->create('CNI_Aminata_Diop.pdf', 200, 'application/pdf'),
            'kind' => 'cni',
        ])->assertCreated();
        $piece = Document::query()->where('documentable_id', $owner->id)->sole();
        $this->assertSame('CNI_Aminata_Diop.pdf', $piece->name);

        $autre = Document::factory()->create([
            'documentable_type' => OwnerProfile::class,
            'documentable_id' => OwnerProfile::factory()->create()->id,
            'type' => DocumentType::IdCard->value,
            'name' => 'CNI_Autre.pdf',
        ]);
        // Un profil déjà terminé (agent retiré de son agence) : sa pièce perd aussi son nom.
        $retire = AgentProfile::factory()->create(['user_id' => $user->id]);
        $pieceDuRetire = Document::factory()->create([
            'documentable_type' => AgentProfile::class,
            'documentable_id' => $retire->id,
            'type' => DocumentType::Rib->value,
            'name' => 'RIB_Aminata_Diop.pdf',
        ]);
        $retire->delete();
        $request = AccountDeletionRequest::factory()->for($user)->due()->create();

        app(AccountDeletionService::class)->executeDeletion($request);

        $this->assertSame(DocumentType::Rib->value, $pieceDuRetire->fresh()->name);
        $this->assertNotNull(OwnerProfile::withTrashed()->find($owner->id)->deleted_at);
        $this->assertNotNull(AgentProfile::withTrashed()->find($agent->id)->deleted_at);
        $piece->refresh();
        $this->assertSame(DocumentType::IdCard->value, $piece->name);
        $this->assertSame([DocumentType::IdCard->value], $piece->getMedia('file')->pluck('name')->all());
        $this->assertSame('CNI_Autre.pdf', $autre->fresh()->name);
    }

    /**
     * TCK-1025 (P57.05) — le contact WhatsApp du numéro VÉRIFIÉ du compte part avec lui ; celui
     * d'un numéro non vérifié (qui peut être celui d'un tiers) et celui d'un autre numéro restent.
     */
    public function test_execute_supprime_le_contact_whatsapp_du_numero_verifie(): void
    {
        Notification::fake();

        $user = User::factory()->create(['phone' => '+221 77 123 00 05', 'phone_verified_at' => now()]);
        $user->forceFill(['secondary_phone' => '+221771230006', 'secondary_phone_verified_at' => null])->save();
        WhatsappContact::query()->create(['phone' => '+221771230005', 'opt_in_status' => WhatsappContact::OPT_IN_OPTED_IN]);
        $nonVerifie = WhatsappContact::query()->create(['phone' => '+221771230006']);
        $autre = WhatsappContact::query()->create(['phone' => '+221779870007']);
        $request = AccountDeletionRequest::factory()->for($user)->due()->create();

        app(AccountDeletionService::class)->executeDeletion($request);

        $this->assertSame(0, WhatsappContact::query()->where('phone', '+221771230005')->count());
        $this->assertModelExists($nonVerifie);
        $this->assertModelExists($autre);
    }

    /**
     * TCK-1025 (P57.05) — les alertes sans compte à l'adresse ou au numéro vérifiés du compte
     * partent avec lui, et leurs recherches par la cascade ; la casse saisie n'y change rien
     * (empreinte repliée, comme `claim()`). L'alerte d'un autre contact reste.
     */
    public function test_execute_supprime_les_alertes_sans_compte_du_contact_verifie(): void
    {
        Notification::fake();

        $user = User::factory()->create([
            'email' => 'Awa@Exemple.sn',
            'email_verified_at' => now(),
            'phone' => '+221771230008',
            'phone_verified_at' => now(),
        ]);
        $parMail = $this->abonneSansCompte(AlertSubscriber::CHANNEL_EMAIL, 'AWA@exemple.sn');
        $parNumero = $this->abonneSansCompte(AlertSubscriber::CHANNEL_WHATSAPP, '+221771230008');
        $autre = $this->abonneSansCompte(AlertSubscriber::CHANNEL_EMAIL, 'autre@exemple.sn');
        $request = AccountDeletionRequest::factory()->for($user)->due()->create();

        app(AccountDeletionService::class)->executeDeletion($request);

        $this->assertModelMissing($parMail);
        $this->assertModelMissing($parNumero);
        $this->assertSame(0, SavedSearch::query()->whereIn('alert_subscriber_id', [$parMail->id, $parNumero->id])->count());
        $this->assertModelExists($autre);
        $this->assertSame(1, SavedSearch::query()->where('alert_subscriber_id', $autre->id)->count());
    }

    private function abonneSansCompte(string $channel, string $contact): AlertSubscriber
    {
        $abonne = AlertSubscriber::create([
            'channel' => $channel,
            'contact' => AlertSubscriber::normalizeContact($channel, $contact),
            'contact_hash' => AlertSubscriber::contactHash($channel, $contact),
            'locale' => 'fr',
            'confirmed_at' => now(),
            'unsubscribe_token' => $jeton = AlertSubscriber::newToken(),
            'unsubscribe_token_hash' => AlertSubscriber::tokenHash($jeton),
            'consent_at' => now(),
            'consent_source' => 'public_search_alert',
            'consent_version' => AlertSubscriber::CONSENT_VERSION,
        ]);
        SavedSearch::create(['alert_subscriber_id' => $abonne->id, 'name' => 'Dakar', 'criteria' => ['city' => 'Dakar']]);

        return $abonne;
    }

    private function tentativeSansNotification(string $to): NotificationDeliveryAttempt
    {
        return NotificationDeliveryAttempt::query()->create([
            'app_notification_id' => null,
            'attempt' => 1,
            'provider' => 'log',
            'provider_message_id' => 'p57-'.$to,
            'to' => $to,
            'status' => 'sent',
        ]);
    }

    private function tentativeEnvoyee(AppNotification $notification, string $to): NotificationDeliveryAttempt
    {
        return NotificationDeliveryAttempt::query()->create([
            'app_notification_id' => $notification->id,
            'attempt' => 1,
            'provider' => 'log',
            'provider_message_id' => 'p19-'.$notification->id,
            'to' => $to,
            'status' => 'sent',
        ]);
    }

    /**
     * TCK-1139 (P77.01) — l'archive d'export RGPD porte le profil en clair : elle part avec le
     * compte, et le super-admin qui l'a demandée ne la télécharge plus.
     */
    public function test_l_effacement_supprime_les_archives_d_export_du_compte(): void
    {
        Notification::fake();
        Storage::fake('local');

        $sujet = User::factory()->create(['email' => 'sujet.temoin@example.test']);
        $superAdmin = $this->actingAsRole('super_admin');
        $export = app(DataExportBuilder::class)->build(DataExport::query()->create([
            'user_id' => $sujet->id,
            'requested_by' => $superAdmin->id,
            'reason' => 'Demande de la personne',
            'status' => DataExportStatus::Queued,
            'requested_at' => now(),
        ]));
        $chemin = $export->archive_path;
        Storage::disk('local')->assertExists($chemin);

        app(AccountDeletionService::class)->anonymize($sujet, false);

        $export->refresh();
        Storage::disk('local')->assertMissing($chemin);
        $this->assertSame(DataExportStatus::Expired, $export->status);
        $this->assertNull($export->archive_path);

        // TCK-3090 (ADR-0144) — l'export demandé par l'opérateur se télécharge par la console.
        $this->getJson("/api/admin/data-exports/{$export->id}/download")->assertNotFound();
    }

    /**
     * TCK-1141 (P83.02) — `preferences` porte la ville et les intentions que la personne a
     * déclarées : elles partent avec le compte.
     */
    public function test_l_effacement_vide_les_preferences_declarees(): void
    {
        Notification::fake();

        $user = User::factory()->create([
            'preferences' => ['city' => 'Ziguinchor', 'search_intent' => 'buy', 'entry_intent' => 'search'],
        ]);

        app(AccountDeletionService::class)->anonymize($user, false);

        $this->assertNull(User::withTrashed()->find($user->id)->preferences);
        $this->assertNull(DB::table('users')->where('id', $user->id)->value('preferences'));
    }

    public function test_execute_is_idempotent(): void
    {
        Notification::fake();

        $user = User::factory()->create();
        $request = AccountDeletionRequest::factory()->for($user)->due()->executed()->create();

        // Already executed: nothing should change.
        app(AccountDeletionService::class)->executeDeletion($request);

        // The user should NOT be soft-deleted because we never re-ran anonymization.
        $this->assertNotNull(User::query()->find($user->id));
    }
}
