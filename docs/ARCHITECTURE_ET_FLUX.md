# Architecture et Schémas de Fonctionnement (Mermaid) — WonderWord-UNI

Ce document illustre visuellement comment fonctionne **WonderWord-UNI** dans son ensemble et section par section, avec des explications simples pour chaque schéma.

---

## 1. Vue d’ensemble de l’application (les 4 services et les ressources externes)

Le navigateur de l’utilisateur dialogue avec le serveur principal Node.js, qui coordonne en arrière-plan la base de données PostgreSQL, le moteur vocal Python/Praat, le catalogue de livres publics et les voix haute définition.

```mermaid
flowchart TB
    subgraph ClientBrowser["Navigateur de l'utilisateur"]
        UI["Interface React 19 (Papier, Sepia, Nuit)"]
        WebAudio["Capture micro et conversion WAV 16 kHz"]
        WebSpeech["Voix locale du navigateur (mots rapides)"]
    end

    subgraph DockerHost["Serveur Docker Compose (Linux)"]
        NginxClient["wonderword-client (Nginx :3000)"]
        FastifyAPI["wonderword-server (Node.js + Fastify :5000)"]
        PostgresDB[("wonderword-postgres (PostgreSQL 17)")]
        TTSCache[("Cache disque des voix HD (ttscache)")]
        PhoneticsLab["wonderword-phonetics (Python + Praat :8001)"]
    end

    subgraph ExternalAPIs["Catalogues ouverts et services vocaux"]
        Gutenberg["Project Gutenberg (livres complets FR / DE)"]
        DraCor["DraCor (theatre classique FR / DE)"]
        LexiconAPIs["Wiktionary et OpenThesaurus (definitions)"]
        GeminiAPI["Google AI Studio (Voix HD et reconnaissance vocale)"]
    end

    UI -->|"Chargement de l'interface"| NginxClient
    UI -->|"Requetes API securisees (JWT)"| FastifyAPI
    WebAudio -->|"Enregistrement vocal WAV"| FastifyAPI
    UI -.->|"Ecoute instantanee d'un mot"| WebSpeech

    FastifyAPI -->|"Lecture et sauvegarde"| PostgresDB
    FastifyAPI -->|"Fichiers audio WAV en cache"| TTSCache
    FastifyAPI -->|"Analyse acoustique interne"| PhoneticsLab

    FastifyAPI -->|"Import de romans"| Gutenberg
    FastifyAPI -->|"Import de pieces"| DraCor
    FastifyAPI -->|"Sens et synonymes"| LexiconAPIs
    FastifyAPI -->|"Synthese vocale HD"| GeminiAPI
    PhoneticsLab -->|"Transcription des mots prononces"| GeminiAPI
```

---

## 2. Le parcours d’apprentissage complet (du livre à la maîtrise d’un mot)

Un nouvel utilisateur démarre avec un compte vide, choisit un texte en français ou en allemand, clique sur les mots qu’il découvre pendant sa lecture, puis les révise et les prononce jusqu’à ce qu’ils soient maîtrisés et disparaissent automatiquement des soulignements.

```mermaid
flowchart LR
    Start(["Nouveau compte (0 livre, 0 carte)"]) --> Dash["1. Tableau de bord"]
    Dash --> Lib["2. Bibliotheque (Gutenberg et DraCor)"]
    Dash --> Studio["3a. Studio et Atelier (texte personnel)"]
    Lib --> BookReader["3b. Lecteur d'Ouvrage (FR et DE)"]
    Studio -->|"Enregistrer comme livre"| BookReader

    BookReader -->|"Clic sur un mot"| WordPanel["Fiche explicative et audio"]
    WordPanel -->|"Ajouter a mes cartes"| FSRS["4. Vocabulaire (revision espacee)"]
    WordPanel -->|"Repeter a l'oral"| Shadow["5. Studio de Shadowing (prononciation)"]
    FSRS -->|"Repeter a l'oral"| Shadow

    WordPanel -->|"Deja connu"| Mastered["Mot maitrise"]
    FSRS -->|"4 bonnes reponses et 21 jours min."| Mastered
    Mastered -->|"Ne plus souligner dans les livres"| BookReader
```

---

## 3. Organisation de la base de données

La base PostgreSQL sépare clairement le catalogue des livres (`BOOK` et `CHAPTER`), la bibliothèque personnelle de chaque lecteur (`USER_BOOK`), ses notes de lecture (`READER_ANNOTATION`), ses cartes de révision (`VOCABULARY_CARD`) et le lexique de référence par niveau (`CORPUS_LEXICON`).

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

## 4. Fonctionnement détaillé de chaque section

