<?php

namespace Tests\Support;

use Closure;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Support\Facades\Storage;
use League\Flysystem\Config;
use League\Flysystem\Filesystem as Flysystem;
use League\Flysystem\Local\LocalFilesystemAdapter;
use League\Flysystem\UnableToWriteFile;

/**
 * Un disque de médias dont l'écriture LÈVE, comme R2 en panne (`'throw' => true`,
 * `config/filesystems.php`). Il se pose par-dessus un `Storage::fake()` : ce qui était écrit avant se
 * lit toujours, et {@see self::reparer()} rend le disque sain, avec les mêmes fichiers.
 */
final class DisqueEnPanne
{
    private function __construct(private readonly string $disque, private readonly mixed $sain) {}

    /**
     * @param  (Closure(string $chemin): bool)|null  $echoue  les écritures qui lèvent ; toutes par défaut
     */
    public static function sur(string $disque, ?Closure $echoue = null): self
    {
        $sain = Storage::disk($disque);
        $adaptateur = new class($sain->path(''), $echoue) extends LocalFilesystemAdapter
        {
            public function __construct(string $racine, private readonly ?Closure $echoue)
            {
                parent::__construct($racine);
            }

            public function write(string $path, string $contents, Config $config): void
            {
                $this->leverSiEnPanne($path);
                parent::write($path, $contents, $config);
            }

            public function writeStream(string $path, $contents, Config $config): void
            {
                $this->leverSiEnPanne($path);
                parent::writeStream($path, $contents, $config);
            }

            private function leverSiEnPanne(string $path): void
            {
                if ($this->echoue === null || ($this->echoue)($path)) {
                    throw UnableToWriteFile::atLocation($path, 'panne simulée');
                }
            }
        };
        Storage::set($disque, new FilesystemAdapter(new Flysystem($adaptateur), $adaptateur, ['throw' => true]));

        return new self($disque, $sain);
    }

    /** Le disque PRIVÉ des médias. */
    public static function prive(?Closure $echoue = null): self
    {
        return self::sur((string) config('media-library.disk_name'), $echoue);
    }

    /** Le disque PUBLIC des médias. */
    public static function public(?Closure $echoue = null): self
    {
        return self::sur((string) config('media-library.public_disk_name'), $echoue);
    }

    public function reparer(): void
    {
        Storage::set($this->disque, $this->sain);
    }
}
