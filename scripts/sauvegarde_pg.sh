#!/bin/sh
# Sauvegarde PostgreSQL : pg_dump compressé, rotation sur JOURS fichiers.
#   sauvegarde_pg.sh          une sauvegarde
#   sauvegarde_pg.sh boucle   une sauvegarde maintenant, puis toutes les 24 h
# Connexion : variables standard PGHOST, PGUSER, PGPASSWORD, PGDATABASE.
set -eu
DOSSIER="${DOSSIER:-/sauvegardes}"
JOURS="${JOURS:-7}"

sauvegarder() {
    fichier="$DOSSIER/banksynth_$(date +%Y%m%d_%H%M%S).dump"
    # Écriture dans un fichier temporaire : un dump interrompu n'est jamais pris pour un bon.
    if pg_dump --format=custom --file="$fichier.tmp"; then
        mv "$fichier.tmp" "$fichier"
        echo "$(date -Iseconds) sauvegarde OK : $fichier"
        ls -1t "$DOSSIER"/banksynth_*.dump | tail -n +$((JOURS + 1)) | xargs -r rm --
    else
        rm -f "$fichier.tmp"
        echo "$(date -Iseconds) ECHEC de la sauvegarde" >&2
        return 1
    fi
}

mkdir -p "$DOSSIER"
if [ "${1:-}" = "boucle" ]; then
    while true; do
        # Échec : nouvelle tentative dans une minute, pas le lendemain.
        if sauvegarder; then sleep 86400; else sleep 60; fi
    done
fi
sauvegarder
