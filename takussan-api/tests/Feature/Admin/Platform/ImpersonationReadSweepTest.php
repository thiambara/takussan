<?php

namespace Tests\Feature\Admin\Platform;

use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Booking;
use App\Models\Conversation;
use App\Models\Customer;
use App\Models\Document;
use App\Models\Enums\DocumentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Guarantor;
use App\Models\ImpersonationSession;
use App\Models\Invitation;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\ThresholdAlert;
use App\Models\User;
use App\Services\Lease\DepositRefundService;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route as Routes;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\LeaseDueFixture;
use Tests\Support\SessionsDImpersonation;
use Tests\TestCase;

/**
 * TCK-920 (P23.06, ADR-0055 §3) — la garde des LECTURES sous impersonation.
 *
 * `EnforceImpersonationReadOnly::REFUSED_READS` n'était tenue que par une consigne : « toute route
 * GET qui rend un secret durable ou une pièce d'identité entre ici, le jour où elle est créée. Rien
 * d'autre ne l'attrape. » Cette garde l'attrape : elle ouvre une session sur une cible garnie (une
 * pièce de profil, une fiche client avec un numéro de pièce, une retenue sur caution avec sa photo
 * et sa notification) et lit chaque route `GET /api/*` dont elle sait remplir les paramètres.
 * Toute réponse 200 qui rend l'un des quatre marqueurs ci-dessous rougit, sauf les fuites connues
 * de {@see self::FUITES_TOLEREES}.
 *
 * Un secret « durable » se lit ici comme l'ADR l'écrit : ce qui ouvre encore quelque chose APRÈS
 * la fin de la session. Une URL signée qui expire avant la session n'en est pas un.
 */
class ImpersonationReadSweepTest extends TestCase
{
    use CreatesAgencyMembers;
    use LeaseDueFixture;
    use RefreshDatabase;
    use SessionsDImpersonation;

    private const NUMERO_DE_PIECE = 'CNI-GARDE-7731904452';

    private const NOM_DE_PIECE = 'piece-garde-tck920.pdf';

    /** TCK-954 — le revenu de la caution de la cible, reconnu par ses chiffres. */
    private const REVENU_DE_GARDE = '987654.32';

    private const REVENU = 'revenu mensuel';

    private const PIECE_D_IDENTITE = 'numéro de pièce d\'identité';

    private const PIECE_DE_PROFIL = 'pièce de profil';

    private const JETON = 'jeton';

    private const URL_SIGNEE_DURABLE = 'URL signée qui survit à la session';

    /** TCK-2887 (ADR-0121) — le lien d'abonnement d'agenda : un secret sans expiration. */
    private const LIEN_D_AGENDA = 'lien d\'abonnement d\'agenda';

    /** TCK-2927 (ADR-0123) — le lien d'acceptation d'une invitation : un secret porteur, sept jours. */
    private const LIEN_D_INVITATION = 'lien d\'invitation';

    /**
     * Les fuites connues, route par route. Chacune DOIT encore fuir : une fuite corrigée se retire
     * d'ici, sans quoi la garde rougit — la liste ne peut pas vieillir en silence.
     *
     * @var array<string, list<string>>
     */
    private const FUITES_TOLEREES = [
        // Relevé par cette garde (TCK-920) — `documents.recent` liste les pièces des profils de la
        // cible (nom, type), que TCK-697 retire de `GET /api/documents` sous impersonation.
        'api/dashboard/tenant' => [self::PIECE_DE_PROFIL],
        // Relevé par cette garde (TCK-920) — les photos d'une retenue sur caution sont signées pour
        // `PrivateMediaAccess::SIGNED_ROUTE_TTL_MINUTES` (30 min), plus que la session (15 min).
        'api/leases/{lease}/deposit-refund' => [self::URL_SIGNEE_DURABLE],
        'api/notifications' => [self::URL_SIGNEE_DURABLE],
    ];

