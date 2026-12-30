<?php

namespace Tests;

use App\Models\Agency;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\PlatformProfile;
use App\Models\User;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Contracts\Foundation\Application;
use Illuminate\Foundation\Testing\TestCase as LaravelTestCase;
use Illuminate\Foundation\Testing\WithCachedRoutes;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\PersonalAccessToken;
use Meilisearch\Client;
use Pdo\Pgsql;
use PHPUnit\Framework\Assert;
use Tests\Support\SearchableModels;
use Tests\Support\TestDatabase;
use Tests\Support\TestSearchIndex;

/**
 * LA classe de base des tests qui ont besoin de l'application Laravel.
 *
 * TCK-309 — il y en avait TROIS, en chaîne linéaire : `TestCase` →
 * `BaseTestCase` → `ApiTestCase`, sans qu'aucun document ne dise laquelle
 * étendre. Le maillon du milieu n'avait pas d'usage propre : il portait des
 * helpers (`actingAsRole`, assertions JSON) que rien ne réservait aux tests
 * non-API, et 49 classes l'étendaient contre 38 pour `ApiTestCase` — un
 * partage qui ne suivait aucune règle, seulement l'ordre d'écriture. Il a été
 * fondu ici et supprimé.
 *
 * ⚠ La règle qui remplace le choix — elle est écrite dans
 * `takussan-api/CLAUDE.md` § Tests, et gardée par
 * `scripts/check-test-base-classes.mjs` :
 *
 *   1. `PHPUnit\Framework\TestCase` — test unitaire PUR, qui ne touche ni
 *      base, ni conteneur, ni HTTP. Il ne démarre pas l'application, et c'est
 *      tout son intérêt.
 *   2. `Tests\TestCase` (cette classe) — tout ce qui a besoin de
 *      l'application : modèles, services, commandes, jobs, policies.
 *   3. `Tests\ApiTestCase` — tout ce qui frappe une route `/api/*`, parce
 *      qu'elle seule authentifie via le garde `sanctum`.
 *
 * Une quatrième classe de base ne s'ajoute pas : elle se justifie par un
 * QUATRIÈME usage, et la garde exige alors qu'on l'y déclare.
 */
abstract class TestCase extends LaravelTestCase
{
    /**
     * Les ~925 routes se lisent une fois par processus, plus à chaque test : la moitié des ~28 ms de
     * démarrage de l'application (TCK-3096). ⚠ Pas `WithCachedConfig`, qui ne gagnerait que 3 ms : une
     * configuration figée rend aveugles les tests qui changent l'environnement puis redémarrent.
     */
    use WithCachedRoutes;

    /**
     * La synchronisation Scout est COUPÉE PAR DÉFAUT pour toute la suite.
     *
     * `phpunit.xml` force `SCOUT_DRIVER=meilisearch` avec `SCOUT_QUEUE=false`
     * et `SCOUT_AFTER_COMMIT=false` : sans cette coupure, chaque `save()` d'un
     * modèle indexable — dans N'IMPORTE quel test, y compris ceux qui n'ont
     * rien à voir avec la recherche — poussait un document synchrone dans
     * Meilisearch. Mesuré sur une exécution : 3308 tâches, dont 2628 sur
     * l'index des biens, pour une vingtaine de tests qui en avaient
     * réellement besoin. La file débordait, la barrière de synchronisation
     * expirait, et des tests de recherche justes rougissaient au hasard.
     *
     * ⚠ ORDRE D'EXÉCUTION : la coupure doit précéder `parent::setUp()`, car
     * c'est `setUpTheTestEnvironment()` qui appelle `setUpTraits()` — donc le
     * `setUpInteractsWithMeilisearch()` du concern, qui rallume. L'inverse
     * couperait juste après avoir rallumé, et les tests de recherche
     * cesseraient d'indexer sans le dire.
     *
     * L'état est statique dans `Laravel\Scout\ModelObserver` et survit donc
     * d'un test à l'autre : il faut le reposer à CHAQUE `setUp()`, pas une
     * fois par processus.
     */
    protected function setUp(): void
    {
        foreach (SearchableModels::all() as $model) {
            $model::disableSearchSyncing();
        }

        parent::setUp();

        // TCK-974 (P53.01) — la suppression des index `testing_<jeton>_*` se programme pour TOUT
        // processus, pas seulement pour ceux qui portent `InteractsWithMeilisearch` : la coupure
        // ci-dessus ne retient que l'observateur de modèle, et un `->searchable()` explicite de
        // `app/` (tags d'un bien, boost, réindexation géo…) crée l'index quand même. Mesuré : un
        // `PropertyTagsTest` seul laissait son index derrière lui. Une fois par processus ; le
        // client se construit de la configuration, sans requête.
        TestSearchIndex::registerCleanup(new Client(
            config('scout.meilisearch.host'),
            config('scout.meilisearch.key'),
        ));

        // Les deux disques de médias sont FACTICES PAR DÉFAUT (ADR-0029, TCK-538). Mesuré le
        // 2026-09-21 : une vingtaine de classes téléversaient sans `Storage::fake`, et chaque
        // exécution déposait ses pièces de test (`cni.pdf`, `v1.pdf`, `pic.jpg`…) dans le VRAI
        // `storage/app/private` — 148 fichiers en un seul passage. Avant le passage au privé par
        // défaut, elles atterrissaient dans le vrai `storage/app/public`, servi sous `/storage`.
        // Un test qui a besoin d'un autre disque, ou d'un disque distant simulé
        // (`RemoteDiskFake`), le repose simplement : le dernier `fake()` gagne.
        Storage::fake(config('media-library.disk_name'));
        Storage::fake(config('media-library.public_disk_name'));
    }

