# WonderWord-UNI — Lire, Mémoriser et Prononcer en Français & en Allemand

> **Une application web pensée pour lire des textes authentiques en français et en allemand, comprendre les mots sans quitter sa page, les mémoriser durablement dans leur phrase d’origine (FSRS-4.5) et travailler sa prononciation à l’oral (Praat / DTW).**  
> *Projet de Master en Humanités Numériques — parcours NET (Numérique : Enjeux et Technologies), Université Paris 8 (Vincennes - Saint-Denis).*

[![Carnet de Bord Final](https://img.shields.io/badge/Carnet_de_Bord-Livraison_04_Finale-53335a?style=flat-square&logo=github)](https://luisbetancourtd.github.io/WonderWord-UNI/index3.html)
[![Université Paris 8](https://img.shields.io/badge/Paris_8-Master_HN_NET-006a64?style=flat-square)](https://www.univ-paris8.fr/)
[![Application en ligne](https://img.shields.io/badge/En_ligne-wonderword.luisbetancourt.fr-ffcd11?style=flat-square)](https://wonderword.luisbetancourt.fr)

---

### 📚 Liens Rapides — Carnets de Bord & Guides

- **Carnets de Bord du projet (GitHub Pages) :**
  - [📖 Livraison 01 — Genèse & Direction Artistique](https://luisbetancourtd.github.io/WonderWord-UNI/index.html)
  - [☁️ Livraison 02 — Mise en ligne, Comptes & Bibliothèque](https://luisbetancourtd.github.io/WonderWord-UNI/index0.html)
  - [📚 Livraison 03 — Atelier de Lecture & Niveaux A1–C2](https://luisbetancourtd.github.io/WonderWord-UNI/index2.html)
  - [**🔬 Livraison 04 (Finale) — Révisions FSRS-4.5, Liaisons, Voix HD, Studio Praat & Documentation**](https://luisbetancourtd.github.io/WonderWord-UNI/index3.html)
- **Documentation complète (`docs/`) :**
  - [👩‍🎓 Guide Utilisateur (simple et pas à pas)](docs/GUIDE_UTILISATEUR.md)
  - [🚀 Guide d’Installation & de Mise en ligne](docs/GUIDE_INSTALLATION.md)
  - [🛠️ Documentation Technique](docs/DOCUMENTATION_TECHNIQUE.md)
  - [🗺️ Tous les Schémas d’Architecture et de Flux (Mermaid)](docs/ARCHITECTURE_ET_FLUX.md)

---

## 🎯 1. Pourquoi WonderWord-UNI ?

Quand on commence à lire des romans, des contes ou du théâtre en **français** ou en **allemand** (*Saint-Exupéry, Baudelaire, Voltaire, Proust, Goethe, Kafka, Schiller, Grimm*), on se heurte vite à quatre difficultés très concrètes :

1. **Chercher chaque mot casse le rythme de lecture** : quitter sa page toutes les deux phrases pour ouvrir un dictionnaire fait perdre le fil du récit.
2. **L’orthographe ne montre pas comment prononcer** : en français (lettres finales muettes, liaisons obligatoires ou interdites devant un *h aspiré*) comme en allemand (voyelles longues ou brèves, *Umlaute*, mots composés), lire en silence ne suffit pas pour savoir comment le texte sonne.
3. **Les listes de vocabulaire isolées s’oublient vite** : on retient beaucoup mieux un mot lorsqu’on le révise dans la phrase exacte où on l’a rencontré.
4. **Répéter seul à voix haute manque de repères** : sans retour visuel clair, il est difficile de savoir si nos voyelles ou notre mélodie se rapprochent d’une voix native.

**WonderWord-UNI** réunit ces quatre étapes dans un même espace calme et lisible, où **chaque nouvel utilisateur démarre avec un compte entièrement vide (0 livre, 0 carte, 0 mot lu)** :

- **Bibliothèque gratuite en français et en allemand** : accès direct à des milliers d’œuvres du domaine public (**Project Gutenberg** et **DraCor**), téléchargées intégralement et découpées proprement en chapitres.
- **Atelier de Lecture en deux modes** :
  - **1. Studio & Atelier** : collez n’importe quel texte ou glissez un fichier (`.TXT`, `.MD`, `.HTML`, `.EPUB`) pour afficher aussitôt sa prononciation, cliquer sur chaque mot, l’écouter en voix HD ou l’enregistrer dans vos livres.
  - **2. Lecteur d’Ouvrage** : pages courtes et aérées, repérage des **mots clés par niveau (A1 à C2)**, affichage des **vraies liaisons françaises (`‿`)** (en évitant plus de 150 mots à *h aspiré* comme *les harpies*), surlignages, marque-pages et **lecture audio haute définition**.
- **Vocabulaire & Révision espacée intelligente (FSRS-4.5)** : chaque mot enregistré garde la phrase du livre, propose un mode **texte à trous**, l’écoute de la phrase en voix HD et calcule la meilleure date de révision. Dès qu’un mot est bien acquis, il cesse automatiquement d’être souligné dans vos livres.
- **Studio de Prononciation & Shadowing (Praat + DTW)** : écoutez le modèle en voix HD, enregistrez votre voix avec retour du niveau micro en direct, puis visualisez simplement votre mélodie, vos mots reconnus, la clarté de vos voyelles et votre rythme, complétés par un entraînement de l’oreille sur les sons proches (*tu/tout*, *rue/roue*, *bon/banc*, *schön/schon*).

---

## 🏗️ 2. Comment fonctionne l’application ? (Schémas Mermaid)

### 2.1 Les 4 services Docker et leurs échanges

```mermaid
flowchart TB
    subgraph Browser["Navigateur de l'utilisateur"]
        SPA["Interface React 19 (Papier, Sepia, Nuit)"]
        Mic["Capture micro WAV 16 kHz et niveau sonore"]
    end

    subgraph Docker["Serveur Docker Compose (Linux)"]
        Client["wonderword-client (Nginx :3000)"]
        Server["wonderword-server (Node.js + Fastify :5000)"]
        DB[("wonderword-postgres (PostgreSQL 17)")]
        Cache[("Cache disque des voix HD")]
        Praat["wonderword-phonetics (Python + Praat :8001)"]
    end

    subgraph External["Catalogues publics et Voix IA"]
        Gut["Project Gutenberg et DraCor (FR / DE)"]
        Wikt["Wiktionary et OpenThesaurus"]
        Gemini["Google AI Studio (Voix HD et reconnaissance vocale)"]
    end

    SPA -->|"Interface web"| Client
    SPA -->|"API REST + Session JWT"| Server
    Mic -->|"Enregistrement WAV"| Server
    Server -->|"Base de donnees"| DB
    Server -->|"Audio en cache"| Cache
    Server -->|"Analyse vocale interne"| Praat
    Server -->|"Import de livres"| Gut
    Server -->|"Sens et synonymes"| Wikt
    Server -->|"Synthese vocale HD"| Gemini
    Praat -->|"Mots prononces"| Gemini
```

### 2.2 Du premier livre jusqu’au mot maîtrisé

```mermaid
flowchart LR
    NewUser(["Nouveau compte (0 livre, 0 carte)"]) --> Discover["Bibliotheque FR / DE ou Studio"]
    Discover --> Read["Lecture avec prononciation API, liaisons et voix HD"]
    Read -->|"Clic sur un mot"| Inspect["Explication simple, synonymes et ecoute"]
    Inspect -->|"Ajouter a mes cartes"| Deck["Revision espacee FSRS-4.5 en contexte"]
    Inspect -->|"Repeter a l'oral"| Lab["Studio de Shadowing (melodie, voyelles, rythme)"]
    Deck -->|"Repeter a l'oral"| Lab
    Deck -->|"21 jours d'ancrage et 4 bonnes reponses"| Master["Mot maitrise"]
    Inspect -->|"Deja connu"| Master
    Master -->|"Ne plus souligner dans les livres"| Read
```

> Pour voir les **10 schémas complets** (base de données PostgreSQL et fonctionnement détaillé de chaque écran : connexion, tableau de bord, bibliothèque, lecture, révisions, shadowing et profil), consultez [`docs/ARCHITECTURE_ET_FLUX.md`](docs/ARCHITECTURE_ET_FLUX.md).

---

## 🧪 3. À propos du lexique par niveau (A1 à C2)

Pour couvrir l’ensemble du vocabulaire d’une langue du niveau **A1 au niveau C2**, les grandes bases linguistiques (*Lexique 3.83* en français, *DeReWo* et listes du *Goethe-Institut* en allemand) rassemblent généralement **10 000 à 15 000 mots par langue**.

Dans cette version, WonderWord-UNI intègre un **échantillon représentatif de 2 810 mots fréquents** classés de A1 à C2 dans PostgreSQL (**1 894 en français** et **916 en allemand**), accompagné d’un outil léger de reconnaissance des pluriels et des conjugaisons ([`corpusMatch.ts`](client/src/lib/corpusMatch.ts)). La table `corpus_lexicon` est déjà indexée et prête à accueillir une liste complète de plus de 10 000 entrées sans rien changer au reste du code.

---

## 🚀 4. Tester ou installer le projet

### Option A — Utiliser directement la version en ligne
- Rendez-vous sur **[https://wonderword.luisbetancourt.fr](https://wonderword.luisbetancourt.fr)**  
  Inscrivez-vous par e-mail ou connectez-vous en un clic avec **Google** : votre compte s’ouvre immédiatement, vierge et prêt à l’emploi.

### Option B — Lancer le projet sur votre ordinateur avec Docker (2 commandes)
```bash
git clone https://github.com/luisbetancourtd/WonderWord-UNI.git
cd WonderWord-UNI
docker compose up -d --build
```
- **Application web** : `http://localhost:3000`
- **État du serveur API** : `http://localhost:5000/api/health`
- **État du moteur vocal Praat** : `http://localhost:5000/api/phonetics/health`

Consultez le [Guide d’Installation](docs/GUIDE_INSTALLATION.md) pour ajouter une clé `GEMINI_API_KEY` (optionnelle, pour activer les voix HD), lancer le projet sans Docker ou exécuter les tests automatiques (`15/15` tests Python sur l’analyse vocale + compilation TypeScript).

---

## 📁 5. Organisation des dossiers

```text
WonderWord-UNI/
├── index.html / index0.html / index2.html / index3.html  # Carnets de Bord (Livraisons 01 à 04)
├── docs/
│   ├── GUIDE_UTILISATEUR.md         # Mode d'emploi simple de toutes les sections (FR & DE)
│   ├── GUIDE_INSTALLATION.md        # Lancement Docker, mode développeur, tests et serveur Linux
│   ├── DOCUMENTATION_TECHNIQUE.md   # Explication claire de l'architecture et des moteurs
│   ├── ARCHITECTURE_ET_FLUX.md      # 10 diagrammes Mermaid (vue globale, BDD et écrans)
│   └── index3.html                  # Copie GitHub Pages du Carnet de Bord Final
├── client/                          # Interface React 19 + TypeScript + Tailwind CSS + Nginx
│   └── src/
│       ├── components/              # Écrans : connexion, accueil, bibliothèque, lecture, cartes, voix
│       └── lib/                     # Appels API, niveaux A1-C2, liaisons FR, audio HD et micro WAV
├── server/                          # Serveur Node.js 24 + Fastify 5 + Prisma ORM 6
│   ├── prisma/schema.prisma         # 7 tables PostgreSQL (comptes, livres, chapitres, cartes FSRS...)
│   └── src/
│       ├── routes/                  # Routes auth, livres/vocabulaire, voix TTS et phonétique
│       └── services/                # Import Gutenberg/DraCor, dictionnaire, FSRS-4.5 et cache WAV
├── phonetics/                       # Service Python 3.12 + FastAPI + Praat (parselmouth)
│   ├── app/                         # Analyse de la mélodie, des voyelles, du rythme DTW et des mots
│   └── tests/test_analysis.py       # 15 tests automatiques vérifiant la cohérence acoustique
└── docker-compose.yml               # Démarrage coordonné des 4 conteneurs et des volumes de données
```

---

## ✅ 6. Ce qui est en place & pistes pour la suite

### Fonctionnel et disponible en ligne
- [x] **4 conteneurs Docker coordonnés** (React/Nginx, Fastify/Prisma, PostgreSQL 17, Python/Praat) mis à jour automatiquement via GitHub Actions.
- [x] **Comptes utilisateurs démarrant réellement à zéro** (aucun livre ni chiffre pré-rempli, focus sur le français et l’allemand).
- [x] **Importation de livres complets** (*Project Gutenberg* & *DraCor*) avec découpage automatique en chapitres.
- [x] **Affichage des liaisons françaises réelles** (distinction *h muet* / *h aspiré*) et **filtrage des mots par niveau A1–C2**.
- [x] **Voix haute définition Gemini** mises en cache sur disque pour une réécoute instantanée.
- [x] **Révision espacée FSRS-4.5 en contexte** (texte à trous, raccourcis clavier et masquage automatique des mots acquis dans les livres).
- [x] **Studio de Shadowing avec Praat et DTW** (adaptation aux voix féminines et masculines, courbes comparatives, schéma des voyelles et entraînement de l’oreille).

### Pistes d’évolution futures
- [ ] Importer les listes complètes *Lexique 3.83* (français) et *DeReWo* (allemand) pour dépasser 10 000 mots classés par langue.
- [ ] Ajouter un alignement son par son (*Montreal Forced Aligner*) pour détailler chaque syllabe d’un mot long.
- [ ] Permettre à un enseignant ou un groupe d’étudiants de partager une liste de lectures et de notes communes.
