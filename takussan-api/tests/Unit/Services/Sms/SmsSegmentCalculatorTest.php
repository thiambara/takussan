<?php

namespace Tests\Unit\Services\Sms;

use App\Services\Notifications\Sms\SmsSegmentCalculator;
use PHPUnit\Framework\TestCase;

class SmsSegmentCalculatorTest extends TestCase
{
    public function test_short_ascii_message_is_one_segment(): void
    {
        $this->assertSame(1, SmsSegmentCalculator::segmentsCount('hello'));
    }

    public function test_ascii_at_160_chars_is_one_segment(): void
    {
        $this->assertSame(1, SmsSegmentCalculator::segmentsCount(str_repeat('a', 160)));
    }

    public function test_ascii_above_160_breaks_at_153_per_segment(): void
    {
        $this->assertSame(2, SmsSegmentCalculator::segmentsCount(str_repeat('a', 161)));
        $this->assertSame(2, SmsSegmentCalculator::segmentsCount(str_repeat('a', 306)));
        $this->assertSame(3, SmsSegmentCalculator::segmentsCount(str_repeat('a', 307)));
    }

    public function test_unicode_short_is_one_segment(): void
    {
        $this->assertTrue(SmsSegmentCalculator::isUnicode('Reçu'));
        $this->assertSame(1, SmsSegmentCalculator::segmentsCount('Reçu'));
    }

    public function test_unicode_above_70_breaks_at_67_per_segment(): void
    {
        $this->assertSame(2, SmsSegmentCalculator::segmentsCount('ê'.str_repeat('a', 70)));
        // Un emoji tient deux unités UTF-16.
        $this->assertSame(1, SmsSegmentCalculator::segmentsCount('🏠'.str_repeat('a', 68)));
        $this->assertSame(2, SmsSegmentCalculator::segmentsCount('🏠'.str_repeat('a', 69)));
    }

    /** TCK-4102 — é, è, à et ù sont dans l'alphabet GSM-7 : ils ne coûtent pas un passage en UCS-2. */
    public function test_les_accents_de_l_alphabet_gsm_comptent_160_caracteres(): void
    {
        $this->assertFalse(SmsSegmentCalculator::isUnicode('Loyer réglé à Médina, où ? très bien.'));
        $this->assertSame(1, SmsSegmentCalculator::segmentsCount(str_repeat('é', 160)));
        $this->assertSame(2, SmsSegmentCalculator::segmentsCount(str_repeat('é', 161)));
        $this->assertTrue(SmsSegmentCalculator::isUnicode('`'));
    }

    /** TCK-4102 — la table d'extension coûte deux septets par caractère. */
    public function test_un_caractere_de_la_table_d_extension_compte_double(): void
    {
        $this->assertFalse(SmsSegmentCalculator::isUnicode('10 € [1]'));
        $this->assertSame(1, SmsSegmentCalculator::segmentsCount('€'.str_repeat('a', 158)));
        $this->assertSame(2, SmsSegmentCalculator::segmentsCount('€'.str_repeat('a', 159)));
    }
}
