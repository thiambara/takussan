/**
 * Place l'horloge du fichier de test au jour donné, et la laisse avancer (TCK-4102).
 *
 * L'affichage tait l'année quand c'est la nôtre (`memeAnnee`) : un test qui attend « le 14 sept. » d'une donnée de
 * 2026 n'est vrai qu'en 2026. Vingt-neuf fichiers ont rougi ensemble le 2027-01-01. L'horloge est décalée, pas
 * arrêtée : un `Date` immobile (`vi.useFakeTimers`) bloque les lectures qui mesurent le temps écoulé. Rien à rendre
 * après coup : Vitest isole chaque fichier.
 */
export function partirDuJour(iso = '2026-12-30T10:00:00Z'): void {
  const VraieDate = Date;
  const decalage = VraieDate.parse(iso) - VraieDate.now();
  globalThis.Date = new Proxy(VraieDate, {
    construct: (cible, args: unknown[], neuf) =>
      Reflect.construct(cible, args.length === 0 ? [VraieDate.now() + decalage] : args, neuf) as Date,
    apply: () => new VraieDate(VraieDate.now() + decalage).toString(),
    get: (cible, cle, recepteur) =>
      cle === 'now' ? () => VraieDate.now() + decalage : (Reflect.get(cible, cle, recepteur) as unknown),
  });
}
