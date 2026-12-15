<div align="center">

<img src="client/public/favicon.svg" alt="WonderWord-UNI Logo" width="76" height="76" />

# WonderWord-UNI

### *Lire des textes authentiques en français et en allemand, mémoriser le vocabulaire dans sa phrase d’origine (FSRS-4.5) et mesurer sa prononciation à l’oral (Praat / DTW).*

<p>
  <strong>Master Humanités Numériques, parcours NET (Numérique : Enjeux et Technologies)</strong><br />
  <em>Université Paris 8 Vincennes – Saint-Denis · Luis Betancourt</em>
</p>

<p>
  <a href="https://wonderword.luisbetancourt.fr">
    <img src="https://img.shields.io/badge/Application_en_ligne-wonderword.luisbetancourt.fr-ffcd11?style=for-the-badge&logo=googlechrome&logoColor=282031" alt="Application en ligne" />
  </a>
  <a href="presentation.pdf">
    <img src="https://img.shields.io/badge/Présentation_Orale-presentation.pdf-c4632f?style=for-the-badge&logo=adobeacrobatreader&logoColor=white" alt="Présentation Orale (PDF)" />
  </a>
  <a href="https://luisbetancourtd.github.io/WonderWord-UNI/index3.html">
    <img src="https://img.shields.io/badge/Carnet_de_Bord-Livraison_04_Finale-53335a?style=for-the-badge&logo=githubpages&logoColor=white" alt="Carnet de Bord Final" />
  </a>
  <a href="https://www.univ-paris8.fr/">
    <img src="https://img.shields.io/badge/Université_Paris_8-Master_HN_NET-006a64?style=for-the-badge" alt="Université Paris 8" />
  </a>
</p>

<p>
  <img src="https://img.shields.io/badge/React_19-TypeScript_·_Vite_8-282031?style=flat-square&logo=react&logoColor=61dafb" alt="React 19" />
  <img src="https://img.shields.io/badge/Node.js_24-Fastify_5_·_Prisma_6-282031?style=flat-square&logo=nodedotjs&logoColor=5fa04e" alt="Node 24" />
  <img src="https://img.shields.io/badge/PostgreSQL_17-7_Tables_·_2_810_Lemmes-282031?style=flat-square&logo=postgresql&logoColor=7b9bd1" alt="PostgreSQL 17" />
  <img src="https://img.shields.io/badge/Python_3.12-FastAPI_·_Praat_DTW-282031?style=flat-square&logo=python&logoColor=ffcd11" alt="Python 3.12" />
  <img src="https://img.shields.io/badge/Docker_Compose-4_Conteneurs_·_CI%2FCD_Azure-282031?style=flat-square&logo=docker&logoColor=2496ed" alt="Docker" />
  <img src="https://img.shields.io/badge/Tests_Praat-29%2F29_Pass-006a64?style=flat-square" alt="Tests Praat 29/29" />
</p>

<p>
  <a href="#problematique">Problématique</a> ·
  <a href="#processus-de-creation">Processus de création</a> ·
  <a href="#fonctionnalites">Fonctionnalités</a> ·
  <a href="#architecture">Architecture &amp; Choix tech</a> ·
  <a href="#demo-5-min">Démo 5 min</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#viabilite-roadmap">Limites &amp; Roadmap</a>
</p>

</div>

---

## 🧭 Accès rapide : Carnets de Bord et Documentation

