<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\AnnouncementAudienceRequest;
use App\Http\Requests\Api\Admin\StoreAnnouncementRequest;
use App\Http\Requests\Api\Admin\UpdateAnnouncementRequest;
use App\Http\Resources\AnnouncementResource;
use App\Models\Announcement;
use App\Services\Announcements\AnnouncementResolver;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

class AnnouncementController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $paginator = Announcement::buildQuery(request: $request)
            ->defaultSort('-starts_at')
            ->paginate($this->tailleDePage($request, 20));

        return $this->paginated($paginator, AnnouncementResource::collection($paginator->items())->resolve());
    }

    public function store(StoreAnnouncementRequest $request): JsonResponse
    {
        // TCK-3054 — une annonce créée sans `is_active` est un BROUILLON (avant, la colonne, défaut
        // `true`, la mettait en diffusion, tout de suite et devant tout le monde). Relue pour que
        // `state` lise les défauts de la base.
        $announcement = Announcement::query()->create([
            'is_active' => false,
            ...$request->validatedAvecInstants(),
            'created_by' => $request->user()->id,
        ])->refresh();

        activity('Admin')
            ->causedBy($request->user())
            ->performedOn($announcement)
            ->event('super_admin_announcement_created')
            ->log('Annonce plateforme créée');

        return $this->json(['data' => AnnouncementResource::make($announcement)->resolve()], 201);
    }

    public function update(UpdateAnnouncementRequest $request, Announcement $announcement): JsonResponse
    {
        $attributs = $request->validatedAvecInstants();
        // TCK-3054 — remettre en diffusion par la modification (« Éditer », « En diffusion ») lève
        // l'arrêt : sans quoi l'annonce s'afficherait `stopped` en étant diffusée.
        if (($attributs['is_active'] ?? null) === true) {
            $attributs += ['stopped_at' => null, 'stopped_by_id' => null];
        }
        $announcement->update($attributs);

        activity('Admin')
            ->causedBy($request->user())
            ->performedOn($announcement)
            ->event('super_admin_announcement_updated')
            ->log('Annonce plateforme modifiée');

        return $this->json(['data' => AnnouncementResource::make($announcement->refresh())->resolve()]);
    }

    public function deactivate(Request $request, Announcement $announcement): JsonResponse
    {
        // TCK-3054 — l'arrêt se distingue du brouillon : il se date et se signe. Un arrêt répété
        // garde la première date. Un brouillon jamais publié n'a rien à arrêter : il RESTE un
        // brouillon (sans quoi « Relancer » le publierait).
        if (! $announcement->is_active && $announcement->stopped_at === null) {
            return $this->json(['data' => AnnouncementResource::make($announcement->refresh())->resolve()]);
        }

        $announcement->update([
            'is_active' => false,
            'stopped_at' => $announcement->stopped_at ?? now(),
            'stopped_by_id' => $announcement->stopped_by_id ?? $request->user()->id,
        ]);

        activity('Admin')
            ->causedBy($request->user())
            ->performedOn($announcement)
            ->event('super_admin_announcement_stopped')
            ->log('Annonce plateforme arrêtée');

        return $this->json(['data' => AnnouncementResource::make($announcement->refresh())->resolve()]);
    }

    /**
     * TCK-3054 — relancer une annonce ARRÊTÉE : l'arrêt s'efface et elle reprend sa fenêtre
     * (`live`, ou `scheduled` si son début est à venir, `ended` si sa fin est passée). Un brouillon
     * ne se relance pas : il se publie (`PATCH is_active`).
     */
    public function resume(Request $request, Announcement $announcement): JsonResponse
    {
        abort_code_if($announcement->stopped_at === null, 409, 'announcement.not_stopped');

        $announcement->update(['is_active' => true, 'stopped_at' => null, 'stopped_by_id' => null]);

        activity('Admin')
            ->causedBy($request->user())
            ->performedOn($announcement)
            ->event('super_admin_announcement_resumed')
            ->log('Annonce plateforme relancée');

        return $this->json(['data' => AnnouncementResource::make($announcement->refresh())->resolve()]);
    }

    /**
     * TCK-3054 — combien de comptes le segment atteint, par LE prédicat de la diffusion
     * ({@see AnnouncementResolver::audienceCount()}). Un nombre, jamais un compte ; 60 s de cache
     * par empreinte du segment et de l'annonce.
     */
    public function audience(AnnouncementAudienceRequest $request, AnnouncementResolver $resolver): JsonResponse
    {
        $segment = (array) ($request->validated('segment') ?? []);
        $announcementId = $request->validated('announcement_id');
        $announcementId = $announcementId === null ? null : (int) $announcementId;

        $cle = 'announcement-audience:'.hash('xxh3', json_encode([self::trier($segment), $announcementId]));
        $resultat = Cache::remember($cle, 60, fn (): array => [
            ...$resolver->audienceCount($segment, $announcementId),
            'computed_at' => $this->instant(now()),
        ]);

        return $this->json(['data' => $resultat]);
    }

    /** L'empreinte ne dépend ni de l'ordre des clés ni de celui des listes. */
    private static function trier(mixed $valeur): mixed
    {
        if (! is_array($valeur)) {
            return $valeur;
        }
        $valeur = array_map(self::trier(...), $valeur);
        array_is_list($valeur) ? sort($valeur) : ksort($valeur);

        return $valeur;
    }
}
