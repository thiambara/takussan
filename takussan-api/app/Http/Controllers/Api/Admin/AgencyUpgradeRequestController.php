<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Admin\ApproveAgencyUpgradeRequest;
use App\Http\Requests\Admin\RejectAgencyUpgradeRequest;
use App\Http\Resources\AgencyUpgradeRequestResource;
use App\Models\Agency;
use App\Models\AgencyUpgradeRequest;
use App\Models\Enums\AgencyUpgradeRequestStatus;
use App\Models\Enums\KycDossierStatus;
use App\Models\KycDossier;
use App\Notifications\AgencyUpgradeKycReminderNotification;
use App\Services\Agency\AgencyUpgradeReviewService;
use App\Services\Billing\UpgradeOffer;
use App\Services\Kyc\AgencyKycState;
use App\Services\Media\PrivateMediaAccess;
use App\Services\Privacy\PersonalDataAccessLogger;
use App\Support\Http\ParametreUnique;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Spatie\Activitylog\Models\Activity;
use Spatie\QueryBuilder\QueryBuilder;

/**
 * TCK-268 — super-admin console for the agency `individual → standard`
 * upgrade workflow.
 *
 *   GET   /api/admin/agency-upgrade-requests              → index
 *   GET   /api/admin/agency-upgrade-requests/pending-count → pendingCount
 *   GET   /api/admin/agency-upgrade-requests/{id}         → show
 *   POST  /api/admin/agency-upgrade-requests/{id}/approve → approve
 *   POST  /api/admin/agency-upgrade-requests/{id}/reject  → reject
 *
 * Mounted behind `auth:sanctum` + the `super-admin` middleware — every
 * action assumes the caller is a super_admin, no per-method gating.
 *
 * Listing uses spatie/laravel-query-builder so the FE can drive filters
 * (`filter[status]`, date range) + sparse fieldsets + relation includes
 * without bespoke endpoints.
 */
class AgencyUpgradeRequestController extends Controller
{
    public function __construct(private readonly AgencyUpgradeReviewService $service) {}

    public function index(Request $request): JsonResponse
    {
        // TCK-3080 — `filter[kyc_state]` (liste blanche, lue ici avant tout accès au modèle) : l'état KYC de l'agence,
        // dans l'énumération de la liste des agences ({@see AgencyKycState}).
        $etatKyc = ParametreUnique::chaine($request, 'filter.kyc_state');
        if ($etatKyc !== null && $etatKyc !== '' && ! in_array($etatKyc, AgencyKycState::STATES, true)) {
            throw ValidationException::withMessages(['filter.kyc_state' => __('validation.in', ['attribute' => 'filter.kyc_state'])]);
        }
        $filtres = $request->query('filter');
        if (is_array($filtres) && array_key_exists('kyc_state', $filtres)) {
            unset($filtres['kyc_state']);
            $request->query->set('filter', $filtres);
        }

        // `filter[submitted_from]` / `filter[submitted_to]` : filtres du modèle (TCK-1282).
        // TCK-3080 — le demandeur et l'agence chargés (fini « User #50 »), et le dossier KYC de l'agence.
        $query = AgencyUpgradeRequest::buildQuery(null, $request)
            ->with(['submitter:id,first_name,last_name', 'agency:id,name', 'agency.kycDossier', 'agency.addresses'])
            ->defaultSort('-submitted_at');
        if ($etatKyc !== null && $etatKyc !== '') {
            $this->filtrerParEtatKyc($query, $etatKyc);
        }
        $paginator = $query->paginate($this->tailleDePage($request, 20));

        $lignes = $paginator->getCollection()
            ->map(fn (AgencyUpgradeRequest $demande): array => AgencyUpgradeRequestResource::make($demande)->resolve($request) + $this->ligne($demande))
            ->values()->all();

        $enCours = AgencyUpgradeRequest::query()->pending()->count();

        return $this->paginated($paginator, $lignes, [
            'counts' => ['pending' => $enCours, 'decided' => AgencyUpgradeRequest::query()->count() - $enCours],
        ]);
    }

    /**
     * TCK-3080 — par ligne : le demandeur NOMMÉ (et la ville de l'agence : un compte ne porte pas de ville),
     * l'agence, l'état KYC et le délai d'attente — `null` pour une demande tranchée.
     *
     * @return array<string, mixed>
     */
    private function ligne(AgencyUpgradeRequest $demande): array
    {
        $agence = $demande->agency;
        $dossier = $agence?->kycDossier;

        return [
            'submitter' => $demande->submitter ? [
                'id' => (int) $demande->submitter->id,
                'name' => $demande->submitter->full_name,
                'city' => $agence?->addresses->sortBy('id')->first()?->city,
            ] : null,
            'agency' => $agence ? ['id' => (int) $agence->id, 'name' => $agence->name] : null,
            'kyc_state' => AgencyKycState::state($dossier?->status, $dossier?->expires_at),
            'waiting_days' => $demande->status === AgencyUpgradeRequestStatus::Pending && $demande->submitted_at !== null
                ? (int) $demande->submitted_at->copy()->startOfDay()->diffInDays(now()->startOfDay())
                : null,
            // TCK-3086 — « Voir le KYC soumis » mène au dossier (`/kyc?dossier=<id>`) et la colonne KYC le date
            // (« Soumis il y a 2 j ») : lus sur le dossier déjà chargé, sans requête de plus.
            'kyc_dossier_id' => $dossier?->id,
            'kyc_submitted_at' => $this->instant($dossier?->submitted_at),
        ];
    }

