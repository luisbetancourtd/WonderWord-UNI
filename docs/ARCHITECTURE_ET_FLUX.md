# Architecture et Schémas de Fonctionnement (Mermaid) : WonderWord-UNI

Ce document présente visuellement l’évolution de **WonderWord-UNI** (de la genèse jusqu’à la version en production), son architecture technique et le fonctionnement de chaque écran.

---

## 0. Processus de création du projet (Livraisons 01 à 04)

WonderWord-UNI s’est construit en quatre livraisons successives documentées dans les Carnets de Bord (`index.html`, `index0.html`, `index2.html`, `index3.html`), des maquettes statiques jusqu’à l’application conteneurisée en production.

```mermaid
flowchart LR
    L1["Livraison 01 : Genese et Prototypes (5 Pigments, maquettes HTML, Praat)"] --> L2["Livraison 02 : Cloud et Bibliotheque (Azure, Docker, SSL, CI/CD, Gutenberg)"]
    L2 --> L3["Livraison 03 : Atelier et Corpus (Studio/Lecteur, EPUB/PDF, API ruby, A1-C2)"]
    L3 --> L4["Livraison 04 Finale : Produit Complet (Compte a 0, FSRS-4.5, Voix HD, Praat/DTW, Mobile)"]
```

---

## 1. Vue d’ensemble de l’application (les 4 services et les ressources externes)

Le navigateur de l’utilisateur (ordinateur, tablette ou mobile dès 375 px) dialogue uniquement avec Nginx et le serveur principal Node.js. Ce dernier coordonne sur le réseau privé Docker la base PostgreSQL, le moteur vocal Python/Praat, le cache disque des voix HD et les catalogues publics.

```mermaid
flowchart TB
    subgraph ClientBrowser["Navigateur de l'utilisateur (Desktop et Mobile)"]
        UI["Interface React 19 (3 themes x 3 filtres · Responsive)"]
        WebAudio["Capture micro, VU-metre et conversion WAV 16 kHz"]
        WebSpeech["Voix locale du navigateur (mots rapides et secours)"]
    end

    subgraph DockerHost["Serveur Docker Compose (VM Linux Azure)"]
        NginxClient["wonderword-client (Nginx :3000)"]
        FastifyAPI["wonderword-server (Node.js 24 + Fastify 5 :5000)"]
        PostgresDB[("wonderword-postgres (PostgreSQL 17 · 7 tables)")]
        TTSCache[("Cache disque des voix HD (ttscache)")]
        PhoneticsLab["wonderword-phonetics (Python 3.12 + Praat :8001)"]
    end

    subgraph ExternalAPIs["Catalogues ouverts et services IA"]
        Gutenberg["Project Gutenberg / Miroir Waterloo (FR / DE)"]
        DraCor["DraCor (theatre classique FR / DE)"]
        LexiconAPIs["Wiktionary et OpenThesaurus (definitions)"]
        GeminiAPI["Google AI Studio (Voix HD TTS et ASR Shadowing)"]
        ResendAPI["Resend (e-mails transactionnels optionnels)"]
    end

    UI -->|"Chargement de l'interface"| NginxClient
    UI -->|"Requetes API securisees (JWT)"| FastifyAPI
    WebAudio -->|"Enregistrement vocal WAV"| FastifyAPI
    UI -.->|"Ecoute instantanee d'un mot"| WebSpeech

    FastifyAPI -->|"Lecture et sauvegarde (Prisma)"| PostgresDB
    FastifyAPI -->|"Fichiers audio WAV en cache"| TTSCache
    FastifyAPI -->|"Analyse acoustique interne"| PhoneticsLab

    FastifyAPI -->|"Import de romans"| Gutenberg
    FastifyAPI -->|"Import de pieces"| DraCor
    FastifyAPI -->|"Sens et synonymes"| LexiconAPIs
    FastifyAPI -->|"Synthese vocale HD"| GeminiAPI
    FastifyAPI -.->|"Verification et reinitialisation"| ResendAPI
    PhoneticsLab -->|"Transcription des mots prononces"| GeminiAPI
```

---

## 2. Le parcours d’apprentissage complet (du livre à la maîtrise d’un mot)

Un nouvel utilisateur démarre avec un compte réellement vide (`0 livre`, `0 carte`, `0 mot lu`), explore la bibliothèque ou le Studio en français ou en allemand, découvre des mots en contexte, puis les révise (FSRS-4.5) et les travaille à l’oral (Praat/DTW) jusqu’à leur maîtrise globale.

