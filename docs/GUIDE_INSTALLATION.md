# Guide d’Installation : WonderWord-UNI

Ce guide explique pas à pas comment installer et lancer **WonderWord-UNI** sur votre ordinateur (en 2 commandes avec Docker, ou service par service pour développer), ainsi que son fonctionnement sur serveur de production.

---

## 1. De quoi avez-vous besoin ?

### Option recommandée : avec Docker (le plus simple)
Vous n’avez pas besoin d’installer Node.js, PostgreSQL ou Python sur votre machine : Docker s’occupe de tout.
- **Git**
- **Docker Desktop** (sur Windows ou macOS) ou **Docker Engine + Docker Compose** (sur Linux)
- Environ **2 Go de mémoire vive (RAM)** disponible et **3 Go d’espace disque**.

### Clés API (optionnelles mais conseillées)
L’application peut fonctionner **sans aucune clé externe** (elle utilise alors automatiquement la synthèse vocale du navigateur et `espeak-ng` pour la phonétique).

Pour activer les **voix haute définition Gemini** et la **reconnaissance vocale précise** dans le Studio de Shadowing, copiez le fichier modèle [`.env.example`](../.env.example) vers `.env` à la racine du projet (`cp .env.example .env`) et renseignez vos clés :

```env
# Clé Google AI Studio (voix HD + transcription vocale du Shadowing)
GEMINI_API_KEY=votre_cle_google_ai_studio

# Clé Resend (optionnelle : envoi réel des e-mails de confirmation et de mot de passe oublié)
RESEND_API_KEY=re_votre_cle_resend

# Clé secrète pour signer les sessions utilisateurs (JWT)
JWT_SECRET=changez-ce-secret-en-production
```

> **Note de sécurité :** en développement local (`NODE_ENV !== 'production'`), si `RESEND_API_KEY` n’est pas renseignée, l’API peut afficher un lien direct de validation/réinitialisation pour faciliter vos tests. En production (`NODE_ENV=production`), ces liens ne sont **jamais** renvoyés au navigateur afin de protéger les comptes utilisateurs.

---

## 2. Démarrer tout le projet en 2 commandes (Docker)

Ouvrez un terminal et lancez :

```bash
# 1. Télécharger le projet
git clone https://github.com/luisbetancourtd/WonderWord-UNI.git
cd WonderWord-UNI

# 2. Construire et démarrer les 4 services en arrière-plan
docker compose up -d --build
```

### Que fait cette commande automatiquement ?
1. **`wonderword-postgres`** lance la base de données PostgreSQL 17.
2. **`wonderword-phonetics`** démarre le service Python / Praat d’analyse de la voix (port interne `8001`).
3. **`wonderword-server`** crée automatiquement les 7 tables de la base de données, charge le catalogue de départ ainsi que les **2 810 mots fréquents français et allemands (A1–C2)**, puis ouvre l’API sur le port `5000`.
4. **`wonderword-client`** compile l’interface React et la rend accessible sur le port `3000`.