### 4.1 Inscription et connexion (`AuthView`)
Que l’utilisateur s’inscrive par e-mail ou via Google, le serveur crée une session sécurisée valable 7 jours et ouvre un espace personnel entièrement vierge.

```mermaid
flowchart TD
    Visitor(["Arrivee sur WonderWord"]) --> Choice{"Choix de connexion"}
    Choice -->|"Creer un compte"| Reg["Inscription par e-mail (mot de passe chiffre)"]
    Choice -->|"Se connecter"| Login["Verification e-mail et mot de passe"]
    Choice -->|"Continuer avec Google"| Google["Connexion rapide Google OAuth 2.0"]
    Choice -->|"Mot de passe oublie"| Forgot["Lien de reinitialisation valable 1 heure"]

    Reg --> Token["Creation du jeton de session (espace vide a 0)"]
    Login --> Token
    Google --> Token
    Forgot --> Token
    Token --> AppInit["Chargement du profil et ouverture du Tableau de bord"]
```

### 4.2 Tableau de bord (`DashboardView`)
À l’ouverture, la page récupère en parallèle les livres personnels et les cartes de vocabulaire de l’utilisateur pour afficher soit un écran de bienvenue (s’il débute), soit sa lecture en cours et ses révisions du jour.

```mermaid
flowchart LR
    Mount["Ouverture du Tableau de bord"] --> Fetch["Recuperation des livres et des cartes"]
    Fetch --> HasBooks{"Des livres ajoutes ?"}
    HasBooks -->|"Non"| EmptyHero["Accueil nouveau lecteur (boutons Decouvrir et Studio)"]
    HasBooks -->|"Oui"| ActiveBook["Carte Lecture en cours avec extrait et bouton Continuer"]

    Fetch --> DueCards["Compteur des revisions du jour"]
    DueCards -->|"Lancer la revision"| GoVocab["Ouverture directe des cartes a revoir"]
    Mount --> TipCard["Astuce prononciation (ecouter, enregistrer ou repeter)"]
```

### 4.3 Bibliothèque et importation de livres (`LibraryView`)
L’utilisateur retrouve ses ouvrages dans *Mes Livres* ou explore le catalogue gratuit *Découvrir* ; lorsqu’il clique sur *Importer*, le serveur télécharge l’œuvre complète et la découpe automatiquement en chapitres.

```mermaid
flowchart TD
    OpenLib["Ouverture de la Bibliotheque"] --> Tabs{"Onglet choisi"}
    Tabs -->|"Mes Livres"| MyLib["Affichage des livres personnels"]
    MyLib --> EmptyCheck{"Liste vide ?"}
    EmptyCheck -->|"Oui"| InviteDiscover["Invitation a ouvrir l'onglet Decouvrir"]
    EmptyCheck -->|"Non"| ReadOrRemove["Lire au chapitre en cours ou retirer le livre"]

    Tabs -->|"Decouvrir (FR et DE)"| Discover["Recherche dans Gutenberg et DraCor"]
    Discover --> ImportClick["Clic sur Importer"]
    ImportClick --> ServerImport["Telechargement du texte integral et decoupage en chapitres"]
    ServerImport --> SaveUserBook["Ajout automatique dans Mes Livres"]
    SaveUserBook --> OpenReader["Ouverture directe dans le Lecteur d'Ouvrage"]
```

### 4.4 Atelier de Lecture : Studio et Lecteur d’Ouvrage (`ReaderView`)
L’Atelier réunit deux usages : coller son propre texte pour l’étudier tout de suite (*Studio & Atelier*), ou lire un livre chapitre par chapitre avec aides à la prononciation, liaisons françaises, surlignages et écoute haute définition (*Lecteur d’Ouvrage*).

```mermaid
flowchart TD
    EnterReader["Ouverture de l'Atelier de Lecture"] --> ModeSwitch{"Mode choisi"}

    ModeSwitch -->|"1. Studio et Atelier"| InputText["Collage de texte ou import de fichier TXT, EPUB, HTML"]
    InputText --> LivePreview["Apercu en direct avec prononciation API et liaisons"]
    LivePreview -->|"Enregistrer ou Ouvrir"| SaveCustom["Sauvegarde comme nouveau livre personnel"]

    ModeSwitch -->|"2. Lecteur d'Ouvrage"| HasBook{"Livre disponible ?"}
    HasBook -->|"Non"| EmptyReader["Invitation vers le Catalogue ou le Studio"]
    HasBook -->|"Oui"| LoadChap["Chargement du chapitre en pages courtes (3 paragraphes)"]

    LoadChap --> PageDisplay["Affichage des mots cles A1-C2 (hors mots deja connus) et liaisons"]
    PageDisplay -->|"Audio V.O."| PlayHD["Lecture de la page en voix HD (0.8x, 1.0x, 1.2x)"]
    PageDisplay -->|"Clic sur un mot"| WordCard["Fiche du mot : API, synonymes simples et explication"]
    WordCard --> CardActions["Ajouter a mes cartes, Deja connu ou Repeter a l'oral"]
```

