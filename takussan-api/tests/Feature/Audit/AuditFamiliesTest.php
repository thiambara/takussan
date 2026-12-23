<?php

namespace Tests\Feature\Audit;

use App\Domain\Alerts\AlertableEvents;
use App\Models\Activity;
use App\Services\Audit\AuditFamilies;
use App\Services\Privacy\PersonalDataAccessLogger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use Tests\TestCase;

/**
 * TCK-3077 — la famille d'une ligne du journal ({@see AuditFamilies}).
 *
 *  · Recensement : tout événement que le code écrit (`->event('…')`, les deux branches d'un ternaire, la constante
 *    `self::EVENT` qu'il passe, `AlertableEvents`) est RANGÉ — un événement neuf non rangé rougit ici, au lieu de
 *    tomber sans bruit dans « Plateforme ».
 *  · Une seule table : la ligne rendue sous `filter[family]=X` porte `family: X`, et chaque ligne tombe dans une
 *    famille et une seule.
 */
class AuditFamiliesTest extends TestCase
{
    use RefreshDatabase;

    /** @return list<string> */
    private static function evenementsEcritsParLeCode(): array
    {
        $evenements = array_fill_keys(AlertableEvents::keys(), true);
        $fichiers = new RecursiveIteratorIterator(new RecursiveDirectoryIterator(base_path('app')));
        foreach ($fichiers as $fichier) {
            if (! str_ends_with($fichier->getFilename(), '.php')) {
                continue;
            }
            $source = (string) file_get_contents($fichier->getPathname());
            preg_match_all('/->event\(([^;]*?)\)\s*(?:->|;|\))/s', $source, $appels);
            foreach ($appels[1] as $argument) {
                preg_match_all("/'([a-z][a-z0-9_.]*)'/", $argument, $litteraux);
                foreach ($litteraux[1] as $evenement) {
                    // `'super_admin_alert_rule_'.$action` : un préfixe, pas un événement.
                    if (! str_ends_with($evenement, '_')) {
                        $evenements[$evenement] = true;
                    }
                }
            }
            if (str_contains($source, '->event(')) {
                preg_match_all("/const\\s+(?:string\\s+)?[A-Z_]*EVENT[A-Z_]*\\s*=\\s*'([a-z][a-z0-9_.]*)'/", $source, $constantes);
                foreach ($constantes[1] as $evenement) {
                    $evenements[$evenement] = true;
                }
            }
        }

        return array_keys($evenements);
    }

    public function test_tout_evenement_ecrit_par_le_code_est_range(): void
    {
        $ecrits = self::evenementsEcritsParLeCode();
        $ranges = array_merge(AuditFamilies::MODEL_EVENTS, ...array_values(AuditFamilies::EVENTS));

        // Garde de la garde : le recensement voit les écrivains indirects que la famille exige.
        foreach (['super_admin_account_unlocked', 'super_admin_setting_updated', 'personal_data_viewed', 'agent_suspended', 'radar_published'] as $temoin) {
            $this->assertContains($temoin, $ecrits, "Le recensement ne voit plus « {$temoin} ».");
        }
        $nonRanges = array_values(array_diff($ecrits, $ranges));
        $this->assertSame([], $nonRanges, 'Événements écrits par le code et rangés dans aucune famille d’AuditFamilies : '.implode(', ', $nonRanges));
    }

    public function test_un_evenement_n_est_range_que_dans_une_famille(): void
    {
        $tous = array_merge(AuditFamilies::MODEL_EVENTS, ...array_values(AuditFamilies::EVENTS));
        $this->assertSame([], array_values(array_unique(array_diff_assoc($tous, array_unique($tous)))));
        $this->assertSame([], array_values(array_diff(array_keys(AuditFamilies::EVENTS), AuditFamilies::FAMILIES)));
    }

    public function test_le_filtre_et_la_ligne_disent_la_meme_famille(): void
    {
        $lignes = [
            ['UserSupport', 'super_admin_account_unlocked', null],
            ['Admin', 'super_admin_setting_updated', null],
            ['Admin', 'super_admin_payout_period_closed', null],
            [PersonalDataAccessLogger::LOG_NAME, 'personal_data_viewed', null],
            ['Lease', 'lease_payment_link_issued', 1], // en consultant un compte
            ['Property', 'property.rejected', null],
            ['Radar', 'radar_published', null],
            ['Ops', 'ops_queue_stalled', null],
            ['Invoice', 'updated', null],             // événement de modèle : son journal
            ['Agency', 'created', null],
            ['Property', 'updated', null],
            ['Admin', 'evenement_de_demain', null],    // inconnu : plateforme
            ['Agency', 'property.rejected', null],    // l'événement nommé l'emporte sur le journal
            [null, null, null],
        ];
        $moi = $this->actingAsRole('super_admin');
        Activity::query()->delete(); // le journal que la fabrique du compte vient d'écrire
        foreach ($lignes as [$journal, $evenement, $operateur]) {
            Activity::query()->create(['log_name' => $journal, 'event' => $evenement, 'description' => 'x', 'impersonator_id' => $operateur ? $moi->id : null]);
        }

        $vus = [];
        foreach (AuditFamilies::FAMILIES as $famille) {
            $data = $this->getJson("/api/admin/audit?per_page=200&filter[family]={$famille}")->assertOk()->json('data');
            foreach ($data as $ligne) {
                $this->assertSame($famille, $ligne['family'], "La ligne {$ligne['id']} ({$ligne['event']}) sort sous « {$famille} » et se dit « {$ligne['family']} ».");
                $vus[] = $ligne['id'];
            }
        }
        sort($vus);
        $this->assertSame(Activity::query()->orderBy('id')->pluck('id')->all(), $vus, 'Chaque ligne tombe dans une famille, et une seule.');
        $this->assertSame(
            ['accounts', 'settings', 'money', 'account_consultation', 'account_consultation', 'moderation', 'radar', 'platform', 'money', 'accounts', 'platform', 'platform', 'moderation', 'platform'],
            array_map(fn (array $l) => AuditFamilies::of($l[0], $l[1], $l[2]), $lignes),
        );
    }
}