### Ouvrir et vérifier l’application
Une fois le démarrage terminé (comptez environ 30 à 60 secondes la première fois) :
- **Application complète :** [http://localhost:3000](http://localhost:3000)
- **État du serveur API :** [http://localhost:5000/api/health](http://localhost:5000/api/health)
- **État du moteur Praat :** [http://localhost:5000/api/phonetics/health](http://localhost:5000/api/phonetics/health)
- **État des voix HD :** [http://localhost:5000/api/tts/status](http://localhost:5000/api/tts/status)

Pour tout arrêter proprement (sans perdre vos livres ni vos cartes) :
```bash
docker compose down
```

---

## 3. Installer sans Docker (pour modifier le code en direct)

Si vous souhaitez modifier l’interface ou le serveur avec rechargement instantané :

### Logiciels requis
- **Node.js** `22` ou supérieur (avec `npm`)
- **PostgreSQL** `15` ou supérieur (une base nommée `wonderword` qui tourne en local)
- **Python** `3.11` ou `3.12`
- Conseillé pour l’audio : `ffmpeg` et `espeak-ng` installés sur votre système.

### Étape A : Lancer le service Python / Praat (port `8001`)
Depuis la racine du projet :

```bash
python -m venv .venv-phonetics

# Sur Linux ou macOS :
.venv-phonetics/bin/pip install -r phonetics/requirements.txt
.venv-phonetics/bin/uvicorn app.main:app --app-dir phonetics --reload --port 8001

# Sur Windows (PowerShell) :
.\.venv-phonetics\Scripts\python.exe -m pip install -r phonetics/requirements.txt
.\.venv-phonetics\Scripts\python.exe -m uvicorn app.main:app --app-dir phonetics --reload --port 8001
```

### Étape B : Lancer le serveur Node / Fastify (port `5000`)
Dans un deuxième terminal :

```bash
cd server
npm install

# Vérifiez que server/.env contient votre DATABASE_URL PostgreSQL et JWT_SECRET
npx prisma generate
npx prisma db push
npx tsx src/seed.ts

npm run dev
```

### Étape C : Lancer l’interface React / Vite (port `5173`)
Dans un troisième terminal :

```bash
cd client
npm install
npm run dev
```

Ouvrez ensuite [http://localhost:5173](http://localhost:5173) dans votre navigateur.

---

## 4. Lancer les tests et vérifier le projet

Avant d’envoyer une modification, vous pouvez vérifier que tout fonctionne avec ces trois commandes :

```bash
# 1. Lancer les 29 tests automatiques du moteur vocal Python / Praat
# (sur Windows, utilisez .\.venv-phonetics\Scripts\python.exe)
python -m unittest discover -s phonetics/tests -v

# 2. Vérifier le code TypeScript et compiler l'interface React
npm --prefix client run build

# 3. Vérifier le modèle de base de données Prisma
npm --prefix server run db:generate
```

---

## 5. Mise en ligne sur serveur Linux (Production)

En production ([https://wonderword.luisbetancourt.fr](https://wonderword.luisbetancourt.fr)), l’application tourne sur une machine virtuelle Linux Azure avec **Docker Compose** derrière un serveur **Nginx** sécurisé en HTTPS (certificat Let’s Encrypt).

### Configuration Nginx (exemple prêt à l’emploi)
```nginx
server {
    server_name wonderword.luisbetancourt.fr;

    # Autorise l'envoi des enregistrements vocaux WAV vers le service d'analyse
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

### Déploiement automatique avec GitHub Actions
Le fichier [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) met à jour le site automatiquement à chaque `git push origin main` :
1. Connexion SSH sécurisée au serveur Azure.
2. Récupération du dernier code (`git pull` avec 3 essais automatiques en cas de micro-coupure réseau).
3. Mise à jour des variables `.env` (`RESEND_API_KEY`, `GEMINI_API_KEY`) et génération automatique d’un `JWT_SECRET` unique propre à la VM (`~/.wonderword_jwt_secret`, droits `600`, jamais versionné).
4. Reconstruction et redémarrage des 4 conteneurs (`docker compose up -d --build`). Vos données PostgreSQL (`pgdata`) et le cache des voix HD (`ttscache`) sont conservés dans des volumes dédiés et ne sont jamais effacés lors d’une mise à jour.
5. Au redémarrage, le serveur exécute ses nettoyages idempotents (mentions Gutenberg, pages de titre et sommaires en tête de livre) avant de rouvrir l’API. Comptez 15 à 30 secondes pendant lesquelles l’API peut répondre `502` ; l’interface affiche alors un message clair au lieu d’une erreur technique.

> **Accès évaluateur en production :** aucune configuration n’est nécessaire. Les comptes temporaires portent une adresse interne en `@temp.wonderword.local`, impossible à utiliser pour s’inscrire ou pour demander un nouveau mot de passe, et sont supprimés au-delà de 48 heures.