```mermaid
flowchart LR
    Start(["Nouveau compte (0 livre, 0 carte, 0 mot lu)"]) --> Dash["1. Tableau de bord (Carrousel, Mot du jour A1-C2 et metriques)"]
    Dash --> Lib["2. Bibliotheque (Gutenberg et DraCor)"]
    Dash --> Studio["3a. Studio et Atelier (texte libre ou fichier)"]
    Lib --> BookReader["3b. Lecteur d'Ouvrage (FR et DE)"]
    Studio -->|"Enregistrer comme livre"| BookReader

    BookReader -->|"Clic sur un mot"| WordPanel["Fiche explicative et phrase en voix HD"]
    Dash -->|"Ajouter le Mot du jour"| FSRS["4. Vocabulaire (FSRS-4.5 en contexte)"]
    WordPanel -->|"Ajouter a mes cartes"| FSRS
    WordPanel -->|"Repeter a l'oral"| Shadow["5. Studio de Shadowing (Praat + DTW)"]
    FSRS -->|"Repeter a l'oral"| Shadow
    Dash -->|"Mot du jour : Repeter a l'oral"| Shadow

    WordPanel -->|"Deja connu"| Mastered["Mot maitrise"]
    Dash -->|"Deja connu"| Mastered
    FSRS -->|"4 bonnes reponses et 21 jours min."| Mastered
    Mastered -->|"Exclu automatiquement des soulignements et du Mot du jour"| BookReader
```

---

## 3. Organisation de la base de données (7 tables PostgreSQL)

La base PostgreSQL gérée par Prisma (`server/prisma/schema.prisma`) sépare le catalogue des œuvres (`BOOK` et `CHAPTER`), la bibliothèque personnelle (`USER_BOOK`), les marque-pages et surlignages (`READER_ANNOTATION`), les cartes de révision (`VOCABULARY_CARD`) et le lexique gradué de référence (`CORPUS_LEXICON` : 2 810 lemmes A1–C2).

```mermaid
erDiagram
    USER ||--o{ USER_BOOK : "suit"
    BOOK ||--o{ CHAPTER : "contient"
    BOOK ||--o{ USER_BOOK : "figure_dans"
    USER ||--o{ READER_ANNOTATION : "cree"
    BOOK ||--o{ READER_ANNOTATION : "porte"
    USER ||--o{ VOCABULARY_CARD : "revise"

    USER {
        string id PK
        string email UK
        string googleId UK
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
        datetime lastReadAt
    }
    READER_ANNOTATION {
        string id PK
        string userId FK
        string bookId FK
        int chapterNumber
        string type
        string selectedText
        string note
        string color
    }
    VOCABULARY_CARD {
        string id PK
        string userId FK
        string bookId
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
        string partOfSpeech
    }
```

---

## 4. Fonctionnement détaillé de chaque section

### 4.1 Inscription, connexion et sécurité (`AuthView`)
Que l’utilisateur s’inscrive par e-mail ou via Google, le serveur vérifie les identifiants (y compris `email_verified` côté Google OAuth), signe un jeton JWT valable 7 jours avec un secret propre au serveur et ouvre un espace personnel vierge. L’accès évaluateur suit un chemin plus court : un nom suffit, le compte est temporaire et son jeton dure 48 heures. Quand un jeton expire alors que l’application est ouverte, la première requête refusée (`401`) ramène l’utilisateur à l’écran de connexion avec un message.

```mermaid
flowchart TD
    Visitor(["Arrivee sur WonderWord"]) --> Choice{"Choix de connexion"}
    Choice -->|"Creer un compte"| Reg["Inscription e-mail (mot de passe chiffre Bcrypt)"]
    Choice -->|"Se connecter"| Login["Verification e-mail et mot de passe"]
    Choice -->|"Continuer avec Google"| Google["Verification du jeton Google OAuth et email_verified"]
    Choice -->|"Mot de passe oublie"| Forgot["Envoi d'un lien de reinitialisation valable 1 heure"]
    Choice -->|"Acces evaluateur (nom seul)"| Eval["Compte temporaire isole (plafond global, purge apres 48 h)"]

    Reg --> Token["Signature du jeton JWT 7 jours (espace vierge a 0)"]
    Login --> Token
    Google --> Token
    Eval --> TokenEval["Signature du jeton JWT 48 h (espace vierge a 0)"]
    Forgot -->|"Nouveau mot de passe"| Login
    Token --> AppInit["Chargement du profil et ouverture du Tableau de bord"]
    TokenEval --> AppInit
    AppInit -.->|"Jeton expire (401)"| Expired["Deconnexion propre et message sur l'ecran de connexion"]
    Expired -.-> Choice
```

