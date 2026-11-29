<?php

namespace App\Services\Seo;

use App\Support\Logging\SafeExceptionContext;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * TCK-3021 (ADR-0141 § 4) — signale aux moteurs, par IndexNow, qu'une page publique a changé.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * IL NE PART QUE DE LA PRODUCTION, ET LES DEUX GARDES SONT ICI, PAS CHEZ L'APPELANT
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Deux conditions, toutes deux nécessaires, jugées à chaque appel :
 *
 * · `services.indexnow.enabled` est vrai — faux par défaut, faux dans `.env.example` (la CI s'en
 *   sert comme environnement de test), faux en préproduction ;
 * · l'origine du site (`app.frontend_url`, `FRONTEND_URL`) est **exactement**
 *   {@see self::ORIGINE_DE_PRODUCTION}, à la barre finale près. Jamais une comparaison par
 *   sous-chaîne ni par suffixe : `https://preview.takussan.com` finit aussi par `takussan.com`.
 *
 * La préproduction est en `noindex` : y notifier annoncerait aux moteurs des URL de l'hôte de
 * production qui ne sont pas encore servies, ou celles de la préproduction qu'ils ne doivent pas
 * indexer. Les gardes vivent dans le service et non dans le job de revalidation parce que d'autres
 * appelants viendront (texte d'un lieu, instantané de l'indice — ADR-0141 § 4) : une garde écrite
 * chez chacun serait oubliée par le suivant.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * UNE NOTIFICATION EST UN SIGNAL, PAS UNE ÉCRITURE : SON ÉCHEC SE JOURNALISE, IL NE LÈVE PAS
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Le job qui l'appelle a trois essais pour SA revalidation. Lever ici le rejouerait — revalidation
 * comprise — sur un 429 d'IndexNow, c'est-à-dire précisément quand il demande de ralentir. Un refus
 * est donc écrit au journal (`warning`, avec le statut), et le prochain changement renotifie.
 *
 * Le fichier de clé est servi par le front à la racine, sous un nom FIXE
 * ({@see self::CHEMIN_DU_FICHIER_DE_CLE}), et désigné par `keyLocation` : un fichier à la racine
 * couvre toutes les URL de l'hôte. `/{clé}.txt` aurait demandé une route dynamique à la racine du
 * front, que `app/[locale]` interdit (deux segments dynamiques de noms différents au même niveau).
 */
class IndexNow
{
    public const ORIGINE_DE_PRODUCTION = 'https://www.takussan.com';

    public const POINT_D_ENTREE = 'https://api.indexnow.org/indexnow';

    /** La limite du protocole : 10 000 URL par requête. */
    public const TAILLE_DE_LOT = 10_000;

    /** Les langues de la surface publique (ADR-0026) — une fiche existe sous les trois. */
    public const LANGUES = ['fr', 'en', 'wo'];

    /** Servi par `takussan-web/src/app/indexnow-key.txt/route.ts`. */
    public const CHEMIN_DU_FICHIER_DE_CLE = '/indexnow-key.txt';

    /** Le format d'une clé selon le protocole : 8 à 128 caractères `[a-zA-Z0-9-]`. */
    private const MOTIF_DE_CLE = '/^[a-zA-Z0-9-]{8,128}$/';

    /** Notifie-t-on depuis CET environnement ? Les deux gardes, et une clé bien formée. */
    public function actif(): bool
    {
        return (bool) config('services.indexnow.enabled', false)
            && $this->origine() === self::ORIGINE_DE_PRODUCTION
            && preg_match(self::MOTIF_DE_CLE, $this->cle()) === 1;
    }

    /**
     * Les fiches de ces slugs ont changé : `/fr`, `/en` et `/wo` de chacune.
     *
     * @param  list<string>  $slugs
     * @return int le nombre de requêtes envoyées (0 hors production)
     */
    public function notifierFiches(array $slugs): int
    {
        $chemins = array_map(
            // Même encodage que `cheminDeFiche()` côté front : l'URL notifiée est celle du sitemap.
            fn (string $slug) => '/properties/'.rawurlencode($slug),
            array_values(array_unique(array_filter($slugs, fn ($s) => is_string($s) && $s !== ''))),
        );

        return $this->notifierChemins($chemins);
    }

    /**
     * Des pages publiques ont changé, désignées par leur chemin SANS langue (`/properties/x`).
     *
     * @param  list<string>  $chemins
     * @param  list<string>  $langues
     * @return int le nombre de requêtes envoyées (0 hors production)
     */
    public function notifierChemins(array $chemins, array $langues = self::LANGUES): int
    {
        if ($chemins === [] || ! $this->actif()) {
            return 0;
        }

        $origine = $this->origine();
        $urls = [];
        foreach ($chemins as $chemin) {
            foreach ($langues as $langue) {
                $urls[] = $origine.'/'.$langue.$chemin;
            }
        }

        $envoyees = 0;
        foreach (array_chunk(array_values(array_unique($urls)), self::TAILLE_DE_LOT) as $lot) {
            $this->envoyer($lot);
            $envoyees++;
        }

        return $envoyees;
    }

    /** @param  list<string>  $urls */
    private function envoyer(array $urls): void
    {
        try {
            $reponse = Http::timeout(10)
                ->acceptJson()
                ->post(self::POINT_D_ENTREE, [
                    'host' => (string) parse_url(self::ORIGINE_DE_PRODUCTION, PHP_URL_HOST),
                    'key' => $this->cle(),
                    'keyLocation' => self::ORIGINE_DE_PRODUCTION.self::CHEMIN_DU_FICHIER_DE_CLE,
                    'urlList' => $urls,
                ]);
        } catch (ConnectionException $e) {
            Log::warning('IndexNow injoignable — notification perdue.', ['urls' => count($urls)] + SafeExceptionContext::of($e));

            return;
        }

        if (! $reponse->successful()) {
            Log::warning('IndexNow a refusé la notification.', ['statut' => $reponse->status(), 'urls' => count($urls)]);
        }
    }

    private function origine(): string
    {
        return rtrim(trim((string) config('app.frontend_url', '')), '/');
    }

    private function cle(): string
    {
        return trim((string) config('services.indexnow.key', ''));
    }
}
