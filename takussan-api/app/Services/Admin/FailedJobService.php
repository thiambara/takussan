<?php

namespace App\Services\Admin;

use App\Support\Jobs\CatalogueDesTaches;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;

class FailedJobService
{
    public const BULK_RETRY_LIMIT = 500;

    /** Longueur, EN CARACTÈRES, des traces rendues par la liste. Le détail ne tronque pas. */
    public const TRUNCATE_LENGTH = 1024;

    /** TCK-3071 — les identifiants les plus récents rendus par groupe. */
    public const GROUP_LATEST_IDS = 50;

    /**
     * TCK-3071 — le type d'une tâche lu dans le payload, SANS le désérialiser : `displayName` est une chaîne JSON
     * (`"App\\Jobs\\…"`), extraite par motif côté base pour les groupes (un `::jsonb` sur une ligne non JSON
     * ferait tomber toute la requête).
     */
    private const DISPLAY_NAME_SQL = <<<'SQL'
        substring(payload from '"displayName":"((?:[^"\\]|\\.)*)"') as display_name
        SQL;

    public function paginate(array $filters = [], int $perPage = 20): LengthAwarePaginator
    {
        // ⚠ Le DÉPART-ÉGALITÉ n'est pas décoratif. `failed_jobs.failed_at` est un `timestamp(0)` :
        // une rafale d'échecs — le cas courant — donne des dizaines de lignes à la MÊME valeur, et
        // PostgreSQL ne garantit alors aucun ordre stable entre deux requêtes LIMIT/OFFSET.
        // Mesuré avant correctif : 200 jobs à `failed_at` identique lus sur 10 pages rendaient
        // 197 identifiants distincts — 3 vus deux fois, 3 JAMAIS atteignables. `id` est unique,
        // il suffit à rendre l'ordre total.
        $query = DB::table('failed_jobs')->orderByDesc('failed_at')->orderByDesc('id');
        if (! empty($filters['queue'])) {
            $query->where('queue', $filters['queue']);
        }

        return $query->paginate($perPage)->through(fn ($job) => $this->present($job));
    }

    public function find(int $id): array
    {
        $job = DB::table('failed_jobs')->where('id', $id)->first();
        abort_unless($job, 404);

        return $this->present($job, false);
    }

    /**
     * TCK-3071 — une tâche dont le rejeu n'est pas sûr (`unsafe`, ou absente du catalogue : `unknown`) est refusée
     * en 409 `failed_job.replay_unsafe`, sauf `force` (« Rejouer quand même »).
     *
     * ⚠ `queue:retry` reçoit l'UUID, pas l'identifiant : le fournisseur `database-uuids` (`config/queue.php`) cherche
     * par `uuid`, et un identifiant numérique y rendait « Unable to find failed job » en silence — le rejeu unitaire
     * ne rejouait rien.
     *
     * @return array{type: ?string, key: ?string, domain: ?string, replay: string}
     */
    public function retry(int $id, bool $force = false): array
    {
        $row = DB::table('failed_jobs')->where('id', $id)->first(['id', 'uuid', 'payload']);
        abort_unless($row, 404);

        $job = CatalogueDesTaches::decrire(self::typeDe((string) $row->payload));
        abort_code_if(! $force && $job['replay'] !== CatalogueDesTaches::SAFE, 409, 'failed_job.replay_unsafe');

        Artisan::call('queue:retry', ['id' => [$row->uuid]]);

        return $job;
    }

    /**
     * TCK-3071 — tout rejouer n'emporte QUE les tâches sûres : `unsafe` et `unknown` restent dans la file des échecs,
     * comptées dans `skipped_unsafe`. La limite de 500 porte toujours sur le total.
     *
     * @return array{retried: int, skipped_unsafe: int}
     */
    public function retryAll(): array
    {
        $count = DB::table('failed_jobs')->count();
        abort_code_if($count > self::BULK_RETRY_LIMIT, 409, 'failed_job.bulk_retry_limit');

        $surs = [];
        $ecartees = 0;
        foreach (DB::table('failed_jobs')->select('uuid', DB::raw(self::DISPLAY_NAME_SQL))->orderBy('id')->get() as $row) {
            if (CatalogueDesTaches::rejouableSansRisque(self::decoderNom($row->display_name))) {
                $surs[] = $row->uuid;
            } else {
                $ecartees++;
            }
        }
        if ($surs !== []) {
            Artisan::call('queue:retry', ['id' => $surs]);
        }

        return ['retried' => count($surs), 'skipped_unsafe' => $ecartees];
    }

