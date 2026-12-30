<?php

namespace Tests\Feature\Media;

use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Storage;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Tests\TestCase;

/** TCK-3274 (P272.09) — `media:list-missing-files` : les lignes `media` dont le fichier original manque, sans rien écrire. */
class MediaMissingFilesTest extends TestCase
{
    use RefreshDatabase;

    private function media(string $nom): Media
    {
        return Property::factory()->create()->addMedia(UploadedFile::fake()->create($nom, 5, 'application/pdf'))->toMediaCollection('documents');
    }

    /** @return array{0: int, 1: string} */
    private function lancer(): array
    {
        return [Artisan::call('media:list-missing-files'), Artisan::output()];
    }

    public function test_only_the_row_without_its_file_is_named_and_nothing_is_written(): void
    {
        $saine = $this->media('saine.pdf');
        $perdue = $this->media('CNI_Aminata.pdf');
        Storage::disk($perdue->disk)->delete($perdue->getPathRelativeToRoot());
        $avant = Media::query()->orderBy('id')->get()->toArray();

        [$code, $sortie] = $this->lancer();

        $this->assertSame(0, $code);
        $this->assertStringContainsString("#{$perdue->id} ".Property::class."#{$perdue->model_id} documents [{$perdue->disk}]", $sortie);
        $this->assertStringNotContainsString("#{$saine->id} ", $sortie);
        // Un nom de fichier est une donnée de la personne : il ne sort pas.
        $this->assertStringNotContainsString('Aminata', $sortie);
        $this->assertStringContainsString('2 checked, 1 missing, 0 unreadable', $sortie);
        $this->assertSame($avant, Media::query()->orderBy('id')->get()->toArray());
    }

    /** Un disque qu'on ne peut pas lire ne prouve aucune absence : compté à part, et la commande échoue. */
    public function test_a_disk_that_cannot_be_read_is_never_an_absence(): void
    {
        $media = $this->media('a.pdf');
        Media::query()->whereKey($media->id)->update(['disk' => 'disque-absent']);

        [$code, $sortie] = $this->lancer();

        $this->assertSame(1, $code);
        $this->assertStringContainsString('1 checked, 0 missing, 1 unreadable', $sortie);
        $this->assertStringNotContainsString("#{$media->id} ", $sortie);
    }

    public function test_an_avatar_is_checked_on_the_public_disk(): void
    {
        $media = User::factory()->create()->addMedia(UploadedFile::fake()->image('a.jpg'))->toMediaCollection('avatar');
        Storage::disk($media->disk)->delete($media->getPathRelativeToRoot());

        $this->assertStringContainsString("avatar [{$media->disk}]", $this->lancer()[1]);
    }
}
