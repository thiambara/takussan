#!/usr/bin/env bash
#
# test-journaux-traefik.sh — exerce deploy/server/journaux-traefik.sh (TCK-3001).
#
# Le chemin d'une requête porte des jetons de webhook et des signatures de média : le journal ne le garde plus. Le
# script modifie la configuration statique du routeur d'un serveur, par lequel tout passe ; une erreur y est muette
# (le secret reste écrit) ou coupe les sites. Il joue le VRAI script sur un `traefik.yml` jetable, avec un `docker` et
# un `curl` talons : `docker logs` y rend la ligne que Traefik écrirait selon ce fichier.
#
# Finit par des ABLATIONS : chacune ôte une garde du script et attend au moins un rouge.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 2

ORIGINAL=deploy/server/journaux-traefik.sh
[ -f "$ORIGINAL" ] || { echo "✗ $ORIGINAL introuvable" >&2; exit 2; }
SCRIPT=$ORIGINAL
racine=$(mktemp -d)
trap 'rm -rf "$racine"' EXIT
export TRAEFIK_YML="$racine/traefik.yml" ETAT="$racine/etat"
mkdir -p "$racine/bin" "$ETAT"

cat > "$racine/bin/id" <<'EOF'
#!/usr/bin/env bash
echo 0
EOF
cat > "$racine/bin/sleep" <<'EOF'
#!/usr/bin/env bash
EOF
# Retient l'User-Agent et l'URL de la dernière requête.
cat > "$racine/bin/curl" <<'EOF'
#!/usr/bin/env bash
agent='' url=''
while [ $# -gt 0 ]; do
  case $1 in -A) agent=$2; shift 2 ;; -o|-w|-H) shift 2 ;; http*) url=$1; shift ;; *) shift ;; esac
done
echo "$agent" > "$ETAT/agent"; echo "${url#http://127.0.0.1}" > "$ETAT/chemin"
printf 404
EOF
# `restart` charge la configuration, `logs` écrit la ligne d'accès selon la configuration CHARGÉE.
cat > "$racine/bin/docker" <<'EOF'
#!/usr/bin/env bash
case $1 in
  restart) cp "$TRAEFIK_YML" "$ETAT/charge"; echo x >> "$ETAT/redemarrages" ;;
  logs)
    chemin=$(cat "$ETAT/chemin"); ligne='{"DownstreamStatus":404,"RequestHost":"localhost","RequestMethod":"GET"'
    grep -q '^      RequestPath: drop$' "$ETAT/charge" || ligne+=",\"RequestPath\":\"$chemin\""
    [ -z "${FAUX_JOURNAL_MUET:-}" ] && echo "$ligne,\"request_User-Agent\":\"$(cat "$ETAT/agent")\"}" ;;