    /**
     * TCK-3071 — les échecs groupés par type de tâche, du groupe le plus récemment en échec au plus ancien.
     *
     * @param  array{queue?: ?string}  $filters
     * @return array{data: list<array<string, mixed>>, meta: array{total: int, types: int, oldest_failed_at: ?string}}
     */
    public function groups(array $filters = []): array
    {
        $query = DB::table('failed_jobs')
            ->select('id', 'queue', 'failed_at', DB::raw(self::DISPLAY_NAME_SQL), DB::raw("split_part(exception, E'\\n', 1) as exception_head"))
            ->orderByDesc('failed_at')->orderByDesc('id');
        if (! empty($filters['queue'])) {
            $query->where('queue', $filters['queue']);
        }

        $groupes = [];
        $total = 0;
        $plusAncien = null;
        foreach ($query->get() as $row) {
            $total++;
            $type = self::decoderNom($row->display_name);
            $cle = $type ?? '';
            $failedAt = self::instant($row->failed_at);
            $plusAncien = $failedAt;
            if (! isset($groupes[$cle])) {
                // La ligne la plus récente du groupe (tri décroissant) : son exception, sa date.
                $groupes[$cle] = [
                    ...CatalogueDesTaches::decrire($type),
                    'count' => 0,
                    'queues' => [],
                    'first_failed_at' => $failedAt,
                    'last_failed_at' => $failedAt,
                    'exception_first_line' => self::premiereLigne((string) $row->exception_head),
                    'latest_ids' => [],
                ];
            }
            $groupe = &$groupes[$cle];
            $groupe['count']++;
            $groupe['first_failed_at'] = $failedAt;
            if (! in_array($row->queue, $groupe['queues'], true)) {
                $groupe['queues'][] = $row->queue;
            }
            if (count($groupe['latest_ids']) < self::GROUP_LATEST_IDS) {
                $groupe['latest_ids'][] = (int) $row->id;
            }
            unset($groupe);
        }

        $data = array_values($groupes);
        usort($data, fn (array $a, array $b): int => strcmp((string) $b['last_failed_at'], (string) $a['last_failed_at']));

        return ['data' => $data, 'meta' => ['total' => $total, 'types' => count($data), 'oldest_failed_at' => $plusAncien]];
    }

    public function delete(int $id): void
    {
        // Le 404 vient du COMPTE de lignes supprimées, pas d'un `exists()` préalable : deux
        // exploitants sur la même page suppriment le même job, et c'est le second qui doit voir
        // « déjà supprimé ». Un 200 muet ferait écrire au journal d'audit une suppression qui
        // n'a pas eu lieu — `retry()` et `find()` rendent 404 dans ce cas, celui-ci rendait 200.
        abort_if(DB::table('failed_jobs')->where('id', $id)->delete() === 0, 404);
    }

    private function present(object $job, bool $truncate = true): array
    {
        return [
            'id' => $job->id,
            'uuid' => $job->uuid,
            'connection' => $job->connection,
            'queue' => $job->queue,
            // TCK-3071 — le type, lu dans le payload ENTIER (avant la troncature), et sa fiche au catalogue.
            'job' => CatalogueDesTaches::decrire(self::typeDe((string) $job->payload)),
            'exception_first_line' => self::premiereLigne(strtok((string) $job->exception, "\n") ?: ''),
            'payload' => $truncate ? $this->truncate((string) $job->payload) : $job->payload,
            'exception' => $truncate ? $this->truncate((string) $job->exception) : $job->exception,
            // TCK-1116 (P94.01) — `timestamp(0)` sans fuseau sur le fil : un instant ADR-0018.
            'failed_at' => self::instant($job->failed_at),
        ];
    }

    private static function instant(mixed $value): ?string
    {
        return $value === null ? null : Carbon::parse($value)->utc()->format(DATE_ATOM);
    }

    /** TCK-3071 — `displayName` du payload, jamais par `unserialize` ; `null` sur un payload illisible. */
    public static function typeDe(string $payload): ?string
    {
        $decode = json_decode($payload, true);
        $nom = is_array($decode) ? ($decode['displayName'] ?? null) : null;

        return is_string($nom) && $nom !== '' ? $nom : null;
    }

    private static function decoderNom(?string $brut): ?string
    {
        if ($brut === null || $brut === '') {
            return null;
        }
        $nom = json_decode('"'.$brut.'"');

        return is_string($nom) && $nom !== '' ? $nom : null;
    }

    /**
     * TCK-3071 — la première ligne de l'exception, sans chemin de fichier : le « in /var/www/…/X.php:42 » final et
     * toute occurrence de la racine de l'application sont retirés.
     */
    public static function premiereLigne(string $ligne): string
    {
        $ligne = trim($ligne);
        $ligne = (string) preg_replace('/\s+in\s+\S+\.php(?::\d+)?$/', '', $ligne);
        $ligne = str_replace([base_path().DIRECTORY_SEPARATOR, base_path()], '', $ligne);
        $ligne = (string) preg_replace('#(?:/[\w.\-]+)+\.php(?::\d+)?#', '', $ligne);

        return mb_strlen($ligne) > 300 ? mb_substr($ligne, 0, 297).'...' : trim($ligne);
    }

    /**
     * Coupe une trace à 1024 CARACTÈRES — jamais à 1024 octets.
     *
     * ⚠ `substr()` coupait au milieu d'une séquence UTF-8 : la chaîne devenait invalide et
     * `JsonResponse` levait `Malformed UTF-8 characters`, ce qui faisait rendre 500 à TOUTE la
     * liste, pas à la seule ligne fautive. Mesuré : 3 décalages d'octet sur 6 suffisaient. Et le
     * cas n'a rien de théorique — `exception` porte des traces de pile BRUTES (non échappées en
     * `\uXXXX` contrairement au payload JSON), donc accentuées dans un dépôt francophone.
     */
    private function truncate(string $value): string
    {
        return mb_strlen($value) > self::TRUNCATE_LENGTH
            ? mb_substr($value, 0, self::TRUNCATE_LENGTH - 3).'...'
            : $value;
    }
}