    /**
     * Les paramètres de route que la garde ne remplit pas : ces routes ne sont pas lues. Une route
     * neuve dont un paramètre n'est ni ici ni dans `$valeurs` fait rougir
     * `test_chaque_parametre_de_route_est_rempli_ou_declare` : la décision se prend à sa création.
     */
    private const PARAMETRES_NON_REMPLIS = [
        'slug', 'token', 'id', 'integration', 'entity', 'key', 'media', 'payout', 'provider',
        // TCK-2980 — `{canal}` du webhook de la messagerie (jeton d'URL, hors session : rien à lire en impersonation).
        'canal',
        'statement', 'payment', 'inventory', 'invoice', 'agent_profile',
        'upgradeRequest', 'dossier', 'event', 'channel', 'report', 'webhookLog', 'role', 'hash',
        'lead', 'dataExport', 'versionId', 'invitation', 'sp_profile', 'visit', 'city',
        'review', 'bill', 'tag', 'task',
        // TCK-1051 — route `signed`, liée au demandeur : sans la signature du courriel, 403.
        'reportExport',
        // TCK-2385 — console IA des opérateurs de la plateforme : un opérateur n'est jamais une cible
        // d'impersonation (`impersonation.target_operator`), la route n'est donc pas lisible sous session.
        'evaluation',
        // TCK-2386 — le Radar, console des opérateurs de la plateforme : même motif.
        'listing',
        // TCK-2388 — la fiche annonceur du Radar : même motif.
        'advertiser',
        // TCK-2468 — les cibles du Radar : même motif.
        'target',
        // TCK-2812 — route signée, liée au demandeur, et dans `REFUSED_READS` : refusée sous session
        // (`ArchiveAsynchroneDuCoffreTest`).
        'archive',
        // TCK-2844 — les propositions de photo d'un quartier : console super-admin (un opérateur
        // n'est jamais une cible d'impersonation), et la route appelle Wikimedia Commons, que la
        // suite ne doit jamais joindre.
        'neighborhood',
        // TCK-3027 — les textes d'un lieu (`admin/places/{type}/{id}/texts/{locale}`) : console super-admin,
        // même motif ; la route porte aussi `{id}`, déjà non rempli.
        'type', 'locale',
        // TCK-3081 — l'activité d'une demande de droits (`admin/privacy-requests/{privacyRequest}/activity`) : console
        // super-admin, même motif.
        'privacyRequest',
    ];

    private User $cible;

