<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Kyc\RejectKycDossierRequest;
use App\Http\Requests\Kyc\ReopenKycDossierRequest;
use App\Http\Resources\KycDossierResource;
use App\Models\Agency;
use App\Models\Enums\KycDossierStatus;
use App\Models\KycDossier;
use App\Services\Kyc\AgencyKycState;
use App\Services\Kyc\KycExpiryService;
use App\Services\Kyc\KycWorkflowService;
use App\Services\Privacy\PersonalDataAccessLogger;
use App\Support\Http\ParametreUnique;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class KycController extends Controller
{
    public function __construct(
        private readonly KycWorkflowService $kyc,
        private readonly PersonalDataAccessLogger $accessLog,
        private readonly KycExpiryService $kycReminders,
    ) {}

    public function index(Request $request): JsonResponse
    {
        // TCK-3080 (audit 09, chantier E) — `filter[expiring_within]=N` : les dossiers vérifiés dont l'échéance tombe
        // sous N jours (1 à 90). Lu à la main, borné, AVANT toute requête : une valeur hors bornes rend 422.
        $echeance = ParametreUnique::chaine($request, 'filter.expiring_within');
        if ($echeance !== null && $echeance !== '' && (! ctype_digit($echeance) || (int) $echeance < 1 || (int) $echeance > 90)) {
            throw ValidationException::withMessages(['filter.expiring_within' => __('validation.between.numeric', ['attribute' => 'filter.expiring_within', 'min' => 1, 'max' => 90])]);
        }

        // Lu ici, il ne part pas au constructeur de requêtes (qui refuserait un filtre qu'il ne déclare pas).
        $filtres = $request->query('filter');
        if (is_array($filtres) && array_key_exists('expiring_within', $filtres)) {
            unset($filtres['expiring_within']);
            $request->query->set('filter', $filtres);
        }

        $perPage = max(1, min((int) $request->query('per_page', 15), 100));
        $query = KycDossier::buildQuery(request: $request)
            ->with(['subject', 'reviewer', 'media'])
            ->defaultSort('submitted_at');
        if ($echeance !== null && $echeance !== '') {
            $query->where('status', KycDossierStatus::Verified->value)
                ->whereNotNull('expires_at')
                ->where('expires_at', '<=', now()->addDays((int) $echeance));
        }
        $dossiers = $query->paginate($perPage);

        $lignes = $dossiers->getCollection()
            ->map(fn (KycDossier $dossier): array => (new KycDossierResource($dossier))->resolve($request) + $this->ligneDeFile($dossier))
            ->values()->all();

        return $this->paginated($dossiers, $lignes, ['counts' => $this->comptesDeFile()]);
    }

    /**
     * TCK-3080 — par ligne de la file : depuis quand le dossier attend (`submitted_at` d'un dossier soumis, `null`
     * sinon) et combien des pièces exigées il porte. `shared_identifiers` (TCK-601) est déjà servi par la ressource.
     *
     * @return array{waiting_since: string|null, documents_count: int, documents_required: int}
     */
    private function ligneDeFile(KycDossier $dossier): array
    {
        $types = $dossier->getMedia('documents')->toBase()
            ->map(fn ($media) => $media->getCustomProperty('document_type'))
            ->intersect(KycWorkflowService::AGENCY_REQUIRED_DOCUMENTS)
            ->unique();

        return [
            'waiting_since' => $dossier->status === KycDossierStatus::Submitted ? $this->instant($dossier->submitted_at) : null,
            'documents_count' => $types->count(),
            'documents_required' => count(KycWorkflowService::AGENCY_REQUIRED_DOCUMENTS),
        ];
    }

    /**
     * TCK-3080 — les onglets « À instruire · Expirent sous 30 j · À compléter · Décidés », sur les dossiers d'agence,
     * indépendants des filtres de la page.
     *
     * @return array{submitted: int, expiring_30: int, pending: int, decided: int}
     */
    private function comptesDeFile(): array
    {
        $base = KycDossier::query()->where('subject_type', Agency::class);

        return [
            'submitted' => (clone $base)->where('status', KycDossierStatus::Submitted->value)->count(),
            'expiring_30' => (clone $base)->where('status', KycDossierStatus::Verified->value)->whereNotNull('expires_at')
                ->where('expires_at', '<=', now()->addDays(AgencyKycState::EXPIRING_DAYS))->count(),
            'pending' => (clone $base)->where('status', KycDossierStatus::Pending->value)->count(),
            'decided' => (clone $base)->whereIn('status', [KycDossierStatus::Verified->value, KycDossierStatus::Rejected->value])->count(),
        ];
    }

    /**
     * TCK-3080 — « Prévenir l'agence » : avertit à la main les admins actifs d'une échéance proche (même avis et
     * même cible que le rappel automatique). `super_admin` seul (refus par défaut de la console).
     */
    public function remind(Request $request, KycDossier $dossier): JsonResponse
    {
        $dernier = $this->kycReminders->remindManually($dossier, $request->user());

        return $this->json(['data' => ['last_reminded_at' => $this->instant($dernier)]]);
    }

    public function agency(Request $request, Agency $agency): JsonResponse
    {
        $dossier = $this->kyc->readDossierForAgency($agency);
        // TCK-601 (ADR-0044 §4) — un dossier KYC ouvert depuis la console est une consultation. Sans
        // dossier enregistré, il n'y a rien à consulter, donc rien à journaliser (P254.01).
        if ($dossier->exists) {
            $this->accessLog->record($request->user(), $dossier, PersonalDataAccessLogger::SURFACE_KYC_DOSSIER);
        }

        return $this->json([
            'data' => (new KycDossierResource($dossier))->resolve($request),
        ]);
    }

    public function show(Request $request, KycDossier $dossier): JsonResponse
    {
        $this->accessLog->record($request->user(), $dossier, PersonalDataAccessLogger::SURFACE_KYC_DOSSIER);

        return $this->json([
            'data' => (new KycDossierResource($dossier->load(['subject'])))->resolve($request),
        ]);
    }

    public function verify(Request $request, KycDossier $dossier): JsonResponse
    {
        $dossier = $this->kyc->verify($dossier, $request->user());

        return $this->json([
            'data' => (new KycDossierResource($dossier))->resolve($request),
        ]);
    }

    public function reject(RejectKycDossierRequest $request, KycDossier $dossier): JsonResponse
    {
        $dossier = $this->kyc->reject($dossier, $request->user(), $request->string('reason')->toString());

        return $this->json([
            'data' => (new KycDossierResource($dossier))->resolve($request),
        ]);
    }

    /** TCK-3714 (P314.04) — « Rouvrir le dossier » : la vérification donnée à tort se retire, avec son motif. */
    public function reopen(ReopenKycDossierRequest $request, KycDossier $dossier): JsonResponse
    {
        $dossier = $this->kyc->reopen($dossier, $request->user(), $request->string('reason')->toString());

        return $this->json([
            'data' => (new KycDossierResource($dossier))->resolve($request),
        ]);
    }
}
