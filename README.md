# WonderWord-UNI — Polyglotte Littéraire & Laboratoire Phonétique

> **Plateforme Universitaire de Lecture Augmentée, Corpus Fréquentiel A1–C2, Mémorisation Espacée FSRS 1:1 et Laboratoire de Shadowing.**  
> *Projet de Master en Humanités Numériques : parcours NET (Numérique : Enjeux et Technologies) — Université Paris 8 (Vincennes - Saint-Denis).*

[![Documentation](https://img.shields.io/badge/Documentation-Carnet_de_Bord-53335a?style=flat-square&logo=github)](https://luisbetancourtd.github.io/WonderWord-UNI/index2.html)
[![Université Paris 8](https://img.shields.io/badge/Paris_8-Master_HN_NET-006a64?style=flat-square)](https://www.univ-paris8.fr/)
[![Production](https://img.shields.io/badge/Production-wonderword.luisbetancourt.fr-ffcd11?style=flat-square)](https://wonderword.luisbetancourt.fr)

---

[🇫🇷 Version Française](#-version-française) | [🇪🇸 Versión en Español](#-versión-en-español) | [📖 Livraison 01](https://luisbetancourtd.github.io/WonderWord-UNI/index.html) | [☁️ Livraison 02](https://luisbetancourtd.github.io/WonderWord-UNI/index0.html) | [📚 Livraison 03 (Atelier & Corpus)](https://luisbetancourtd.github.io/WonderWord-UNI/index2.html)

---

## 🇫🇷 Version Française

### 🎯 1. Problématique & Proposition de Valeur
Lorsqu'un apprenant ou un étudiant en langues étrangères (français FLE ou allemand) aborde une œuvre littéraire authentique (*Goethe, Kafka, Saint-Exupéry, Voltaire, Zola*), il se heurte à **trois ruptures cognitives** :
1. **La rupture du flux de lecture** : chercher chaque mot inconnu dans un dictionnaire bilingue brise l'immersion littéraire.
2. **L'opacité phonétique** : l'orthographe (notamment en français avec ses lettres muettes et ses *liaisons* obligatoires `‿`, ou en allemand avec les composés et voyelles longues) ne révèle pas la prononciation réelle.
3. **La surcharge lexicale** : sans filtrage par fréquence ni mémoire des mots déjà acquis, le lecteur est submergé ou revoit sans cesse des mots qu'il maîtrise déjà.

**WonderWord-UNI** répond à cette problématique en unifiant dans une seule interface éditoriale (*Aquarelle & Papier Pressé*) :
- **Une Bibliothèque Fédérée (+70 000 ouvrages)** connectée en direct aux APIs **Project Gutenberg (Gutendex + miroir universitaire de Waterloo)** et **DraCor (FreDraCor & GerDraCor)** avec nettoyage automatique, décodage UTF-8 / Windows-1252 et découpage en chapitres équilibrés.
- **Un Atelier de Lecture Critique en Immersion Monolingue** :
  - **Surlignage par page selon un Corpus Échantillon A1–C2** : sélection dédupliquée par sous-page (jusqu'à 5 mots-clés cibles par niveau CECR sur la page active) colorée selon les 5 pigments d'art (*Sauge, Bleuet, Soleil, Prune, Terre*).
  - **Gloses phonétiques API (`<ruby><rt>`) et liaisons françaises (`‿`)** avec densité adaptative selon le seuil de rétention FSRS (`< 80%`, `< 90%`, `< 95%`, `< 98%`).
  - **Panneau d'inspection monolingue** : au clic sur un mot, affichage de **synonymes plus simples dans la même langue** et de la **définition monolingue** (via les APIs MediaWiki de *fr.wiktionary.org*, *de.wiktionary.org* et *OpenThesaurus*), avec une traduction de secours masquée par défaut.
  - **Exclusion globale des mots appris (Boucle FSRS 1:1)** : dès qu'un utilisateur marque un mot comme **« Appris / Maîtrisé »**, son lemme est mémorisé dans PostgreSQL (`status = 'mastered'`) et **cesse immédiatement d'être surligné ou cliquable sur toutes les pages, tous les chapitres et tous les livres** de cette langue.
- **Un Studio de Shadowing & Gymnase Phonétique HVPT** : écoute vocale à vitesse variable (`0.75x`, `1.0x`, `1.25x`), enregistrement micro via l'API Web Audio (`MediaRecorder`), comparaison prosodique et discrimination de paires minimales (`/y/` vs `/u/`).

---

### 🧪 2. Méthodologie du Corpus Échantillon A1–C2 & Recul Critique
> **Note méthodologique importante (Corpus Échantillon vs Corpus de Production à +10 000 lemmes) :**  
> En linguistique de corpus et en didactique des langues (référentiels *CECRL Beacco et al.*, base *Lexique 3.83* pour le français, ou *DeReWo / IDS Mannheim* et listes certifiées du *Goethe-Institut* pour l'allemand), une échelle fréquentielle complète couvrant les niveaux **A1 à C2** représente **au minimum 10 000 à 15 000 lemmes par langue**.
>
> Dans le cadre de ce projet universitaire, nous avons implémenté et documenté un **Corpus Échantillon de Démonstration (Proof-of-Concept)** composé de :
> - **2 810 lemmes gradués A1–C2** stockés et indexés dans la table PostgreSQL `corpus_lexicon` (**1 894 lemmes français** et **916 lemmes allemands** répartis sur les 6 paliers `A1`, `A2`, `B1`, `B2`, `C1`, `C2`).
> - **Un résolveur morphologique et fréquentiel côté client (`corpusMatch.ts`)** qui croise les formes fléchies (conjugaisons, pluriels, *Umlaute*, verbes forts irréguliers) avec la base PostgreSQL et applique une heuristique morpho-lexicale sur les termes littéraires hors-échantillon.
> - **Architecture prête pour le passage à l'échelle (Roadmap)** : la table `corpus_lexicon` (`@@unique([lemma, language])`, `@@index([language, cefrLevel])`) est conçue pour ingérer directement par lot CSV/JSON les **+10 000 lemmes par langue** de *Lexique 3.83* (FR) et *DeReWo* (DE) sans modifier une seule ligne de l'architecture applicative.

---

### 🏗️ 3. Architecture & Justification des Choix Technologiques

| Brique | Technologie Choisie | Pourquoi ce choix ? (Justification architecturale) |
| :--- | :--- | :--- |
| **Frontend (SPA)** | **React 19 + TypeScript + Vite + Tailwind CSS** | Le rendu mot-à-mot interactif (`<ruby><rt>`, surlignage CECR dynamique par sous-page, filtres instantanés sans rechargement) exige un DOM virtuel réactif et un typage strict. |
| **Direction Artistique** | **CSS Custom Properties + `Libre Caslon Text` & `Charis SIL`** | L'usage de variables CSS natives permet de basculer instantanément entre 3 thèmes ergonomiques (*Papier Pressé, Sépia, Nuit Profonde*). La police linguistique `Charis SIL` garantit un affichage exact de tous les symboles phonétiques API. |
| **Backend API** | **Node.js 22 + Fastify 5 + TypeScript** | Fastify offre une latence très faible et une validation JSON native idéales pour servir les chapitres, interroger en parallèle les APIs externes (Gutendex, DraCor, Wiktionary, OpenThesaurus) et gérer l'authentification JWT. |
| **Base de Données & ORM** | **PostgreSQL 17 + Prisma ORM** | Modèle relationnel robuste (`User`, `Book`, `Chapter`, `UserBook`, `ReaderAnnotation`, `VocabularyCard`, `CorpusLexicon`) garantissant la persistance de la progression, des signets, du paquet FSRS et l'exclusion globale des mots appris (`status = 'mastered'`). |
| **Audio & Voix** | **Web Speech API (`speechSynthesis`) + Web Audio (`MediaRecorder`)** | Permet une synthèse vocale multilingue (`fr-FR`, `de-DE`, `en-US`, `es-ES`, `ru-RU`) et une capture microphone directement dans le navigateur avec zéro coût d'API externe et une portabilité totale. |
| **Conteneurisation & Cloud** | **Docker Compose + Nginx + Azure Linux VM + GitHub Actions** | Garantit qu'un évaluateur peut soit tester le projet immédiatement en ligne (`https://wonderword.luisbetancourt.fr`), soit cloner et lancer les 3 services (Client Nginx, API Fastify, PostgreSQL 17) en une seule commande `docker compose up -d --build`. |

---

### 🚀 4. Portabilité, Clonage & Guide de Prise en Main

#### Option A — Test immédiat en ligne (Zéro installation)
- **Application en production (Azure Cloud)** : [https://wonderword.luisbetancourt.fr](https://wonderword.luisbetancourt.fr)
  - *Compte démo pré-configuré sur l'écran de connexion* : cliquez sur **« Remplir »** dans l'encadré *Accès Démo Évaluateur (Paris 8)* (`luis@paris8.fr` / `WonderWord2026!`) ou connectez-vous en 1 clic avec **Google OAuth 2.0**.
- **Carnet de Bord Académique (GitHub Pages)** : [https://luisbetancourtd.github.io/WonderWord-UNI/index2.html](https://luisbetancourtd.github.io/WonderWord-UNI/index2.html)

#### Option B — Clonage et lancement en local avec Docker Compose (Recommandé, 2 commandes)
Prérequis : [Docker](https://www.docker.com/) et Git installés.

```bash
# 1. Cloner le dépôt
git clone https://github.com/luisbetancourtd/WonderWord-UNI.git
cd WonderWord-UNI

# 2. Construire et démarrer les 3 conteneurs (PostgreSQL 17 + API Fastify + Client React/Nginx)
docker compose up -d --build
```
Au démarrage, le conteneur `wonderword-server` exécute automatiquement `docker-entrypoint.sh` qui synchronise le schéma Prisma (`prisma db push`), peuple le catalogue littéraire intégral (Goethe, Kafka, Saint-Exupéry, Voltaire, Verne, Baudelaire, Grimm) ainsi que le **Corpus Échantillon A1–C2 (2 810 lemmes)**, puis ouvre :
- **Interface Web** : `http://localhost:3000`
- **API REST & Healthcheck** : `http://localhost:5000/api/health`

---

### 📁 5. Organisation du Dépôt
```text
WonderWord-UNI/
├── index.html          # Livraison 01 : Genèse, Identité Aquarelle & Prototypes
├── index0.html         # Livraison 02 : Cloud Azure, Docker Compose, SSL, CI/CD & Bibliothèque
├── index2.html         # Livraison 03 : Atelier de Lecture Critique, Corpus A1-C2 & FSRS 1:1
├── docs/               # Miroir synchronisé du Carnet de Bord académique (GitHub Pages)
│   ├── assets/         # Captures d'écran haute définition des interfaces
│   └── prototype/      # 11 maquettes interactives HTML autonomes initiales
├── client/             # Application Frontend (React 19 + TypeScript + Tailwind CSS + Nginx)
│   └── src/
│       ├── components/ # AuthView, DashboardView, LibraryView, ReaderView, ShadowingView
│       └── lib/        # Client API JWT & Résolveur morphologique Corpus A1-C2 (corpusMatch.ts)
├── server/             # Backend API REST (Node.js 22 + Fastify 5 + Prisma ORM)
│   ├── prisma/         # Schéma relationnel PostgreSQL (7 modèles dont CorpusLexicon)
│   └── src/
│       ├── routes/     # Routes /api/auth et /api/books (catalogue, chapitres, FSRS, corpus)
│       └── services/   # catalog.ts (Gutendex/Waterloo/DraCor), linguistics.ts, corpusLexicon.ts
├── docker-compose.yml  # Orchestration multi-conteneurs (PostgreSQL 17, Fastify, Nginx/React)
└── README.md           # Documentation bilingue officielle du projet
```

---

### 🗺️ 6. État d'Avancement & Feuille de Route (Roadmap)

#### ✅ Fonctionnalités 100 % Opérationnelles en Production
- [x] **Livraison 01 — Conception & Prototypage** : Direction artistique *Aquarelle & Papier Pressé* et 11 maquettes HTML interactives (`index.html`).
- [x] **Livraison 02 — Infrastructure Cloud, Auth & Bibliothèque Fédérée** : Déploiement sur Azure VM + Docker Compose + SSL, authentification complète (JWT, Bcrypt, Google OAuth 2.0, Resend), interconnexion en direct avec **Project Gutenberg (miroir Waterloo)** et **DraCor** avec auto-réparation des chapitres (`index0.html`).
- [x] **Livraison 03 — Atelier de Lecture Critique, Corpus Échantillon A1–C2 & Boucle FSRS 1:1** :
  - Double mode : **1. Studio & Atelier** (analyse de texte libre et import `.TXT/.EPUB/.PDF`) et **2. Lecteur d'Ouvrage** paginé par sous-pages et chapitres.
  - **Surlignage par page du Corpus Échantillon A1–C2** (2 810 lemmes FR/DE en base + lemmatisation morphologique, dédupliqué à 5 mots-clés/niveau/page).
  - **Inspection en immersion monolingue** (synonymes plus simples et définitions Wiktionary/OpenThesaurus + traduction de secours repliable).
  - **Paquet FSRS 1:1 & Exclusion globale des mots appris** : un mot marqué « Appris » disparaît automatiquement du surlignage sur toutes les pages et tous les livres.
  - **Studio de Shadowing interactif** : synthèse vocale à tempo réglable, enregistrement microphone réel (`MediaRecorder`) et gymnase phonétique HVPT.

#### 🔭 Perspectives d'Évolution (Feuille de Route / Roadmap Post-Master)
- [ ] **Axe 1 — Passage du Corpus Échantillon (2 810 lemmes) à un Corpus Fréquentiel Complet (+10 000 lemmes/langue)** : Importation automatisée des tables complètes *Lexique 3.83* (français) et *DeReWo / DWDS* (allemand) dans la table PostgreSQL `corpus_lexicon`.
- [ ] **Axe 2 — Synthèse Vocale Neuronale (Neural TTS) & Alignement Forcé (Praat / Parselmouth)** : Remplacement de la synthèse vocale navigateur (`Web Speech API`) par un moteur neuronal serveur (Piper TTS / Azure Neural Voices) et déploiement du microservice Python `parselmouth` (moteur Praat C++) pour l'analyse acoustique temps réel des formants $F_1/F_2$.
- [ ] **Axe 3 — Dimension Sociale & Cercles de Lecture** : Partage des annotations marginales (*marginalia*) entre étudiants d'un même séminaire et salons de discussion via WebSockets.

---

## 🇪🇸 Versión en Español

### 🎯 Visión y Problemática
**WonderWord-UNI** es una plataforma universitaria de lectura literaria aumentada y laboratorio fonético desarrollada en el marco del **Máster en Humanidades Digitales (mención NET)** de la **Université Paris 8**. Resuelve la desconexión entre la lectura de obras clásicas en lengua original (francés y alemán), la adquisición de vocabulario en inmersión monolingüe y la pronunciación articulada:

1. **Biblioteca Federada (+70.000 obras)**: Conexión en vivo con **Project Gutenberg (Gutendex + espejo académico de la Universidad de Waterloo)** y **DraCor (FreDraCor & GerDraCor)** con decodificación automática UTF-8 / Windows-1252 y división en capítulos completos (ej. *Faust* con 23 capítulos íntegros, *Candide* con 28 capítulos, *Vingt Mille Lieues* con 94 capítulos).
2. **Atelier de Lecture con Corpus de Muestra A1–C2 por Página**:
   - **Resaltado deduplicado por página (`A1` a `C2`)**: En cada sub-página se seleccionan hasta 5 palabras clave por nivel CECR, coloreadas según los 5 pigmentos editoriales.
   - **Nota metodológica sobre el Corpus de Muestra**: El sistema integra un **Corpus de Muestra (*Corpus Échantillon*) de 2.810 lemas FR/DE** en PostgreSQL (`corpus_lexicon`) acompañado de un analizador morfológico (`corpusMatch.ts`). En la documentación y *Roadmap* se explicita que un corpus frecuencial completo A1–C2 abarca **mínimo 10.000 a 15.000 lemas por idioma** (*Lexique 3.83* en francés y *DeReWo / Goethe-Institut* en alemán), para cuya ingesta masiva la tabla PostgreSQL ya está indexada y preparada.
3. **Inmersión Monolingüe y Exclusión Global FSRS 1:1**:
   - Al hacer clic en una palabra resaltada, el lector muestra **sinónimos más sencillos en el mismo idioma** y su **definición monolingüe** (*Wiktionary* / *OpenThesaurus*), manteniendo la traducción en español plegada como recurso de emergencia.
   - Si el usuario marca una palabra como **« Apprise (Aprendida) »**, queda registrada en PostgreSQL (`status = 'mastered'`) y **deja de resaltarse en todas las páginas, capítulos y libros**.
