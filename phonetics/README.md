# Laboratoire phonétique : WonderWord-UNI (Service `wonderword-phonetics`)

Microservice **Python 3.12 / FastAPI / Praat** (`praat-parselmouth`) qui mesure la production orale de l’apprenant et la compare à un modèle audio pour le **Studio de Shadowing** (français et allemand).

```text
Navigateur (WebRTC + VU-mètre temps réel)
   │  WAV PCM mono 16 kHz (rééchantillonné et normalisé côté client)
   ▼
Fastify  POST /api/phonetics/analyze   (JWT obligatoire, multipart max 15 Mo)
   │  relais interne Docker (wonderword-network)
   ▼
FastAPI  POST /analyze  (port interne 8001)
   ├── parselmouth : F0, intensité, formants F1/F2/F3, normalisation conduit vocal (F3/F0), MFCC
   ├── découpage syllabique par creux d'intensité + classification vocalique (FR/DE) + nasalité + /ʁ/
   ├── comparaison DTW bandé sur MFCC contre l'audio HD Gemini (reference_audio) ou repli espeak-ng
   └── axe lexical (ASR) : Gemini 2.5 Flash multimodal (ou modèle Vosk local si monté)
```

## Endpoints

| Méthode | Route | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | État du service, version, disponibilité de Praat, `espeak-ng`, Vosk et du fournisseur ASR actif (`asrProvider`: `"vosk"`, `"gemini"` ou `null`). |
| `POST` | `/analyze` | `multipart/form-data` : `audio` (obligatoire), `reference_audio` (audio HD de référence, facultatif), `target_text`, `target_word`, `target_ipa`, `language`. |

L’API Python n’est **jamais** exposée publiquement : `docker-compose.yml` la publie uniquement sur `127.0.0.1:8001`, et le client passe systématiquement par le backend Node (`wonderword-server`) qui vérifie le JWT et applique la limite de 15 Mo.

## Réponse principale & garde-fous

Les scores `axes.articulation` et `axes.rhythm` sont des **indices pédagogiques relatifs (0–100)** et non des mesures cliniques :

- **Normalisation du conduit vocal (`estimate_vocal_tract_scale`)** : utilise $F_3$ et $F_0$ pour adapter les formants mesurés aux voix féminines et masculines avant comparaison aux prototypes vocaliques français (`/i, y, u, e, ø, o, ə, ɛ, œ, ɔ, a, ɑ/`) et allemands (`/i, ɪ, y, ʏ, u, ʊ, e, ø, o, ə, ɛ, œ, ɔ, a, ɑ/`).
- **`vowel` / `vowels`** : noyaux vocaliques détectés, ordonnés dans le sens de la lecture, avec formants normalisés, cible et distance.
- **`nasality`** : indicateur basé sur la largeur du pic $F_1$ (`bandwidthHz`). Renvoie `not_applicable` pour les voyelles orales et `inconclusive` si la mesure échoue.
- **`consonant.r`** : indices acoustiques de `/ʁ/` (taux de passage par zéro, centroïde spectral, voisement).
- **`reference` & rythme** : durée, ratio de vitesse, similarité **DTW** sur MFCC et profil de tempo en 3 tiers (début, milieu, fin), à partir du `reference_audio` HD fourni par le client ou d’un repli `espeak-ng`.
- **`axes.lexical`** : transcription ASR via **Gemini 2.5 Flash** (`GEMINI_API_KEY`) ou **Vosk** (`VOSK_MODEL_PATH`), avec calcul du taux de mots reconnus (WER). Si aucun moteur ASR n’est configuré, renvoie honnêtement `available: false` sans inventer de score.
- **Garde-fous** : un enregistrement silencieux ne génère aucune syllabe ni faux verdict de `/ʁ/` ; un extrait trop court (`< 0,9 s` ou d’une seule syllabe) marque `axes.rhythm.reliable = false` et exclut le rythme du score global.

## Développement local

```bash
python -m venv .venv-phonetics

# Windows (PowerShell)
.\.venv-phonetics\Scripts\python.exe -m pip install -r phonetics/requirements.txt
.\.venv-phonetics\Scripts\python.exe -m uvicorn app.main:app --app-dir phonetics --reload --port 8001

# Linux / macOS
.venv-phonetics/bin/pip install -r phonetics/requirements.txt
.venv-phonetics/bin/uvicorn app.main:app --app-dir phonetics --reload --port 8001
```

Le serveur Node utilise `PHONETICS_SERVICE_URL` (défaut : `http://localhost:8001`). Dans l’image Docker (`phonetics/Dockerfile`), `espeak-ng` et `ffmpeg` sont préinstallés.

## Tests unitaires (18/18)

```bash
# Windows
.\.venv-phonetics\Scripts\python.exe -m unittest discover -s phonetics/tests -v

# Linux / macOS
.venv-phonetics/bin/python -m unittest discover -s phonetics/tests -v
```

La suite vérifie 18 scénarios : filtrage passe-bande (`75–7800 Hz`) face au bruit 50 Hz, classification vocalique FR/DE, normalisation des voix féminines aiguës, exclusion des voyelles hors inventaire, nasalité, DTW, rythme, garde-fous sur clips courts et silences, alignement lexical mot à mot, synthèse coach hors ligne, comptage syllabique IPA, WER et rejet d’audio invalide.

## Variables d’environnement

| Variable | Défaut | Rôle |
| :--- | :--- | :--- |
| `PHONETICS_MAX_UPLOAD_MB` | `15` | Taille maximale d’un fichier audio. |
| `ESPEAK_BIN` | `espeak-ng` | Binaire de synthèse de secours si `reference_audio` est absent. |
| `GEMINI_API_KEY` | *(vide)* | Active l’ASR multimodal Gemini (`gemini-2.5-flash`) sur l’axe lexical. |
| `GEMINI_ASR_MODEL` | `gemini-2.5-flash` | Modèle Gemini utilisé pour la transcription vocale. |
| `VOSK_MODEL_PATH` | *(vide)* | Chemin optionnel vers un modèle Vosk hors ligne (prioritaire s’il est monté). |
| `VOSK_MODEL_LANG` | `fr` | Langue du modèle Vosk local. |

## Limites assumées & perspectives

- Les mesures acoustiques restent des **indicateurs pédagogiques** et non une évaluation clinique.
- Pour l’allemand, `/ʏ/` et `/ɪ, ʊ/` sont déjà intégrés ; la schwa vocale `/ɐ/` et les diphtongues (`/aɪ̯, aʊ̯, ɔʏ̯/`) restent des pistes d’enrichissement.
- Les prochaines étapes de recherche (alignement forcé MFA et validation sur corpus multi-locuteurs) sont synthétisées dans [`ROADMAP.md`](ROADMAP.md).
