<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\ReorderPropertyMediaRequest;
use App\Http\Requests\Api\StorePropertyMediaRequest;
use App\Models\Property;
use App\Services\Media\PrivateMediaAccess;
use App\Services\Media\PublicPhotoUrl;
use App\Services\Property\PropertyRewriteModeration;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Spatie\Image\Exceptions\CouldNotLoadImage;
use Spatie\Image\Exceptions\UnsupportedImageFormat;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

class PropertyMediaController extends Controller
{
    public function index(Request $request, Property $property): JsonResponse
    {
        $this->authorize('viewMedia', $property);

        $watermarkRequired = $property->requiresWatermark();
        $photos = $property->getMedia('photos')->each(fn (Media $m) => $m->setRelation('model', $property));
        $raw = $this->viewRaw($photos->first());

        $media = $photos->map(fn (Media $m) => $this->urls($m, $watermarkRequired, $raw) + [
            'order' => $m->order_column,
        ]);

        return $this->json(['data' => $media->values()]);
    }

    public function store(StorePropertyMediaRequest $request, Property $property): JsonResponse
    {

        $added = [];
        $failed = [];
        $raw = null;
        foreach (array_values($request->file('photos', [])) as $index => $photo) {
            $media = $this->addPhoto($property, $photo);

            if (is_string($media)) {
                $failed["photos.{$index}"] = [__('errors.media.'.$media)];

                continue;
            }

            // `refresh()` : l'instance rendue par `addMedia()` ne voit pas ce que les
            // conversions ont écrit sur leur copie du média (TCK-539).
            $media->refresh()->setRelation('model', $property);
            $raw ??= $this->viewRaw($media);
            $added[] = $this->urls($media, $property->requiresWatermark(), $raw);
        }

        // TCK-611 (ADR-0043, amendement du 2026-11-16) — les photos sont affichées : en ajouter ou en
        // retirer est une réécriture, qui repasse par la file de l'agence.
        if ($added !== []) {
            app(PropertyRewriteModeration::class)->afterOffColumnRewrite($property);
        }

        // TCK-676 (P10.01) — le lot n'est pas atomique : les photos lisibles restent, et le 422
        // nomme chaque photo en échec par son rang (`photos.N`), pour qu'on ne renvoie qu'elle.
        if ($failed !== []) {
            throw ValidationException::withMessages($failed);
        }

        return $this->json(['data' => $added], 201);
    }

    /**
     * TCK-676 (P10.01) — ajoute une photo, ou ne laisse RIEN d'elle si elle échoue.
     *
     * Spatie enregistre la ligne et copie l'original AVANT la miniature synchrone
     * (`FileAdder::processMediaItem`) : quand GD ne décode pas l'image, l'exception sort d'un
     * `addMedia()` qui n'a rien rendu. Le média se retrouve donc par l'`uuid` qu'on lui impose,
     * jamais par « le dernier média du bien », qu'un envoi concurrent peut être.
     *
     * Le répertoire temporaire de conversion (une copie de l'original privé) n'est supprimé par
     * Spatie qu'en cas de succès (`FileManipulator::performConversions`), sous un nom aléatoire :
     * on le loge dans un parent propre à cette photo, qu'on supprime quoi qu'il arrive.
     *
     * TCK-3272 (P272.07) — `photo_unprocessable` ne dit que le refus du décodeur. Toute autre erreur est
     * une panne d'enregistrement : dite comme telle, et rapportée, sans quoi l'équipe ignorait que le
     * disque refusait les écritures.
     *
     * @return Media|string le média, ou le code de l'échec (`errors.media.*`)
     */
    private function addPhoto(Property $property, UploadedFile $photo): Media|string
    {
        $uuid = (string) Str::uuid();
        $previousTemp = config('media-library.temporary_directory_path');
        $temp = ($previousTemp ?? storage_path('media-library/temp')).DIRECTORY_SEPARATOR.'upload-'.$uuid;
        config(['media-library.temporary_directory_path' => $temp]);

        try {
            return $property->addMedia($photo)
                ->withProperties(['uuid' => $uuid])
                ->toMediaCollection('photos');
        } catch (\Throwable $e) {
            // Le disque en panne peut refuser l'effacement aussi : la ligne est déjà partie, le lot continue.
            rescue(fn () => Media::query()->where('uuid', $uuid)->first()?->delete());

            if ($e instanceof CouldNotLoadImage || $e instanceof UnsupportedImageFormat) {
                return 'photo_unprocessable';
            }
            report($e);

            return 'photo_storage_failed';
        } finally {
            config(['media-library.temporary_directory_path' => $previousTemp]);
            File::deleteDirectory($temp);
        }
    }

