<?php

namespace Tests\Unit\Support\Jobs;

use App\Support\Jobs\EchecsIsoles;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\Context;
use Illuminate\Support\Facades\Event;
use RuntimeException;
use Tests\TestCase;

/** TCK-3346 (P282.04) — un geste en échec est rapporté avec son objet, et n'arrête pas les suivants. */
class EchecsIsolesTest extends TestCase
{
    public function test_un_echec_est_rapporte_avec_son_objet_et_la_suite_continue(): void
    {
        $contextes = [];
        Event::listen(MessageLogged::class, function () use (&$contextes): void {
            $contextes[] = Context::all();
        });
        $echecs = new EchecsIsoles;

        $this->assertFalse($echecs->isoler(['objet_id' => 7], fn () => throw new RuntimeException('premier')));
        $this->assertTrue($echecs->isoler(['objet_id' => 8], fn () => null));
        $this->assertFalse($echecs->isoler(['objet_id' => 9], fn () => throw new RuntimeException('second')));

        $this->assertSame(2, $echecs->nombre());
        $this->assertSame([7, 9], array_values(array_unique(array_column($contextes, 'objet_id'))));
        $this->assertSame([], Context::all(), 'l\'objet ne fuit pas dans les journaux suivants');

        $this->expectExceptionObject(new RuntimeException('premier'));
        $echecs->relancerLePremier();
    }

    public function test_sans_echec_rien_n_est_relance(): void
    {
        $echecs = new EchecsIsoles;
        $echecs->isoler([], fn () => null);

        $echecs->relancerLePremier();

        $this->assertSame(0, $echecs->nombre());
    }
}
