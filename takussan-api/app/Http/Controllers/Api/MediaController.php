<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\MediaUploadRequest;
use App\Http\Resources\MediaResource;
use App\Models\Enums\InventoryStatus;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Property;
use App\Models\User;
use App\Services\Agency\AgenceDeLObjet;
use App\Services\Property\PropertyRewriteModeration;
use App\Support\Security\DroitsSousSuspension;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Symfony\Component\HttpFoundation\Response;

class MediaController extends Controller
{
    public function store(MediaUploadRequest $request): JsonResponse
    {
        $data = $request->validated();

        /** @var class-string<Model&HasMedia> $type */
        $type = $data['model_type'];
        // TCK-2206 (P226.03) — une cible absente reçoit le refus d'une cible tierce (angle 62) : un
        // `findOrFail` rendait 404 avant l'autorisation, et disait à tout compte quelles lignes existent.
        $target = $type::query()->find($data['model_id']);
        abort_if($target === null, Response::HTTP_FORBIDDEN);

        if (! $target instanceof HasMedia) {
            abort_code(Response::HTTP_UNPROCESSABLE_ENTITY, 'media.unsupported_target');
        }

        // Authorize: we piggyback on the target's own `update` policy when one
        // exists (that's the spec's "only actors allowed to mutate the target
        // may upload its media"). If the target has no policy we fall back to
        // an owner-only check.
        $this->authorizeAttach($request, $target);

        $upload = $request->file('file');
        $original = $upload->getClientOriginalName();
        $extension = $upload->getClientOriginalExtension();
        $base = pathinfo($original, PATHINFO_FILENAME);
        $slug = Str::slug($base) ?: 'file';
        $fileName = $slug.($extension !== '' ? '.'.strtolower($extension) : '');

        $media = $target
            ->addMedia($upload->getRealPath())
            ->usingFileName($fileName)
            ->usingName($slug)
            ->toMediaCollection($data['collection']);

        // refresh() to pick up generated_conversions written during the upload: `thumbnail`
        // (nonQueued) only, outside the test suite's `sync` queue. `preview` and `full` are queued
        // on `media` and arrive with the worker; until then the resource renders them `null`
        // (TCK-1760). fresh() would discard our reference and could (theoretically) return null.
        $media->refresh();

        $this->signalerPhotoDeBien($target, $media);

        return $this->json([
            'data' => (new MediaResource($media))->resolve($request),
        ], Response::HTTP_CREATED);
    }

    public function destroy(Media $media): JsonResponse
    {
        // TCK-596 (ADR-0042 §1) — une pièce de preuve ne se supprime par AUCUNE route
        // générique, super-admin compris : jugé AVANT la policy, que `Gate::before` court-circuite.
        abort_code_if(self::isLockedEvidence($media), 403, 'media.evidence_locked');

        Gate::authorize('delete', $media);

        $cible = $media->model;
        $media->delete();

        $this->signalerPhotoDeBien($cible, $media);

        return $this->json(null, Response::HTTP_NO_CONTENT);
    }

    /**
     * TCK-3646 (P310.05 ; ADR-0043, amendement du 2026-11-16) — une photo de bien ajoutée ou retirée ici est la même
     * réécriture que par `properties/{p}/media` : elle repasse par la file de l'agence.
     */
    private function signalerPhotoDeBien(?Model $cible, Media $media): void
    {
        if ($cible instanceof Property && $media->collection_name === 'photos') {
            app(PropertyRewriteModeration::class)->afterOffColumnRewrite($cible);
        }
    }

    /**
     * TCK-596 — les médias qui sont des PREUVES : le contrat de bail figé que les parties signent
     * (`signed_contract`, son empreinte est dans `leases.contract_sha256`), et les photos d'un état
     * des lieux sorti du brouillon (elles entrent dans son empreinte figée). Leur route de retrait
     * propre, quand elle existe, porte ses gardes ; la route générique n'en a aucune.
     */
    private static function isLockedEvidence(Media $media): bool
    {
        if ($media->collection_name === 'signed_contract' && $media->model_type === (new Lease)->getMorphClass()) {
            return true;
        }

        if ($media->collection_name === 'room_photos' && $media->model_type === (new Inventory)->getMorphClass()) {
            // `value()` d'Eloquent applique le cast : c'est l'enum qui revient, pas la chaîne.
            $status = Inventory::query()->whereKey($media->model_id)->value('status');

            return $status !== null && $status !== InventoryStatus::Draft;
        }

        return false;
    }

    /**
     * Authorize the current user to attach media to the given target.
     *
     * Strategy:
     *   1. If the target has a policy with an `update` method registered,
     *      delegate to it.
     *   2. Otherwise, fall back to user_id ownership or self-targeting.
     *
     * ⚠ TCK-290 — la branche 2 n'interroge jamais la Gate : un modèle sans policy, qui n'est ni le
     * compte appelant ni porteur d'un `user_id`, refuse TOUT LE MONDE. Lui écrire une policy.
     */
    protected function authorizeAttach(MediaUploadRequest $request, $target): void
    {
        $user = $request->user();

        // TCK-600 (ADR-0048 §3, verif-600 O2) — le second chemin d'une pièce d'intervention : le
        // prestataire assigné n'en joint plus à une intervention d'une agence suspendue.
        throw_if($target instanceof MaintenanceRequest && $target->lockedForProvider($user),
            DroitsSousSuspension::refus($user, $target instanceof MaintenanceRequest ? app(AgenceDeLObjet::class)->pour($target) : null));

        // Try policy-based authorization first. TCK-592 (verif-592 passe 2, N3) — une policy qui
        // expose `attachMedia` y porte la règle propre à l'ajout d'une pièce (l'état terminal d'une
        // intervention) ; les autres restent sur `update`.
        $policy = Gate::getPolicyFor($target);
        $ability = $policy !== null && method_exists($policy, 'attachMedia') ? 'attachMedia' : 'update';
        if ($policy !== null && method_exists($policy, $ability)) {
            if ($user->can($ability, $target)) {
                return;
            }
            abort(Response::HTTP_FORBIDDEN);
        }

        // Fallback: owner-only.
        if ($target instanceof User && $target->id === $user->id) {
            return;
        }

        if (isset($target->user_id) && (int) $target->user_id === (int) $user->id) {
            return;
        }

        abort(Response::HTTP_FORBIDDEN);
    }
}
