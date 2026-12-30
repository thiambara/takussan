<?php

namespace Tests\Support;

use FilesystemIterator;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Contracts\Foundation\Application;
use PDO;
use PDOException;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use RuntimeException;

/**
 * La base migrée une fois, clonée ensuite par chaque processus de test (TCK-3096).
 *
 * `CREATE DATABASE … TEMPLATE` copie des fichiers là où `migrate:fresh` rejouait ~400 migrations, à
 * chaque processus et après chaque test qui valide sa transaction (`RefreshDatabase` remet alors
 * `$migrated` à faux).
 *
 * Le gabarit est propre à l'arbre de travail : deux worktrees n'ont pas les mêmes migrations. Le premier
 * processus qui le trouve absent ou périmé le construit sous un verrou PostgreSQL ; les autres attendent.
 *
 * ## Quand il est périmé
 *
 * Son commentaire porte une empreinte du contenu de `database/migrations/`, `config/`, `composer.lock`,
 * `phpunit.xml`, `.env`, et des fichiers de `app/` que PHP avait chargés pendant sa construction (les enums et
 * modèles que les migrations appellent). Il est posé EN DERNIER : une construction interrompue laisse un
 * gabarit sans commentaire, donc reconstruit.
 *
 * Un gabarit que personne n'a reconstruit ni cloné n'est pas supprimé en fin d'exécution : c'est ce qui le
 * rend utile à la suivante. Ceux d'arbres disparus partent au bout de {@see TTL_SECONDS}.
 */
final class TemplateDatabase
{
    /** ⚠ Hors du motif `takussan_test_%`, que {@see TestDatabase} balaie au bout de deux heures. */
    private const PREFIX = 'takussan_gabarit_';

    private const LOCK = 3_096_001;

    private const TTL_SECONDS = 1_209_600;

    /**
     * Crée `$database` depuis le gabarit, en le construisant d'abord s'il le faut.
     *
     * @return bool vrai si les migrations ont tourné dans `$app` : l'appelant en démarre alors une neuve
     */
    public static function cloneTo(Application $app, PDO $admin, string $database): bool
    {
        $built = false;

        $admin->exec('SELECT pg_advisory_lock_shared('.self::LOCK.')');

        if (! self::isFresh($admin)) {
            $admin->exec('SELECT pg_advisory_unlock_shared('.self::LOCK.')');
            $admin->exec('SELECT pg_advisory_lock('.self::LOCK.')');

            // Un autre processus a pu le construire pendant l'attente.
            if (! self::isFresh($admin)) {
                self::build($app, $admin);
                $built = true;
            }

            // Le verrou partagé se prend AVANT de rendre l'exclusif : personne ne reconstruit entre les deux.
            $admin->exec('SELECT pg_advisory_lock_shared('.self::LOCK.')');
            $admin->exec('SELECT pg_advisory_unlock('.self::LOCK.')');
        }

        $admin->exec('DROP DATABASE IF EXISTS "'.$database.'" WITH (FORCE)');
        self::copy($admin, $database);
        $admin->exec('SELECT pg_advisory_unlock_shared('.self::LOCK.')');

        return $built;
    }

    public static function name(): string
    {
        return self::PREFIX.substr(md5(self::root()), 0, 10);
    }

    private static function build(Application $app, PDO $admin): void
    {
        self::sweep($admin);

        $template = self::name();
        $admin->exec('DROP DATABASE IF EXISTS "'.$template.'" WITH (FORCE)');
        $admin->exec('CREATE DATABASE "'.$template.'"');

        $app['config']->set('database.connections.pgsql.database', $template);
        $app['db']->purge('pgsql');

        $kernel = $app->make(Kernel::class);
        if ($kernel->call('migrate', ['--force' => true]) !== 0) {
            throw new RuntimeException('Gabarit de test : `migrate` a échoué — '.$kernel->output());
        }

        $app['db']->purge('pgsql');
        $admin->exec('COMMENT ON DATABASE "'.$template.'" IS '.$admin->quote(self::manifest()));
    }

    private static function copy(PDO $admin, string $database): void
    {
        for ($attempt = 1; ; $attempt++) {
            try {
                // Ni paramètre lié ni transaction pour `CREATE DATABASE` ; les deux noms sont engendrés par
                // le dépôt (préfixe constant, jeton hexadécimal), jamais lus d'une entrée extérieure.
                $admin->exec('CREATE DATABASE "'.$database.'" TEMPLATE "'.self::name().'"');

                return;
            } catch (PDOException $e) {
                // 55006, « source database is being accessed » : la session qui vient de migrer n'a pas fini de partir.
                if ($e->getCode() !== '55006' || $attempt === 50) {
                    throw $e;
                }
                usleep(100_000);
            }
        }
    }

    private static function isFresh(PDO $admin): bool
    {
        $comment = $admin->query(
            "SELECT shobj_description(oid, 'pg_database') FROM pg_database WHERE datname = ".$admin->quote(self::name())
        )->fetchColumn();
        $manifest = json_decode((string) $comment, true);

        return is_array($manifest) && $manifest['digest'] === self::digest($manifest['loaded']);
    }

    private static function manifest(): string
    {
        $app = self::root().'/app/';
        $loaded = [];
        foreach (get_included_files() as $file) {
            if (str_starts_with($file, $app)) {
                $loaded[] = substr($file, strlen(self::root()) + 1);
            }
        }

        return json_encode(
            ['built_at' => time(), 'loaded' => $loaded, 'digest' => self::digest($loaded)],
            JSON_THROW_ON_ERROR,
        );
    }

    /**
     * L'empreinte de ce dont le schéma dépend.
     *
     * @param  list<string>  $loaded  fichiers de `app/` chargés pendant la construction, relatifs à `$root`
     */
    public static function digest(array $loaded, ?string $root = null): string
    {
        $root ??= self::root();
        $files = [...$loaded, 'composer.lock', 'phpunit.xml', '.env'];
        foreach (['database/migrations', 'config'] as $directory) {
            $entries = new RecursiveIteratorIterator(
                new RecursiveDirectoryIterator($root.'/'.$directory, FilesystemIterator::SKIP_DOTS),
            );
            foreach ($entries as $entry) {
                $files[] = substr((string) $entry, strlen($root) + 1);
            }
        }
        sort($files);

        $context = hash_init('xxh128');
        foreach (array_unique($files) as $file) {
            $path = $root.'/'.$file;
            hash_update($context, "\0{$file}\0".(is_file($path) ? hash_file('xxh128', $path) : 'absent'));
        }

        return hash_final($context);
    }

    /** Les gabarits d'arbres de travail disparus. */
    private static function sweep(PDO $admin): void
    {
        $rows = $admin->query(
            "SELECT datname, shobj_description(oid, 'pg_database') AS comment FROM pg_database WHERE datname LIKE "
            .$admin->quote(str_replace('_', '\_', self::PREFIX).'%')
        )->fetchAll(PDO::FETCH_ASSOC);

        foreach ($rows as $row) {
            $builtAt = json_decode((string) $row['comment'], true)['built_at'] ?? null;
            if ($builtAt !== null && $builtAt < time() - self::TTL_SECONDS) {
                $admin->exec('DROP DATABASE IF EXISTS "'.$row['datname'].'" WITH (FORCE)');
            }
        }
    }

    private static function root(): string
    {
        return dirname(__DIR__, 2);
    }
}