### 4.5 Vocabulaire et révision espacée (`VocabularyView`)
L’application présente les mots à revoir dans leur phrase d’origine, écoute la réponse de l’utilisateur (`À revoir`, `Difficile`, `Bien`, `Facile`), recalcule la prochaine date de révision et marque automatiquement le mot comme maîtrisé lorsqu’il est bien retenu dans le temps.

```mermaid
flowchart TD
    OpenVocab["Ouverture du Vocabulaire"] --> LoadCards["Chargement des cartes et calcul des dates du jour"]
    LoadCards --> SubView{"Onglet actif"}

    SubView -->|"Reviser"| FrontCard["Recto : mot (ou texte a trous), phrase du livre et audio HD"]
    FrontCard -->|"Afficher la reponse"| BackCard["Verso : prononciation API, explication et traduction"]
    BackCard --> Rate{"Comment vous en souvenez-vous ?"}

    Rate -->|"1. A revoir"| R1["Intervalle 10 min et retour en fin de seance"]
    Rate -->|"2. Difficile"| R2["Intervalle court (environ 12 h)"]
    Rate -->|"3. Bien"| R3["Intervalle adapte (objectif 90 pourcent de rappel)"]
    Rate -->|"4. Facile"| R4["Intervalle allonge"]

    R2 --> CheckMastery{"Au moins 4 bonnes reponses et 21 jours d'ancrage ?"}
    R3 --> CheckMastery
    R4 --> CheckMastery
    CheckMastery -->|"Oui"| Promote["Passage automatique en Mot maitrise (masque dans les livres)"]
    CheckMastery -->|"Non"| NextCard["Carte suivante puis bilan de la seance"]

    SubView -->|"Toutes mes cartes"| DeckMgr["Recherche, filtres FR/DE, ajout manuel et modification"]
```

### 4.6 Prononciation et Studio de Shadowing (`ShadowingView` + Praat)
L’utilisateur écoute d’abord le modèle en voix HD, puis enregistre sa propre voix ; le moteur Python/Praat compare les deux enregistrements pour évaluer les mots reconnus, la clarté des voyelles et le rythme de la phrase.

```mermaid
sequenceDiagram
    actor Learner as Utilisateur
    participant UI as Studio de Shadowing
    participant Mic as Micro Navigateur (WAV 16 kHz)
    participant API as Serveur Node (/api/phonetics)
    participant Praat as Service Python et Praat
    participant Gemini as Voix HD et Reconnaissance vocale

    Learner->>UI: Choisit une phrase en francais ou en allemand
    Learner->>UI: 1. Clique sur "Ecouter le modele (HD)"
    UI->>API: Demande l'audio de la phrase
    API->>Gemini: Genere la voix HD (ou lit le cache disque)
    API-->>UI: Renvoie l'audio WAV de reference

    Learner->>UI: 2. Clique sur "Enregistrer et Analyser"
    UI->>Mic: Active le micro et affiche le niveau sonore en direct
    Learner->>Mic: Prononce la phrase puis arrete l'enregistrement
    Mic-->>UI: Prepare un fichier WAV clair et verifie que le son est audible

    UI->>API: Envoie la voix de l'utilisateur et l'audio de reference
    API->>Praat: Transmet les fichiers apres verification du compte
    Praat->>Praat: Mesure la melodie, les voyelles (adaptees a la voix) et le rythme
    Praat->>Gemini: Reconnait les mots prononces
    Praat-->>API: Renvoie les scores et des conseils simples
    API-->>UI: Affiche les courbes comparatives, le schema des voyelles et les conseils
```

### 4.7 Profil, thèmes visuels et remise à zéro (`Profile` & `Topbar`)
Depuis n’importe quel écran, l’utilisateur peut changer d’ambiance visuelle (*Papier*, *Sépia*, *Nuit*) ou gérer ses préférences et réinitialiser uniquement ses propres données.

```mermaid
flowchart LR
    Topbar["Barre superieure"] --> Theme["Choix du theme : Papier clair, Sepia ou Mode Nuit"]
    Sidebar["Menu Profil et Parametres"] --> EditProfile["Mise a jour du nom et des langues (FR / DE)"]
    Sidebar --> ResetOwn["Bouton Reinitialiser ma progression"]
    ResetOwn --> DeleteScope["Suppression uniquement des livres et cartes du compte connecte"]
```
