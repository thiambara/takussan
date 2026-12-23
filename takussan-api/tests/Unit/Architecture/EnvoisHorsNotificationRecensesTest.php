<?php

namespace Tests\Unit\Architecture;

use PHPUnit\Framework\TestCase;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;

/**
 * TCK-3223 (P263.03) — un compte bloqué ne reçoit que les avis de son compte, « par aucun canal et par aucun chemin
 * d'envoi » (`docs/features.md` § 2.3). L'écouteur `RienPourUnCompteNonJoignable` ne voit que les notifications
 * Laravel : un envoi par `Mail::…`, `envoyerGabarit()` ou `RelaisSortant::envoyer()` passe à côté, et doit relire le
 * compte lui-même. Chaque appel est donc classé ici, avec ce qui l'arrête.
 *
 * Ajouter une ligne, c'est affirmer que l'appel relit le compte, ou ne s'adresse à aucun compte. Un second appel dans un
 * fichier déjà classé se classe aussi : le nombre compte.
 *
 * ⚠ Le relevé lit la forme des appels, pas la garde : le comportement est éprouvé par `RienPourUnCompteNonJoignableTest`,
 * `ResumeDuLundiTest`, `CompteBloqueAuPontTest` et `InvitationEtCompteBloqueTest`.
 */
class EnvoisHorsNotificationRecensesTest extends TestCase
{
    /** @var array<string, array{int, string}> fichier => [nombre d'appels, ce qui arrête l'envoi vers un compte bloqué] */
    private const CLASSES = [
        'app/Jobs/Notifications/BuildUserDigestJob.php' => [1, 'relit le compte au départ (`joignable`)'],
        'app/Jobs/RelayerMessageAuPont.php' => [1, 'rejuge `PersonneDuPont::coupee` au départ'],
        'app/Jobs/SendAdminAlert.php' => [1, 'les adresses d\'alerte de la plateforme, sans compte destinataire'],
        'app/Services/Invitation/InvitationService.php' => [1, '`assertRecipientReachable` à l\'envoi et à la relance, `joignable` au rappel'],
        'app/Services/Owners/ResumeDuLundi.php' => [1, 'écarte le bailleur non joignable avant de réserver la semaine'],
        'app/Services/Pont/InvitationsDuPont.php' => [1, '`PersonneDuPont::coupee` dans `joindre` ; une fiche sans compte n\'a rien à relire'],
        'app/Services/Pont/LiensDAction.php' => [1, 'rejuge `PersonneDuPont::coupee` avant d\'émettre'],
        'app/Services/Pont/RelaisSortant.php' => [1, 'le passage commun : ses appelants sont classés ici'],
    ];

    public function test_chaque_envoi_hors_notification_est_classe(): void
    {
        $racine = dirname(__DIR__, 3);
        $trouves = [];
        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($racine.'/app')) as $fichier) {
            if (! $fichier->isFile() || $fichier->getExtension() !== 'php') {
                continue;
            }
            $nombre = self::envois((string) file_get_contents($fichier->getPathname()));
            if ($nombre > 0) {
                $trouves[substr($fichier->getPathname(), strlen($racine) + 1)] = $nombre;
            }
        }
        ksort($trouves);

        $this->assertSame(
            array_map(fn (array $classe): int => $classe[0], self::CLASSES),
            $trouves,
            'Un envoi hors notification échappe à `RienPourUnCompteNonJoignable` : il relit le compte (`PrimaryPropertyContact::joignable`), puis se classe dans `CLASSES`.',
        );
    }

    /** Ce que le relevé reconnaît, et ce qu'il laisse : sans ces cas, un motif cassé rendrait le relevé muet. */
    public function test_le_releve_reconnait_les_formes_d_envoi(): void
    {
        $this->assertSame(1, self::envois('<?php Mail::to($a)->send($m);'));
        $this->assertSame(1, self::envois('<?php \Illuminate\Support\Facades\Mail::mailer("x")->to($a);'));
        $this->assertSame(1, self::envois('<?php $canal->envoyerGabarit($tel);'));
        $this->assertSame(1, self::envois('<?php class A { function __construct(private RelaisSortant $sortie) {} function b() { $this->sortie->envoyer($tel); } }'));
        $this->assertSame(0, self::envois('<?php /** Mail::to() et RelaisSortant::envoyer() */ Mail::extend("resend", $f); $resume->envoyer();'));
    }

    private static function envois(string $source): int
    {
        // Les commentaires citent souvent ces appels : seul le code compte.
        $code = '';
        foreach (token_get_all($source) as $jeton) {
            $code .= is_array($jeton) ? (in_array($jeton[0], [T_COMMENT, T_DOC_COMMENT], true) ? ' ' : $jeton[1]) : $jeton;
        }

        $total = preg_match_all('/\bMail::(?!extend\b)\w+\(/', $code) + preg_match_all('/->envoyerGabarit\(/', $code);
        // `envoyer()` est un nom courant : celui du relais se reconnaît à la variable typée `RelaisSortant`.
        preg_match_all('/\bRelaisSortant\s+\$(\w+)/', $code, $variables);
        foreach (array_unique($variables[1]) as $variable) {
            $total += preg_match_all('/(?:\$this->|\$)'.$variable.'->envoyer\(/', $code);
        }

        return $total;
    }
}
