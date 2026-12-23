<?php

namespace App\Jobs\Property;

use App\Services\Seo\IndexNow;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Http;

/**
 * TCK-598 (ADR-0052 §2) — demande au front d'expirer les données en cache d'une ou plusieurs
 * fiches publiques (`revalidateTag('property:{slug}')`).
 *
 * Appel SIGNÉ : HMAC-SHA256 de `<horodatage>.<corps>` avec le secret partagé, en-tête
 * `X-Takussan-Signature: t=<horodatage>,v1=<hex>`. Le front refuse une signature fausse, absente ou
 * vieille de plus de 300 s.
 *
 * **Sans configuration, il ne fait rien** — ni appel, ni erreur : la revalidation temporelle du
 * front (300 s) reste la seule. C'est le cas du développement, de la CI (`.env.example` déclare les
 * clés vides), et de tout environnement qui ne pose pas les deux clés.
 *
 * TCK-3021 — puis il notifie IndexNow ({@see IndexNow}), qui ne part que de la production : sans
 * configuration, la revalidation ne fait rien, et la notification non plus — pour ses propres raisons.
 * Le slug porte le titre du bien : seul celui d'un bien en ligne, ou qui vient de cesser de l'être,
 * part à ce tiers ({@see $slugsPublics}).
 *
 * Mis en file APRÈS la validation de la transaction (`afterCommit`) : invalider avant que la
 * modification soit visible ferait relire au front l'ancienne version, et la remettre en cache.
 */
class RevalidatePublicPropertyPage implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    /**
     * TCK-3296 (P256.04) — parmi `$slugs`, ceux dont l'adresse est publique, ou l'était juste avant
     * l'écriture : les seuls qu'IndexNow reçoit. Vide par défaut : un appelant qui ne le dit pas, ou
     * un job mis en file avant ce champ, ne notifie rien.
     *
     * @var list<string>
     */
    public array $slugsPublics = [];

    /**
     * @param  list<string>  $slugs  les fiches à revalider auprès du front
     * @param  list<string>  $slugsPublics  {@see $slugsPublics}
     */
    public function __construct(public readonly array $slugs, array $slugsPublics = [])
    {
        $this->slugsPublics = $slugsPublics;
        $this->afterCommit();
    }

    /** @return list<int> */
    public function backoff(): array
    {
        return [10, 60];
    }

    /**
     * TCK-3021 (ADR-0141 § 4) — la revalidation, PUIS la notification IndexNow : un moteur appelé
     * avant que le front ait expiré son cache relirait l'ancienne page. Un refus du front lève et
     * rejoue le job (la notification n'est pas partie) ; un refus d'IndexNow ne lève jamais
     * (`IndexNow` le journalise) et ne rejoue donc pas la revalidation. Les gardes « production
     * seulement » sont dans le service.
     */
    public function handle(): void
    {
        if ($this->slugs === []) {
            return;
        }

        $this->revalider();
        app(IndexNow::class)->notifierFiches($this->slugsPublics);
    }

    private function revalider(): void
    {
        $url = (string) config('services.public_cache.revalidate_url');
        $secret = (string) config('services.public_cache.revalidate_secret');

        if ($url === '' || $secret === '') {
            return;
        }

        $corps = (string) json_encode(['slugs' => array_values(array_unique($this->slugs))]);
        $horodatage = time();

        Http::timeout(10)
            ->withHeaders(['X-Takussan-Signature' => self::signature($corps, $horodatage, $secret)])
            ->withBody($corps, 'application/json')
            ->post($url)
            ->throw();
    }

    public static function signature(string $corps, int $horodatage, string $secret): string
    {
        return 't='.$horodatage.',v1='.hash_hmac('sha256', $horodatage.'.'.$corps, $secret);
    }
}
