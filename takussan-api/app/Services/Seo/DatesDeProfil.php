<?php

namespace App\Services\Seo;

use App\Models\Property;
use Carbon\CarbonImmutable;
use DateTimeInterface;

/**
 * TCK-3021 (ADR-0141 § 4) — la date de dernière modification d'une fiche de PROFIL, pour le
 * `<lastmod>` du sitemap. Servie par les deux index publics (`updated_at` de chaque ligne).
 *
 * ⚠ **Ce n'est PAS `users.updated_at`.** Une connexion écrit `last_login_at` sur la ligne `users`
 * et en avance l'`updated_at` : le publier dirait au monde quand un agent se connecte, et la date
 * ne dirait rien de sa fiche. La fiche d'un profil montre son PORTEFEUILLE public : sa date est
 * donc celle du dernier bien public modifié — déjà publique, à la fiche du bien. Pour une agence,
 * la plus tardive de celle-là et de `agencies.updated_at` (son nom, son logo, sa vitrine).
 */
class DatesDeProfil
{
    /**
     * @param  'agency_id'|'user_id'  $colonne
     * @param  list<int>  $ids
     * @return array<int, CarbonImmutable> par identifiant de profil ; absent = aucun bien public
     */
    public static function duPortefeuille(string $colonne, array $ids): array
    {
        if ($ids === [] || ! in_array($colonne, ['agency_id', 'user_id'], true)) {
            return [];
        }

        return Property::query()
            ->publicPortfolio()
            ->whereIn("properties.{$colonne}", $ids)
            ->selectRaw("properties.{$colonne} as profil_id, MAX(properties.updated_at) as derniere")
            ->groupBy("properties.{$colonne}")
            ->get()
            ->filter(fn ($ligne) => $ligne->derniere !== null)
            ->mapWithKeys(fn ($ligne) => [(int) $ligne->profil_id => CarbonImmutable::parse($ligne->derniere)])
            ->all();
    }

    /** La plus tardive des dates connues, en ISO 8601 (ADR-0018) ; `null` si aucune. */
    public static function iso(?DateTimeInterface ...$dates): ?string
    {
        $connues = array_filter($dates, fn ($d) => $d !== null);
        if ($connues === []) {
            return null;
        }

        return CarbonImmutable::instance(max(array_map(fn ($d) => CarbonImmutable::instance($d), $connues)))
            ->toIso8601String();
    }
}
