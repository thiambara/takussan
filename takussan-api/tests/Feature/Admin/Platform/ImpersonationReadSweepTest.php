<?php

namespace Tests\Feature\Admin\Platform;

use App\Http\Middleware\EnforceImpersonationReadOnly;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Booking;
use App\Models\Conversation;
use App\Models\Customer;
use App\Models\Document;
use App\Models\Enums\BookingKind;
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
use App\Services\Booking\BookingDossierService;
use App\Services\Lease\DepositRefundService;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route as Routes;
use Illuminate\Support\Str;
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
 * et sa notification, une candidature et sa pièce) et lit chaque route `GET /api/*` dont elle sait
 * remplir les paramètres. Toute réponse 200 qui rend l'un des marqueurs ci-dessous rougit, sauf les
 * fuites connues de {@see self::FUITES_TOLEREES}. Une route qu'elle n'atteint pas se nomme, avec sa
 * raison, dans {@see self::LECTURES_NON_ATTEINTES} : elle ne passe plus en silence.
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

    /** TCK-3298 (P276.07) — la pièce d'identité qu'un candidat dépose dans son dossier (TCK-2872). */
    private const NOM_DE_PIECE_DU_DOSSIER = 'piece-dossier-tck3298.pdf';

    private const PIECE_DU_DOSSIER = 'pièce du dossier d\'une candidature';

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
        // Un document ordinaire : son lien se signe 30 minutes. Les pièces, elles, ne sortent plus (TCK-3316).
        'api/documents' => [self::URL_SIGNEE_DURABLE],
        'api/documents/{document}' => [self::URL_SIGNEE_DURABLE],
        // Relevé par cette garde (TCK-920) — les photos d'une retenue sur caution sont signées pour
        // `PrivateMediaAccess::SIGNED_ROUTE_TTL_MINUTES` (30 min), plus que la session (15 min).
        'api/leases/{lease}/deposit-refund' => [self::URL_SIGNEE_DURABLE],
        'api/notifications' => [self::URL_SIGNEE_DURABLE],
    ];

    private const LIEN_PORTEUR = 'ouverte par le seul jeton de son adresse ou sa signature : elle ne lit pas la session';

    private const SANS_FICHE = 'la cible n\'en a pas : le balayage n\'a pas d\'identifiant à lire';

    /**
     * TCK-3298 (P276.07) — les lectures dont le balayage n'obtient jamais de 200, chacune avec sa
     * raison. La liste est EXACTE : une route neuve que la garde n'atteint pas rougit jusqu'à ce
     * qu'on garnisse la cible ou qu'on l'écrive ici ; une route atteinte en sort. Avant elle, 43
     * lectures étaient écartées sans le dire, dont le dossier d'une candidature.
     *
     * Trois familles n'y figurent pas, parce que leur silence est prouvé : ce que
     * `EnforceImpersonationReadOnly` refuse (`REFUSED_READS`, ou le code `impersonation.read_only`),
     * les pages publiques ({@see self::SANS_SESSION}), et ce qui dépend de la machine
     * ({@see self::SELON_L_ENVIRONNEMENT}).
     *
     * @var array<string, string>
     */
    private const LECTURES_NON_ATTEINTES = [
        'api/a/{token}' => self::LIEN_PORTEUR,
        'api/activity-log/{entity}/{id}' => '{entity} et {id} : deux paramètres sans valeur dans la garde',
        'api/agencies/{agency}/response-time' => '204 : l\'agence n\'a pas assez de réponses mesurées',
        'api/agencies/{agency}/roles/{role}' => self::SANS_FICHE,
        'api/agencies/{agency}/service-providers/{sp_profile}/upcoming-visits' => 'la cible n\'a pas de profil de prestataire',
        'api/audit-log/{entity}/{id}' => '{entity} et {id} : deux paramètres sans valeur dans la garde',
        'api/bank-statements/{statement}' => self::SANS_FICHE,
        'api/bank-statements/{statement}/lines' => self::SANS_FICHE,
        'api/booking-payments/{payment}/receipt' => self::SANS_FICHE,
        'api/calendar-feed/{token}.ics' => self::LIEN_PORTEUR,
        'api/contact-leads/{lead}' => self::SANS_FICHE,
        'api/conversations/{conversation}/copilote' => '`CopiloteRequest` refuse toute session d\'impersonation, sous son propre code',
        'api/documents/{document}/versions/{versionId}/download' => self::SANS_FICHE,
        'api/enums/{key}' => 'un catalogue de valeurs, le même pour tous',
        'api/inventories/{inventory}' => self::SANS_FICHE.' ; elle signe ses photos 30 minutes (lu)',
        'api/inventories/{inventory}/pdf' => self::SANS_FICHE,
        'api/invitations/{invitation}' => self::SANS_FICHE,
        'api/invitations/{token}/prefill' => self::LIEN_PORTEUR,
        'api/invoices/{invoice}' => self::SANS_FICHE,
        'api/invoices/{invoice}/pdf' => self::SANS_FICHE,
        'api/lease-payments/{payment}/reminders' => self::SANS_FICHE,
        'api/leases/{lease}/receipts/{payment}/pdf' => self::SANS_FICHE,
        'api/maintenance-requests/{maintenanceRequest}/completion-report/pdf' => 'réservée à l\'équipe de l\'agence, dont le bailleur du bien est exclu ; la cible en est la bailleresse',
        'api/maintenance-requests/{maintenanceRequest}/journal' => 'réservée à l\'équipe de l\'agence, dont le bailleur du bien est exclu ; la cible en est la bailleresse',
        'api/maintenance-requests/{maintenanceRequest}/quote/pdf' => '404 : la demande de la garde n\'a pas de devis',
        'api/me/agent-profiles/{agent_profile}/first-lead' => 'la cible n\'a pas de profil d\'agent',
        'api/me/agent-profiles/{agent_profile}/role-capabilities' => 'la cible n\'a pas de profil d\'agent',
        'api/me/leases/{lease}/onboarding-checklist' => 'réservée au locataire du bail ; la cible en est la bailleresse',
        'api/me/payouts/{payout}' => self::SANS_FICHE,
        'api/me/profiles/{sp_profile}' => 'la cible n\'a pas de profil de prestataire',
        'api/me/profiles/{sp_profile}/intervention-d-origine' => 'la cible n\'a pas de profil de prestataire',
        'api/me/upgrade-offer' => 'réservée à l\'agence d\'un bailleur indépendant ; celle de la cible est une agence ordinaire',
        'api/me/wizard-drafts/{key}' => '{key} : la cible n\'a pas de brouillon d\'assistant',
        'api/media/{media}/file' => self::LIEN_PORTEUR,
        'api/pay/{token}' => self::LIEN_PORTEUR,
        'api/pay/{token}/receipt' => self::LIEN_PORTEUR,
        'api/payouts/{payout}' => self::SANS_FICHE,
        'api/payouts/{payout}/notice/pdf' => self::SANS_FICHE,
        'api/properties/{property}/owner-transfer' => '422 : le bien appartient déjà à un bailleur de l\'agence',
        'api/property-visits/{visit}' => self::SANS_FICHE,
        'api/property-visits/{visit}/slots' => self::SANS_FICHE,
        'api/radar/claims/{token}' => self::LIEN_PORTEUR,
        'api/report-exports/{reportExport}/download' => self::LIEN_PORTEUR,
        'api/reviews/{review}/reports' => self::SANS_FICHE,
        'api/reviews/{review}/subject-summary' => self::SANS_FICHE,
        'api/search/documents' => 'le moteur est coupé sous ce test, son index n\'existe pas',
        'api/search/messages' => 'le moteur est coupé sous ce test, son index n\'existe pas',
        'api/service-provider-bills/{bill}' => self::SANS_FICHE.' ; elle signe son fichier 30 minutes (lu)',
        'api/service-provider-bills/{bill}/pdf' => self::SANS_FICHE,
        'api/share/{token}' => self::LIEN_PORTEUR,
        'api/share/{token}/download' => self::LIEN_PORTEUR,
        'api/tags/{tag}' => self::SANS_FICHE,
        'api/tasks/{task}' => self::SANS_FICHE,
        'api/webhooks/messagerie/{canal}/{token}' => self::LIEN_PORTEUR,
        'api/webhooks/sms/lafricamobile/status/{token}/{notification}' => self::LIEN_PORTEUR,
        'api/webhooks/whatsapp/radar/{token}' => self::LIEN_PORTEUR,
        'api/webhooks/whatsapp/status/{token}' => self::LIEN_PORTEUR,
    ];

    /** Servies de même à un visiteur : la session n'y ajoute rien. */
    private const SANS_SESSION = 'api/public/*';

    /** Leur statut suit les clés OAuth posées ou non sur la machine ; elles n'ouvrent aucune donnée de la cible. */
    private const SELON_L_ENVIRONNEMENT = 'api/auth/oauth/*';

    private User $cible;

    /** @var array<string, int> */
    private array $valeurs = [];

    /**
     * Les autres valeurs d'un paramètre : la route est lue une fois de plus pour chacune.
     *
     * @var array<string, list<int>>
     */
    private array $variantes = [];

    /** @var array<string, array<string, mixed>> la requête qu'une route exige, par adresse */
    private array $requetes = [];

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
        $nonAtteintes = [];
        foreach ($this->routesGet() as $route) {
            $uri = $route->uri();
            $atteinte = $refusee = false;
            foreach ($this->adresses($route) as $adresse) {
                $this->avecLeJeton($session['jeton']);
                $lecture = $uri;
                $reponse = $this->get($adresse, ['Accept' => 'application/json']);
                $lecture = null;
                $refusee = $refusee || $reponse->getStatusCode() === 403
                    && str_contains((string) $reponse->getContent(), 'impersonation.read_only');
                if ($reponse->getStatusCode() !== 200) {
                    continue;
                }
                $atteinte = true;
                $marques = $this->marques((string) $reponse->getContent(), $finDeSession);
                if ($marques !== []) {
                    $fuites[$uri] = array_values(array_unique([...$fuites[$uri] ?? [], ...$marques]));
                }
            }
            if ($atteinte) {
                $lues++;
            } elseif (! $refusee && ! Str::is([...EnforceImpersonationReadOnly::REFUSED_READS, self::SANS_SESSION, self::SELON_L_ENVIRONNEMENT], $uri)) {
                $nonAtteintes[] = $uri;
            }
        }

        // La session lit encore : une erreur SQL en cours de balayage aurait abandonné la
        // transaction du test, et toutes les routes suivantes seraient sorties du compte en silence.
        $this->avecLeJeton($session['jeton'])->getJson('/api/auth/me')->assertOk();
        $this->assertGreaterThan(50, $lues, "{$lues} lectures 200 seulement : le balayage n'a rien lu");

        $this->assertSame([], array_values(array_diff($nonAtteintes, array_keys(self::LECTURES_NON_ATTEINTES))),
            'La garde ne lit pas ces routes : garnir la cible, ou les écrire dans LECTURES_NON_ATTEINTES avec leur raison.');
        $this->assertSame([], array_values(array_diff(array_keys(self::LECTURES_NON_ATTEINTES), $nonAtteintes)),
            'Ces routes sont lues, refusées ou disparues : les retirer de LECTURES_NON_ATTEINTES.');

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
        $this->assertContains(self::PIECE_DU_DOSSIER, $this->marquesDe("/api/bookings/{$this->variantes['booking'][0]}/dossier", $finDeSession));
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
        if (str_contains($corps, self::NOM_DE_PIECE_DU_DOSSIER)) {
            $marques[] = self::PIECE_DU_DOSSIER;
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

    /** @return list<string> les adresses à lire : aucune si un paramètre de la route n'a pas de valeur */
    private function adresses(Route $route): array
    {
        $noms = $route->parameterNames();
        if (array_diff($noms, array_keys($this->valeurs)) !== []) {
            return [];
        }

        $jeux = [$this->valeurs];
        foreach (array_intersect($noms, array_keys($this->variantes)) as $nom) {
            foreach ($this->variantes[$nom] as $valeur) {
                $jeux[] = [$nom => $valeur] + $this->valeurs;
            }
        }
        $requete = isset($this->requetes[$route->uri()]) ? '?'.http_build_query($this->requetes[$route->uri()]) : '';

        return array_map(fn (array $valeurs) => '/'.preg_replace_callback(
            '/\{(\w+)\??\}/',
            fn (array $m) => (string) $valeurs[$m[1]],
            $route->uri(),
        ).$requete, $jeux);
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

        // TCK-3298 (P276.07) — une candidature et sa pièce d'identité, déposée par la voie réelle ;
        // et un document ordinaire du bien, sans lequel `documents/{document}` n'était jamais lu.
        $candidature = Booking::factory()->create([
            'kind' => BookingKind::Application,
            'agency_id' => $agence->id,
            'property_id' => $property->id,
            'customer_id' => $client->id,
            'created_by_id' => $this->cible->id,
        ]);
        app(BookingDossierService::class)->seed($candidature);
        $this->post("/api/bookings/{$candidature->id}/dossier/identity/document", [
            'file' => UploadedFile::fake()->create(self::NOM_DE_PIECE_DU_DOSSIER, 12, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertCreated();
        $pieceDuDossier = Document::query()->where('documentable_type', Booking::class)->sole();
        $ordinaire = Document::factory()->create([
            'documentable_type' => Property::class,
            'documentable_id' => $property->id,
            'uploaded_by' => $this->cible->id,
            'type' => DocumentType::Other,
        ]);
        // TCK-3316 — avec son fichier : sans lui, le lien signé d'un document ordinaire ne se voyait que par les pièces.
        $ordinaire->addMedia(UploadedFile::fake()->create('ordinaire.pdf', 12, 'application/pdf'))->toMediaCollection('file');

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
            'document' => $ordinaire->id,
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
        $this->variantes = [
            'document' => [$piece->id, $pieceDuDossier->id],
            'booking' => [$candidature->id],
        ];
        $periode = ['period' => now()->format('Y-m')];
        $this->requetes = [
            'api/owner-statements' => $periode,
            'api/owner-statements/csv' => $periode,
            'api/owner-statements/pdf' => $periode,
            'api/bookings/{booking}/payment-reference' => ['transaction_id' => 'GARDE-1'],
            'api/leases/{lease}/payment-reference' => ['transaction_id' => 'GARDE-1'],
            'api/calendar' => ['start_date' => now()->startOfMonth()->toDateString(), 'end_date' => now()->endOfMonth()->toDateString()],
            'api/customers/duplicates' => ['email' => 'garde@example.test'],
            'api/documents/generated' => ['target' => 'lease:'.$bail->id],
            'api/inventory-templates' => ['property_id' => $property->id],
            'api/leases/defaults' => ['property_id' => $property->id],
            'api/leases/tenant-options' => ['property_id' => $property->id],
            'api/me/locate' => ['type' => 'bail', 'id' => $bail->id],
            'api/payout-methods' => ['filter' => ['user_id' => $this->cible->id]],
            // TCK-3475 — un autre bailleur : nul ne prépare son propre reversement (ADR-0039 §4).
            'api/payouts/preparation' => [
                'landlord_id' => OwnerProfile::factory()->create(['agency_id' => $agence->id])->user_id,
                'period_start' => now()->startOfMonth()->toDateString(),
                'period_end' => now()->endOfMonth()->toDateString(),
            ],
            'api/properties/{property}/owner-transfer' => ['owner_id' => $this->cible->id],
            'api/property-visits/slots' => ['property_id' => $property->id, 'date' => now()->addDays(2)->toDateString()],
            'api/agencies/{agency}/role-assignments' => ['user_ids' => [$this->cible->id]],
            'api/threshold-alerts/recipient-candidates' => ['metric' => 'overdue_count'],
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
