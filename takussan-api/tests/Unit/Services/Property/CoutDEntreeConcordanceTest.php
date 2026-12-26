<?php

namespace Tests\Unit\Services\Property;

use App\Models\Booking;
use App\Models\Enums\BookingKind;
use App\Models\Enums\Currency;
use App\Models\Property;
use App\Services\Booking\BookingConditions;
use App\Services\Property\CoutDEntree;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * TCK-633 — `CoutDEntree::pour` contre la fixture commune. `Tests\TestCase` et non celui de
 * PHPUnit : instancier `Property` démarre ses traits (Scout lit sa configuration).
 */
class CoutDEntreeConcordanceTest extends TestCase
{
    /** @return iterable<string, array{array<string, mixed>, ?string}> */
    public static function cas(): iterable
    {
        $fixture = json_decode((string) file_get_contents(__DIR__.'/../../../fixtures/cout-d-entree.json'), true, flags: JSON_THROW_ON_ERROR);
        foreach ($fixture['cas'] as $cas) {
            yield $cas['nom'] => [$cas['entree'], $cas['total']];
        }
    }

    public function test_la_fixture_porte_des_cas_des_deux_sortes(): void
    {
        $totaux = array_column(iterator_to_array(self::cas()), 1);
        $this->assertGreaterThanOrEqual(15, count($totaux));
        $this->assertContains(null, $totaux);
    }

    /** @param array<string, mixed> $entree */
    #[DataProvider('cas')]
    public function test_le_total(array $entree, ?string $attendu): void
    {
        $bien = (new Property)->forceFill($entree);

        $cout = CoutDEntree::pour($bien);

        if ($attendu === null) {
            $this->assertNull($cout);

            return;
        }
        $this->assertNotNull($cout);
        $this->assertSame($attendu, number_format($cout['total'], Currency::decimalPlacesOf($entree['currency']), '.', ''));
    }

    /** @return iterable<string, array{array<string, mixed>, string}> */
    public static function casDeCandidature(): iterable
    {
        $fixture = json_decode((string) file_get_contents(__DIR__.'/../../../fixtures/cout-d-entree.json'), true, flags: JSON_THROW_ON_ERROR);
        foreach ($fixture['cas'] as $cas) {
            $attendu = $cas['candidature'] ?? $cas['total'];
            if ($attendu !== null) {
                yield $cas['nom'] => [$cas['entree'], $attendu];
            }
        }
    }

    /**
     * P333.01 (ADR-0110, amendement du 2026-12-26) — « À verser à l'entrée » d'une candidature au loyer affiché
     * est le « Total à l'entrée » de l'annonce, au franc près.
     *
     * @param  array<string, mixed>  $entree
     */
    #[DataProvider('casDeCandidature')]
    public function test_la_candidature_rend_le_total_de_l_annonce(array $entree, string $attendu): void
    {
        $bien = (new Property)->forceFill($entree);
        $candidature = (new Booking)->forceFill([
            'kind' => BookingKind::Application, 'total_amount' => $entree['price'], 'currency' => $entree['currency'],
            ...BookingConditions::columnsFor(BookingKind::Application, $bien, (string) $entree['price'], []),
        ]);

        $this->assertSame(
            number_format((float) $attendu, 2, '.', ''),
            BookingConditions::entryAmount($candidature),
        );
    }

    /** Une candidature d'avant n'a pas de charges dans son instantané : son total ne bouge pas. */
    public function test_une_candidature_d_avant_garde_le_total_montre(): void
    {
        $candidature = (new Booking)->forceFill([
            'kind' => BookingKind::Application, 'total_amount' => '300000', 'currency' => 'XOF', 'term_months' => 12,
            'security_deposit_amount' => '600000', 'advance_months_at_booking' => 1,
        ]);

        $this->assertSame('900000.00', BookingConditions::entryAmount($candidature));
    }
}
