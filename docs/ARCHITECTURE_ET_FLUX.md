# Diagrammes d’Architecture & de Flux (Mermaid) — WonderWord-UNI

Ce document regroupe les diagrammes **Mermaid** de l’architecture globale, du modèle de données et des flux fonctionnels de chaque module de **WonderWord-UNI** (Français & Allemand).

---

## 1. Architecture Système Globale (4 Conteneurs & APIs Externes)

```mermaid
flowchart TB
    subgraph ClientBrowser["Navigateur Web (Utilisateur)"]
        UI["SPA React 19 + TypeScript\n(3 Thèmes : Papier, Sépia, Nuit)"]
        WebAudio["Web Audio API + MediaRecorder\n(VU-mètre RMS & Encodage WAV 16 kHz)"]
        WebSpeech["Web Speech API\n(Mots isolés 0 ms & Secours)"]
    end

    subgraph DockerHost["Infrastructure Docker Compose (Azure Linux VM)"]
        NginxClient["wonderword-client\n(Nginx Alpine :3000)"]
        FastifyAPI["wonderword-server\n(Node.js 24 + Fastify 5 + Prisma :5000)"]
        PostgresDB[("wonderword-postgres\nPostgreSQL 17 (:5432)\n7 Tables + Index FSRS & CECR")]
        TTSCache[("Volume Persistant\nttscache (/app/tts-cache)")]
        PhoneticsLab["wonderword-phonetics\n(Python 3.12 + FastAPI :8001)\nPraat / Parselmouth + DTW + espeak-ng"]
    end

    subgraph ExternalAPIs["Ressources & APIs Externes"]
        Gutenberg["Project Gutenberg\n(Gutendex + Miroir Waterloo)"]
        DraCor["DraCor API\n(FreDraCor FR & GerDraCor DE)"]
        LexiconAPIs["Wiktionary MediaWiki &\nOpenThesaurus (FR / DE)"]
        GeminiAPI["Google AI Studio API\n(Gemini 2.5 Flash TTS HD & ASR)"]
    end

    UI <-->|"HTTPS JSON / Audio WAV"| NginxClient
    WebAudio -->|"Multipart WAV 16 kHz"| FastifyAPI
    UI <-->|"REST API + JWT"| FastifyAPI
    UI -.->|"Clic mot rapide"| WebSpeech

    FastifyAPI <-->|"Prisma ORM"| PostgresDB
    FastifyAPI <-->|"Lecture / Écriture WAV"| TTSCache
    FastifyAPI <-->|"Proxy interne HTTP :8001"| PhoneticsLab

    FastifyAPI <-->|"Import intégral UTF-8"| Gutenberg
    FastifyAPI <-->|"Import théâtre TEI"| DraCor
    FastifyAPI <-->|"Définitions & Synonymes"| LexiconAPIs
    FastifyAPI <-->|"Synthèse vocale HD"| GeminiAPI
    PhoneticsLab <-->|"Transcription ASR (WER)"| GeminiAPI
```

---

## 2. Parcours Utilisateur Global (Boucle Pédagogique Fermée 1:1)

```mermaid
flowchart LR
    Start(["Nouvel Utilisateur\n(Compte Vierge : 0 livre, 0 carte)"]) --> Dash["1. Tableau de Bord\n(Suivi & Objectifs FR / DE)"]
    Dash --> Lib["2. Bibliothèque\n(Import Gutenberg / DraCor)"]
    Dash --> Studio["3a. Studio & Atelier\n(Texte libre / EPUB / TXT)"]
    Lib --> BookReader["3b. Lecteur d'Ouvrage\n(Corpus A1-C2 & Liaisons FR)"]
    Studio -->|"Enregistrer"| BookReader

    BookReader -->|"Clic sur mot cible"| WordPanel["Inspection Monolingue\n(API, Synonymes, Audio)"]
    WordPanel -->|"Ajouter 1:1"| FSRS["4. Vocabulaire & FSRS-4.5\n(Flashcards, Cloze, Courbe DSR)"]
    WordPanel -->|"Pratiquer"| Shadow["5. Studio de Shadowing\n(Praat F1/F2, F0, DTW, HVPT)"]
    FSRS -->|"Pratiquer"| Shadow

    WordPanel -->|"Marquer Apprise"| Mastered["Statut : Maîtrisée\n(S >= 21 j ou validation directe)"]
    FSRS -->|"4 rappels & S >= 21 j"| Mastered
    Mastered -->|"Exclusion globale temps réel"| BookReader
```

---

## 3. Modèle Relationnel des Données (`erDiagram`)