| Ressource | Contenu | Lien |
| :--- | :--- | :--- |
| **🌐 Application en production** | VM Linux Azure, HTTPS, comptes vierges à `0`, **Accès évaluateur sans mot de passe (48 h)**, Google OAuth ou e-mail | [**wonderword.luisbetancourt.fr**](https://wonderword.luisbetancourt.fr) |
| **🎤 Présentation orale (PDF)** | Support de soutenance en 8 diapositives : problématique, flux complet, démo, choix techniques, limites et feuille de route | [**`presentation.pdf`**](presentation.pdf) |
| **📖 Livraison 01** | Genèse, direction artistique « Cinq Pigments », maquettes HTML et choix Praat | [Carnet 01 (`index.html`)](https://luisbetancourtd.github.io/WonderWord-UNI/index.html) |
| **☁️ Livraison 02** | VM Azure, Docker Compose, Nginx SSL, CI/CD, comptes et Bibliothèque | [Carnet 02 (`index0.html`)](https://luisbetancourtd.github.io/WonderWord-UNI/index0.html) |
| **📚 Livraison 03** | Atelier de Lecture dual, EPUB/PDF, transcription API `<ruby>` et corpus A1–C2 | [Carnet 03 (`index2.html`)](https://luisbetancourtd.github.io/WonderWord-UNI/index2.html) |
| **🔬 Livraison 04 (Finale)** | FSRS-4.5, liaisons FR, voix HD Gemini, Studio Praat/DTW, mobile et bilan final | [**Carnet 04 (`index3.html`)**](https://luisbetancourtd.github.io/WonderWord-UNI/index3.html) |
| **📘 Guides `docs/`** | [Guide Utilisateur](docs/GUIDE_UTILISATEUR.md) · [Guide d’Installation](docs/GUIDE_INSTALLATION.md) · [Documentation Technique](docs/DOCUMENTATION_TECHNIQUE.md) · [**12 Schémas Mermaid**](docs/ARCHITECTURE_ET_FLUX.md) | Dossier [`docs/`](docs/ARCHITECTURE_ET_FLUX.md) |

---

<a id="problematique"></a>
## 🎯 1. Problématique et réponse technique

Lire Baudelaire, Voltaire, Goethe ou Kafka en version originale bute vite sur quatre frictions concrètes. Quitter la page toutes les deux phrases casse la lecture. L’orthographe cache les lettres muettes, les liaisons interdites et les oppositions vocaliques. Les listes de mots isolés s’évaporent en trois jours. Répéter seul à voix haute sans repère acoustique ne corrige rien.

**WonderWord-UNI** regroupe ces quatre étapes dans une interface web utilisable du grand écran jusqu’à l’iPhone SE (`375 px`) :

| Blocage de l’apprenant | Réponse implémentée dans WonderWord-UNI |
| :--- | :--- |
| **1. Changer d’onglet pour chercher un mot rompt le récit** | Clic direct sur les mots gradués **A1–C2** (ou *Mode libre*). La fiche affiche l’API, des **synonymes plus simples dans la même langue**, une définition monolingue, la traduction repliée et l’**écoute HD de la phrase entière**. |
| **2. L’orthographe masque la prononciation réelle** | Annotations `<ruby>` réglables et **moteur phonologique des liaisons françaises (`‿`)** couvrant **305 formes et lemmes à *h aspiré*** (vérifié sur les 23 chapitres des *Fleurs du Mal*, cliquable sur mobile). |
| **3. Les listes hors contexte s’oublient vite** | **Révision espacée FSRS-4.5** liée à la **phrase exacte du livre**, texte à trous, audio HD et annulation `Ctrl+Z` (`/restore`). Dès qu’un mot atteint le statut maîtrisé, il cesse d’apparaître surligné dans les livres et dans le *Mot du jour*. |
| **4. Répéter seul à l’oral manque de repères** | **Studio de Shadowing (Python + Praat + DTW + Gemini ASR)** : écoute d’un modèle HD, capture micro WAV 16 kHz avec VU-mètre, normalisation du conduit vocal ($F_3/F_0$), carte des voyelles, courbes $F_0$ et entraînement perceptif HVPT. |

> [!IMPORTANT]
> **Aucun chiffre fictif au démarrage.** Chaque nouvel inscrit ouvre un compte vide : `0 livre`, `0 carte`, `0 mot lu`, `0 jour de série`. Chaque compteur reflète uniquement les lectures et révisions enregistrées dans PostgreSQL.

> [!NOTE]
> **Accès évaluateur.** Pour l’enseignant et les camarades de promotion, l’écran de connexion propose une entrée *Accès évaluateur · Sans mot de passe* : il suffit d’écrire son nom. Le serveur crée alors un compte temporaire isolé, vide, avec toutes les fonctions de l’application, valable 48 heures. Passé ce délai, le compte et ses données sont supprimés automatiquement. Chaque entrée ouvre un nouvel espace : une personne qui se déconnecte ne retrouve donc pas le précédent. Un plafond global (40 ouvertures par quart d’heure, 300 comptes actifs au maximum) empêche la création de comptes en boucle par un script.

---

<a id="processus-de-creation"></a>
## 🕰️ 2. Processus de création (4 Livraisons)

Le projet s’est construit en quatre livraisons successives, documentées dans les Carnets de Bord, des maquettes HTML jusqu’au déploiement Docker sur Azure :

```mermaid
flowchart LR
    L1["Livraison 01 : Genese et Prototypes (5 Pigments, maquettes HTML, Praat)"] --> L2["Livraison 02 : Cloud et Bibliotheque (Azure, Docker, SSL, CI/CD, Gutenberg)"]
    L2 --> L3["Livraison 03 : Atelier et Corpus (Studio/Lecteur, EPUB/PDF, API ruby, A1-C2)"]
    L3 --> L4["Livraison 04 Finale : Produit Complet (Compte a 0, FSRS-4.5, Voix HD, Praat/DTW, Mobile)"]
```

### Identité visuelle : les Cinq Pigments Littéraires

L’apparence repose sur deux réglages indépendants, mémorisés sur l’appareil. Le **thème d’interface** change les polices, les arrondis, les bordures et le relief : *Éditorial* (par défaut, Libre Caslon et aquarelles), *Kindle · Liseuse* (Newsreader, angles nets, aucune ombre) ou *Rosée* (Fredoka et Nunito, bordures pastel, boutons en relief). Le **filtre de lecture** (*Jour*, *Sépia doux*, *Mode Nuit*) se pose ensuite sur le thème choisi, en un clic depuis la barre supérieure. Les neuf combinaisons ont été vérifiées pour le contraste du texte. L’ensemble garde l’emblème SVG **`BookOpenText`** et cinq pigments à fonction fixe :

| Pigment | Code | Usage dans l’application |
| :--- | :--- | :--- |
| ![#53335a](https://img.shields.io/badge/Prune-%2353335a-53335a?style=flat-square) | `#53335a` | Titres éditoriaux, rail de navigation, niveaux `C1–C2` |
| ![#006a64](https://img.shields.io/badge/Sauge-%23006a64-006a64?style=flat-square) | `#006a64` | Phonétique API, courbe modèle Praat, cartes maîtrisées |
| ![#ffcd11](https://img.shields.io/badge/Soleil-%23ffcd11-ffcd11?style=flat-square) | `#ffcd11` | Repères actifs, surlignages, emblème `BookOpenText` |
| ![#c4632f](https://img.shields.io/badge/Terre-%23c4632f-c4632f?style=flat-square) | `#c4632f` | Voix de l’apprenant dans le Shadowing, alertes |
| ![#7b9bd1](https://img.shields.io/badge/Bleuet-%237b9bd1-7b9bd1?style=flat-square) | `#7b9bd1` | Niveaux intermédiaires, filtres actifs, annotations |

<details>
<summary><strong>🖼️ Voir les 4 maquettes de la Livraison 01 (base de l’application React actuelle)</strong></summary>
<br />
<table>
  <tr>
    <td align="center" width="50%">
      <img src="assets/images/dashboard-prototype.png" alt="Prototype Tableau de bord" width="100%" /><br />
      <sub><strong>1. Tableau de bord</strong> : lecture en cours, Mot du jour et compteurs</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/images/library-prototype.png" alt="Prototype Bibliothèque" width="100%" /><br />
      <sub><strong>2. Bibliothèque</strong> : catalogue franco-allemand et 4e de couverture</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="assets/images/reader-prototype.png" alt="Prototype Atelier de Lecture" width="100%" /><br />
      <sub><strong>3. Atelier de Lecture</strong> : API <code>&lt;ruby&gt;</code>, liaisons <code>‿</code> et panneau mot</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/images/shadowing-prototype.png" alt="Prototype Studio de Shadowing" width="100%" /><br />
      <sub><strong>4. Studio de Shadowing</strong> : courbes F<sub>0</sub>, carte vocalique et DTW</sub>
    </td>
  </tr>
</table>
</details>

---

<a id="fonctionnalites"></a>
## ✨ 3. Les 6 espaces de l’application

### 1. 📊 Tableau de bord (`DashboardView`)
- **Compteurs réels** : mots lus calculés d’après l’avancement des chapitres, livres actifs, série de jours consécutifs (`lastReadAt`, `createdAt`, `lastReview`) et progression par langue.
- **Carrousel « Lecture en cours »** : défilement doux, pause au survol, flèches et swipe tactile sur mobile.
- **Mot du jour relié au corpus A1–C2** : tire exclusivement un mot non appris dans la langue choisie (`FR` ou `DE`) et la tranche sélectionnée (`A1–A2`, `B1–B2`, `C1–C2`), avec écoute, ajout FSRS, marquage *Déjà connu* et envoi vers le Shadowing.

### 2. 📚 Bibliothèque franco-allemande (`LibraryView` et `BookBackCoverModal`)
- **Sources connectées** : **Project Gutenberg** (via Gutendex et le miroir rapide de Waterloo `mirror.csclub.uwaterloo.ca`) et **DraCor** (théâtre classique FR/DE).
- **Recherche et tri** : requête en direct (debounce `320 ms`), filtres `FR`/`DE` et `B1–C1`, puces d’auteurs rapides, tri de *Mes Livres* (*Récents*, *Progression*, *Titre*).
- **Modale 4e de couverture** : résumé, **écoute d’un extrait audio**, accès direct par chapitre, détection d’encodage UTF-8/Windows-1252, découpage en chapitres et auto-réparation (`healBookChaptersIfTruncated`).
- **Texte propre dès la première page** : les mentions Gutenberg, les crédits de numérisation, les notes de transcription, la page de titre et la table des matières sont retirés à l’import (`stripLeadingFrontMatter`). Un nettoyage idempotent au démarrage du serveur corrige aussi les livres importés avant ce traitement. Les textes personnels du Studio ne sont jamais modifiés.

### 3. 📖 Atelier de Lecture dual (`ReaderView`)
- **Mode 1, Studio & Atelier** : collage libre ou import `.TXT`, `.MD`, `.HTML`, `.EPUB` (et `.PDF` à texte sélectionnable), **brouillon sauvegardé en session** (`sessionStorage`), bascule mobile *Éditeur / Aperçu*, enregistrement direct dans *Mes Livres*.
- **Mode 2, Lecteur d’Ouvrage** :
  - Sous-pages de **3 paragraphes** (boutons, flèches `←`/`→` et **swipe tactile**).
  - **Repérage fréquentiel A1–C2** (plafonné à `5` mots distincts par niveau et par sous-page), *Mode libre* (tout mot cliquable) et masquage automatique des mots maîtrisés.
  - **Liaisons françaises (`‿`)** : **305 formes et lemmes à *h aspiré*** exclus (`des // harpies`, `sans // haine`), interdictions après `et`, `ou`, devant `onze` ou après inversion, info-bulles phonémiques (`/z/`, `/n/`, `/t/`, `/v/`, `/ʁ/`) au survol et au toucher.
  - **Voix HD Gemini** : 6 voix (`Aoede, Kore, Charon, Puck, Leda, Orus`), vitesses `0.8x / 1.0x / 1.2x`, **cache mémoire et disque persistant (`< 200 ms`)**, et écoute HD de la phrase contextuelle depuis la fiche mot.
  - **Marginalia en base** : surlignages à 4 couleurs et signets rattachés au chapitre et à la sous-page exacts dans PostgreSQL.

### 4. 🧠 Vocabulaire et révision espacée FSRS-4.5 (`VocabularyView`)
- **Algorithme FSRS-4.5** (modèle DSR à 17 poids dans [`fsrs.ts`](server/src/services/fsrs.ts)) : planifie la prochaine revue quand la probabilité de rappel approche **90 %** :
  $$R(t, S) = \left(1 + \frac{19}{81} \cdot \frac{t}{S}\right)^{-0.5}$$
- **Séance en contexte** : phrase exacte du livre, **Texte à trous**, **Audio auto**, écoute HD de la phrase, filtre de langue (`Toutes / FR / DE`), mode **Réviser en avance**, raccourcis clavier (`Espace`, `A`, `1–4`) et **Annuler (`Ctrl+Z` → `POST /api/books/vocabulary/:cardId/restore`)**.
- **Graduation automatique** : au bout de `4` bonnes réponses et `21 jours` de stabilité, la carte passe en **Maîtrisé ✓** et disparaît des soulignements dans tous les livres.

### 5. 🎙️ Studio de Prononciation et Shadowing (`ShadowingView` + `wonderword-phonetics`)
- **Prise de son et nettoyage DSP** : WebRTC (`autoGainControl: false`), **VU-mètre en direct**, WAV PCM mono 16 kHz, puis filtre passe-bande Praat (`75–7800 Hz`), mesure SNR/saturation et débruitage doux conditionnel avant analyse.
- **Mesures Praat (`parselmouth`)** :
  - **Normalisation du conduit vocal** (`estimate_vocal_tract_scale` par $F_3$ et $F_0$) et mesure au cœur stable des voyelles (60 % centraux) sur l’inventaire français (12 voyelles orales + nasales) et allemand (15 voyelles dont `/ʏ, ɪ, ʊ, ø, y/`).
  - **Découpage syllabique** par creux d’intensité, calcul des pauses ($\ge 250\text{ ms}$) et **DTW sur MFCC** calibré contre l’audio HD Gemini (`reference_audio`, repli `espeak-ng`).
  - **Suivi mot à mot (ASR) et Coach vocal** : transcription **Gemini 3.5 Flash** (ou Vosk local) avec mise en couleur mot par mot, puis synthèse pédagogique en langage clair (**Coach vocal Praat + IA**, avec repli local Praat hors ligne).
- **Mesures prudentes** : la voyelle focale est cherchée là où le mot cible la place, le `/ʁ/` dévoisé après une consonne sourde (*craie*, *quatre*) reste reconnu comme uvulaire, et le rythme tient compte du débit de la voix modèle. Sur un enregistrement trop court, l’axe rythmique affiche *Non noté* au lieu d’un score peu fiable.
- **Entraînement de l’oreille (HVPT)** : paires minimales (*tu/tout*, *rue/roue*, *pu/pou*, *bon/banc*, *fée/fait*, *schön/schon*). Les réponses restent verrouillées tant que le mot n’a pas été écouté.

### 6. ⚙️ Profil & Paramètres (`SettingsView`)
- **Profil** : nom affiché (1 à 60 caractères), langue maternelle (`fr`, `de`, `es`, `en`) et langue cible (`fr`, `de`), contrôlés côté serveur. Le bouton d’enregistrement reste inactif tant que rien n’a changé.
- **Apparence** : thème d’interface et filtre de lecture, avec un aperçu fidèle de chaque combinaison.
- **Lecture et révisions** : taille du texte, voix HD et vitesse (réutilisées par le Lecteur, le Vocabulaire et le Shadowing), affichage des liaisons, seuil d’annotation API, texte à trous et audio automatique par défaut.
- **Données** : remise à zéro de la progression (livres, annotations, cartes), qui vide aussi le brouillon du Studio et le mot en attente dans le Shadowing.

---

<a id="architecture"></a>
## 🏗️ 4. Architecture technique, Schémas Mermaid et Choix technologiques

### 4.1 Les 4 conteneurs Docker et l’isolation réseau

Seuls `wonderword-client` (`:3000`) et `wonderword-server` (`:5000`) sont publiés derrière Nginx HTTPS. PostgreSQL (`:5432`) et Python/Praat (`:8001`) restent confinés sur le réseau privé Docker. Fastify vérifie le JWT sur les routes privées (y compris `POST /api/tts/speak` et `POST /api/phonetics/analyze`), contrôle `email_verified` côté Google OAuth, utilise un `JWT_SECRET` généré localement sur la VM et limite chaque fichier audio à `15 Mo`. L’analyse vocale accepte au plus 600 caractères de texte et 45 secondes d’audio, avec 12 analyses par minute et par compte (réponse `429` et en-tête `Retry-After` au-delà).

Les modules restent liés entre eux par un état partagé : livre actif, chapitre, compteurs de la barre latérale, préférences et mot envoyé au Shadowing. Quand une session expire en cours d’utilisation, l’application déconnecte proprement et affiche un message, au lieu de laisser des écrans vides. Une coupure réseau ou un redémarrage du serveur produit un message clair en français. Le fichier `index.html` est servi sans cache, si bien qu’un navigateur ne garde jamais une version périmée après un déploiement.

```mermaid
flowchart TB
    subgraph Browser["Navigateur de l'utilisateur (Desktop et Mobile)"]
        SPA["Interface React 19 (3 themes x 3 filtres · Responsive)"]
        Mic["Capture micro WAV 16 kHz et VU-metre"]
    end

    subgraph Docker["Serveur Docker Compose (VM Linux Azure)"]
        Client["wonderword-client (Nginx :3000)"]
        Server["wonderword-server (Node.js 24 + Fastify 5 :5000)"]
        DB[("wonderword-postgres (PostgreSQL 17 · 7 tables)")]
        Cache[("Cache disque des voix HD (ttscache)")]
        Praat["wonderword-phonetics (Python 3.12 + Praat :8001)"]
    end

    subgraph External["Catalogues publics et services IA"]
        Gut["Project Gutenberg / Waterloo et DraCor (FR / DE)"]
        Wikt["Wiktionary et OpenThesaurus"]
        Gemini["Google AI Studio (Voix HD TTS et ASR)"]
        Resend["Resend (e-mails transactionnels)"]
    end

    SPA -->|"Interface web HTTPS"| Client
    SPA -->|"API REST + Session JWT"| Server
    Mic -->|"Enregistrement WAV 16 kHz"| Server
    Server -->|"ORM Prisma (7 tables)"| DB
    Server -->|"Audio WAV en cache (< 200 ms)"| Cache
    Server -->|"Analyse vocale interne"| Praat
    Server -->|"Import integral et chapitrage"| Gut
    Server -->|"Definitions et synonymes"| Wikt
    Server -->|"Synthese vocale HD"| Gemini
    Server -.->|"Verification et reinitialisation"| Resend
    Praat -->|"Transcription des mots prononces"| Gemini
```

### 4.2 Du compte vide au mot maîtrisé

```mermaid
flowchart LR
    NewUser(["Nouveau compte (0 livre, 0 carte, 0 mot lu)"]) --> Dash["Tableau de bord (Carrousel et Mot du jour A1-C2)"]
    Dash --> Discover["Bibliotheque FR/DE ou Studio libre"]
    Discover --> Read["Lecteur d'Ouvrage (API ruby, liaisons tactiles, voix HD)"]
    Read -->|"Clic sur un mot"| Inspect["Fiche mot : synonymes simples, definition et phrase HD"]
    Dash -->|"Ajouter le Mot du jour"| Deck["Vocabulaire FSRS-4.5 (texte a trous + Ctrl+Z)"]
    Inspect -->|"Ajouter a mes cartes"| Deck
    Inspect -->|"Repeter a l'oral"| Lab["Studio de Shadowing (Praat + DTW + ASR)"]
    Deck -->|"Repeter a l'oral"| Lab
    Dash -->|"Mot du jour : Repeter a l'oral"| Lab
    Deck -->|"21 jours d'ancrage et 4 bonnes reponses"| Master["Mot maitrise"]
    Inspect -->|"Deja connu"| Master
    Master -->|"Masque automatiquement dans tous les livres et le Mot du jour"| Read
```

> [!TIP]
> Les **12 diagrammes Mermaid** (chronologie, vue globale, schéma relationnel PostgreSQL complet à 7 tables et flux de chaque écran) sont regroupés dans [`docs/ARCHITECTURE_ET_FLUX.md`](docs/ARCHITECTURE_ET_FLUX.md).

### 4.3 Répartition exacte du corpus fréquentiel A1–C2

| Langue | A1 | A2 | B1 | B2 | C1 | C2 | Total en base |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **🇫🇷 Français (`fr`)** | 207 | 111 | 413 | 697 | 312 | 154 | **1 894 lemmes** |
| **🇩🇪 Allemand (`de`)** | 240 | 107 | 177 | 163 | 163 | 66 | **916 lemmes** |
| **Total `corpus_lexicon`** | **447** | **218** | **590** | **860** | **475** | **220** | **2 810 lemmes** |

En linguistique de corpus (*Lexique 3.83* en français, *DeReWo* en allemand), couvrir A1 à C2 demande 10 000 à 15 000 lemmes par langue. WonderWord-UNI embarque un échantillon de **2 810 lemmes** épaulé par le résolveur morphologique [`corpusMatch.ts`](client/src/lib/corpusMatch.ts). La table `corpus_lexicon` est déjà indexée (`@@index([language, cefrLevel])`) pour absorber une liste complète sans toucher au reste du code.

### 4.4 Justification des choix technologiques

Le cadre initial du cours visait un déploiement statique sur **GitHub Pages**. Nous avons gardé GitHub Pages pour les 4 Carnets de Bord (`index.html` à `index3.html`), où l’hébergement statique suffit amplement. En revanche, l’application elle-même exigeait des comptes multi-appareils, l’import de livres sans blocage CORS, la protection des clés API, un cache audio sur disque et un moteur Praat en Python. Un site statique seul bloque sur chacun de ces cinq points.

#### Comparatif des 3 architectures envisagées

| Critère | Option A : Front-end statique seul *(GitHub Pages)* | Option B : BaaS + API vocale commerciale *(Firebase / Supabase + Azure Speech)* | ✅ **Option C (retenue) : Full-stack Docker** *(React + Fastify/PostgreSQL + Python/Praat sur VM Azure)* |
| :--- | :--- | :--- | :--- |
| **Comptes et données** | `localStorage` local, perdu au changement d’appareil | Base managée rapide à lancer, mais dépendance fournisseur (*vendor lock-in*) | **PostgreSQL 17 + Prisma 6** : 7 tables relationnelles, sauvegarde et migration maîtrisées |
| **Import Gutenberg / DraCor** | Bloqué par les règles CORS du navigateur | Possible via Cloud Functions plafonnées en temps d’exécution | **Serveur Node/Fastify** : récupération complète, décodage UTF-8/Win-1252 et chapitrage |
| **Analyse vocale** | Impossible d’exécuter Praat dans un navigateur | API propriétaire payante sans accès aux formants $F_1/F_2/F_3$ | **Microservice Python + Praat (`parselmouth`)** : standard de la phonétique, open-source et gratuit |
| **Voix HD et sécurité** | Clé API exposée dans le navigateur | Facturation au volume et logique dispersée | **Clés côté serveur, cache disque WAV (`< 200 ms`)** et route `/api/tts/speak` verrouillée par JWT |
| **Coût et portabilité** | Gratuit, mais trop restreint *(gardé pour les Carnets)* | Risque de dépassement de quota et redéploiement lié à la plateforme | **0 € (*Azure for Students*)** et lancement reproductible en **2 commandes Docker** |

#### Arbitrages brique par brique

- **React 19 + TypeScript + Vite 8** *(plutôt que JS natif ou un framework SSR)* : le lecteur (`<ruby>`, surlignages, liaisons tactiles, panneau mot) et les courbes SVG manipulent un état dense. Le typage strict limite les régressions et le build final reste un dossier statique léger servi par Nginx.
- **Node.js 24 + Fastify 5 + Prisma 6** *(plutôt qu’Express ou Django)* : un seul langage TypeScript du client au serveur, gestion multipart native (`15 Mo`) et schéma SQL typé.
- **FSRS-4.5** *(plutôt que SM-2)* : à taux de rétention égal (`90 %`), FSRS-4.5 espace mieux les cartes et coupe les révisions redondantes, avec restauration d’état sur `Ctrl+Z`.
- **Service Python isolé (`wonderword-phonetics`)** *(plutôt que réécrire l’acoustique en JS)* : accès direct à `praat-parselmouth` et `numpy` derrière `127.0.0.1:8001`, sans exposer le service sur Internet.

---

<a id="demo-5-min"></a>
## 🎤 5. Démonstration guidée (5 min)

<details>
<summary><strong>▶️ Scénario pas à pas pour une présentation en direct</strong></summary>

1. **Compte vierge (`0:30`)** : ouvrir [wonderword.luisbetancourt.fr](https://wonderword.luisbetancourt.fr) et utiliser **Accès évaluateur · Sans mot de passe** (un simple nom ouvre une session temporaire isolée de 48 h, sans inscription), Google OAuth ou e-mail. Vérifier `0 livre`, `0 carte`, `0 mot lu`, tester un thème d’interface (*Éditorial / Kindle / Rosée*) avec les 3 filtres rapides (*Jour / Sépia doux / Mode Nuit*) et montrer le *Mot du jour* A1–C2.
2. **Bibliothèque (`1:00`)** : dans *Bibliothèque → Découvrir*, filtrer sur `FR` ou `DE` et `B1–C1`, ouvrir une 4e de couverture pour écouter l’extrait audio, puis cliquer sur **Importer** (*Candide*, *Les Fleurs du Mal*, *Faust* ou *Kafka*).
3. **Atelier de Lecture (`1:30`)** : isoler un niveau (`B2` ou `C1`), toucher un arc de liaison `‿` (et pointer un mot à *h aspiré* non lié), cliquer sur un mot pour écouter **la phrase entière en voix HD**, l’ajouter aux cartes, puis montrer brièvement le *Mode Studio*.
4. **Vocabulaire FSRS-4.5 (`1:00`)** : activer **Texte à trous**, écouter la phrase HD, noter une carte (`1–4`), annuler avec **`Ctrl+Z`**, puis marquer un mot *Maîtrisé* et vérifier sa disparition immédiate dans le livre.
5. **Shadowing Praat/DTW (`1:00`)** : lancer **1. Écouter le modèle (HD)**, enregistrer sa voix avec le VU-mètre, lire les 3 axes réels (mots reconnus Gemini ASR, carte vocalique normalisée, courbe $F_0$ et rythme DTW), puis finir sur l’exercice *tu / tout*.

</details>

---

<a id="installation"></a>
## 🚀 6. Installation et tests

### Lancement complet en 2 commandes (Docker)

```bash
git clone https://github.com/luisbetancourtd/WonderWord-UNI.git
cd WonderWord-UNI
# Optionnel : cp .env.example .env (pour ajouter GEMINI_API_KEY ou RESEND_API_KEY)
docker compose up -d --build
```

| Service | Adresse locale | Rôle |
| :--- | :--- | :--- |
| **Application React** | [`http://localhost:3000`](http://localhost:3000) | Interface web (Nginx) |
| **API Fastify (santé)** | [`http://localhost:5000/api/health`](http://localhost:5000/api/health) | Serveur Node.js + Prisma |
| **Moteur Praat (santé)** | [`http://localhost:5000/api/phonetics/health`](http://localhost:5000/api/phonetics/health) | Microservice Python / Praat / ASR |
| **Voix HD (statut)** | [`http://localhost:5000/api/tts/status`](http://localhost:5000/api/tts/status) | Gemini 3.8 Flash TTS + cache WAV |

> [!NOTE]
> **Clonage sans blocage :** le projet démarre sans fichier `.env` ni clé API grâce aux valeurs par défaut de [`docker-compose.yml`](docker-compose.yml), au modèle [`.env.example`](.env.example), à la synchronisation Prisma dans [`docker-entrypoint.sh`](server/docker-entrypoint.sh) et aux replis automatiques sur Web Speech API et `espeak-ng`. Renseignez `GEMINI_API_KEY` dans `.env` pour activer les 6 voix HD et la transcription ASR. Détails du mode développeur et du serveur Linux dans [`docs/GUIDE_INSTALLATION.md`](docs/GUIDE_INSTALLATION.md).

### Vérification qualité et tests automatiques

```bash
# 1. 29 tests unitaires Python / Praat (DSP 50 Hz, voyelles FR/DE, voix aiguës, /ʁ/ dévoisé, DTW, clips courts, diff lexical, coach)
python -m unittest discover -s phonetics/tests -v

# 2. Compilation TypeScript stricte et bundle Vite
npm --prefix client run build

# 3. Génération et validation du schéma Prisma (7 tables PostgreSQL)
npm --prefix server run db:generate
```

---

## 📁 7. Organisation du dépôt

```text
WonderWord-UNI/
├── presentation.pdf                 # Support de présentation orale (8 diapositives)
├── index.html / index0.html / index2.html / index3.html  # 4 Carnets de Bord (Livraisons 01 à 04)
├── assets/ & prototype/             # Maquettes HTML statiques et captures (Livraison 01)
├── docs/                            # Guides + miroir GitHub Pages synchronisé
│   ├── GUIDE_UTILISATEUR.md         # Mode d'emploi de chaque écran
│   ├── GUIDE_INSTALLATION.md        # Docker, mode dev, tests et déploiement Azure
│   ├── DOCUMENTATION_TECHNIQUE.md   # Architecture, 7 tables Prisma, moteurs et routes API
│   └── ARCHITECTURE_ET_FLUX.md      # 12 diagrammes Mermaid (genèse, architecture, BDD, vues et connexions)
├── client/                          # Frontend React 19 + TypeScript + Vite 8 + Tailwind + Nginx
│   ├── public/favicon.svg           # Emblème SVG officiel BookOpenText
│   └── src/
│       ├── components/              # Auth, BrandLogo, Layout, Dashboard, Library, Reader, Vocab, Shadowing
│       └── lib/                     # api.ts, corpusMatch.ts, frenchLiaison.ts, tts.ts, phonetics.ts
├── server/                          # Backend Node.js 24 + Fastify 5 + Prisma 6
│   ├── prisma/schema.prisma         # 7 tables PostgreSQL (users, books, chapters, user_books, annotations, cards, corpus)
│   └── src/
│       ├── routes/                  # auth.ts, books.ts, tts.ts, phonetics.ts
│       └── services/                # catalog.ts, corpusLexicon.ts, fsrs.ts, linguistics.ts, tts.ts, email.ts
├── phonetics/                       # Microservice Python 3.12 + FastAPI + Praat (parselmouth)
│   ├── app/                         # main.py, analysis.py (F0, formants normalisés, DTW, Gemini/Vosk ASR)
│   ├── tests/test_analysis.py       # 29 tests unitaires acoustiques (29/29 OK)
│   └── README.md / ROADMAP.md       # Documentation du labo vocal et feuille de route acoustique
├── .github/workflows/deploy.yml     # CI/CD automatique sur VM Azure à chaque push sur main
├── .env.example                     # Modèle de configuration prêt à copier (clés optionnelles)
└── docker-compose.yml               # Orchestration des 4 services et volumes (pgdata, ttscache)
```

---

<a id="viabilite-roadmap"></a>
## ✅ 8. Viabilité, Limites actuelles et Feuille de route

### 8.1 Livré et vérifié en production
- [x] **4 conteneurs Docker orchestrés**, déployés par GitHub Actions, avec volumes persistants (`pgdata`, `ttscache`) et sécurité renforcée (`JWT` par VM, `POST /api/tts/speak` authentifié, `email_verified` Google OAuth).
- [x] **Parcours FR / DE partant réellement de zéro** (`0 livre`, `0 carte`, `0 mot lu`).
- [x] **Interface responsive jusqu’à iPhone SE (`375 px`)** avec emblème `BookOpenText`, carrousel *Lecture en cours*, *Mot du jour* A1–C2, **3 thèmes d’interface complets** (*Éditorial, Kindle, Rosée*) combinables avec **3 filtres de lecture rapides** (*Jour, Sépia doux, Mode Nuit*), **Accès évaluateur temporaire (48 h)** et page *Profil & Paramètres* complète.
- [x] **Bibliothèque connectée** (Gutenberg/Waterloo et DraCor) : recherche live `320 ms`, filtres `FR/DE` et `B1–C1`, puces d’auteurs, tri, 4e de couverture avec extrait audio et chapitrage automatique.
- [x] **Atelier de Lecture complet** : Studio (brouillon en session, onglets mobiles) et Lecteur (swipe tactile, `305` formes *h aspiré*, liaisons tactiles `‿`, mots-clés A1–C2, voix HD Gemini en cache disque).
- [x] **Révisions FSRS-4.5 en contexte** : texte à trous, audio auto, annulation `Ctrl+Z` (`/restore`), *Réviser en avance* et masquage global des mots maîtrisés.
- [x] **Studio de Shadowing Praat + DTW + Gemini ASR & Coach** : filtre DSP (`75–7800 Hz`), mesure SNR micro, normalisation conduit vocal ($F_3/F_0$), suivi mot à mot, retour coach en langage clair, HVPT et **29/29 tests unitaires**.

### 8.2 Limites actuelles assumées

| Domaine | Limite identifiée | Atténuation déjà en place |
| :--- | :--- | :--- |
| **Couverture lexicale** | Le lexique embarqué contient **2 810 lemmes** (échantillon), loin des 10 000–15 000 lemmes d’un corpus exhaustif par langue. | Résolveur morphologique [`corpusMatch.ts`](client/src/lib/corpusMatch.ts), *Mode libre* (tout mot cliquable) et table PostgreSQL déjà indexée. |
| **Mesure acoustique** | Les scores Praat/DTW donnent des **repères pédagogiques relatifs**, sans validation clinique sur corpus annoté. En allemand, `/ɐ/` et les diphtongues (`/aɪ̯, aʊ̯, ɔʏ̯/`) restent à traiter en trajectoires. | Normalisation $F_3/F_0$, garde-fous anti-silence et clips courts, libellés explicites sur la nature heuristique des scores. |
| **Quotas API externes** | Les voix HD Gemini et l’ASR dépendent des plafonds gratuits de Google AI Studio. | Cache mémoire + disque (`ttscache`, `< 200 ms`), route `/api/tts/speak` sous JWT, repli automatique sur Web Speech API, `espeak-ng` et Vosk local. |
| **Fichiers PDF** | L’import dans le Studio lit uniquement les `.PDF` à texte sélectionnable, pas les scans image. | Prise en charge native de `.TXT`, `.MD`, `.HTML`, `.EPUB` et du collage direct. |

### 8.3 Feuille de route (Roadmap)

| Horizon | Chantiers prévus | Effet attendu |
| :--- | :--- | :--- |
| **Court terme** *(1–2 mois)* | • Importer *Lexique 3.83* (FR) et *DeReWo* (DE) (`> 10 000` lemmes/langue)<br />• Ajouter `/ɐ/` et les diphtongues allemandes en trajectoires $F_1/F_2$<br />• Exporter/importer les cartes (`.csv` et Anki `.apkg`) | Couverture lexicale complète et échange direct avec les outils déjà utilisés par les étudiants. |
| **Moyen terme** *(3–6 mois)* | • Alignement forcé phonème par phonème (*Montreal Forced Aligner*)<br />• Indice de confiance (`0–1`) avec abstention explicite en milieu bruité<br />• OCR optionnel pour les PDF scannés | Diagnostic syllabe par syllabe plus fin et moins de faux verdicts sur micro de portable. |
| **Long terme** *(Recherche et cours)* | • Validation sur corpus multi-locuteurs annoté (ICC, matrice de confusion, voir [`phonetics/ROADMAP.md`](phonetics/ROADMAP.md))<br />• Espaces classe / séminaire : listes de lectures et annotations partagées | Seuils acoustiques calibrés sur données réelles et usage en cours de FLE / DaF. |

---

<div align="center">
  <sub>
    <strong>WonderWord-UNI</strong> · Master Humanités Numériques (Parcours NET) · Université Paris 8 Vincennes – Saint-Denis<br />
    Luis Betancourt · <a href="https://wonderword.luisbetancourt.fr">wonderword.luisbetancourt.fr</a>
  </sub>
</div>
