<?php

namespace Tests\Feature\Audit;

use App\Models\Agency;
use App\Models\Contracts\HasAuditAgency;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Schema;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Tests\ApiTestCase;

/**
 * TCK-4024 (P348.04 ; ADR-0044, amendement « ce que l'agence lit au journal », point 4) — la garde : tout modèle qui
 * peut être le sujet d'une ligne du journal rend une agence (sa colonne, `HasAuditAgency`, ou il EST l'agence), ou
 * figure ici avec son motif. Sans elle, ses lignes ne se lisent qu'à la console, et rien ne le dit.
 *
 * Est un sujet possible un modèle qui se journalise (`LogsActivity`), ou que porte une variable passée à
 * `performedOn(`. ⚠ Relevé de texte : une variable au type illisible fait entrer tous les modèles de son fichier.
 */
class SujetsDuJournalTest extends ApiTestCase
{
    use RefreshDatabase;

    private const CONSOLE = 'objet de la plateforme, écrit par la console ou par le radar : aucune agence';

    private const EXPLICITE = 'sans agence à lui : chaque écrivain qui en concerne une passe `agency_id`';

    private const PERSONNE = 'à une personne, pas à une agence';

    private const A_COTE = 'lu par un écrivain dont le sujet est un autre modèle';

    /** @var array<string, string> modèle (nom court) → motif */
    private const EXCEPTIONS = [
        'AccountDeletionRequest' => self::PERSONNE,
        'DataExport' => self::PERSONNE,
        'ImpersonationSession' => self::PERSONNE,
        'PrivacyRequest' => self::PERSONNE,
        'DocumentShareLink' => self::EXPLICITE,
        'PayoutMethod' => self::EXPLICITE,
        'PropertyVisit' => self::EXPLICITE,
        'RadarAdvertiser' => self::EXPLICITE,
        'ServiceProviderProfile' => self::EXPLICITE,
        'User' => self::EXPLICITE,
        'AgencyRoleCapability' => self::A_COTE,
        'GeoCity' => self::A_COTE,
        'PlatformProfile' => self::A_COTE,
        'RadarTargetRevision' => self::A_COTE,
        'AiEvaluationRun' => self::CONSOLE,
        'AiModel' => self::CONSOLE,
        'AiRoleAssignment' => self::CONSOLE,
        'AiUsageSetting' => self::CONSOLE,
        'AlertRule' => self::CONSOLE,
        'AlertTrigger' => self::CONSOLE,
        'Announcement' => self::CONSOLE,
        'BoostProduct' => self::CONSOLE,
        'Conversation' => self::CONSOLE,
        'FeatureFlag' => self::CONSOLE,
        'GeoNeighborhood' => self::CONSOLE,
        'MaintenanceWindow' => self::CONSOLE,
        'PlaceText' => self::CONSOLE,
        'Plan' => self::CONSOLE,
        'RadarConsent' => self::CONSOLE,
        'RadarCrawlSource' => self::CONSOLE,
        'RadarDemandSetting' => self::CONSOLE,
        'RadarListing' => self::CONSOLE,
        'RadarOutreach' => self::CONSOLE,
        'RadarTarget' => self::CONSOLE,
        'ReportExport' => self::CONSOLE,
        'SearchAlias' => self::CONSOLE,
        'SearchAliasSetting' => self::CONSOLE,
        'Setting' => self::CONSOLE,
        'Tag' => self::CONSOLE,
    ];

    /** @return array<string, class-string<Model>> */
    private static function sujetsPossibles(): array
    {
        $modeles = collect(File::allFiles(app_path('Models')))
            ->map(fn ($f): string => 'App\\Models\\'.str_replace(['/', '.php'], ['\\', ''], $f->getRelativePathname()))
            ->filter(fn (string $c): bool => class_exists($c) && is_subclass_of($c, Model::class) && ! (new \ReflectionClass($c))->isAbstract());
        $parNom = $modeles->mapWithKeys(fn (string $c): array => [class_basename($c) => $c]);
        $nommes = [];
        foreach (File::allFiles(app_path()) as $fichier) {
            $code = $fichier->getContents();
            preg_match_all('/performedOn\(\$(\w+)/', $code, $m);
            foreach (array_diff(array_unique($m[1]), ['this']) as $variable) {
                $nommes = [...$nommes, ...self::typesDe($variable, $code, $parNom->keys()->all())];
            }
        }

        return $parNom->filter(fn (string $c, string $nom): bool => in_array(LogsActivity::class, class_uses_recursive($c), true) || in_array($nom, $nommes, true))
            ->sortKeys()->all();
    }

    /**
     * Les modèles que peut porter la variable : son type déclaré, ou la classe d'où elle est lue (`= Lease::query()…`).
     * Ni l'un ni l'autre : tous les modèles que le fichier importe.
     *
     * @param  list<string>  $modeles
     * @return list<string>
     */
    private static function typesDe(string $variable, string $code, array $modeles): array
    {
        preg_match_all('/\b([A-Z]\w+)\s+&?\$'.$variable.'\b/', $code, $types);
        preg_match_all('/\$'.$variable.'\s*=[^;]*?\b([A-Z]\w+)::/', $code, $lectures);
        $trouves = array_intersect([...$types[1], ...$lectures[1]], $modeles);
        if ($trouves === []) {
            preg_match_all('/^use App\\\\Models\\\\(?:\w+\\\\)*(\w+);/m', $code, $imports);
            $trouves = array_intersect($imports[1], $modeles);
        }

        return array_values($trouves);
    }

    private static function rendUneAgence(string $classe): bool
    {
        return $classe === Agency::class || is_subclass_of($classe, HasAuditAgency::class)
            || Schema::hasColumn((new $classe)->getTable(), 'agency_id');
    }

    public function test_tout_sujet_rend_une_agence_ou_dit_pourquoi(): void
    {
        $sujets = self::sujetsPossibles();
        $this->assertGreaterThan(40, count($sujets), 'le relevé des sujets ne lit plus rien');
        foreach (['Task', 'Inventory', 'TenantOnboardingChecklist', 'Document', 'Property'] as $connu) {
            $this->assertArrayHasKey($connu, $sujets);
        }
        $muets = array_keys(array_filter($sujets, fn (string $c): bool => ! self::rendUneAgence($c)));

        $this->assertSame([], array_values(array_diff($muets, array_keys(self::EXCEPTIONS))),
            'ces sujets n’entrent jamais au journal d’une agence : implémenter HasAuditAgency, ou motiver l’exception');
        $this->assertSame([], array_values(array_diff(array_keys(self::EXCEPTIONS), $muets)), 'exceptions périmées');
    }
}
