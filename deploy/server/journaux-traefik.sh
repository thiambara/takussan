#!/usr/bin/env bash
# Journal d'ACCÈS de Traefik — une ligne JSON par requête, sur stdout du conteneur (TCK-518).
#
# Le relevé du 2026-09-14 mesurait AUCUN journal d'accès : `traefik.yml` posé par l'installation
# de Dokploy n'a pas d'`accessLog`, et les conteneurs `api` n'écrivent rien par requête. Une
# requête passée ne se retrouvait donc pas après coup — deux délais dépassés vus depuis un poste
# ce jour-là n'ont laissé aucune trace côté serveur.
#
# Idempotent : ajoute le bloc s'il manque, y retire le chemin s'il y est encore, et ne redémarre Traefik que
# s'il a écrit. Une forme qu'il ne reconnaît pas l'arrête, sans rien modifier.
# Le fichier vit HORS dépôt (/etc/dokploy/traefik/traefik.yml, réécrit par Dokploy à
# l'installation) : ce script se rejoue après toute réinstallation (runbook, hébergement.md).
#
# Ce qui est journalisé, et ce qui ne l'est PAS :
#   · de quoi diagnostiquer : adresse cliente, hôte, méthode, statut, durées, RouterName, ServiceName ;
#   · PAS le chemin (`RequestPath`, `RequestLine`, TCK-3001) : il porte des jetons de webhook et des signatures de
#     média, et Traefik ne sait masquer ni un segment ni une chaîne de requête ;
#   · UN SEUL en-tête de requête, User-Agent : `headers.defaultMode: drop` écarte tout le reste,
#     dont Authorization (authentification basique des préproductions) et Cookie.
#   · la sortie est stdout : bornée par la rotation de /etc/docker/daemon.json (10m × 3).
#
# Usage, en root sur le serveur :  bash journaux-traefik.sh
set -euo pipefail

# Surchargeable pour `scripts/test-journaux-traefik.sh` seul.
FICHIER=${TRAEFIK_YML:-/etc/dokploy/traefik/traefik.yml}
[ "$(id -u)" -eq 0 ] || { echo "✗ à lancer en root" >&2; exit 1; }
[ -f "$FICHIER" ] || { echo "✗ $FICHIER introuvable : Dokploy est-il installé ?" >&2; exit 1; }

# Le bloc `accessLog:` seul, jusqu'à la clé de premier niveau suivante.
bloc() { awk '/^accessLog:/ {dans=1; print; next} dans && /^[^ #]/ {exit} dans {print}' "$1"; }
sans_chemin() { bloc "$1" | grep -q '^      RequestPath: drop$' && bloc "$1" | grep -q '^      RequestLine: drop$'; }

ecrit=non
neuf=$(mktemp)
trap 'rm -f "$neuf"' EXIT
if ! grep -q '^accessLog:' "$FICHIER"; then
  cp "$FICHIER" "$neuf"
  cat >> "$neuf" <<'YAML'
# Journal d'accès (TCK-518, TCK-3001) — posé par deploy/server/journaux-traefik.sh du dépôt takussan.
accessLog:
  format: json
  bufferingSize: 100
  fields:
    defaultMode: keep
    names:
      RequestPath: drop
      RequestLine: drop
    headers:
      defaultMode: drop
      names:
        User-Agent: keep
YAML
  ecrit=oui
elif sans_chemin "$FICHIER"; then
  echo "✓ accessLog déjà présent et sans chemin dans $FICHIER — rien à faire"
else
  # Le bloc de TCK-518, posé avant TCK-3001 : deux clés à y glisser, le reste du fichier intact.
  if bloc "$FICHIER" | grep -q '^    names:'; then
    echo "✗ accessLog.fields.names existe déjà dans $FICHIER sans écarter le chemin : à corriger à la main" >&2; exit 1
  fi
  awk '/^accessLog:/ {dans=1} dans && !/^accessLog:/ && /^[^ #]/ {dans=0}
       {print}
       dans && /^    defaultMode: keep$/ {print "    names:\n      RequestPath: drop\n      RequestLine: drop"}' "$FICHIER" > "$neuf"
  ecrit=oui
fi
if [ "$ecrit" = oui ]; then
  sans_chemin "$neuf" || { echo "✗ bloc accessLog de forme inattendue dans $FICHIER : rien n'a été modifié" >&2; exit 1; }
  cp -p "$FICHIER" "$FICHIER.avant-journal"
  cat "$neuf" > "$FICHIER"  # `cat >` et non `mv` : garde le propriétaire, les droits et le montage du conteneur.
  echo "✓ accessLog écrit dans $FICHIER, sans le chemin (copie : $FICHIER.avant-journal)"
  # La configuration STATIQUE ne se recharge pas à chaud : quelques secondes sans routage.
  docker restart dokploy-traefik >/dev/null
  echo "✓ dokploy-traefik redémarré"
fi

# Preuve : une requête sonde reconnue à son User-Agent ; sa ligne garde l'hôte et le statut, jamais l'URL.
for _ in $(seq 20); do
  code=$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: localhost' http://127.0.0.1/ || true)
  [ "$code" != 000 ] && break
  sleep 1
done
sonde="tck3001-$(date +%s)"
curl -s -o /dev/null -A "$sonde" -H 'Host: localhost' "http://127.0.0.1/CHEMIN-$sonde?x=CHEMIN-$sonde" || true
sleep 2
ligne=$(grep -m1 "$sonde" <<<"$(docker logs --since 1m dokploy-traefik 2>&1)" || true)
[ -n "$ligne" ] || { echo "✗ la requête sonde n'apparaît pas dans docker logs dokploy-traefik" >&2; exit 1; }
if grep -qE "CHEMIN-|\"Request(Path|Line)\"" <<<"$ligne"; then
  echo "✗ la ligne de la requête sonde porte encore l'URL" >&2; exit 1
fi
if ! grep -q '"RequestHost"' <<<"$ligne" || ! grep -q '"DownstreamStatus"' <<<"$ligne"; then
  echo "✗ la ligne de la requête sonde n'a plus l'hôte ou le statut" >&2; exit 1
fi
echo "✓ la requête sonde est journalisée avec hôte et statut, sans son URL (JSON, stdout de dokploy-traefik)"
echo "  Les lignes déjà écrites gardent leurs URL : les purger est un geste à part (TCK-3001)."
