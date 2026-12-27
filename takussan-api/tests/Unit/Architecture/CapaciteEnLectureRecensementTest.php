<?php

namespace Tests\Unit\Architecture;

use PHPUnit\Framework\TestCase;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;

/**
 * TCK-3503 (P291.01 ; ADR-0048, amendement du 2026-12-24) — `User::canReadAt()` demande une capacité que la suspension de
 * l'agence ne ferme pas. Elle ne sert qu'aux lectures que l'ADR nomme : employée par un geste, elle le rouvrirait dans une
 * agence suspendue par le second chemin que le § 4 ferme, sans qu'aucun test de lecture ne le voie.
 *
 * Ajouter une ligne ici, c'est affirmer que l'ADR nomme cette lecture.
 */
class CapaciteEnLectureRecensementTest extends TestCase
{
    /** @var array<string, array{int, string}> fichier => nombre d'appels, et la lecture */
    private const LECTURES = [
        'app/Http/Controllers/Api/DashboardOwnerController.php' => [1, "tableau de bord de l'hôte"],
        'app/Policies/AgencyPolicy.php' => [2, "`viewReports` (tableau de bord d'agence) et `viewKyc` (dossier)"],
        'app/Policies/AgencyRolePolicy.php' => [2, '`viewAny` et `viewAssignments` (rôles)'],
        'app/Policies/BankStatementPolicy.php' => [1, '`viewAny` (relevés bancaires)'],
        'app/Policies/CreditLotPolicy.php' => [1, '`viewAny` (crédits)'],
        'app/Services/Lecture/ReversementsLisibles.php' => [2, 'reversements et leur export'],
    ];

    /** Qui interroge le résolveur sans passer par `canReadAt()`. */
    private const PAR_LE_RESOLVEUR = [
        'app/Http/Controllers/Api/Me/MeCapabilityController.php',
        'app/Models/Concerns/HasProfiles.php',
        'app/Services/Membership/MembershipCapabilityResolver.php',
    ];

    public function test_seules_les_lectures_de_l_adr_demandent_une_capacite_en_lecture(): void
    {
        $this->assertSame(
            array_map(fn (array $ligne): int => $ligne[0], self::LECTURES),
            $this->appels('/->canReadAt\(/'),
            'Une capacité « en lecture » ignore la suspension : un geste se juge par `canActAt()` (ADR-0048 § 4).',
        );
    }

    public function test_le_resolveur_en_lecture_n_a_pas_d_autre_porte(): void
    {
        $this->assertSame(self::PAR_LE_RESOLVEUR, array_keys($this->appels('/->allowsReading\(|enLecture: true/')));
    }

    /** @return array<string, int> */
    private function appels(string $motif): array
    {
        $racine = dirname(__DIR__, 3);
        $trouves = [];
        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($racine.'/app')) as $fichier) {
            if (! $fichier->isFile() || $fichier->getExtension() !== 'php') {
                continue;
            }
            $compte = preg_match_all($motif, (string) file_get_contents($fichier->getPathname()));
            if ($compte > 0) {
                $trouves[substr($fichier->getPathname(), strlen($racine) + 1)] = $compte;
            }
        }
        ksort($trouves);

        return $trouves;
    }
}