    /**
     * TCK-356 — même clé `full` que `PropertyResource`, et même repli ; TCK-539 — ce repli
     * vaut pour les trois conversions (`PublicPhotoUrl`) : `preview` et `full` sont en file,
     * et `getUrl()` construisait une URL en 404 jusqu'au passage de `worker-media`.
     *
     * ⚠ **Cette route n'est PAS réservée au propriétaire** : `PropertyPolicy::viewMedia` l'ouvre
     * à tout utilisateur authentifié dès que le bien est public et publié. Elle rendait pourtant
     * `original` = `getUrl()`, le fichier source non filigrané, à n'importe quel compte — le
     * contournement même que TCK-106 ferme sur la fiche. La règle est donc celle de
     * `PropertyResource`, décidée par `viewRaw` (TCK-539, D2 et D3) :
     *
     * - `viewRaw` : l'original, par l'URL d'API signée (il vit sur le disque PRIVÉ), et les
     *   conversions même pas encore filigranées — ce détenteur voit déjà la source ;
     * - sinon : pas d'original (`original` = la plus grande conversion servable, comme sur la
     *   fiche), et seules les conversions filigranées quand le bien l'exige.
     *
     * Conséquence assumée : juste après l'upload, un agent SANS `viewRaw` voit une case vide
     * jusqu'au passage de `worker-media` (la miniature est produite, pas encore filigranée).
     *
     * @return array{id: int, thumbnail: ?string, preview: ?string, full: ?string, original: ?string}
     */
    private function urls(Media $media, bool $watermarkRequired, bool $raw): array
    {
        $required = $watermarkRequired && ! $raw;

        return [
            'id' => $media->id,
            'thumbnail' => PublicPhotoUrl::upTo($media, 'thumbnail', $required),
            'preview' => PublicPhotoUrl::upTo($media, 'preview', $required),
            'full' => PublicPhotoUrl::upTo($media, 'full', $required),
            'original' => $raw
                ? app(PrivateMediaAccess::class)->signedUrl($media)
                : PublicPhotoUrl::upTo($media, 'full', $required),
        ];
    }

    /**
     * `viewRaw` ne dépend que de l'utilisateur et du PROPRIÉTAIRE du média (`MediaPolicy`), jamais
     * du média lui-même : tous les médias de cette route sont ceux d'un même bien, la décision se
     * prend UNE fois par requête. Évaluée par média, elle coûtait ~6 requêtes de profils chacune.
     */
    private function viewRaw(?Media $media): bool
    {
        return $media !== null && Gate::allows('viewRaw', $media);
    }

    public function destroy(Request $request, Property $property, int $mediaId): JsonResponse
    {
        $this->authorize('update', $property);
        $photo = $property->getMedia('photos')->firstWhere('id', $mediaId);
        if ($photo !== null) {
            $photo->delete();
            // TCK-611 (ADR-0043, amendement du 2026-11-16) — les photos sont affichées : en ajouter ou en
            // retirer est une réécriture, qui repasse par la file de l'agence.
            app(PropertyRewriteModeration::class)->afterOffColumnRewrite($property);
        }

        return $this->json(['message' => 'deleted'], 204);
    }

    /**
     * TCK-3822 (P330.09) — le geste (`media_id`, `position`) s'applique à l'ordre enregistré, jamais à celui que
     * l'écran a lu : la photo qu'un autre vient de mettre en tête y reste. L'ordre entier (`order`) reste admis, et
     * les photos qu'il ne nomme pas passent à la suite. Les rangs sont refaits de 1 à n dans les deux cas.
     */
    public function reorder(ReorderPropertyMediaRequest $request, Property $property): JsonResponse
    {
        $data = $request->validated();

        DB::transaction(function () use ($data, $property): void {
            Property::query()->whereKey($property->getKey())->lockForUpdate()->first();
            $photos = $property->media()->where('collection_name', 'photos')->orderBy('order_column')->orderBy('id')->get()->keyBy('id');

            $ordre = $photos->keys();
            if (isset($data['order'])) {
                $nommees = collect($data['order'])->map(intval(...))->unique()->intersect($ordre);
                $ordre = $nommees->concat($ordre->diff($nommees));
            } elseif ($ordre->contains((int) $data['media_id'])) {
                $ordre = $ordre->reject(fn (int $id): bool => $id === (int) $data['media_id'])->values();
                $ordre->splice((int) $data['position'] - 1, 0, [(int) $data['media_id']]);
            }

            // TCK-892 (P10.09) — sans toucher `updated_at` : `version_urls` en fait le `?v=` de chaque
            // URL, et déplacer une photo en changeait l'URL sans changer le fichier (défaut de cache).
            Media::withoutTimestamps(function () use ($ordre, $photos): void {
                foreach ($ordre->values() as $rang => $id) {
                    $photos[$id]->update(['order_column' => $rang + 1]);
                }
            });
        });

        return $this->json(['message' => 'reordered']);
    }
}
