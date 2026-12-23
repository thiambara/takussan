<?php

namespace Tests\Feature\Pont;

use App\Models\MessageRelay;
use App\Models\WhatsappContact;
use App\Services\Notifications\Whatsapp\ServiceWindow;
use App\Services\Pont\Canaux\WhatsappCloud;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;
use Tests\Support\SceneDuPont;

/**
 * TCK-2980 (ADR-0132 § 1, § 4) — la fenêtre de 24 h par numéro ET numéro d'entreprise (le relais entrant le plus
 * récent), et l'effacement des numéros des relais après 90 jours.
 */
class FenetreEtRetentionDuPontTest extends ApiTestCase
{
    use RefreshDatabase, SceneDuPont;

    protected function setUp(): void
    {
        parent::setUp();
        $this->monterLePont();
    }

    public function test_la_fenetre_se_lit_par_numero_d_entreprise(): void
    {
        $fenetre = app(ServiceWindow::class);
        $this->assertFalse($fenetre->isOpenFor(self::TEL_INCONNU, self::NUMERO_A));

        $this->recevoir([$this->texte('wamid.F1', self::TEL_INCONNU, 'Bonjour')])->assertOk();

        $this->assertTrue($fenetre->isOpenFor(self::TEL_INCONNU, self::NUMERO_A));
        $this->assertFalse($fenetre->isOpenFor(self::TEL_INCONNU, 'PNID-AUTRE'));
        // Sans numéro d'entreprise : `last_inbound_at`, que le pont pose aussi.
        $this->assertTrue($fenetre->isOpenFor(self::TEL_INCONNU, null));

        $this->travel(25)->hours();
        $this->assertFalse($fenetre->isOpenFor(self::TEL_INCONNU, self::NUMERO_A));
    }

    public function test_les_numeros_des_relais_s_effacent_apres_90_jours(): void
    {
        $ancien = $this->relaisSortant($this->fil, $this->bailleur, 'wamid.V1');
        $ancien->forceFill(['sent_at' => now()->subDays(91)])->save();
        $recent = $this->relaisSortant($this->fil, $this->bailleur, 'wamid.V2');

        $this->artisan('pont:effacer-numeros')->assertSuccessful();

        $this->assertNull($ancien->fresh()->phone);
        $this->assertSame(self::TEL_BAILLEUR, $recent->fresh()->phone);
        $this->assertSame(2, MessageRelay::query()->count());
    }

    /** Un message daté par le fournisseur à `$quand`. */
    private function recevoirDate(string $wamid, \DateTimeInterface $quand): void
    {
        $this->recevoir([$this->texte($wamid, self::TEL_INCONNU, 'Bonjour', extra: ['timestamp' => (string) $quand->getTimestamp()])])->assertOk();
    }

    private function finDeLaFenetre(): ?string
    {
        return app(WhatsappCloud::class)->etatDuNumero(self::TEL_INCONNU, $this->agence->id)->fenetreJusquA?->toIso8601String();
    }

    /** TCK-3113 — un webhook livré en retard (ou rejoué du journal) n'ouvre pas une fenêtre que Meta tient fermée. */
    public function test_la_fenetre_part_de_l_horodatage_du_fournisseur(): void
    {
        $this->freezeSecond();
        $fenetre = app(ServiceWindow::class);

        $this->recevoirDate('wamid.H1', now()->subDays(2));
        $this->assertFalse($fenetre->isOpenFor(self::TEL_INCONNU, self::NUMERO_A));
        $this->assertFalse($fenetre->isOpenFor(self::TEL_INCONNU, null));
        $this->assertNull($this->finDeLaFenetre());

        $this->recevoirDate('wamid.H2', now()->subHours(2));
        $this->assertTrue($fenetre->isOpenFor(self::TEL_INCONNU, self::NUMERO_A));
        $this->assertTrue($fenetre->isOpenFor(self::TEL_INCONNU, null));
        $this->assertSame(now()->addHours(22)->toIso8601String(), $this->finDeLaFenetre());
    }

    public function test_la_fenetre_ne_recule_pas_et_ne_part_pas_du_futur(): void
    {
        $this->freezeSecond();
        // Une horloge en avance : bornée à maintenant.
        $this->recevoirDate('wamid.H3', now()->addDays(3));
        $fin = now()->addHours(24)->toIso8601String();
        $this->assertSame($fin, $this->finDeLaFenetre());
        $this->assertSame(now()->toIso8601String(), WhatsappContact::query()->sole()->last_inbound_at->toIso8601String());

        // Un message plus ancien, livré après.
        $this->recevoirDate('wamid.H4', now()->subDays(5));
        $this->assertSame($fin, $this->finDeLaFenetre());
        $this->assertSame(now()->toIso8601String(), WhatsappContact::query()->sole()->last_inbound_at->toIso8601String());
    }

    public function test_un_message_sans_horodatage_compte_a_sa_reception(): void
    {
        $this->freezeSecond();
        $message = $this->texte('wamid.H5', self::TEL_INCONNU, 'Bonjour');
        unset($message['timestamp']);

        $this->recevoir([$message])->assertOk();

        $this->assertSame(now()->addHours(24)->toIso8601String(), $this->finDeLaFenetre());
    }
}