### 4.2 Tableau de bord (`DashboardView`)
À l’ouverture, la page charge les livres personnels, les cartes FSRS et le corpus A1–C2 pour afficher des métriques réelles (mots lus, série de jours consécutifs, progression FR/DE), un carrousel interactif *Lecture en cours* et un *Mot du jour* pioché uniquement parmi les mots non appris.

```mermaid
flowchart LR
    Mount["Ouverture du Tableau de bord"] --> Fetch["Chargement : Mes Livres, Cartes FSRS et Corpus A1-C2"]
    Fetch --> Metrics["Calcul des metriques reelles (mots lus, serie, progression FR/DE)"]

    Fetch --> HasBooks{"Des livres ajoutes ?"}
    HasBooks -->|"Non"| EmptyHero["Accueil nouveau lecteur (Decouvrir ou Studio)"]
    HasBooks -->|"Oui"| Carousel["Carrousel Lecture en cours (auto, pause, swipe mobile)"]

    Fetch --> DueCards["Compteur des revisions du jour et acces direct"]
    Fetch --> MotJour["Mot du jour (corpus non appris · filtres FR/DE et A1-C2)"]
    MotJour -->|"Ecouter, Ajouter, Deja connu ou Repeter"| Actions["Mise a jour directe des cartes ou ouverture Shadowing"]
```

### 4.3 Bibliothèque, filtres et importation (`LibraryView` & `BookBackCoverModal`)
La Bibliothèque combine recherche en direct (`320 ms` de debounce), filtres actifs (`FR`/`DE` et niveaux `B1–C1`), puces d’auteurs rapides, tri des livres personnels et modale 4e de couverture avec extrait audio avant d’importer l’œuvre complète.

```mermaid
flowchart TD
    OpenLib["Ouverture de la Bibliotheque"] --> Search["Recherche en direct (320 ms) + filtres FR/DE et B1-C1"]
    Search --> Tabs{"Onglet choisi"}

    Tabs -->|"Mes Livres"| MyLib["Tri par Recents, Progression ou Titre"]
    MyLib --> EmptyCheck{"Liste vide ?"}
    EmptyCheck -->|"Oui"| InviteDiscover["Invitation vers Decouvrir ou Studio"]
    EmptyCheck -->|"Non"| CoverModal["4e de couverture : resume, extrait audio, chapitres ou retrait"]

    Tabs -->|"Decouvrir (FR et DE)"| Discover["Catalogue Gutenberg, Waterloo et DraCor + puces auteurs"]
    Discover --> PreviewOrImport{"Action lecteur"}
    PreviewOrImport -->|"Consulter la fiche"| CoverModal
    PreviewOrImport -->|"Importer"| ServerImport["Telechargement integral, encodage UTF-8/Win-1252 et chapitrage"]
    ServerImport --> CleanStart["Retrait des credits, page de titre et sommaire au chapitre 1"]
    CleanStart --> SaveUserBook["Ajout dans Mes Livres (compteurs de la barre laterale mis a jour)"]
    SaveUserBook -->|"Importer et Lire"| OpenReader["Ouverture directe dans le Lecteur d'Ouvrage"]
    SaveUserBook -->|"Ajouter pour plus tard"| Toast["Confirmation, le livre attend dans Mes Livres"]
```

### 4.4 Atelier de Lecture : Studio et Lecteur d’Ouvrage (`ReaderView`)
L’Atelier offre deux modes fluides sur ordinateur comme sur mobile : le *Studio & Atelier* (avec sauvegarde automatique du brouillon et bascule *Éditeur / Aperçu*) et le *Lecteur d’Ouvrage* (sous-pages de 3 paragraphes, balayage tactile, liaisons cliquables et audio HD).