    /**
     * Le SEUL point d'accroche du dépôt dans un processus de TEST (TCK-334).
     *
     * `refreshApplication()` appelle cette méthode, puis `setUpTraits()` : c'est donc
     * le dernier moment où la connexion est configurée sans que personne ne s'y soit
     * encore connecté, et le seul où `RefreshDatabase` n'a pas encore tenté de migrer.
     *
     * ⚠ **Sa disparition serait SILENCIEUSE, et elle l'a été pendant tout ADR-0020.**
     * `MigrateCommand::createMissingMySqlOrPgsqlDatabase()` crée en douce toute base
     * pgsql absente au premier `migrate` : sans cet appel, la suite reste VERTE, et
     * seules les promesses de {@see TestDatabase} tombent — pas d'horodatage, pas de
     * suppression en fin d'exécution, pas de balayage. Mesuré le 2026-08-22, c'est
     * exactement ce qui se passait : 129 bases orphelines sur cette machine, aucune
     * horodatée, donc aucune récupérable. `tests/Unit/Testing/TestDatabaseIsolationTest.php`
     * garde la propriété observable qui sépare les deux créateurs.
     */
    public function createApplication()
    {
        $app = $this->startApplication();

        if (TestDatabase::ensureCreated($app)) {
            // Les migrations du gabarit viennent de tourner dans cette application : le test en reçoit une neuve.
            $app->flush();
            $app = $this->startApplication();
        }

        return $app;
    }

    private function startApplication(): Application
    {
        $app = parent::createApplication();

        // Une requête préparée coûte trois allers-retours (préparer, exécuter, libérer) ; ainsi, un seul,
        // paramètres toujours liés par le protocole. Mesuré le 2026-12-23 : 0,73 → 0,36 ms par requête, et
        // un test en joue une centaine (TCK-3096). Les tests seulement : rien ne change en production.
        $app['config']->set('database.connections.pgsql.options', [Pgsql::ATTR_DISABLE_PREPARES => true]);

        return $app;
    }

    /**
     * TCK-278 — Helper universel pour les tests qui construisent les
     * users manuellement (sans `actingAsRole`). Crée le profil
     * polymorphe qui matérialise le rôle (cf. Règle 5). Idempotent.
     */
    public function materializeRoleProfile(User $user, string $role, ?Agency $agency = null): void
    {
        if ($role === 'super_admin') {
            PlatformProfile::query()->firstOrCreate(
                ['user_id' => $user->id],
                [
                    'level' => PlatformProfileLevel::SuperAdmin,
                    'granted_at' => now(),
                ],
            );

            return;
        }

        $agencyId = $agency?->id ?? $user->agency_id;
        if ($agencyId === null) {
            return;
        }

        match ($role) {
            'agency_admin' => AgencyAdminProfile::query()->firstOrCreate(
                ['user_id' => $user->id, 'agency_id' => $agencyId],
            ),
            'agent' => AgentProfile::query()->firstOrCreate(
                ['user_id' => $user->id, 'agency_id' => $agencyId],
            ),
            'owner' => OwnerProfile::query()->firstOrCreate(
                ['user_id' => $user->id, 'agency_id' => $agencyId],
            ),
            default => null,
        };
    }