    /** @var array<string, int> */
    private array $valeurs = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->garnirLaCible();
    }

    public function test_aucune_lecture_sous_impersonation_ne_rend_une_piece_ni_un_secret_durable(): void
    {
        $session = $this->ouvrirUneSession(cible: $this->cible);
        $finDeSession = ImpersonationSession::query()->findOrFail($session['session_id'])->expires_at->getTimestamp();

        $fuites = [];
        $lues = 0;
        // TCK-3172 (P254.01) — une lecture n'écrit rien (ADR-0055 §3) : un `GET` qui insère passe la
        // garde des méthodes, et signe son écriture du nom de la cible.
        $lecture = null;
        $ecritures = [];
        DB::listen(function (QueryExecuted $requete) use (&$lecture, &$ecritures): void {
            $table = self::tableEcrite($requete->sql);
            if ($lecture !== null && $table !== null && $table !== 'personal_access_tokens') {
                $ecritures["GET {$lecture} : {$table}"] = true;
            }
        });
        foreach ($this->routesLisibles() as $route) {
            $this->avecLeJeton($session['jeton']);
            $lecture = $route->uri();
            $reponse = $this->get('/'.$this->remplir($route->uri()), ['Accept' => 'application/json']);
            $lecture = null;
            if ($reponse->getStatusCode() !== 200) {
                continue;
            }
            $lues++;
            $marques = $this->marques((string) $reponse->getContent(), $finDeSession);
            if ($marques !== []) {
                $fuites[$route->uri()] = $marques;
            }
        }

        // La session lit encore : une erreur SQL en cours de balayage aurait abandonné la
        // transaction du test, et toutes les routes suivantes seraient sorties du compte en silence.
        $this->avecLeJeton($session['jeton'])->getJson('/api/auth/me')->assertOk();
        $this->assertGreaterThan(50, $lues, "{$lues} lectures 200 seulement : le balayage n'a rien lu");

        $this->assertSame([], array_keys($ecritures), 'Sous impersonation, ces lectures écrivent en base (ADR-0055 §3).');

        $neuves = [];
        foreach ($fuites as $uri => $marques) {
            $horsListe = array_diff($marques, self::FUITES_TOLEREES[$uri] ?? []);
            if ($horsListe !== []) {
                $neuves[] = "GET {$uri} : ".implode(', ', $horsListe);
            }
        }
        $this->assertSame([], $neuves, "Sous impersonation, ces lectures rendent une pièce ou un secret durable.\n"
            .'Ajouter la route à EnforceImpersonationReadOnly::REFUSED_READS, ou retirer la donnée de la réponse (ADR-0055 §3).');

        $corrigees = [];
        foreach (self::FUITES_TOLEREES as $uri => $marques) {
            $disparues = array_diff($marques, $fuites[$uri] ?? []);
            if ($disparues !== []) {
                $corrigees[] = "GET {$uri} : ".implode(', ', $disparues);
            }
        }
        $this->assertSame([], $corrigees, 'Ces fuites tolérées ne fuient plus : les retirer de FUITES_TOLEREES.');
    }

    /** Le détecteur d'écriture du balayage : la table visée par la requête, ou `null` pour une lecture. */
    public function test_le_detecteur_reconnait_une_ecriture(): void
    {
        $this->assertSame('kyc_dossiers', self::tableEcrite('insert into "kyc_dossiers" ("id") values (?) returning "id"'));
        $this->assertSame('users', self::tableEcrite('update "users" set "name" = ?'));
        $this->assertSame('media', self::tableEcrite('delete from "media" where "id" = ?'));
        $this->assertNull(self::tableEcrite('select * from "users" for update'));
    }

    private static function tableEcrite(string $sql): ?string
    {
        return preg_match('/^\s*(?:insert\s+into|update|delete\s+from)\s+"?(\w+)"?/i', $sql, $m) === 1 ? $m[1] : null;
    }

    /** Sans ce témoin, une fixture qui ne garnit plus la cible rendrait la garde verte à vide. */
    public function test_la_cible_lit_chaque_marqueur_sous_son_propre_jeton(): void
    {
        $this->avecLeJeton($this->cible->createToken('mobile')->plainTextToken);
        $finDeSession = now()->addMinutes(ImpersonationSession::TTL_MINUTES)->getTimestamp();

        // TCK-953 — la pièce du client ne sort plus que masquée, même vers la cible : le masque
        // témoigne que la fiche en porte une, et le détecteur est éprouvé sur la valeur claire.
        $this->getJson("/api/customers/{$this->valeurs['customer']}")->assertOk()
            ->assertJsonPath('data.id_number_masked', '•••• '.substr(self::NUMERO_DE_PIECE, -4));
        $this->assertSame([self::PIECE_D_IDENTITE], $this->marques('{"id_number":"'.self::NUMERO_DE_PIECE.'"}', $finDeSession));
        // TCK-954 — de même pour la caution : sa fiche porte les deux masques, et le détecteur
        // reconnaît le revenu tel que la fiche le rendait (`(float)`, sans zéros).
        $this->getJson("/api/guarantors/{$this->valeurs['guarantor']}")->assertOk()
            ->assertJsonPath('data.id_number_masked', '•••• '.substr(self::NUMERO_DE_PIECE, -4))
            ->assertJsonPath('data.monthly_income_masked', '••••');
        $this->assertSame([self::REVENU], $this->marques('{"monthly_income":'.(float) self::REVENU_DE_GARDE.'}', $finDeSession));
        // TCK-2893 — le revenu déclaré du candidat : la réservation en porte un (masque servi au
        // personnel de l'agence, ici l'admin cible), jamais le montant.
        $this->getJson("/api/bookings/{$this->valeurs['booking']}")->assertOk()
            ->assertJsonPath('data.declared_monthly_income_masked', '••••')
            ->assertJsonPath('data.has_guarantor', true);
        $this->assertContains(self::PIECE_DE_PROFIL, $this->marquesDe('/api/documents', $finDeSession));
        $this->assertContains(self::URL_SIGNEE_DURABLE, $this->marquesDe("/api/leases/{$this->valeurs['lease']}/deposit-refund", $finDeSession));
        $this->assertContains(self::URL_SIGNEE_DURABLE, $this->marquesDe('/api/notifications', $finDeSession));

        // TCK-2887 (ADR-0121) — la cible relit son lien d'agenda ; sous impersonation, jamais.
        $this->assertContains(self::LIEN_D_AGENDA, $this->marquesDe('/api/me/calendar-feed', $finDeSession));

        // TCK-2927 (ADR-0123) — le lien d'une invitation partagée ne sort que des deux POST qui l'émettent.
        $lien = '{"share_url":"https:\\/\\/x\\/invitations\\/accept?token='.str_repeat('a', 64).'"}';
        $this->assertSame([self::LIEN_D_INVITATION], $this->marques($lien, $finDeSession));

        $this->assertSame([self::JETON], $this->marques('{"data":{"token":"abc123"}}', $finDeSession));
        $this->assertSame([], $this->marques('{"data":{"token":null}}', $finDeSession));
        $avant = $finDeSession - 60;
        $this->assertSame([], $this->marques("{\"url\":\"https:\\/\\/x\\/f?expires={$avant}&signature=ab\"}", $finDeSession));
    }

    public function test_chaque_parametre_de_route_est_rempli_ou_declare(): void
    {
        $inconnus = [];
        foreach ($this->routesGet() as $route) {
            foreach ($route->parameterNames() as $nom) {
                if (! array_key_exists($nom, $this->valeurs) && ! in_array($nom, self::PARAMETRES_NON_REMPLIS, true)) {
                    $inconnus[] = "{$nom} ({$route->uri()})";
                }
            }
        }

        $this->assertSame([], $inconnus, 'Paramètres ni remplis par la garde ni déclarés dans PARAMETRES_NON_REMPLIS.');
    }

    /** @return list<string> */
    private function marquesDe(string $url, int $finDeSession): array
    {
        return $this->marques((string) $this->getJson($url)->assertOk()->getContent(), $finDeSession);
    }

    /** @return list<string> */
    private function marques(string $corps, int $finDeSession): array
    {
        $corps = str_replace('\\/', '/', $corps);
        $marques = [];
        if (str_contains($corps, self::NUMERO_DE_PIECE)) {
            $marques[] = self::PIECE_D_IDENTITE;
        }
        if (str_contains($corps, substr(self::REVENU_DE_GARDE, 0, 6))) {
            $marques[] = self::REVENU;
        }
        if (str_contains($corps, self::NOM_DE_PIECE)) {
            $marques[] = self::PIECE_DE_PROFIL;
        }
        if (preg_match('/"token"\s*:\s*"/', $corps)) {
            $marques[] = self::JETON;
        }
        // TCK-2887 — un lien `.ics` complet, où qu'il sorte.
        if (preg_match('#/calendar-feed/[A-Za-z0-9]{40}\.ics#', $corps)) {
            $marques[] = self::LIEN_D_AGENDA;
        }
        // TCK-2927 (ADR-0123) — un lien d'acceptation d'invitation complet, où qu'il sorte.
        if (preg_match('#/invitations/accept\?token=[A-Za-z0-9]{64}#', $corps)) {
            $marques[] = self::LIEN_D_INVITATION;
        }
        preg_match_all('/expires=(\d+)(?:&|&amp;|\\\\u0026)signature=/', $corps, $expirations);
        foreach ($expirations[1] as $expiration) {
            if ((int) $expiration > $finDeSession) {
                $marques[] = self::URL_SIGNEE_DURABLE;
                break;
            }
        }

        return $marques;
    }

    /** @return list<Route> */
    private function routesGet(): array
    {
        return array_values(array_filter(
            Routes::getRoutes()->getRoutes(),
            fn (Route $r) => in_array('GET', $r->methods(), true) && str_starts_with($r->uri(), 'api/'),
        ));
    }

    /** @return list<Route> les routes dont chaque paramètre est rempli */
    private function routesLisibles(): array
    {
        return array_values(array_filter(
            $this->routesGet(),
            fn (Route $r) => array_diff($r->parameterNames(), array_keys($this->valeurs)) === [],
        ));
    }

    private function remplir(string $uri): string
    {
        return (string) preg_replace_callback('/\{(\w+)\??\}/', fn (array $m) => (string) $this->valeurs[$m[1]], $uri);
    }

    private function garnirLaCible(): void
    {
        $agence = Agency::factory()->create();
        $this->cible = $this->agencyAdmin($agence);

        // Une pièce de profil, téléversée par la voie réelle de l'assistant d'accueil.
        $owner = OwnerProfile::query()->where('user_id', $this->cible->id)->first()
            ?? OwnerProfile::factory()->create(['user_id' => $this->cible->id, 'agency_id' => $agence->id]);
        Sanctum::actingAs($this->cible);
        $this->postJson("/api/me/owner-profiles/{$owner->id}/kyc/upload", [
            'file' => UploadedFile::fake()->create(self::NOM_DE_PIECE, 200, 'application/pdf'),
            'kind' => 'cni',
        ])->assertCreated();
        $piece = Document::query()->where('type', DocumentType::IdCard)->sole();

        // Une fiche client avec son numéro de pièce, que la cible a ajoutée.
        $client = Customer::factory()->create([
            'agency_id' => $agence->id,
            'added_by_id' => $this->cible->id,
            'id_number' => self::NUMERO_DE_PIECE,
        ]);
        $property = Property::factory()->create(['user_id' => $this->cible->id, 'agency_id' => $agence->id]);
        $booking = Booking::factory()->create([
            'agency_id' => $agence->id,
            'property_id' => $property->id,
            'customer_id' => $client->id,
            'created_by_id' => $this->cible->id,
        ]);

        // Une retenue sur caution avec sa photo : la cible est la bailleresse (`deposit-refund`) et la
        // locataire d'un second bail (la notification à pièces jointes, P23.05).
        $bail = $this->retenue($agence, $property, $this->cible, $client);
        $locataire = Customer::factory()->create(['user_id' => $this->cible->id]);
        $this->retenue($agence, $property, User::factory()->create(), $locataire);

        // TCK-954 — une caution avec sa pièce et son revenu, que la cible a saisie : les routes des
        // cautions entrent dans le balayage.
        $caution = Guarantor::factory()->create([
            'added_by_id' => $this->cible->id,
            'id_number' => self::NUMERO_DE_PIECE,
            'monthly_income' => self::REVENU_DE_GARDE,
        ]);

        // TCK-2893 (ADR-0110 § 4) — la réservation porte le revenu déclaré du candidat (chiffré) et
        // cette caution : `bookings` et `bookings/{booking}` ne doivent rendre que le masque.
        $booking->forceFill(['declared_monthly_income' => self::REVENU_DE_GARDE])->save();
        $booking->guarantors()->attach($caution->id);

        // TCK-2887 (ADR-0121) — un lien d'agenda relisible : `me/calendar-feed` le rend à la cible.
        $this->postJson('/api/me/calendar-feed')->assertCreated();

        // TCK-2927 (ADR-0123) — une invitation partagée par la cible : `invitations` la liste, sans son lien.
        Invitation::factory()->create([
            'email' => null,
            'phone' => '+221770009279',
            'agency_id' => $agence->id,
            'invited_by' => $this->cible->id,
            'metadata' => ['delivery' => Invitation::DELIVERY_SHARE],
        ]);

        $conversation = Conversation::factory()->create(['created_by' => $this->cible->id, 'property_id' => $property->id]);
        $conversation->participants()->attach($this->cible->id, ['joined_at' => now()]);

        // TCK-3180 (P264.01) — une échéance que la cible paie, son checkout Wave ouvert puis réglé chez Wave : une
        // lecture qui interroge le fournisseur la solderait.
        $due = $this->leaseDue();
        $due['lease']->tenant->update(['user_id' => $this->cible->id]);
        $wave = $this->fakeWave();
        $this->postJson("/api/lease-payments/{$due['payment']->id}/initiate", ['provider' => 'wave'])->assertOk();
        $wave->reglerALaVerification();

        $this->valeurs = [
            'paymentType' => 'lease-payments',
            'paymentId' => $due['payment']->id,
            'agency' => $agence->id,
            'property' => $property->id,
            'lease' => $bail->id,
            'customer' => $client->id,
            'guarantor' => $caution->id,
            'document' => $piece->id,
            'user' => $this->cible->id,
            'booking' => $booking->id,
            'notification' => (int) AppNotification::query()->where('user_id', $this->cible->id)->value('id'),
            'owner_profile' => $owner->id,
            'ownerProfile' => $owner->id,
            // TCK-2939 — `me/profiles/{profile}/invite-summary` : l'identifiant composite du profil bailleur de la cible.
            'profile' => 'owner:'.$owner->id,
            'conversation' => $conversation->id,
            'maintenanceRequest' => MaintenanceRequest::factory()->create(['property_id' => $property->id])->id,
            // TCK-2627 — une alerte de seuil de l'agence de la cible : `threshold-alerts/{id}` est lue.
            'threshold_alert' => ThresholdAlert::query()->create([
                'agency_id' => $agence->id, 'metric' => 'overdue_count', 'operator' => '>',
                'threshold' => 0, 'severity' => 'warning', 'is_enabled' => true, 'cooldown_hours' => 24,
            ])->id,
        ];
    }

    private function retenue(Agency $agence, Property $property, User $bailleur, Customer $locataire): Lease
    {
        $bail = Lease::factory()->withCollectedDeposit()->create([
            'agency_id' => $agence->id,
            'landlord_id' => $bailleur->id,
            'tenant_id' => $locataire->id,
            'property_id' => $property->id,
            'status' => LeaseStatus::Terminated,
            'deposit_amount' => 500000,
        ]);
        $bail->addMedia(UploadedFile::fake()->image('degat.jpg'))->toMediaCollection('lease_deposit_refund');
        app(DepositRefundService::class)->refund($bail, $bailleur, ['amount' => 300000, 'reason' => 'Réparations']);

        return $bail;
    }
}
