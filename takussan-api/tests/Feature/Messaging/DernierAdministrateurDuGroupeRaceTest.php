<?php

namespace Tests\Feature\Messaging;

use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Enums\ConversationStatus;
use App\Models\Enums\ConversationType;
use App\Models\Enums\ParticipantRole;
use App\Models\User;
use App\Services\Messaging\GroupConversationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use PgSql\Connection;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * P252.07 (TCK-3098) — deux administrateurs qui sortent en même temps ne laissent pas le groupe sans
 * administrateur. B, sur une seconde connexion, tient le verrou de la conversation, quitte le groupe et
 * commite une seconde plus tard ; A, l'autre administrateur, doit ATTENDRE ce verrou, puis compter sans B.
 *
 * Même patron que `CreateDirectConversationRaceTest` : aucune transaction enveloppante, et le
 * `tearDown()` efface ce que le test a commité.
 */
class DernierAdministrateurDuGroupeRaceTest extends TestCase
{
    use RefreshDatabase;

    /** @var list<int> */
    private array $userIds = [];

    /** Aucune transaction enveloppante : la connexion B doit voir ce que A commite, et l'inverse. */
    protected function connectionsToTransact(): array
    {
        return [];
    }

    protected function tearDown(): void
    {
        if ($this->userIds !== []) {
            DB::table('conversations')->whereIn('created_by', $this->userIds)->delete();
            DB::table('users')->whereIn('id', $this->userIds)->delete();
        }
        parent::tearDown();
    }

    /** @return array<string, array{string}> */
    public static function gestes(): array
    {
        return ['il quitte le groupe' => ['quitter'], 'il se rétrograde' => ['retrograder']];
    }

    #[DataProvider('gestes')]
    public function test_le_second_administrateur_qui_sort_en_meme_temps_est_refuse(string $geste): void
    {
        $this->assertTrue(function_exists('pg_send_query'), 'ext-pgsql requise (installée en CI).');

        [$deA, $deB, $membre] = [$this->compte(), $this->compte(), $this->compte()];
        $groupe = Conversation::withoutEvents(fn () => Conversation::create([
            'type' => ConversationType::Group->value,
            'status' => ConversationStatus::Active->value,
            'subject' => 'Groupe',
            'created_by' => $deA->id,
        ]));
        foreach ([[$deA, ParticipantRole::Admin], [$deB, ParticipantRole::Admin], [$membre, ParticipantRole::Member]] as [$user, $role]) {
            $groupe->participants()->attach($user->id, ['role' => $role->value, 'joined_at' => now()]);
        }

        $b = $this->secondeConnexion();
        pg_query($b, 'BEGIN');
        pg_query_params($b, 'SELECT id FROM conversations WHERE id = $1 FOR UPDATE', [$groupe->id]);
        pg_query_params($b, 'UPDATE conversation_participants SET left_at = now() WHERE conversation_id = $1 AND user_id = $2', [$groupe->id, $deB->id]);
        pg_send_query($b, 'SELECT pg_sleep(1); COMMIT');

        $refus = null;
        $groupes = app(GroupConversationService::class);
        try {
            $geste === 'quitter'
                ? $groupes->leave($groupe, $deA)
                : $groupes->setRole($groupe, $deA, $deA, ParticipantRole::Member);
        } catch (ValidationException $e) {
            $refus = $e;
        } finally {
            while (pg_get_result($b) !== false) {
                // vider les résultats de `pg_sleep` puis du COMMIT
            }
            pg_close($b);
        }

        $administrateurs = ConversationParticipant::query()
            ->where('conversation_id', $groupe->id)
            ->where('role', ParticipantRole::Admin->value)
            ->whereNull('left_at')
            ->pluck('user_id')
            ->all();
        $this->assertSame([$deA->id], $administrateurs, 'Le groupe est resté sans administrateur actif.');
        $this->assertNotNull($refus, 'Le geste de A a été accepté.');
    }

    /** Le test précédent a commité ; `tearDown()` ne doit rien avoir laissé aux classes suivantes. */
    public function test_le_test_de_course_ne_laisse_aucune_ligne(): void
    {
        $this->assertSame(0, Conversation::query()->withTrashed()->count());
        $this->assertSame(0, User::query()->withTrashed()->count());
    }

    private function compte(): User
    {
        $user = User::withoutEvents(fn () => User::factory()->create());
        $this->userIds[] = $user->id;

        return $user;
    }

    /** @return Connection */
    private function secondeConnexion()
    {
        $cfg = DB::connection()->getConfig();
        $parts = array_filter([
            'host' => $cfg['host'] ?? '127.0.0.1',
            'port' => $cfg['port'] ?? '5432',
            'dbname' => $cfg['database'],
            'user' => $cfg['username'] ?? null,
            'password' => $cfg['password'] ?? null,
        ], fn ($v) => $v !== null && $v !== '');
        $dsn = implode(' ', array_map(
            fn (string $k, $v) => $k."='".addcslashes((string) $v, "'\\")."'",
            array_keys($parts),
            $parts,
        ));

        $connexion = pg_connect($dsn, PGSQL_CONNECT_FORCE_NEW);
        $this->assertNotFalse($connexion, 'seconde connexion PostgreSQL impossible');

        return $connexion;
    }
}
