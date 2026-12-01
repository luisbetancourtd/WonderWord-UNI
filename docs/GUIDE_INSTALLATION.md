# Guide d’Installation & de Déploiement — WonderWord-UNI

Ce guide couvre le lancement rapide en **1 commande avec Docker Compose**, l’installation en **développement local séparé** (Frontend, Backend Node, PostgreSQL et Microservice Python/Praat), ainsi que le **déploiement en production** avec Nginx, SSL et GitHub Actions.

---

## 1. Prérequis

### Pour le lancement rapide via Docker (Recommandé)
- **Git** (`>= 2.30`)
- **Docker Desktop** (Windows / macOS) ou **Docker Engine + Docker Compose v2** (Linux)
- Au moins **2 Go de RAM** libre et **3 Go d’espace disque** (images Node 24 Alpine, PostgreSQL 17 Alpine et Python 3.12 Slim avec Praat/ffmpeg/espeak-ng).

### Clés API optionnelles mais recommandées (fichier `.env` à la racine)
```env
# Clé Google AI Studio (active les voix neuronales HD Gemini TTS et la transcription ASR du Shadowing)
# Sans cette clé, l'application fonctionne intégralement avec bascule automatique sur Web Speech API et espeak-ng !
GEMINI_API_KEY=votre_cle_google_ai_studio

# Clé Resend (envoi d'e-mails transactionnels de vérification et mot de passe oublié)
RESEND_API_KEY=re_votre_cle_resend

# Secret de signature JWT
JWT_SECRET=changez-ce-secret-en-production
```

---

## 2. Lancement Complet avec Docker Compose (2 Commandes)

```bash
# 1. Cloner le dépôt et se placer à la racine
git clone https://github.com/luisbetancourtd/WonderWord-UNI.git
cd WonderWord-UNI

# (Optionnel) Créer un fichier .env avec votre GEMINI_API_KEY
# echo "GEMINI_API_KEY=..." > .env

# 2. Construire et démarrer les 4 conteneurs en arrière-plan
docker compose up -d --build
```

### Que se passe-t-il automatiquement au démarrage ?
1. **`wonderword-postgres`** démarre PostgreSQL 17 et valide son `healthcheck` (`pg_isready`).
2. **`wonderword-phonetics`** démarre le laboratoire FastAPI / Praat (`parselmouth` + `espeak-ng` + `ffmpeg`) sur le réseau interne (`8001`).
3. **`wonderword-server`** exécute `server/docker-entrypoint.sh` :
   - synchronise le schéma Prisma (`npx prisma db push`),
   - alimente le catalogue patrimonial initial et les **2 810 lemmes A1–C2** franco-allemands (`src/seed.ts`),
   - lance l’API Fastify sur le port `5000`.
4. **`wonderword-client`** compile la SPA React/Vite et la sert via Nginx sur le port `3000`.

### Vérification des services locaux
- **Application Web :** [http://localhost:3000](http://localhost:3000)
- **Santé API Node :** [http://localhost:5000/api/health](http://localhost:5000/api/health)
- **Santé Laboratoire Praat :** [http://localhost:5000/api/phonetics/health](http://localhost:5000/api/phonetics/health)
- **Statut Voix HD Gemini :** [http://localhost:5000/api/tts/status](http://localhost:5000/api/tts/status)

Pour arrêter les conteneurs :
```bash
docker compose down
```

---

## 3. Installation en Développement Local (Sans Docker)

Si vous souhaitez développer et modifier le code à chaud (*hot-reload*) :

### Prérequis locaux
- **Node.js** `>= 22` et `npm`
- **PostgreSQL** `>= 15` (base `wonderword` accessible via `DATABASE_URL`)
- **Python** `3.11` ou `3.12`
- Binaires système recommandés pour le labo phonétique : `ffmpeg` et `espeak-ng`

### Étape A — Microservice Python / Praat (Port `8001`)
```bash
# Depuis la racine du dépôt
python -m venv .venv-phonetics

# Activation et installation (Linux / macOS)
.venv-phonetics/bin/pip install -r phonetics/requirements.txt
.venv-phonetics/bin/uvicorn app.main:app --app-dir phonetics --reload --port 8001

# Ou sous Windows PowerShell :
.\.venv-phonetics\Scripts\python.exe -m pip install -r phonetics/requirements.txt
.\.venv-phonetics\Scripts\python.exe -m uvicorn app.main:app --app-dir phonetics --reload --port 8001
```

### Étape B — Backend Fastify & Prisma (Port `5000`)
```bash
cd server
npm install

# Configurer DATABASE_URL, JWT_SECRET et GEMINI_API_KEY dans server/.env
npx prisma generate
npx prisma db push
npx tsx src/seed.ts

# Démarrer en mode watch
npm run dev
```

### Étape C — Frontend React & Vite (Port `5173`)
```bash
cd client
npm install
npm run dev
```

---

## 4. Exécution des Suites de Tests & Vérification du Typage

```bash
# 1. Tests unitaires acoustiques Python / Praat (15 tests : voyelles FR/DE, normalisation F3/F0, DTW, WER, garde-fous silence)
python -m unittest discover -s phonetics/tests -v

# 2. Vérification TypeScript stricte et build de production du client React
npm --prefix client run build

# 3. Vérification du schéma Prisma côté serveur
npm --prefix server run db:generate
```

---

## 5. Déploiement en Production (VM Linux, Nginx SSL & GitHub Actions)

### Configuration Reverse-Proxy Nginx sur l’hôte
Sur la VM Linux de production (`https://wonderword.luisbetancourt.fr`), Nginx route le trafic HTTPS (certificat Let’s Encrypt / Certbot) vers les conteneurs locaux :

```nginx
server {
    server_name wonderword.luisbetancourt.fr;

    # Autoriser l'envoi des enregistrements WAV PCM vers le laboratoire Praat
    client_max_body_size 16m;

    location /api/ {
        proxy_pass http://127.0.0.1:5000/api/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 95s;
    }

    location / {
        proxy_pass http://127.0.0.1:3000/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

### Pipeline CI/CD Automatisé (`.github/workflows/deploy.yml`)
À chaque `git push origin main`, GitHub Actions se connecte en SSH à la VM Azure :
1. Exécute `git pull origin main` (avec boucle de 3 tentatives tolérante aux micro-coupures DNS).
2. Injecte les secrets GitHub (`RESEND_API_KEY`, `GEMINI_API_KEY`) dans `.env`.
3. Reconstruit et relance sans perte de données (`pgdata` et `ttscache` sur volumes persistants) les 4 conteneurs via `docker compose up -d --build`.
4. Nettoie les images orphelines (`docker image prune -f`).