```mermaid
flowchart TD
    EnterReader["Ouverture de l'Atelier de Lecture"] --> ModeSwitch{"Mode choisi"}

    ModeSwitch -->|"1. Studio et Atelier"| InputText["Texte libre ou import TXT, MD, HTML, EPUB, PDF (brouillon auto + onglets mobile)"]
    InputText --> LivePreview["Apercu API ruby, liaisons FR cliquables et audio HD"]
    LivePreview -->|"Enregistrer ou Ouvrir"| SaveCustom["Sauvegarde comme livre personnel"]

    ModeSwitch -->|"2. Lecteur d'Ouvrage"| HasBook{"Livre disponible ?"}
    HasBook -->|"Non"| EmptyReader["Invitation vers le Catalogue ou le Studio"]
    HasBook -->|"Oui"| LoadChap["Chapitre en pages de 3 paragraphes (clavier et swipe tactile)"]

    LoadChap --> PageDisplay["Mots cles A1-C2 (max 5/niveau, hors mots maitrises) + liaisons tactiles"]
    PageDisplay -->|"Audio V.O."| PlayHD["Lecture de la page en voix HD (0.8x, 1.0x, 1.2x)"]
    PageDisplay -->|"Clic sur un mot"| WordCard["Fiche mot : API, synonymes, definition et phrase en voix HD"]
    WordCard --> CardActions["Ajouter a mes cartes, Deja connu ou Repeter a l'oral"]
```

### 4.5 Vocabulaire et révision espacée (`VocabularyView`)
Les séances FSRS-4.5 proposent le filtre par langue, le mode *Texte à trous*, l’*Audio auto*, le mode *Réviser en avance* et une commande **Annuler (`Ctrl+Z`)** qui restaure exactement l’état FSRS précédent côté serveur (`/restore`).

```mermaid
flowchart TD
    OpenVocab["Ouverture du Vocabulaire"] --> LoadCards["Chargement des cartes et filtre de langue (Toutes / FR / DE)"]
    LoadCards --> SubView{"Onglet actif"}

    SubView -->|"Reviser"| HasDue{"Cartes echues aujourd'hui ?"}
    HasDue -->|"Non"| Ahead["Bilan a jour ou bouton Reviser en avance"]
    HasDue -->|"Oui"| FrontCard["Recto : mot (ou texte a trous), phrase du livre et audio HD"]
    Ahead -->|"Lancer en avance"| FrontCard

    FrontCard -->|"Espace : retourner"| BackCard["Verso : API, definition, traduction et audio auto"]
    BackCard --> Rate{"Note clavier 1 a 4"}

    Rate -->|"1. A revoir"| R1["Intervalle 10 min et retour en fin de seance"]
    Rate -->|"2. Difficile"| R2["Intervalle court (environ 12 h)"]
    Rate -->|"3. Bien"| R3["Intervalle FSRS-4.5 (objectif 90 pourcent de rappel)"]
    Rate -->|"4. Facile"| R4["Intervalle allonge"]

    R1 -.->|"Ctrl+Z : Annuler (/restore)"| FrontCard
    R2 -.->|"Ctrl+Z : Annuler (/restore)"| FrontCard
    R3 -.->|"Ctrl+Z : Annuler (/restore)"| FrontCard
    R4 -.->|"Ctrl+Z : Annuler (/restore)"| FrontCard

    R2 --> CheckMastery{"Au moins 4 bonnes reponses et 21 jours d'ancrage ?"}
    R3 --> CheckMastery
    R4 --> CheckMastery
    CheckMastery -->|"Oui"| Promote["Passage automatique en Mot maitrise (masque dans les livres)"]
    CheckMastery -->|"Non"| NextCard["Carte suivante puis bilan de la seance"]

    SubView -->|"Toutes mes cartes"| DeckMgr["Recherche, filtres FR/DE et etat, ajout manuel, edition et reinitialisation"]
```

### 4.6 Prononciation et Studio de Shadowing (`ShadowingView` + Praat)
L’utilisateur écoute d’abord la phrase modèle en voix HD, enregistre sa voix avec contrôle du niveau micro en direct, puis reçoit un diagnostic sur trois axes calculé par Python/Praat, DTW et la reconnaissance vocale Gemini 3.5 Flash. Le serveur Node refuse les textes de plus de 600 caractères et limite chaque compte à 12 analyses par minute ; le service Python refuse tout enregistrement de plus de 45 secondes avec un message explicite.