    /** @param  Builder<AgencyUpgradeRequest>|QueryBuilder  $query */
    private function filtrerParEtatKyc(mixed $query, string $etat): void
    {
        $dossier = fn () => KycDossier::query()
            ->where('kyc_dossiers.subject_type', Agency::class)
            ->whereColumn('kyc_dossiers.subject_id', 'agency_upgrade_requests.agency_id');
        $limite = now()->addDays(AgencyKycState::EXPIRING_DAYS);

        match ($etat) {
            'missing' => $query->whereNotExists($dossier()->toBase()),
            'pending', 'submitted', 'rejected' => $query->whereExists($dossier()->where('kyc_dossiers.status', $etat)->toBase()),
            'verified' => $query->whereExists($dossier()->where('kyc_dossiers.status', KycDossierStatus::Verified->value)
                ->where(fn ($q) => $q->whereNull('kyc_dossiers.expires_at')->orWhere('kyc_dossiers.expires_at', '>', $limite))->toBase()),
            'expiring' => $query->whereExists($dossier()->where('kyc_dossiers.status', KycDossierStatus::Verified->value)
                ->whereNotNull('kyc_dossiers.expires_at')->where('kyc_dossiers.expires_at', '<=', $limite)->toBase()),
        };
    }

    /**
     * GET /api/admin/agency-upgrade-requests/pending-count
     *
     * Lightweight endpoint feeding the sidebar badge — kept out of the
     * paginated listing so the layout can poll it without dragging the
     * full result set across the wire.
     */
    public function pendingCount(): JsonResponse
    {
        return $this->json([
            'count' => AgencyUpgradeRequest::query()->pending()->count(),
        ]);
    }

    public function show(Request $request, AgencyUpgradeRequest $upgradeRequest, PersonalDataAccessLogger $accessLog, UpgradeOffer $offer): JsonResponse
    {
        // TCK-3086 — le vérificateur du KYC (« KYC vérifié le 21 nov. par Cheikh Ba »), nommé seulement.
        $upgradeRequest->load(['agency.kycDossier.reviewer:id,first_name,last_name', 'submitter', 'reviewer', 'documents']);

        // TCK-601 (ADR-0044 §4) — le détail rend le NINEA et le RIB professionnel EN CLAIR.
        $accessLog->record($request->user(), $upgradeRequest, PersonalDataAccessLogger::SURFACE_AGENCY_UPGRADE_REQUEST);

        $agency = $upgradeRequest->agency;
        $propertiesCount = $agency
            ? $agency->properties()->count()
            : 0;
        $otherRequestsCount = AgencyUpgradeRequest::query()
            ->where('agency_id', $upgradeRequest->agency_id)
            ->where('id', '!=', $upgradeRequest->id)
            ->count();

        return $this->json([
            'data' => array_merge(
                AgencyUpgradeRequestResource::make($upgradeRequest)->withClearIdentifiers()->resolve($request),
                [
                    'agency' => $agency ? [
                        'id' => $agency->id,
                        'name' => $agency->name,
                        'slug' => $agency->slug,
                        'kind' => $agency->kind?->value,
                        'status' => $agency->status?->value,
                        // TCK-1003 — l'approbation exige un dossier KYC vérifié : la revue le dit.
                        'kyc_status' => $agency->kycDossier?->status?->value,
                        // TCK-3086 — la condition « KYC vérifié le … par … » de la colonne de décision.
                        'kyc_reviewed_at' => $this->instant($agency->kycDossier?->reviewed_at),
                        'kyc_reviewer_name' => $agency->kycDossier?->reviewer?->full_name,
                        'created_at' => $this->instant($agency->created_at),
                    ] : null,
                    'submitter' => $upgradeRequest->submitter ? [
                        'id' => $upgradeRequest->submitter->id,
                        'first_name' => $upgradeRequest->submitter->first_name,
                        'last_name' => $upgradeRequest->submitter->last_name,
                        'email' => $upgradeRequest->submitter->email,
                        // TCK-3080 — joindre le demandeur (lecture journalisée ci-dessus, `SURFACE_AGENCY_UPGRADE_REQUEST`).
                        'phone' => $upgradeRequest->submitter->phone,
                    ] : null,
                    // TCK-3080 — l'offre que l'approbation posera, par la MÊME résolution ({@see UpgradeOffer::plan()}) ;
                    // `null` si le plan est indisponible (l'approbation refuserait `agency_upgrade.plan_unavailable`).
                    'offer' => ($plan = $offer->plan()) ? [
                        'plan' => ['code' => $plan->code, 'label' => $plan->label],
                        'monthly_amount' => (string) $plan->monthly_price_xof,
                        'currency' => 'XOF',
                        'starts' => 'on_approval',
                    ] : null,
                    'last_kyc_reminder_at' => $this->instant($this->derniereRelanceKyc($upgradeRequest)),
                    'reviewer' => $upgradeRequest->reviewer ? [
                        'id' => $upgradeRequest->reviewer->id,
                        'first_name' => $upgradeRequest->reviewer->first_name,
                        'last_name' => $upgradeRequest->reviewer->last_name,
                        'email' => $upgradeRequest->reviewer->email,
                    ] : null,
                    'documents' => $upgradeRequest->documents->map(fn ($doc) => [
                        'id' => $doc->id,
                        'name' => $doc->name,
                        'type' => $doc->type?->value,
                        // TCK-539 — URL d'API signée, jamais l'URL directe du fichier.
                        // TCK-2300 (P231.02) — la version active, sinon `file`.
                        'media_url' => ($file = $doc->currentFile())
                            ? app(PrivateMediaAccess::class)->signedUrl($file)
                            : null,
                    ])->all(),
                    'counts' => [
                        'properties' => $propertiesCount,
                        'other_requests' => $otherRequestsCount,
                    ],
                ],
            ),
        ]);
    }