esac
exit 0
EOF
chmod +x "$racine"/bin/*

DOKPLOY='global:
  sendAnonymousUsage: false
entryPoints:
  web:
    address: :80
certificatesResolvers:
  letsencrypt:
    acme:
      email: a@exemple.test'
ANCIEN='accessLog:
  format: json
  bufferingSize: 100
  fields:
    defaultMode: keep
    headers:
      defaultMode: drop
      names:
        User-Agent: keep'
SUITE='api:
  insecure: true
  # defaultMode: ce mot, ailleurs, ne doit rien recevoir
autre:
    defaultMode: keep'

echecs=0 verifications=0
verifie() { # libellé, commande…
  local quoi=$1; shift; verifications=$((verifications + 1))
  if "$@" >/dev/null 2>&1; then [ -n "${MUET:-}" ] || echo "  ✓ $quoi"
  else echecs=$((echecs + 1)); [ -n "${MUET:-}" ] || echo "  ✗ $quoi"; fi
}
poser() { printf '%s\n' "$@" > "$TRAEFIK_YML"; cp "$TRAEFIK_YML" "$ETAT/charge"; cp "$TRAEFIK_YML" "$ETAT/avant"; : > "$ETAT/redemarrages"; }
jouer() { PATH="$racine/bin:$PATH" bash "$SCRIPT" > "$racine/sortie" 2>&1; code=$?; }
redemarrages() { [ "$(wc -l < "$ETAT/redemarrages")" -eq "$1" ]; }
drops() { [ "$(grep -c '^      Request\(Path\|Line\): drop$' "$TRAEFIK_YML")" -eq 2 ]; }
sans_ajout() { diff <(grep -v '^    names:$\|^      Request\(Path\|Line\): drop$' "$TRAEFIK_YML") "$ETAT/avant"; }
reussi() { [ "$code" -eq 0 ]; }
refuse() { [ "$code" -ne 0 ]; }
intact() { cmp "$TRAEFIK_YML" "$ETAT/avant"; }

scenarios() {
  poser "$DOKPLOY"; jouer
  verifie 'serveur neuf : réussit' reussi
  verifie 'serveur neuf : le bloc écarte les deux clés' drops
  verifie 'serveur neuf : un redémarrage' redemarrages 1
  verifie 'serveur neuf : la configuration de Dokploy est gardée' grep -q 'sendAnonymousUsage: false' "$TRAEFIK_YML"

  poser "$DOKPLOY" "$ANCIEN" "$SUITE"; jouer
  verifie 'bloc de TCK-518 : réussit' reussi
  verifie 'bloc de TCK-518 : les deux clés, une seule fois' drops
  verifie 'bloc de TCK-518 : rien d'"'"'autre ne change' sans_ajout
  verifie 'bloc de TCK-518 : un redémarrage' redemarrages 1
  verifie 'bloc de TCK-518 : copie de l'"'"'état d'"'"'avant' cmp "$TRAEFIK_YML.avant-journal" "$ETAT/avant"
  cp "$TRAEFIK_YML" "$ETAT/avant"; jouer
  verifie 'rejoué : réussit' reussi
  verifie 'rejoué : fichier intact' intact
  verifie 'rejoué : pas de second redémarrage' redemarrages 1

  poser "$DOKPLOY" "${ANCIEN/    headers:/    names:
      ClientUsername: drop
    headers:}"; jouer
  verifie 'names déjà présent : refuse' refuse
  verifie 'names déjà présent : fichier intact' intact
  verifie 'names déjà présent : aucun redémarrage' redemarrages 0

  poser "$DOKPLOY" 'accessLog: {}' "$SUITE"; jouer
  verifie 'forme inconnue : refuse' refuse
  verifie 'forme inconnue : fichier intact' intact
  verifie 'forme inconnue : aucun redémarrage' redemarrages 0

  # Le fichier est juste, le processus ne l'a pas relu : la preuve doit porter sur le journal, pas sur le fichier.
  poser "$DOKPLOY" "$ANCIEN"; jouer; cp "$ETAT/avant" "$ETAT/charge"; jouer
  verifie 'Traefik pas redémarré : la sonde voit l'"'"'URL et refuse' refuse
  poser "$DOKPLOY" "$ANCIEN"; export FAUX_JOURNAL_MUET=1; jouer; unset FAUX_JOURNAL_MUET
  verifie 'journal muet : refuse' refuse
}

scenarios
total=$verifications rouges=$echecs

ablation() { # libellé, expression sed
  SCRIPT="$racine/ablation.sh"; sed "$2" "$ORIGINAL" > "$SCRIPT"
  if cmp -s "$SCRIPT" "$ORIGINAL"; then echo "  ✗ ablation « $1 » : n'a rien ôté"; rouges=$((rouges + 1)); return; fi
  echecs=0; MUET=1 scenarios
  if [ "$echecs" -gt 0 ]; then echo "  ✓ ablation « $1 » : $echecs rouge(s)"
  else echo "  ✗ ablation « $1 » : tout reste vert"; rouges=$((rouges + 1)); fi
}
ablation 'le chemin gardé sur un serveur neuf' '/^      RequestPath: drop$/d'
ablation 'la borne du bloc accessLog' 's/ && \/^\[^ #\]\/ {dans=0}/ \&\& 0 {dans=0}/'
ablation 'le refus d'"'"'un names existant' "s/grep -q '^    names:'/false/"
ablation 'la relecture avant écriture' 's/^  sans_chemin "\$neuf" || .*/  :/'
ablation 'le redémarrage' 's/^  docker restart .*/  :/'
ablation 'le refus d'"'"'une ligne avec URL' 's/if grep -qE "CHEMIN-.*/if false; then/'
ablation 'le refus d'"'"'un journal muet' 's/^\[ -n "\$ligne" \] || .*/ligne=${ligne:-\\"RequestHost\\"\\"DownstreamStatus\\"}/'

if [ "$rouges" -gt 0 ]; then echo "✗ $rouges échec(s) sur $total vérifications et 7 ablations"; exit 1; fi
echo "✓ $total vérifications, 7 ablations rouges"