```mermaid
erDiagram
    USER ||--o{ USER_BOOK : "possede"
    BOOK ||--o{ CHAPTER : "contient"
    BOOK ||--o{ USER_BOOK : "est_lu_dans"
    USER ||--o{ READER_ANNOTATION : "annote"
    BOOK ||--o{ READER_ANNOTATION : "recoit"
    USER ||--o{ VOCABULARY_CARD : "revise_fsrs"

    USER {
        string id PK
        string email UK
        string displayName
        string nativeLang
        string targetLang
        boolean isVerified
    }
    BOOK {
        string id PK
        string slug UK
        string title
        string author
        string language
        string cefrLevel
        int totalChapters
        int totalWords
    }
    CHAPTER {
        string id PK
        string bookId FK
        int number
        string title
        text contentHtml
        int wordCount
    }
    USER_BOOK {
        string id PK
        string userId FK
        string bookId FK
        int currentChapter
        float progressPercent
        string status
    }
    VOCABULARY_CARD {
        string id PK
        string userId FK
        string word
        string ipa
        string language
        string status
        float stability
        float difficulty
        int reps
        int lapses
        datetime nextReview
    }
    CORPUS_LEXICON {
        string id PK
        string lemma
        string language
        string cefrLevel
    }
```

---

## 4. Flux par Section de l’Application

### 4.1 Authentification & Initialisation (`AuthView`)

```mermaid
flowchart TD
    Visitor(["Visiteur sur WonderWord"]) --> Choice{"Mode de connexion"}
    Choice -->|"Inscription Email"| Reg["POST /api/auth/register\n(Hachage Bcrypt + Email Resend)"]
    Choice -->|"Connexion Email"| Login["POST /api/auth/login"]
    Choice -->|"Google OAuth 2.0"| Google["POST /api/auth/google\n(Validation jeton Google)"]
    Choice -->|"Mot de passe oublié"| Forgot["POST /api/auth/forgot-password\n-> Lien token 1h -> reset-password"]

    Reg --> Token["Émission JWT (7 jours)\nEspace vierge : 0 livre, 0 carte"]
    Login --> Token
    Google --> Token
    Forgot --> Token
    Token --> AppInit["Chargement /auth/me + /my-library + /vocabulary\nRedirection vers Tableau de Bord"]
```

### 4.2 Tableau de Bord (`DashboardView`)

```mermaid
flowchart LR
    Mount["Ouverture Tableau de Bord"] --> Fetch["Appels parallèles :\nGET /books/my-library\nGET /books/vocabulary"]
    Fetch --> HasBooks{"Livres dans\nMes Livres ?"}
    HasBooks -->|"Non (Nouvel utilisateur)"| EmptyHero["Carte d'accueil vierge\n(0 mot lu, 0 chap. FR/DE)\nBoutons : Découvrir / Studio"]
    HasBooks -->|"Oui"| ActiveBook["Carte Lecture en Cours\n(Progression %, Extrait Ruby IPA,\nBouton Continuer au chapitre actif)"]

    Fetch --> FSRSWidget["Widget Cartes du Jour FSRS-4.5\n(Calcul exact des cartes dues isDue)"]
    FSRSWidget -->|"Clic"| GoVocab["Navigation vers Session FSRS"]
    Mount --> MotJour["Mot du Jour (Liaison FR)\nÉcoute / Ajout FSRS / Shadowing"]
```

### 4.3 Bibliothèque & Importation Intégrale (`LibraryView`)

```mermaid
flowchart TD
    OpenLib["Ouverture Bibliothèque"] --> Tabs{"Onglet sélectionné"}
    Tabs -->|"Mes Livres"| MyLib["GET /api/books/my-library\n(Filtre strict utilisateur)"]
    MyLib --> EmptyCheck{"Aucun livre ?"}
    EmptyCheck -->|"Oui"| InviteDiscover["État vide -> Basculer vers Découvrir"]
    EmptyCheck -->|"Non"| SelectBook["Clic Lire -> Ouvre Lecteur au chapitre sauvegardé\nClic Retirer -> DELETE /remove-from-library"]

    Tabs -->|"Découvrir (FR / DE)"| Discover["GET /api/books/discover\n(Patrimoine + Gutendex + DraCor)"]
    Discover --> ImportClick["Clic Importer un ouvrage"]
    ImportClick --> ServerImport["POST /api/books/import\n1. Téléchargement miroir Waterloo / DraCor\n2. Décodage UTF-8 / Windows-1252\n3. Découpage en chapitres équilibrés\n4. Classification CECR"]
    ServerImport --> UpsertUserBook["Création Book + Chapters + UserBook"]
    UpsertUserBook --> OpenInReader["Ouverture directe dans le Lecteur d'Ouvrage"]
```

### 4.4 Atelier & Lecteur d’Ouvrage (`ReaderView` — Modes 1 & 2)

