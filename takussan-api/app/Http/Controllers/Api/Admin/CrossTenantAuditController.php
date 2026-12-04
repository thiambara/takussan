<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Api\ActivityLogExportController;
use App\Http\Controllers\Base\Controller;
use App\Http\Filters\DateBoundaryFilter;
use App\Http\Filters\ExactIdentifierFilter;
use App\Models\Activity;
use App\Services\Audit\ActivityLabels;
use App\Services\Audit\ActivityLogExporter;
use App\Services\Audit\AuditFamilies;
use App\Services\Privacy\PersonalDataAccessLogger;
use App\Support\Audit\PropertyRedactor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\QueryBuilder;

/**
 * TCK-144 — Cross-tenant audit trail for super-admin. Unlike
 * `AuditLogController` (which scopes agency_admin queries to their own
 * agency), this endpoint exposes every activity log entry. Spatie filters
 * are the canonical way to narrow down — no client-side filtering.
 *
 * The activity log's `properties` payload is written by domain code across
 * the codebase. Most writers are well-behaved, but defense-in-depth here
 * matters: a careless future writer could land a token / secret into the
 * payload, and this endpoint surfaces every log line to super-admin. We
 * redact any key whose name *looks* sensitive before serializing — {@see PropertyRedactor},
 * shared since TCK-601 with the agency audit and both exports.
 */
class CrossTenantAuditController extends Controller
{
    /**
     * TCK-601 (F) — le préréglage « Gestes sensibles » (`filter[sensitive]=1`) : consultations de
     * données personnelles, registre des droits, sécurité et support, KYC, rôles et adhésions,
     * intégrations, exports. Liste de `log_name` nommée ici, une fois, pour l'index et l'export.
     *
     * @var list<string>
     */
    public const SENSITIVE_LOG_NAMES = [
        PersonalDataAccessLogger::LOG_NAME,
        'Privacy',
        'PrivacyRequest',
        'Security',
        'UserSupport',
        'KYC',
        'KycDossier',
        'Membership',
        'AgencyRole',
        'Integration',
        'export',
    ];

    /**
     * Au-delà, l'export se resserre par les filtres : un fichier de la console n'est pas un dump.
     *
     * TCK-1416 (P78.02) — 50 000 avant ce ticket (TCK-601), une valeur que la requête ne tenait
     * pas : le CSV se bâtit dans la requête. Mesuré après le préchargement de `profileTypes()` :
     * 50 000 lignes, 46,6 s et 217 Mo de surcroît, au bord des 256 Mo de `memory_limit` et des 60 s
     * de `max_execution_time` (`docker/php.ini`) ; 25 000 lignes, 22,5 s et 105 Mo.
     */
    public const EXPORT_MAX_ROWS = 25_000;

    /**
     * TCK-3077 — chaque ligne au contrat des noms ({@see ActivityLabels}, commun avec l'accueil) : `causer {id, name}`,
     * `subject {type, id, label}` (clé stable, jamais une classe PHP), `impersonator {id, name}`, `family`, `changes`
     * (tiré de `properties` EXPURGÉ), `properties` expurgé. Résolu par lot : le nombre de requêtes ne dépend pas du
     * nombre de lignes. `meta.journal_total` : le journal entier, pour « N entrées sur M » quand un filtre est posé.
     */
    public function index(Request $request, ActivityLabels $labels): JsonResponse
    {
        $perPage = $this->tailleDePage($request, 50, 200);

        $paginator = $this->filteredQuery($request)->paginate($perPage);
        $filtered = array_filter((array) $request->query('filter', []), fn ($v) => $v !== null && $v !== '');

        return $this->json([
            'data' => $labels->resolve($paginator->getCollection()),
            'meta' => $this->paginationMeta($paginator) + [
                'journal_total' => $filtered === [] ? $paginator->total() : Activity::query()->count(),
                // La table des familles, pour la liste « Plus de filtres » de l'écran (événements groupés par famille) :
                // lue ici, jamais recopiée au front.
                'events_by_family' => AuditFamilies::EVENTS,
            ],
        ]);
    }

