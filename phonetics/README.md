# Laboratoire phonétique — WonderWord (Phase 4)

Microservice **Python 3.12 / FastAPI / Praat** (`parselmouth`) qui mesure la
production orale de l'apprenant et la compare à une référence pour l'atelier de
*shadowing*.

```text
Navigateur (MediaRecorder)
   │  WAV PCM mono 16 kHz (rééchantillonné côté client)
   ▼
Fastify  POST /api/phonetics/analyze   (JWT obligatoire, multipart)
   │  proxy multipart
   ▼
FastAPI  POST /analyze
   ├── parselmouth : formants F1/F2/F3, F0, intensité, MFCC
   ├── classification vocalique + indices de nasalité et de /ʁ/
   ├── espeak-ng : synthèse de la phrase de référence (facultatif)
   └── DTW bandé sur MFCC : similarité et profil de tempo
```

## Endpoints

| Méthode | Route | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | État du service, disponibilité de `espeak-ng` et de Vosk. |
| `POST` | `/analyze` | `multipart/form-data` : `audio` (obligatoire), `reference_audio` (facultatif), `target_text`, `target_word`, `target_ipa`, `language`. |

L'API Python n'est **jamais** exposée publiquement : `docker-compose.yml` la
publie sur `127.0.0.1:8001`, et le client passe par le backend Node qui vérifie
le JWT et applique la limite de 15 Mo.

## Réponse principale

`axes.articulation` et `axes.rhythm` sont des **heuristiques relatives** (0-100),
pas des notes scientifiques :

- `vowel` : voyelle du noyau le plus saillant (F1/F2 mesurés, cible, distance) ;
- `vowels` : tous les noyaux détectés, alignés dans l'ordre de lecture ;
- `nasality` : largeur du pic F1 (`bandwidthHz`) — indicateur, pas un score de
  nasalance ; `not_applicable` si la cible n'est pas nasale, `inconclusive` si
  la largeur n'a pas pu être mesurée ;
- `consonant.r` : caractère uvulaire/alvéolaire de `/ʁ/` (ZCR, centroïde,
  voisement) ;
- `reference` : durée, ratio, similarité DTW, profil de tempo (3 tiers) ;
- `axes.lexical` : reconnaissance Vosk si un modèle est installé, sinon
  `available: false` — aucun score lexical n'est inventé ;
- `speech` / `prosody` : pauses, débit articulatoire, F0 moyen et amplitude.

Cas particulier : un clip de moins de 0,9 s (ou d'une seule syllabe) ne permet
pas d'estimer un débit fiable. `axes.rhythm.reliable` vaut alors `false`, le
rythme est exclu du calcul global et l'interface l'indique explicitement.

En production, le reverse proxy de l'hôte doit autoriser les corps multipart :

```nginx
location /api/ {
    proxy_pass http://127.0.0.1:5000;
    client_max_body_size 16m;
}
```

## Développement local

```bash
python -m venv .venv-phonetics
.venv-phonetics/Scripts/python.exe -m pip install -r phonetics/requirements.txt

# Windows
.venv-phonetics/Scripts/python.exe -m uvicorn app.main:app --app-dir phonetics --port 8001

# Linux / macOS
.venv-phonetics/bin/python -m uvicorn app.main:app --app-dir phonetics --port 8001
```

Le serveur Node utilise `PHONETICS_SERVICE_URL` (défaut :
`http://localhost:8001`). Sans `espeak-ng`, l'analyse reste disponible mais le
DTW et le ratio de durée sont désactivés ; sans `ffmpeg`, seuls les WAV PCM sont
décodés. Les deux binaires sont installés dans l'image Docker.

## Tests

```bash
.venv-phonetics/Scripts/python.exe -m unittest discover -s phonetics/tests -v
```

Les tests génèrent des voyelles synthétiques (résonateurs) et vérifient la
classification, l'ordre du DTW, la nasalité et le garde-fou des clips courts.

## Variables d'environnement

| Variable | Défaut | Rôle |
| :--- | :--- | :--- |
| `PHONETICS_MAX_UPLOAD_MB` | `15` | Taille maximale d'un fichier audio. |
| `ESPEAK_BIN` | `espeak-ng` | Binaire de synthèse de la référence. |
| `VOSK_MODEL_PATH` | *(vide)* | Répertoire du modèle Vosk (facultatif). |
| `VOSK_MODEL_LANG` | `fr` | Langue du modèle Vosk. |

## Limites assumées

- Les formants dépendent de la longueur du conduit vocal : la comparaison à des
  centroïdes prototypiques est tolérante mais reste approximative.
- La nasalité est estimée par la largeur de F1 ; elle n'est affichée que pour
  les cibles nasales et n'est jamais présentée comme une mesure clinique.
- Le diagnostic de `/ʁ/` est un indice acoustique, pas une certification de
  point d'articulation.
- Vosk n'est pas embarqué par défaut (taille du modèle) : l'axe lexical reste
  honnêtement marqué comme indisponible tant qu'aucun modèle n'est monté.
- L'inventaire vocalique est encore incomplet pour l'allemand (`/ʏ/`, `/ɐ/`,
  diptongues) : voir la feuille de route ci-dessous.

## Feuille de route et fiabilité

L'état réel de l'analyse (couverture FR/DE, estimations de précision) et les
trois chantiers restants — cohérence linguistique, normalisation/confiance,
validation — sont détaillés dans [`ROADMAP.md`](ROADMAP.md).