    /**
     * TCK-278 — Crée un user dans une agence et matérialise le profil
     * polymorphe correspondant au rôle (`super_admin` → PlatformProfile ;
     * `agency_admin`/`agent`/`owner` → profil agence-scopé). Pour les rôles
     * dérivés (`customer`, `tenant`) il n'y a pas de profil polymorphe en
     * phase 1 (cf. Règle 5), donc pas d'agence implicite.
     *
     * Agency resolution (first match wins) :
     *   1. `agency`    — Agency model passé dans $attributes
     *   2. `agency_id` — raw id passé dans $attributes
     *   3. fresh Agency via factory (sauf rôles dérivés)
     *
     * @param  array<string,mixed>  $attributes  User attrs ; pass `agency` ou `agency_id` to reuse one.
     */
    protected function actingAsRole(string $role, array $attributes = [], ?string $guard = null): User
    {
        $agency = $attributes['agency'] ?? null;
        unset($attributes['agency']);

        $derivedRoles = ['customer', 'tenant'];

        if ($agency !== null) {
            $attributes['agency_id'] = $agency->id;
        } elseif (! isset($attributes['agency_id']) && ! in_array($role, $derivedRoles, true)) {
            $attributes['agency_id'] = Agency::factory()->create()->id;
        }

        // TCK-589 — la 2FA est EXIGÉE de la plateforme et des admins d'agence
        // (`RequireTwoFactor`) : le rôle s'incarne avec elle, sauf si le test dit
        // le contraire. Un test qui éprouve un compte sans 2FA passe
        // `['two_factor_enabled' => false]`.
        if (in_array($role, ['super_admin', 'agency_admin'], true)) {
            $attributes += ['two_factor_enabled' => true, 'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET];
        }

        $user = User::factory()->create($attributes);

        $this->materializeRoleProfile($user, $role);

        // TCK-589 — les actions de console exigent un step-up PORTÉ PAR LE JETON
        // (`RequireRecentTwoFactor`) : le super-admin agit par un vrai jeton qui en
        // porte un frais, comme après `POST /auth/two-factor/step-up`.
        if ($role === 'super_admin' && in_array($guard, [null, 'sanctum'], true) && $user->two_factor_enabled) {
            $this->actingAsWithStepUp($user);

            return $user;
        }

        $this->actingAs($user, $guard);

        return $user;
    }

    /**
     * TCK-589, vérification adverse B2 — la 2FA exigée juge le JETON
     * (`TwoFactorSession`), plus le compte. Un compte à 2FA incarné SANS jeton est servi
     * comme après une connexion à deux facteurs : un jeton non enregistré dont le second
     * facteur a été saisi il y a une heure — session à deux facteurs, step-up expiré, comme
     * avant. Un test qui éprouve un jeton sans second facteur crée un vrai jeton.
     */
    public function be(Authenticatable $user, $guard = null)
    {
        if (! $user instanceof User || ! $user->two_factor_enabled || $user->currentAccessToken() !== null) {
            // Un compte incarné AVANT celui-ci a pu être posé sur la garde `sanctum` (plus bas) :
            // sans cet oubli, il y resterait et la requête suivante agirait en son nom.
            if ($guard !== 'sanctum') {
                $this->app['auth']->guard('sanctum')->forgetUser();
            }

            return parent::be($user, $guard);
        }

        $user->withAccessToken((new PersonalAccessToken)->forceFill(['two_factor_verified_at' => now()->subHour()]));
        parent::be($user, $guard);
        // Sans cela, `auth:sanctum` relit l'utilisateur de la garde `web` et lui substitue un
        // `TransientToken` : le jeton ci-dessus serait perdu.
        $this->app['auth']->guard('sanctum')->setUser($user);

        return $this;
    }

    /** TCK-589 — secret TOTP des comptes incarnés avec la 2FA (base32 valide). */
    protected const TEST_TWO_FACTOR_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

    /**
     * TCK-589 — authentifie par un vrai `PersonalAccessToken` portant un step-up
     * frais (`two_factor_verified_at`), sur la garde `sanctum`. Le jeton factice de
     * `Sanctum::actingAs()` n'en porte jamais (`SessionTokenIssuer::stepUpValidUntil`).
     */
    protected function actingAsWithStepUp(User $user): PersonalAccessToken
    {
        /** @var PersonalAccessToken $token */
        $token = $user->tokens()->create([
            'name' => 'test',
            'token' => hash('sha256', Str::random(40)),
            'abilities' => ['*'],
        ]);
        $token->forceFill(['two_factor_verified_at' => now()])->save();

        $this->actingAs($user->withAccessToken($token), 'sanctum');

        return $token;
    }

    /**
     * TCK-594 × TCK-589 — les gestes d'argent sont sous step-up (`ProtectedActions::STEP_UP` :
     * approuver, marquer payé, payer une facture d'intervention, gérer ses destinations). Le compte
     * reçoit la 2FA s'il ne l'a pas, puis agit par un jeton qui porte un TOTP frais (10 min : un test
     * qui voyage dans le temps rappelle ce helper après le voyage).
     */
    protected function actingWithStepUp(User $user): User
    {
        if (! $user->two_factor_enabled) {
            $user->forceFill(['two_factor_enabled' => true, 'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET])->save();
        }
        $this->actingAsWithStepUp($user);

        return $user;
    }

    /**
     * TCK-304 × TCK-309 — défaut d'INTÉGRATION, réparé ici.
     *
     * TCK-304 avait corrigé ce helper dans `Tests\BaseTestCase` ; TCK-309 a fondu
     * `BaseTestCase` dans cette classe. Les deux branches étaient vertes seules, et la
     * fusion a réintroduit l'ANCIENNE version — celle qui exige `links`.
     *
     * Deux changements, tous deux de TCK-304 :
     *
     * 1. **`links` n'est plus exigé.** 52 des 57 contrôleurs ne l'émettaient pas ; l'exiger
     *    est précisément ce qui faisait qu'aucun test n'appelait ce helper — il aurait rougi
     *    partout, donc on ne s'en servait pas. Une assertion que personne n'ose invoquer ne
     *    garde rien.
     * 2. **Les quatre valeurs de `meta` sont vérifiées ENTIÈRES.** C'est le durcissement qui
     *    remplace `links` : une enveloppe qui rendrait `"12"` au lieu de `12` satisfaisait
     *    l'ancienne structure sans que rien ne bronche.
     */
    /**
     * Compare deux structures STRICTEMENT, mais sans tenir compte de l'ORDRE DES CLÉS.
     *
     * ## Pourquoi cette assertion existe (ADR-0020)
     *
     * `assertSame` sur des tableaux compare aussi l'ordre des clés. Tant que les
     * colonnes JSON étaient de type `json`, PostgreSQL — comme MySQL et SQLite —
     * restituait les clés dans l'ordre d'insertion, et l'ordre du tableau attendu
     * coïncidait avec celui du tableau relu. Depuis le passage en `jsonb`, PostgreSQL
     * NORMALISE cet ordre : les clés sont rangées par longueur, puis octet par octet.
     * `['from' => …, 'to' => …]` revient donc en `['to' => …, 'from' => …]`.
     *
     * **La valeur n'a pas changé, seul son ordre de clés — qui n'a jamais été un
     * contrat.** L'ordre des clés d'un objet JSON n'est porteur d'aucun sens, ni pour
     * la norme, ni pour un client. Un test qui l'assertait affirmait donc une propriété
     * du MOTEUR en croyant affirmer une propriété du code.
     *
     * ## Pourquoi pas `assertEqualsCanonicalizing`
     *
     * Parce qu'il compare avec `==` : il laisserait passer un `'5'` là où on attend
     * `5`, ou un `1` là où on attend `true`. Or **c'est exactement le glissement de
     * type qu'un changement de driver provoque** — `pdo_pgsql` ne rend pas les
     * agrégats, les décimaux ni les booléens comme `pdo_mysql`. Relâcher la
     * comparaison ici reviendrait à désarmer, pour régler un problème d'ordre, la
     * seule assertion qui garde les types.
     *
     * Le tri est RÉCURSIF : les structures imbriquées sont concernées au même titre.
     *
     * ⚠ À n'employer que sur des tableaux ASSOCIATIFS relus depuis une colonne `jsonb`.
     * Sur une LISTE dont l'ordre est significatif — un tri par pertinence, un ordre de
     * créneaux —, il faut `assertSame` : cette aide trierait les indices numériques et
     * cacherait une vraie régression.
     */
    protected function assertSameIgnoringKeyOrder(mixed $attendu, mixed $obtenu, string $message = ''): void
    {
        $trier = static function (mixed $valeur) use (&$trier): mixed {
            if (! is_array($valeur)) {
                return $valeur;
            }

            $valeur = array_map($trier, $valeur);

            // On ne trie QUE les tableaux associatifs : une liste garde son ordre,
            // qui lui est souvent significatif.
            if (! array_is_list($valeur)) {
                ksort($valeur);
            }

            return $valeur;
        };

        Assert::assertSame($trier($attendu), $trier($obtenu), $message);
    }

    protected function assertJsonStructurePaginated(TestResponse $response): void
    {
        $response->assertJsonStructure([
            'data',
            'meta' => ['total', 'per_page', 'current_page', 'last_page'],
        ]);

        foreach (['total', 'per_page', 'current_page', 'last_page'] as $cle) {
            Assert::assertIsInt(
                $response->json("meta.$cle"),
                "meta.$cle doit être un entier — l'enveloppe de pagination canonique (TCK-304)."
            );
        }
    }

    protected function assertJsonError(TestResponse $response, int $status, ?string $message = null): void
    {
        $response->assertStatus($status);
        $response->assertJsonStructure(['message']);

        if ($message !== null) {
            Assert::assertSame($message, $response->json('message'));
        }
    }

    /**
     * @deprecated TCK-278 — Le seeder spatie a été supprimé. Conservé en
     *   no-op pour compatibilité descendante avec les tests qui appellent
     *   `$this->ensureRolesSeeded()` explicitement.
     */
    protected function ensureRolesSeeded(): void
    {
        // no-op
    }
}