    /**
     * TCK-601 (F, AC17) — l'audit de la console en CSV, mêmes filtres que l'index : le fichier est
     * écrit sur le disque privé et servi par un lien signé (la route de téléchargement de l'export
     * d'agence). `properties` y est expurgé comme à l'écran, et l'export lui-même est journalisé.
     */
    public function export(Request $request, ActivityLogExporter $exporter): JsonResponse
    {
        $query = $this->filteredQuery($request);
        $count = (clone $query)->count();
        if ($count > self::EXPORT_MAX_ROWS) {
            abort_code(422, 'activity_log.export_too_large');
        }

        $filename = 'audit-plateforme-'.now()->format('Ymd-His');
        // TCK-1054 (P63.01) — le même rangement que l'export d'agence : dossier du demandeur, nom
        // opaque, et un lien signé pour ce demandeur seul.
        $file = Str::uuid()->toString().'.csv';
        // TCK-1084 (P77.03) — le disque `local` rend `false` au lieu de lever : le lien rendu
        // aurait mené à un 404.
        $path = ActivityLogExportController::storagePath($request->user()->id, $file);
        if (Storage::disk(ActivityLogExportController::DISK)->put($path, $exporter->csvContent($exporter->payloadForQuery($query->getEloquentBuilder(), $filename))) !== true) {
            throw new RuntimeException("L'export de l'audit de la console n'a pas pu écrire {$path}.");
        }

        $expiresAt = now()->addHour();

        activity('export')
            ->causedBy($request->user())
            ->event('audit_exported')
            ->withProperties([
                'scope' => 'platform',
                'filters' => (array) $request->query('filter', []),
                'count' => $count,
            ])
            ->log('audit_exported');

        return $this->json([
            'data' => [
                // TCK-613 — le chemin signé RELATIF de la route de la console, que l'écran télécharge par
                // le relais `/api/super-admin/*`, avec la session de l'opérateur : plus un lien au porteur.
                'url' => ActivityLogExportController::signedPath('admin.audit.export.download', $request->user()->id, $file, $filename.'.csv', $expiresAt),
                'expires_at' => $this->instant($expiresAt),
                'count' => $count,
            ],
        ]);
    }

    private function filteredQuery(Request $request): QueryBuilder
    {
        return QueryBuilder::for(Activity::query(), $request)
            ->allowedFilters(
                AllowedFilter::exact('log_name'),
                AllowedFilter::exact('event'),
                AllowedFilter::custom('causer_id', new ExactIdentifierFilter),
                AllowedFilter::exact('causer_type'),
                AllowedFilter::custom('subject_id', new ExactIdentifierFilter),
                // TCK-3077 — la clé stable de l'objet (`agency`, `user`…, celle que l'index rend), traduite en classe ;
                // toute autre valeur garde le filtre partiel d'avant.
                AllowedFilter::callback('subject_type', function ($q, $value): void {
                    $value = is_array($value) ? implode(',', $value) : (string) $value;
                    $class = ActivityLabels::classOf($value);
                    $class !== null
                        ? $q->where('subject_type', $class)
                        : $q->where('subject_type', 'ilike', '%'.addcslashes($value, '%_\\').'%');
                }),
                // TCK-3077 — la famille (une seule table, celle que la ligne rend) ; les actions faites en consultant
                // le compte d'une personne.
                AllowedFilter::callback('family', fn ($q, $value) => AuditFamilies::apply($q, is_array($value) ? '' : (string) $value)),
                AllowedFilter::callback('impersonated', function ($q, $value): void {
                    if (filter_var($value, FILTER_VALIDATE_BOOLEAN)) {
                        $q->whereNotNull('impersonator_id');
                    }
                }),
                // P119.02 (TCK-1271) — une date seule couvre le jour entier, comme au journal de l'agence.
                AllowedFilter::custom('date_from', new DateBoundaryFilter('created_at', false)),
                AllowedFilter::custom('date_to', new DateBoundaryFilter('created_at', true)),
                AllowedFilter::callback('sensitive', function ($q, $value): void {
                    if (filter_var($value, FILTER_VALIDATE_BOOLEAN)) {
                        $q->whereIn('log_name', self::SENSITIVE_LOG_NAMES);
                    }
                }),
            )
            ->allowedIncludes('causer', 'subject')
            ->allowedSorts('created_at', 'event')
            ->defaultSort('-created_at');
    }
}
