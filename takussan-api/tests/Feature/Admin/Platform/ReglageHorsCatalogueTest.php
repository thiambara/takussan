<?php

namespace Tests\Feature\Admin\Platform;

use App\Domain\Settings\EditablePlatformSettings;
use App\Models\Enums\SettingScope;
use App\Models\Setting;
use App\Services\Admin\PlatformSettingService;
use App\Services\Lease\RentReviewService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * P292.08 (TCK-3502) — un déploiement qui resserre une borne ou retire une option laisse en base une valeur que l'écriture
 * refuserait. La lecture la ramène dans le catalogue, le dit une fois au journal, et ne réécrit pas la base.
 */
class ReglageHorsCatalogueTest extends TestCase
{
    use RefreshDatabase;

    /** @return array<string, array{string, mixed, mixed}> clé, valeur en base, valeur rendue */
    public static function horsCatalogue(): array
    {
        return [
            'entier au-dessus du maximum' => ['credits.expiry_notice_days', 500, 90],
            'entier sous le minimum' => ['platform.session_max_minutes', 5, 15],
            'décimal au-dessus du maximum' => ['lease.late_fee_percent', 80, 50.0],
            'décimal sur un plancher exclu : le défaut' => ['lease.rent_review_max_pct', 0, RentReviewService::DEFAULT_MAX_PCT],
            'montant en dollars : toujours une chaîne' => ['ai.daily_budget_per_agency_usd', '20000', '10000'],
            'option retirée' => ['spotlight.refund_on_suspension', 'moitie', 'prorata'],
            'devise retirée' => ['currency.default', 'GBP', 'XOF'],
            'une devise retirée dans la liste' => ['currency.supported', ['XOF', 'GBP'], ['XOF', 'EUR', 'USD']],
        ];
    }

    #[DataProvider('horsCatalogue')]
    public function test_une_valeur_hors_catalogue_se_lit_dans_le_catalogue(string $cle, mixed $enBase, mixed $rendue): void
    {
        $ligne = $this->regler($cle, $enBase);
        $journal = Log::spy();

        foreach (range(1, 3) as $lecture) {
            $this->assertSame($rendue, app(PlatformSettingService::class)->getValue($cle));
        }

        $journal->shouldHaveReceived('warning')->once()
            ->withArgs(fn (string $message, array $contexte): bool => $message === 'platform_settings.hors_catalogue' && $contexte['key'] === $cle);
        $this->assertEquals($enBase, $ligne->fresh()->value, 'la base ne se réécrit pas');
    }

    /** @return array<string, array{string, mixed}> */
    public static function admises(): array
    {
        return [
            'entier au maximum' => ['credits.expiry_notice_days', 90],
            'entier au minimum' => ['credits.expiry_notice_days', 0],
            'entier sans maximum' => ['radar.mandate_agency_id', 987654],
            'décimal' => ['lease.rent_review_max_pct', 7.5],
            'montant en dollars' => ['ai.daily_budget_per_agency_usd', '2.50'],
            'option' => ['spotlight.refund_on_suspension', EditablePlatformSettings::SPOTLIGHT_REFUND[1]],
            'devises' => ['currency.supported', ['XOF', 'USD']],
            'échéances de relance' => ['invoice.reminder_offsets_days', [2, 9]],
            'booléen' => ['spotlight.sale_enabled', false],
        ];
    }

    #[DataProvider('admises')]
    public function test_une_valeur_admise_est_rendue_intacte_et_sans_bruit(string $cle, mixed $valeur): void
    {
        $this->regler($cle, $valeur);
        $journal = Log::spy();

        $this->assertSame($valeur, app(PlatformSettingService::class)->getValue($cle));
        $journal->shouldNotHaveReceived('warning');
    }

    /** L'avertissement s'écrit par le cache : son absence ne casse pas la lecture. */
    public function test_un_cache_indisponible_ne_casse_pas_la_lecture(): void
    {
        $this->regler('credits.expiry_notice_days', 500);
        Cache::shouldReceive('remember')->andThrow(new \RuntimeException('cache indisponible'));
        Cache::shouldReceive('add')->andThrow(new \RuntimeException('cache indisponible'));

        $this->assertSame(90, app(PlatformSettingService::class)->getValue('credits.expiry_notice_days'));
    }

    private function regler(string $cle, mixed $valeur): Setting
    {
        return Setting::query()->create(['key' => $cle, 'scope' => SettingScope::Global, 'scope_id' => null, 'value' => $valeur]);
    }
}
