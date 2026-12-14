# M3-T6 · Déployer Ollama sur le VPS OVHcloud

Serveur visé : VPS-4, 8 vCores, 24 Go de RAM, Ubuntu 24.04. Durée estimée : 45 min, dont le
téléchargement des modèles.

> **Statut.** Cette procédure n'a pas été exécutée sur le VPS (pas d'accès au serveur). Le script de
> test final, lui, a été lancé contre un vrai Ollama local. Note tes écarts au fil de l'installation.

**Résultat attendu.** Ollama tourne sur le VPS mais n'écoute que sur `127.0.0.1`. Depuis Internet,
seul SSH est ouvert. L'API l'atteint par un tunnel SSH chiffré.

```mermaid
flowchart LR
    subgraph PC["Ton PC"]
        API["API FastAPI<br/>localhost:8000"] --> T["Tunnel SSH<br/>localhost:11434"]
    end
    subgraph VPS["VPS OVHcloud"]
        S["sshd<br/>port 22"] --> O["Ollama<br/>127.0.0.1:11434"]
        F["Pare-feu ufw<br/>tout est fermé sauf 22"]
    end
    T ==>|chiffré, par clé| S
    X["Internet"] -.->|port 11434 refusé| F
```

Remplace `IP_DU_VPS` par l'adresse reçue par e-mail d'OVHcloud. Chaque bloc indique où le lancer.

## 1. Créer une clé SSH (PC, PowerShell)

```powershell
ssh-keygen -t ed25519 -f $HOME\.ssh\banksynth_vps -C "banksynth-vps"
```

Choisis une phrase de passe. `banksynth_vps` est la clé privée : elle ne quitte jamais ton PC et ne va
jamais dans Git. `banksynth_vps.pub` est la clé publique, à copier sur le serveur.

```powershell
Get-Content $HOME\.ssh\banksynth_vps.pub
```

## 2. Première connexion et compte d'administration

L'utilisateur fourni par OVHcloud pour Ubuntu est `ubuntu`.

```powershell
ssh ubuntu@IP_DU_VPS
```

Sur le **VPS** :

```bash
sudo apt update && sudo apt full-upgrade -y
sudo adduser --gecos "" deploy
sudo usermod -aG sudo deploy
sudo install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
sudo nano /home/deploy/.ssh/authorized_keys      # coller la clé publique, une seule ligne
sudo chown deploy:deploy /home/deploy/.ssh/authorized_keys
sudo chmod 600 /home/deploy/.ssh/authorized_keys
```

**Garde cette session ouverte** et vérifie depuis un second terminal que la clé marche :

```powershell
ssh -i $HOME\.ssh\banksynth_vps deploy@IP_DU_VPS
```

## 3. SSH par clé uniquement (VPS)

À faire seulement après avoir réussi la connexion par clé, sinon tu t'enfermes dehors.

```bash
sudo tee /etc/ssh/sshd_config.d/00-banksynth.conf > /dev/null <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
X11Forwarding no
EOF
sudo sshd -t && sudo systemctl restart ssh
sudo sshd -T | grep -E '^(passwordauthentication|permitrootlogin)'
```

La dernière commande doit afficher `no` deux fois. Le préfixe `00-` compte : sshd garde la première
valeur lue, et l'image peut contenir un fichier `50-cloud-init.conf` qui autorise les mots de passe.

Si tu perds l'accès : console KVM dans l'espace client OVHcloud.

## 4. Pare-feu et mises à jour (VPS)

```bash
sudo apt install -y ufw fail2ban unattended-upgrades
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw limit OpenSSH
sudo ufw enable
sudo ufw status verbose
sudo systemctl enable --now fail2ban
```

Le port 11434 ne doit **pas** apparaître dans la liste. `limit` freine aussi les essais répétés sur SSH.

## 5. Installer Ollama (VPS)

```bash
curl -fsSL https://ollama.com/install.sh -o /tmp/ollama-install.sh
less /tmp/ollama-install.sh        # lire avant d'exécuter
sh /tmp/ollama-install.sh
```

Fixer l'écoute locale et le comportement en mémoire :

```bash
sudo mkdir -p /etc/systemd/system/ollama.service.d
sudo tee /etc/systemd/system/ollama.service.d/banksynth.conf > /dev/null <<'EOF'
[Service]
Environment="OLLAMA_HOST=127.0.0.1:11434"
Environment="OLLAMA_MAX_LOADED_MODELS=2"
Environment="OLLAMA_NUM_PARALLEL=1"
Environment="OLLAMA_KEEP_ALIVE=30m"
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now ollama
sudo systemctl restart ollama
```

- Deux modèles en mémoire : A et B restent chargés, donc pas de rechargement entre A et B.
- Une requête à la fois : sur 8 vCores sans GPU, deux générations simultanées se ralentissent.

## 6. Télécharger les modèles (VPS)

```bash
ollama pull qwen2.5:1.5b     # modèle A de la cascade
ollama pull mistral:7b       # modèle B
ollama pull qwen2.5:7b       # agent de M4
ollama list
ollama run qwen2.5:1.5b "Réponds en une phrase : es-tu prêt ?"
free -h && df -h /
```

Note les empreintes affichées par `ollama list` dans le rapport : elles identifient la version exacte.

## 7. Vérifier qu'Ollama n'est pas public

Sur le **VPS** :

```bash
sudo ss -ltnp | grep 11434
```

