<?php

namespace App\Services\Media;

use App\Support\Logging\SafeExceptionContext;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Spatie\Image\Enums\Fit;
use Spatie\Image\Image;
use Spatie\MediaLibrary\MediaCollections\Exceptions\InvalidConversion;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Throwable;

/**
 * TCK-538 — une photo PRIVÉE dans un PDF, sans URL.
 *
 * Le PDF d'état des lieux passait `$media->getUrl()` à dompdf. Sur le disque privé
 * (ADR-0029 §2) cette URL n'est servie par personne : `local` n'a pas d'`url`, `r2-private`
 * ni domaine ni accès public — les photos disparaissaient du PDF, sans erreur. Les octets sont
 * donc lus PAR LE DISQUE (`Storage::disk(…)`, jamais `getPath()`) et embarqués en URI `data:`.
 *
 * Pour garder le PDF léger : une conversion `preview` ou `thumbnail` si le média en a une,
 * sinon l'original réduit à `$maxWidth` (sans agrandissement) et réencodé en JPEG — ou en PNG
 * quand l'appelant le demande, pour garder la transparence d'un logo (TCK-1233).
 */
class PdfImageEmbedder
{
    /** Conversions préférées à l'original, dans l'ordre. */
    public const CONVERSIONS = ['preview', 'thumbnail'];

    /** Largeur de réduction par défaut, que reprend la conversion `preview` d'`Inventory` (TCK-1425). */
    public const MAX_WIDTH = 600;

    /** Seuls formats embarqués : dompdf les lit, et rien d'autre (SVG compris) n'entre. */
    public const MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

    /**
     * @param  'jpg'|'png'  $format  format de réencodage de l'original réduit
     */
    public function dataUri(Media $media, int $maxWidth = self::MAX_WIDTH, string $format = 'jpg'): ?string
    {
        try {
            foreach (self::CONVERSIONS as $conversion) {
                if ($bytes = $this->conversionBytes($media, $conversion)) {
                    return $this->encode($bytes);
                }
            }

            return $this->encode($this->reducedOriginal($media, $maxWidth, $format));
        } catch (Throwable $e) {
            Log::warning('pdf.image_embed_failed', [
                'media_id' => $media->getKey(),
                'disk' => $media->disk,
                'error' => SafeExceptionContext::of($e),
            ]);

            return null;
        }
    }

    /**
     * Les octets d'une conversion produite et lisible, ou `null`. Un modèle qui ne DÉCLARE pas la
     * conversion (`MaintenanceRequest` n'en a aucune ; `Inventory` et `Agency` la déclarent sur
     * `room_photos` et `logo` seuls depuis TCK-1425) fait lever
     * `getPathRelativeToRoot()` : c'est un « pas de conversion », pas une erreur.
     */
    private function conversionBytes(Media $media, string $conversion): ?string
    {
        if (! $media->hasGeneratedConversion($conversion)) {
            return null;
        }

        try {
            $path = $media->getPathRelativeToRoot($conversion);
        } catch (InvalidConversion) {
            return null;
        }

        // TCK-3423 (P289.01) — un disque qui LÈVE (R2) rend la même chose qu'un disque qui rend `null` : la
        // vignette ne se lit pas, l'original est essayé.
        try {
            $bytes = Storage::disk($media->conversions_disk)->get($path);
        } catch (Throwable $e) {
            Log::warning('pdf.image_conversion_failed', [
                'media_id' => $media->getKey(),
                'conversion' => $conversion,
                'disk' => $media->conversions_disk,
                'error' => SafeExceptionContext::of($e),
            ]);

            return null;
        }

        return is_string($bytes) && $bytes !== '' ? $bytes : null;
    }

    /**
     * L'original, lu par flux dans un fichier temporaire — la bibliothèque d'images exige un chemin.
     * Protégée pour que la garde de TCK-1425 compte ses appels (`PdfImageConversionsTest`).
     */
    protected function reducedOriginal(Media $media, int $maxWidth, string $format): string
    {
        $in = Storage::disk($media->disk)->readStream($media->getPathRelativeToRoot());

        if (! is_resource($in)) {
            throw new \RuntimeException("média #{$media->getKey()} illisible sur le disque [{$media->disk}]");
        }

        $source = tempnam(sys_get_temp_dir(), 'pdf-img-');
        $target = $source.($format === 'png' ? '.png' : '.jpg');

        try {
            $out = fopen($source, 'wb');
            stream_copy_to_stream($in, $out);
            fclose($out);

            Image::useImageDriver(config('media-library.image_driver'))
                ->loadFile($source)
                ->fit(Fit::Max, $maxWidth, $maxWidth)
                ->quality(70)
                ->save($target);

            return (string) file_get_contents($target);
        } finally {
            if (is_resource($in)) {
                fclose($in);
            }
            @unlink($source);
            @unlink($target);
        }
    }

    private function encode(string $bytes): ?string
    {
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes);

        if (! in_array($mime, self::MIME_TYPES, true)) {
            return null;
        }

        return "data:{$mime};base64,".base64_encode($bytes);
    }
}
