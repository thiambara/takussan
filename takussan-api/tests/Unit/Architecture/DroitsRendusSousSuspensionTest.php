<?php

namespace Tests\Unit\Architecture;

use App\Support\Security\DroitsSousSuspension;
use PHPUnit\Framework\TestCase;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;

/**
 * TCK-3617 (P295.05) — un fichier qui rend un droit (`abilities`, `can_…`) le passe par {@see DroitsSousSuspension}, ou dit
 * ici pourquoi il n'a pas à le faire. Sinon l'écran offre un geste que le verrou refuse en 423.
 *
 * Ce qu'il ne voit pas : un second droit nu dans un fichier qui en masque déjà un.
 */
class DroitsRendusSousSuspensionTest extends TestCase
{
    private const EXEMPTES = [
        'Http/Controllers/Api/Me/SubscriptionController.php' => 'un quota, pas un droit',
        'Services/Billing/QuotaResolver.php' => 'un quota, pas un droit',
        'Http/Controllers/Public/PublicPropertyController.php' => 'le bien d\'une agence suspendue n\'est plus publié : 404',
        'Http/Resources/ConversationContextResource.php' => 'masqué à la composition, dans ConversationThreadContext',
        'Services/Payout/GestesDuReversement.php' => 'masqué par PayoutResource, son seul rendu',
    ];

    public function test_tout_droit_rendu_passe_par_la_regle_de_suspension(): void
    {
        $nus = [];
        $vus = 0;
        foreach (['Http/Controllers', 'Http/Resources', 'Services'] as $dossier) {
            $racine = dirname(__DIR__, 3).'/app/';
            foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($racine.$dossier)) as $fichier) {
                $chemin = substr((string) $fichier, strlen($racine));
                // La console modère une agence suspendue : le verrou n'y joue pas.
                if ($fichier->getExtension() !== 'php' || str_contains($chemin, '/Admin/')) {
                    continue;
                }
                $code = (string) file_get_contents((string) $fichier);
                if (preg_match("/'(abilities|can_[a-z_]+)' =>/", $code) !== 1) {
                    continue;
                }
                $vus++;
                if (preg_match('/\$this->droits\(|DroitsSousSuspension::class/', $code) !== 1) {
                    $nus[] = $chemin;
                }
            }
        }

        $this->assertGreaterThan(20, $vus);
        $this->assertEqualsCanonicalizing(array_keys(self::EXEMPTES), $nus);
    }
}
