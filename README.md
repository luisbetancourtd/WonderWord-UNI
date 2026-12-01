# WonderWord-UNI — Immersion Littéraire, FSRS-4.5 & Laboratoire Phonétique Praat

> **Plateforme Universitaire de Lecture Critique (Français & Allemand), Corpus Fréquentiel A1–C2, Répétition Espacée FSRS-4.5 en Contexte 1:1 et Laboratoire Acoustique Praat / DTW.**  
> *Projet de Master en Humanités Numériques : parcours NET (Numérique : Enjeux et Technologies) — Université Paris 8 (Vincennes - Saint-Denis).*

[![Carnet de Bord Final](https://img.shields.io/badge/Carnet_de_Bord-Livraison_04_Finale-53335a?style=flat-square&logo=github)](https://luisbetancourtd.github.io/WonderWord-UNI/index3.html)
[![Université Paris 8](https://img.shields.io/badge/Paris_8-Master_HN_NET-006a64?style=flat-square)](https://www.univ-paris8.fr/)
[![Production](https://img.shields.io/badge/Production-wonderword.luisbetancourt.fr-ffcd11?style=flat-square)](https://wonderword.luisbetancourt.fr)

---

### 📚 Navigation Rapide — Carnet de Bord & Documentation Officielle

- **Carnets de Bord Académiques (GitHub Pages) :**
  - [📖 Livraison 01 — Genèse & Direction Artistique](https://luisbetancourtd.github.io/WonderWord-UNI/index.html)
  - [☁️ Livraison 02 — Infrastructure Cloud, Auth & Bibliothèque](https://luisbetancourtd.github.io/WonderWord-UNI/index0.html)
  - [📚 Livraison 03 — Atelier de Lecture & Corpus A1–C2](https://luisbetancourtd.github.io/WonderWord-UNI/index2.html)
  - [**🔬 Livraison 04 (Finale) — FSRS-4.5, Liaisons, TTS HD & Laboratoire Praat / DTW**](https://luisbetancourtd.github.io/WonderWord-UNI/index3.html)
- **Guides Complets du Dépôt (`docs/`) :**
  - [🛠️ Documentation Technique & Scientifique](docs/DOCUMENTATION_TECHNIQUE.md)
  - [👩‍🎓 Guide Utilisateur Pas à Pas](docs/GUIDE_UTILISATEUR.md)
  - [🚀 Guide d’Installation, Tests & Déploiement Cloud](docs/GUIDE_INSTALLATION.md)
  - [🗺️ Diagrammes d’Architecture & de Flux (Mermaid)](docs/ARCHITECTURE_ET_FLUX.md)

---

## 🎯 1. Problématique & Proposition de Valeur

Lorsqu’un apprenant ou un étudiant aborde une œuvre littéraire authentique en **français (`fr`)** ou en **allemand (`de`)** (*Baudelaire, Saint-Exupéry, Voltaire, Proust, Goethe, Kafka, Schiller, Grimm*), il se heurte à **quatre ruptures cognitives** :
1. **La rupture du flux de lecture** : basculer vers un dictionnaire bilingue brise l’immersion littéraire.
2. **L’opacité grapho-phonémique** : l’orthographe française (consonnes finales muettes, *liaisons* obligatoires vs *h aspiré*) et allemande (*Umlaute*, voyelles longues/lâches, composés) masque la réalisation orale.
3. **La décontextualisation lexicale** : réviser des listes de mots hors contexte conduit à un oubli rapide.
4. **L’absence de rétroaction articulatoire objective** : répéter à voix haute sans mesure acoustique ne permet pas de corriger le timbre vocalique ($F_1/F_2$) ni la prosodie ($F_0$).

**WonderWord-UNI** unifie ces quatre dimensions au sein d’une boucle pédagogique fermée (*Aquarelle & Papier Pressé*) où **tout nouvel utilisateur démarre avec un espace personnel vierge (0 livre, 0 carte)** :

- **Bibliothèque Fédérée Franco-Allemande (+70 000 ouvrages)** : interconnexion en direct avec **Project Gutenberg** (API Gutendex + miroir académique haute disponibilité de l’Université de Waterloo) et **DraCor** (*FreDraCor* & *GerDraCor*), avec décodage UTF-8 / Windows-1252, découpage en chapitres équilibrés et auto-guérison des éditions tronquées.
- **Atelier de Lecture Critique (Double Mode)** :
  - **1. Studio & Atelier (`/reader`)** : collage avec détection de langue ou import `.TXT/.MD/.HTML/.EPUB`, tous les mots cliquables, gloses `<ruby>` API et sauvegarde sans doublon en bibliothèque.
  - **2. Lecteur d’Ouvrage (`/reader/1`)** : pagination par sous-pages, sélection dédupliquée du **Corpus Échantillon A1–C2** (max 5 mots/niveau/page), **moteur phonologique de liaison française** (*h muet* vs +150 *h aspirés*, validé sur l’intégralité des *Fleurs du Mal*), surlignage par plages exactes, signets et **lecture vocale HD Gemini** avec cache WAV persistant.
- **Vocabulaire & Mémorisation FSRS-4.5 Authentique** : modèle mathématique **DSR (Difficulty, Stability, Retrievability)** à 17 poids canoniques, **Mode Cloze (texte à trous)**, raccourcis clavier (`Espace`, `A`, `1–4`), promotion automatique au statut **`Maîtrisée ✓`** dès $S \ge 21\text{ jours}$ & $4$ rappels, et **masquage global instantané** des mots acquis dans tous les livres.
- **Laboratoire Phonétique Praat / Parselmouth & Gymnase HVPT** : capture microphone Web Audio **WAV PCM 16 kHz** avec VU-mètre temps réel, extraction Praat des formants $F_1/F_2/F_3$ (normalisés selon le conduit vocal $F_3/F_0$), découpage syllabique par creux d’intensité, alignement **DTW sur MFCC** contre la voix native Gemini HD, transcription **ASR multimodale** (*Word Error Rate*) et entraînement **HVPT 2AFC** sur paires minimales franco-allemandes.

---

## 🏗️ 2. Architecture Système & Flux Pédagogique (Mermaid)

### 2.1 Architecture Micro-Services à 4 Conteneurs Docker

```mermaid
flowchart TB
    subgraph Browser["Navigateur Client"]
        SPA["SPA React 19 + TypeScript\n(Papier, Sépia, Nuit)"]
        Mic["Web Audio API 16 kHz WAV\n+ VU-mètre RMS Temps Réel"]
    end

    subgraph Docker["Docker Compose (VM Linux Azure)"]
        Client["wonderword-client\nNginx Alpine (:3000)"]
        Server["wonderword-server\nFastify 5 + Prisma 6 (:5000)"]
        DB[("wonderword-postgres\nPostgreSQL 17 (:5432)")]
        Cache[("Volume WAV Persistant\nttscache")]
        Praat["wonderword-phonetics\nPython 3.12 + FastAPI (:8001)\nPraat / Parselmouth + DTW + espeak-ng"]
    end

    subgraph External["APIs Académiques & IA"]
        Gut["Project Gutenberg (Waterloo)\n& DraCor (FR / DE)"]
        Wikt["Wiktionary & OpenThesaurus"]
        Gemini["Google AI Studio\nGemini 2.5 Flash TTS HD & ASR"]
    end

    SPA <-->|"HTTPS"| Client
    SPA <-->|"REST + JWT"| Server
    Mic -->|"Multipart WAV"| Server
    Server <-->|"Prisma"| DB
    Server <-->|"HIT / MISS"| Cache
    Server <-->|"Proxy interne :8001"| Praat
    Server <--> Gut
    Server <--> Wikt
    Server <-->|"Voix HD WAV"| Gemini
    Praat <-->|"Transcription WER"| Gemini
```

### 2.2 Boucle d’Acquisition Lexicale & Phonétique Fermée

```mermaid
flowchart LR
    NewUser(["Inscription\n(Espace Vierge)"]) --> Discover["Bibliothèque FR / DE\nou Studio Texte Libre"]
    Discover --> Read["Lecture Critique\nCorpus A1-C2 + Liaisons + Audio HD"]
    Read -->|"Clic sur mot"| Inspect["Inspection Monolingue\nAPI + Synonymes + Définition"]
    Inspect -->|"1 clic"| Deck["Session FSRS-4.5\nFlashcards 1:1 & Mode Cloze"]
    Inspect -->|"1 clic"| Lab["Shadowing Praat / DTW\nFormants F1/F2, F0 & ASR"]
    Deck -->|"Pratiquer"| Lab
    Deck -->|"S >= 21 j & 4 rappels"| Master["Mot Maîtrisé"]
    Inspect -->|"Marquer Apprise"| Master
    Master -->|"Masqué partout"| Read
```

> Retrouvez les **9 diagrammes détaillés** (modèle `erDiagram` PostgreSQL et flux de chaque vue : Auth, Dashboard, Bibliothèque, Reader, FSRS-4.5 et séquence Praat/Shadowing) dans [`docs/ARCHITECTURE_ET_FLUX.md`](docs/ARCHITECTURE_ET_FLUX.md).

---

## 🧪 3. Note Méthodologique sur le Corpus Échantillon A1–C2

En linguistique de corpus (*Lexique 3.83* pour le français, *DeReWo / IDS Mannheim* et listes du *Goethe-Institut* pour l’allemand), une couverture fréquentielle exhaustive des niveaux **A1 à C2** requiert **10 000 à 15 000 lemmes par langue**.

WonderWord-UNI embarque un **Corpus Échantillon de Démonstration** de **2 810 lemmes gradués A1–C2** en PostgreSQL (**1 894 lemmes français** et **916 lemmes allemands** dans `corpus_lexicon`), couplé au résolveur morphologique [`corpusMatch.ts`](client/src/lib/corpusMatch.ts). Le schéma indexé (`@@unique([lemma, language])`, `@@index([language, cefrLevel])`) est prêt à ingérer directement par lot les tables intégrales *Lexique 3.83* et *DeReWo* sans changement architectural.

---

## 🚀 4. Prise en Main Rapide

### Option A — Essayer directement en ligne (Zéro installation)
- **Application en production** : [https://wonderword.luisbetancourt.fr](https://wonderword.luisbetancourt.fr)  
  Créez un compte par e-mail ou connectez-vous en 1 clic via **Google OAuth 2.0** : votre espace personnel démarre entièrement vierge.

### Option B — Lancer les 4 conteneurs en local avec Docker Compose
```bash
git clone https://github.com/luisbetancourtd/WonderWord-UNI.git
cd WonderWord-UNI
docker compose up -d --build
```
- **Interface Web** : `http://localhost:3000`
- **API Fastify** : `http://localhost:5000/api/health`
- **Santé Laboratoire Praat** : `http://localhost:5000/api/phonetics/health`

Consultez le [Guide d’Installation complet](docs/GUIDE_INSTALLATION.md) pour la configuration optionnelle de `GEMINI_API_KEY`, le développement local séparé et l’exécution des suites de tests (`15/15` tests acoustiques Python + build TypeScript stricte).

---

## 📁 5. Structure du Projet

```text
WonderWord-UNI/
├── index.html / index0.html / index2.html / index3.html  # Carnets de Bord (Livraisons 01 à 04)
├── docs/
│   ├── DOCUMENTATION_TECHNIQUE.md   # Architecture 4 conteneurs, moteurs FSRS/Praat/Liaisons & API
│   ├── GUIDE_UTILISATEUR.md         # Manuel complet d'utilisation (Français & Allemand)
│   ├── GUIDE_INSTALLATION.md        # Docker Compose, dev local, tests & CI/CD Azure
│   ├── ARCHITECTURE_ET_FLUX.md      # 9 diagrammes Mermaid complets (système, BDD & sections)
│   └── index3.html                  # Miroir GitHub Pages du Carnet de Bord Final
├── client/                          # SPA React 19 + TypeScript + Tailwind CSS + Nginx
│   └── src/
│       ├── components/              # auth, dashboard, library, reader, vocabulary, shadowing
│       └── lib/                     # api.ts, corpusMatch.ts, frenchLiaison.ts, tts.ts, phonetics.ts
├── server/                          # API Node.js 24 + Fastify 5 + Prisma ORM 6
│   ├── prisma/schema.prisma         # 7 modèles PostgreSQL (dont VocabularyCard DSR & CorpusLexicon)
│   └── src/
│       ├── routes/                  # auth.ts, books.ts, tts.ts, phonetics.ts
│       └── services/                # catalog.ts, linguistics.ts, corpusLexicon.ts, fsrs.ts, tts.ts
├── phonetics/                       # Microservice Python 3.12 + FastAPI + Praat (parselmouth)
│   ├── app/                         # main.py & analysis.py (F0, F1/F2/F3, vt_scale, DTW, ASR)
│   └── tests/test_analysis.py       # 15 tests unitaires de régression acoustique
└── docker-compose.yml               # Orchestration des 4 services + volumes pgdata & ttscache
```

---

## ✅ 6. Bilan des Réalisations & Perspectives Post-Master

### Réalisé et Déployé en Production
- [x] **Architecture complète à 4 conteneurs** (React/Nginx, Fastify/Prisma, PostgreSQL 17, Python/Praat) avec CI/CD automatisé sur VM Azure.
- [x] **Onboarding authentique sans données codées en dur** : tout nouveau compte démarre à zéro (0 livre, 0 carte, 0 mot lu).
- [x] **Bibliothèque franco-allemande intégrale** (*Gutenberg Waterloo* + *DraCor*) avec auto-guérison multi-chapitres.
- [x] **Moteur phonologique de liaison française** (*h muet* vs +150 *h aspirés*, blocages syntaxiques) et **Corpus Échantillon A1–C2**.
- [x] **Synthèse vocale neuronale HD** (`gemini-2.5-flash-preview-tts`) avec cache disque WAV persistant.
- [x] **Système complet Vocabulaire & FSRS-4.5** (courbe d’oubli DSR, Mode Cloze, promotion automatique et exclusion globale des acquis).
- [x] **Laboratoire de Shadowing Praat / DTW & Gymnase HVPT 2AFC** (normalisation du conduit vocal $F_3/F_0$, découpage syllabique, alignement DTW, ASR multimodal et trapèze vocalique SVG).

### Perspectives Post-Master
- [ ] Ingestion complète des référentiels fréquentiels *Lexique 3.83* (FR) et *DeReWo* (DE) (+10 000 lemmes/langue) dans `corpus_lexicon`.
- [ ] Alignement forcé phonème-par-phonème (*Montreal Forced Aligner*) en complément de l’alignement syllabique Praat.
- [ ] Partage collaboratif d’annotations marginales (*marginalia*) entre séminaires universitaires.