```mermaid
sequenceDiagram
    actor Learner as Utilisateur
    participant UI as Studio de Shadowing
    participant Mic as Micro Navigateur (WAV 16 kHz)
    participant API as Serveur Node (/api/phonetics)
    participant Praat as Service Python et Praat
    participant Gemini as Voix HD et Reconnaissance vocale

    Learner->>UI: Choisit une phrase FR/DE (exemple, livre, carte ou texte libre)
    Learner->>UI: 1. Clique sur "Ecouter le modele (HD)"
    UI->>API: Demande l'audio de la phrase (/api/tts/speak)
    API->>Gemini: Genere la voix HD (ou lit le cache disque)
    API-->>UI: Renvoie l'audio WAV de reference

    Learner->>UI: 2. Clique sur "Enregistrer et Analyser"
    UI->>Mic: Active le micro et affiche le VU-metre en direct
    Learner->>Mic: Prononce la phrase puis arrete l'enregistrement
    Mic-->>UI: Normalise le fichier WAV 16 kHz et verifie le signal

    UI->>API: Envoie la voix de l'utilisateur et l'audio de reference
    API->>Praat: Transmet les fichiers apres verification JWT (15 Mo, 600 caracteres, 12 analyses/min)
    Praat->>Praat: Mesure F0, voyelle focale normalisee (F3/F0), /R/, syllabes et rythme DTW (vitesse d'ecoute)
    Praat->>Gemini: Transcrit les mots prononces (Gemini 3.5 Flash ASR)
    Praat->>Gemini: Redige le retour du Coach vocal (repli local Praat hors ligne)
    Praat-->>API: Renvoie les 3 axes, courbes F0, carte vocalique et conseils
    API-->>UI: Affiche les graphiques comparatifs et les conseils pratiques
```

### 4.7 Navigation responsive, thèmes visuels et profil (`TopBar`, `RailSidebar` & `SettingsView`)
Depuis n’importe quel écran, sur bureau comme sur mobile (dès 375 px), l’utilisateur accède au tiroir de navigation, au filtre de lecture et aux réglages complets de lecture, voix HD et révisions. L’apparence se règle en deux couches : un thème d’interface (polices, formes, relief) choisi dans *Profil & Paramètres*, et un filtre de lecture posé dessus depuis la barre supérieure.

```mermaid
flowchart LR
    Shell["Interface Responsive (Desktop et Mobile iPhone SE)"] --> Topbar["Barre superieure : menu mobile, logo BookOpenText et 3 filtres rapides"]
    Topbar --> Filter["Filtre de lecture (data-filter) : Jour, Sepia doux, Nuit"]
    Shell --> Sidebar["Rail lateral / Tiroir mobile : 6 espaces et anneau d'activite"]
    Sidebar --> Settings["Profil et Parametres : nom, langues, theme, filtre, voix HD, taille texte, FSRS"]
    Settings --> Theme["Theme d'interface (data-theme) : Editorial, Kindle, Rosee"]
    Theme --> Combo["9 combinaisons appliquees avant le premier rendu"]
    Filter --> Combo
    Settings --> ResetOwn["Bouton Reinitialiser ma progression"]
    ResetOwn --> DeleteScope["Suppression uniquement des livres, notes et cartes du compte connecte"]
```

### 4.8 Connexions entre les modules (`App.tsx`)
Les écrans échangent un petit nombre d’informations. Si l’une de ces liaisons casse, l’application paraît vide ou incohérente : c’est pourquoi elles ont été vérifiées de bout en bout dans un navigateur réel (import, lecture, carte, révision, Shadowing, retrait d’un livre, expiration de session, remise à zéro).

```mermaid
flowchart TB
    subgraph Sources["Ecrans qui modifient l'etat"]
        Dash["Tableau de bord"]
        Lib["Bibliotheque"]
        Settings["Profil et Parametres"]
        Api["apiFetch (lib/api.ts)"]
    end
    App["App.tsx (etat partage)"]
    subgraph Usage["Ecrans qui l'utilisent"]
        Reader["Atelier de Lecture"]
        Vocab["Vocabulaire FSRS"]
        Shadow["Studio de Shadowing"]
        Rail["Barre laterale (livres, cartes, activite)"]
    end

    Dash -->|"Livre + chapitre a reprendre"| App
    Lib -->|"Import / retrait"| App
    Settings -->|"Reinitialisation"| App
    Api -.->|"401 : session expiree"| App
    App -->|"activeBookId, chapitre, mode"| Reader
    App -->|"refreshSidebarStats"| Rail
    Reader -->|"Carte avec phrase du livre"| Vocab
    Dash -->|"wonderword_shadowing_target"| Shadow
    Reader -->|"wonderword_shadowing_target"| Shadow
    Vocab -->|"wonderword_shadowing_target"| Shadow
    Settings -.->|"Voix, vitesse, liaisons, FSRS (localStorage)"| Reader
    Settings -.->|"Voix et vitesse"| Shadow
```
