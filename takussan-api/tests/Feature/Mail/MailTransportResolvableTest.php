<?php

namespace Tests\Feature\Mail;

use Illuminate\Mail\MailManager;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Mailer\Transport\TransportInterface;
use Tests\TestCase;

/**
 * TCK-352 — chaque mailer que `config/mail.php` déclare construit son transport : un paquet absent ne se voit sinon
 * qu'à l'envoi, dans la file. `scripts/check-mail-transport.mjs` garde la même chose sur `composer.lock`, et que les
 * gabarits livrés n'en choisissent pas d'autre. Aucun appel réseau : un transport ne parle qu'à l'envoi.
 */
class MailTransportResolvableTest extends TestCase
{
    /** @return array<string, array{string}> lus dans le fichier : `config()` y mêlerait les mailers par défaut de Laravel */
    public static function mailersDeclares(): array
    {
        preg_match_all("/^ {8}'([a-z0-9_-]+)' => \[/m", (string) file_get_contents(dirname(__DIR__, 3).'/config/mail.php'), $m);

        return array_combine($m[1], array_map(static fn (string $nom): array => [$nom], $m[1]));
    }

    #[DataProvider('mailersDeclares')]
    public function test_le_mailer_declare_construit_son_transport(string $mailer): void
    {
        config([
            'services.resend.key' => 're_test_sans_appel',
            'services.postmark.key' => 'test-sans-appel',
            'services.ses' => ['key' => 'test', 'secret' => 'test', 'region' => 'eu-west-1'],
        ]);

        $this->assertInstanceOf(TransportInterface::class, (new MailManager($this->app))->mailer($mailer)->getSymfonyTransport());
    }

    public function test_la_lecture_du_fichier_voit_le_mailer_par_defaut(): void
    {
        $this->assertArrayHasKey('resend', self::mailersDeclares());
        $this->assertArrayHasKey('log', self::mailersDeclares());
    }
}