```mermaid
flowchart TD
    EnterReader["Entrée Atelier de Lecture"] --> ModeSwitch{"Mode actif"}

    ModeSwitch -->|"1. Studio & Atelier"| InputText["Saisie / Collage (Auto-détection FR/DE)\nou Import .TXT / .HTML / .EPUB / .PDF"]
    InputText --> LiveRender["Rendu Papier Aquarelle temps réel\n(Tous les mots cliquables + Ruby IPA + Liaisons FR)"]
    LiveRender -->|"Enregistrer / Ouvrir"| SaveCustom["POST /api/books/custom\nAjout immédiat à Mes Livres"]

    ModeSwitch -->|"2. Lecteur d'Ouvrage"| HasBook{"Livre personnel\nsélectionné ?"}
    HasBook -->|"Non (0 livre)"| EmptyReader["État vide : Invitation vers\nCatalogue FR/DE ou Studio"]
    HasBook -->|"Oui"| LoadChap["GET /books/:id/chapters/:num\nAuto-guérison si texte tronqué\nPagination en sous-pages (3 paragr.)"]

    LoadChap --> PageEngine["Moteur de Rendu par Sous-Page :\n1. Sélection dédupliquée Corpus A1-C2 (max 5/niveau)\n2. Exclusion globale des lemmes status=mastered\n3. Calcul Liaisons FR (h muet vs +150 h aspirés)\n4. Surlignages exacts par plages d'indices"]

    PageEngine -->|"Audio V.O."| NeuralTTS["POST /api/tts/speak (Gemini HD)\nCache disque WAV -> Lecture 0.8x/1.0x/1.2x"]
    PageEngine -->|"Clic sur un mot"| Inspect["POST /api/books/analyze-word\nSynonymes immersifs + Définition + API"]
    Inspect --> Actions["Actions 1 clic :\n- Ajouter au paquet FSRS\n- Marquer Apprise (masquer partout)\n- Envoyer au Shadowing"]
```

### 4.5 Vocabulaire & Planificateur FSRS-4.5 (`VocabularyView`)

```mermaid
flowchart TD
    OpenVocab["Ouverture Vocabulaire & FSRS"] --> LoadCards["GET /api/books/vocabulary\nCalcul serveur : retrievability R(t),\nisDue et aperçu des 4 intervalles"]
    LoadCards --> SubView{"Onglet actif"}

    SubView -->|"Session FSRS (Flashcards 1:1)"| Queue{"Cartes dues\n(ou Révision en avance)"}
    Queue --> FrontCard["Recto de la Carte :\nMot (ou [ ... ] en Mode Cloze)\nPhrase littéraire + Audio Mot & Phrase HD"]
    FrontCard -->|"Espace / Clic"| BackCard["Verso de la Carte :\nAPI + Définition immersive + Traduction secours"]
    BackCard --> Rate{"Évaluation rappel\nTouches 1 à 4"}

    Rate -->|"[1] À revoir"| R1["POST .../review (rating=1)\nLapse + Intervalle 10 min\nRéinsertion en fin de session"]
    Rate -->|"[2] Difficile"| R2["POST .../review (rating=2)\nIntervalle 12 h / court"]
    Rate -->|"[3] Bien"| R3["POST .../review (rating=3)\nIntervalle optimal R=90%"]
    Rate -->|"[4] Facile"| R4["POST .../review (rating=4)\nBonus de stabilité S"]

    R2 --> CheckMastery{"S >= 21 jours\net reps >= 4 ?"}
    R3 --> CheckMastery
    R4 --> CheckMastery
    CheckMastery -->|"Oui"| Promote["Promotion automatique : Maîtrisée\n(Masquée dans tous les livres)"]
    CheckMastery -->|"Non"| NextCard["Carte suivante -> Bilan de session"]

    SubView -->|"Gestion du Paquet"| DeckMgr["Recherche, Filtres FR/DE & Statuts,\nAjout manuel auto-analysé, Édition,\nRéinitialisation FSRS & Révision ciblée"]
```

### 4.6 Laboratoire Phonétique & Shadowing (`ShadowingView` + Praat)

```mermaid
sequenceDiagram
    actor Learner as Apprenant
    participant UI as ShadowingView (React)
    participant WebAudio as Web Audio (16 kHz WAV)
    participant API as Fastify (/api/phonetics)
    participant Praat as Microservice Python (Praat)
    participant Gemini as Google AI Studio (TTS / ASR)

    Learner->>UI: Choisit un extrait FR/DE (ou envoie depuis le Lecteur)
    Learner->>UI: 1. Clique "Écouter le Natif (HD)"
    UI->>API: POST /api/tts/speak (Kore / Aoede...)
    API->>Gemini: Synthèse vocale HD (ou HIT cache WAV)
    API-->>UI: Blob WAV 24 kHz (conservé en mémoire comme référence)

    Learner->>UI: 2. Clique "Enregistrer & Analyser"
    UI->>WebAudio: Démarre MediaRecorder + VU-mètre RMS temps réel
    Learner->>WebAudio: Lit la phrase à voix haute puis arrête
    WebAudio-->>UI: Rééchantillonnage 16 kHz mono + Normalisation gain + Garde-fou micro muet

    UI->>API: POST /api/phonetics/analyze (audio.wav + reference-gemini.wav + cible IPA)
    API->>Praat: Proxy Multipart sécurisé (JWT vérifié)
    Praat->>Praat: Extraction F0, Intensité, F1/F2/F3 + Normalisation conduit vocal (F3/F0)
    Praat->>Praat: Découpage syllabique par creux d'intensité + Alignement DTW sur MFCC
    Praat->>Gemini: Transcription ASR multimodale (thinkingBudget=0) -> Calcul WER
    Praat-->>API: JSON complet (tracks, vowels, r, nasality, DTW, lexical, advice)
    API-->>UI: Diagnostic 3 Axes + Courbe SVG F0/Intensité + Trapèze Vocalique F1/F2
```