    public function approve(
        ApproveAgencyUpgradeRequest $request,
        AgencyUpgradeRequest $upgradeRequest,
    ): JsonResponse {
        $reviewer = $request->user();
        abort_if($reviewer === null, 401);

        $approved = $this->service->approve(
            $upgradeRequest,
            $reviewer,
            $request->input('comment'),
        );

        return $this->json(
            ['data' => AgencyUpgradeRequestResource::make($approved)->resolve($request)],
            200,
        );
    }

    public function reject(
        RejectAgencyUpgradeRequest $request,
        AgencyUpgradeRequest $upgradeRequest,
    ): JsonResponse {
        $reviewer = $request->user();
        abort_if($reviewer === null, 401);

        $rejected = $this->service->reject(
            $upgradeRequest,
            $reviewer,
            (string) $request->input('comment'),
        );

        return $this->json(
            ['data' => AgencyUpgradeRequestResource::make($rejected)->resolve($request)],
            200,
        );
    }

    /**
     * TCK-3080 (audit 09, chantier F) — « Relancer pour le KYC » : le demandeur d'une demande EN COURS est invité à
     * compléter son dossier KYC (notification {@see AgencyUpgradeKycReminderNotification}). Refusé si la demande est
     * tranchée, si le KYC est déjà vérifié, ou sous 24 h de la précédente relance. Journalisé
     * `super_admin_upgrade_kyc_reminded` ; la dernière relance se relit de ce journal (pas de colonne).
     */
    public function remindKyc(Request $request, AgencyUpgradeRequest $upgradeRequest): JsonResponse
    {
        $relance = DB::transaction(function () use ($request, $upgradeRequest): AgencyUpgradeRequest {
            $demande = AgencyUpgradeRequest::query()->whereKey($upgradeRequest->getKey())->lockForUpdate()->firstOrFail();
            abort_code_if($demande->status !== AgencyUpgradeRequestStatus::Pending, 422, 'agency_upgrade.not_pending');
            abort_code_if(
                $demande->agency?->kycDossier?->status === KycDossierStatus::Verified,
                422,
                'agency_upgrade.kyc_already_verified',
            );
            $derniere = $this->derniereRelanceKyc($demande);
            abort_code_if($derniere !== null && $derniere->gt(now()->subHours(24)), 422, 'agency_upgrade.remind_too_soon');

            activity('AgencyUpgrade')
                ->causedBy($request->user())
                ->performedOn($demande)
                ->withProperties(['agency_id' => $demande->agency_id])
                ->event('super_admin_upgrade_kyc_reminded')
                ->log('super_admin_upgrade_kyc_reminded');

            return $demande;
        });

        $relance->submitter?->notify(new AgencyUpgradeKycReminderNotification($relance));

        return $this->json(['data' => ['last_kyc_reminder_at' => $this->instant($this->derniereRelanceKyc($relance))]]);
    }

    private function derniereRelanceKyc(AgencyUpgradeRequest $demande): ?Carbon
    {
        $instant = Activity::query()
            ->where('subject_type', $demande->getMorphClass())
            ->where('subject_id', $demande->getKey())
            ->where('event', 'super_admin_upgrade_kyc_reminded')
            ->max('created_at');

        return $instant === null ? null : Carbon::parse($instant);
    }

    /**
     * Helper used by the FE listing filter dropdown via
     * the existing `enums` endpoint pattern. Left as a static accessor in
     * case TCK-269 follow-ups need the same shape.
     *
     * @return array<int,string>
     */
    public static function statuses(): array
    {
        return array_map(
            fn (AgencyUpgradeRequestStatus $case) => $case->value,
            AgencyUpgradeRequestStatus::cases(),
        );
    }
}