L'adresse doit être `127.0.0.1:11434`, jamais `0.0.0.0` ni `*`.

Depuis le **PC** :

```powershell
Test-NetConnection IP_DU_VPS -Port 11434
```

`TcpTestSucceeded` doit valoir `False`. Garde la capture : c'est une preuve pour le rapport.

## 8. Accès par tunnel SSH (solution retenue)

### Un compte qui ne sait faire que le tunnel

M4 a besoin d'Ollama, pas d'un accès administrateur. On crée un compte sans terminal, dont les clés
n'autorisent qu'un seul port. Chaque membre crée sa propre clé (étape 1) et te donne la partie `.pub`.

```bash
sudo adduser --gecos "" --disabled-password --shell /usr/sbin/nologin tunnel
sudo install -d -m 700 -o tunnel -g tunnel /home/tunnel/.ssh
sudo nano /home/tunnel/.ssh/authorized_keys
sudo chown tunnel:tunnel /home/tunnel/.ssh/authorized_keys
sudo chmod 600 /home/tunnel/.ssh/authorized_keys
```

Une ligne par personne, en remplaçant la fin par sa clé publique :

```text
restrict,port-forwarding,permitopen="127.0.0.1:11434" ssh-ed25519 AAAA... membre-m4
```

Pour retirer un accès, supprime sa ligne.

### Ouvrir le tunnel (PC)

Si Ollama tourne déjà sur le PC, le port 11434 est occupé : quitte Ollama d'abord.

```powershell
ssh -N -i $HOME\.ssh\banksynth_vps -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -L 11434:127.0.0.1:11434 tunnel@IP_DU_VPS
```

La commande reste sans rien afficher : c'est normal. Laisse la fenêtre ouverte. Dans une autre :

```powershell
Invoke-RestMethod http://localhost:11434/api/tags
```

### Brancher l'API

| Où tourne l'API | `BANKSYNTH_OLLAMA_URL` |
|---|---|
| Directement sur le PC (uvicorn) | `http://localhost:11434` |
| Docker Desktop (Windows, Mac) | `http://host.docker.internal:11434` (valeur par défaut) |
| Docker sur Linux | idem, en ouvrant le tunnel avec `-L 172.17.0.1:11434:127.0.0.1:11434` |

## 9. Autre solution : reverse proxy avec mot de passe

Seulement si le tunnel ne convient pas (par exemple une interface hébergée ailleurs). Il faut un nom
de domaine qui pointe vers le VPS. Ollama reste sur `127.0.0.1` ; Caddy ajoute HTTPS et le mot de passe.

```bash
sudo apt install -y caddy
caddy hash-password            # saisir un long mot de passe aléatoire, copier l'empreinte
sudo nano /etc/caddy/Caddyfile
```

```text
llm.mondomaine.fr {
    basic_auth {
        banksynth EMPREINTE_COPIÉE
    }
    reverse_proxy 127.0.0.1:11434 {
        header_up Host localhost:11434
    }
}
```

```bash
sudo ufw allow 80,443/tcp
sudo systemctl reload caddy
```

Avec une version de Caddy antérieure à la 2.8, la directive s'écrit `basicauth`. L'API se configure
avec `BANKSYNTH_OLLAMA_URL=https://banksynth:MOT_DE_PASSE@llm.mondomaine.fr`, dans `.env` uniquement.
Cette solution ouvre deux ports de plus : le tunnel reste préférable pour la démo.

## 10. Test final : l'API peut appeler le VPS

Tunnel ouvert, sur le **PC**, depuis la racine du dépôt :

```powershell
docker compose up -d --build
```

```powershell
.venv\Scripts\python scripts\m3_tester_vps.py --api http://localhost:8000
```

Le script vérifie les trois modèles, puis la chaîne complète `/score` → `/explain`. Critères de fin :

- [ ] toutes les lignes affichent `[OK]` ;
- [ ] `/health` renvoie `"mode_degrade": false` ;
- [ ] l'explication n'est pas celle du bouchon (`simule: false`) ;
- [ ] M4 a ouvert son propre tunnel avec sa propre clé.

Puis le test de panne : coupe le tunnel (Ctrl+C), attends 15 à 30 s, relance `/explain`. La réponse
doit avoir le statut `degraded` et contenir le top-5 SHAP. Rouvre le tunnel : le mode normal revient
tout seul.

## 11. Exploitation et dépannage

| Symptôme | À regarder |
|---|---|
| `/health` : LLM en panne | tunnel ouvert ? puis sur le VPS `systemctl status ollama` |
| Réponses très lentes | `ollama ps` (modèle chargé ?), `htop`, `free -h` |
| Erreurs d'Ollama | `journalctl -u ollama -n 100 --no-pager` |
| `bind: Address already in use` | un Ollama local occupe le port 11434 |
| `Permission denied (publickey)` | mauvaise clé (`-i`) ou mauvais compte |

- **Mesures à faire sur le VPS** : p95 de `/explain` (seuil 15 s). Statut actuel : **à mesurer**.
- **Énergie** : OVHcloud ne publie pas la consommation par instance. Statut : **non disponible**.
- **Point de panne unique** : le VPS héberge A et B. Repli prévu : top-5 SHAP brut, ou Ollama sur un
  portable avec la même variable `BANKSYNTH_OLLAMA_URL`.
- **Fin du projet** : résilie le VPS et supprime les clés.
