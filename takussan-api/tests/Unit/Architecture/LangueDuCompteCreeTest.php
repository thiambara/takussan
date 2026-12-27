<?php

namespace Tests\Unit\Architecture;

use App\Models\User;
use Illuminate\Filesystem\Filesystem;
use PHPUnit\Framework\TestCase;

/**
 * P296.03 (TCK-3490) — tout code qui crée un compte en écrit la langue. Sans elle, le compte naît au défaut `fr` de la
 * colonne : l'inscription par e-mail (TCK-689), l'invitation (TCK-1344) puis Google et Facebook l'ont oublié tour à tour.
 */
class LangueDuCompteCreeTest extends TestCase
{
    /** Une création de {@see User} ; `(new User)->getMorphClass()` et ses pareils n'en sont pas une. */
    private const CREATION = '/\bUser::(?:query\(\)->)?(?:forceC|c|firstOrC|updateOrC)reate\(|= new User(?:\(\))?;|\(new User(?:\(\))?\)->(?:forceFill|fill)\(/';

    public function test_toute_creation_de_compte_ecrit_sa_langue(): void
    {
        $createurs = $muets = [];
        foreach ((new Filesystem)->allFiles(dirname(__DIR__, 3).'/app') as $fichier) {
            $code = $fichier->getExtension() === 'php' ? self::sansCommentaires($fichier->getContents()) : '';
            if (preg_match(self::CREATION, $code) !== 1) {
                continue;
            }
            $createurs[] = $fichier->getRelativePathname();
            if (! str_contains($code, "'preferred_language' =>")) {
                $muets[] = $fichier->getRelativePathname();
            }
        }

        $this->assertContains('Services/Auth/OAuthProvisioningService.php', $createurs, 'La garde ne voit plus les créations.');
        $this->assertContains('Http/Controllers/Api/Auth/AuthController.php', $createurs);
        $this->assertContains('Services/Auth/PhoneLoginService.php', $createurs);
        $this->assertSame([], $muets, 'Compte créé sans `preferred_language`.');
    }

    private static function sansCommentaires(string $source): string
    {
        return implode('', array_map(
            fn (array|string $jeton): string => is_string($jeton) ? $jeton : (in_array($jeton[0], [T_COMMENT, T_DOC_COMMENT], true) ? '' : $jeton[1]),
            token_get_all($source),
        ));
    }
}
