# ADR-0153 — Une écriture partie d'une lecture périmée : une liste s'écrit par différence, un texte long se refuse, un champ simple avertit

- **Statut** : Accepté le 2026-12-25 par la session, sur la délégation du porteur du 2026-12-23
- **Date** : 2026-12-25
- **Amendé le 2026-12-26** : l'écriture par différence vaut aussi pour l'état des lieux, les contacts d'une annonce et les droits d'un rôle (cf. l'amendement)
- **Amendé le 2026-12-27** : un accord dit la version que la personne a lue (cf. le second amendement)
- **Pistes** : P330.08 ; appliqué par P330.02, P330.04, P330.05 et P330.06
- **Précise** : [ADR-0141](0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) (publier signe la version lue) et la règle de P303.09 (TCK-3579)

## Contexte

Deux personnes ouvrent la même fiche. La seconde qui enregistre part d'une lecture périmée. Mesuré le 2026-12-25 sur sept écritures
(P330.01 à P330.07) : toutes rendent 200, et ce que la première avait écrit disparaît, le plus souvent sans trace au journal. Cinq gestes
refusent déjà une version périmée, chacun à sa façon. TCK-3579 dit « Enregistrer n'est jamais bloqué », ce qui convient à un champ simple.

## Décision

1. **Une liste s'écrit par différence** : ce qui est ajouté, ce qui est retiré, ce qui est touché. Ce que la personne n'a pas touché n'est
   pas écrit. Aucun refus. Une ligne qu'on désigne porte un identifiant stable, jamais sa position ni son nom.
2. **Un texte long porte la version lue.** Si elle a changé, l'API rend 409 et n'écrit rien. L'écran garde la saisie, montre la version
   enregistrée et laisse choisir. C'est l'exception à « Enregistrer n'est jamais bloqué ».
3. **Un champ simple garde « le dernier enregistré gagne »**, avec la ligne de P303.09 quand l'écran sait que la valeur a changé.
4. **Un dialogue de réglage relit à l'ouverture** et dit si la version a changé pendant la saisie (P303.10).
5. Les refus qui existent déjà gardent leur forme.

Écarté : refuser partout une version périmée. L'agent qui fait un état des lieux serait arrêté au milieu de sa visite.

## Conséquences

- Une route qui remplace une liste entière est une exception à nommer, avec sa raison.
- La forme qui remplace la liste peut rester pour ses autres appelants, le temps qu'ils changent.
- Une liste qui touche à l'argent, aux droits ou à des données personnelles attend la décision du porteur avant d'être reprise.

## Application

`useSaisieRelue` et `VersionChangeeAilleurs` au front. À livrer (P330.08) : une garde qui recense les routes qui remplacent une liste, avec un
test à deux lecteurs pour chacune, ou une exception nommée.

## Amendement du 2026-12-26 — les trois listes qui attendaient le porteur

*Décisions du porteur du 2026-12-26 (« ok pour tout »), pistes P330.01, P330.03 et P330.07.*

La règle 1 s'applique à trois listes de plus : les pièces d'un état des lieux, retenues comprises, les contacts sur place d'une annonce, et
les capacités d'un rôle. La même pièce ou le même contact changés des deux côtés gardent le dernier enregistrement, avec la ligne de P303.09.
Une capacité retirée par un autre ne revient que si la personne la coche elle-même.

## Amendement du 2026-12-27 — un accord dit la version lue

*Décision de la session sur délégation, angle 367 (P367.01 à P367.06, TCK-4067).*

Une signature, un accord ou un refus engage sur ce que la personne avait sous les yeux. Six gestes partaient sans le dire : signer un état des
lieux, répondre à un devis, valider ou refuser la facture d'un prestataire, signer un bail, confirmer une visite, accepter une intervention.

1. L'API sert avec l'objet une empreinte de ce qui est accepté (`content_version`, `quote_version`, `version`, ou l'empreinte déjà figée du
   contrat). L'écran la renvoie en `expected_version` ; pour une heure, il renvoie l'heure lue en `expected_scheduled_at`.
2. Le serveur compare **sous le verrou de l'écriture**. Une différence rend 409 (`common.changed_since_read`,
   `visit.schedule_changed_since_read`) et rien n'est écrit ; l'écran relit et la personne décide de nouveau.
3. Le champ est facultatif : une page ouverte avant la livraison garde son geste. Un écran neuf l'envoie toujours.
4. L'écran garde la version **lue en arrivant** : une relecture en fond ne la remplace pas sans le dire (`useVersionLue`).
