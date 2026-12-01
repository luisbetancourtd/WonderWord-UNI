# Documentation Technique — WonderWord-UNI

> **Projet de Master Humanités Numériques (Parcours NET) — Université Paris 8**  
> **Langues principales :** Français (`fr`) & Allemand (`de`)  
> **Application en ligne :** [https://wonderword.luisbetancourt.fr](https://wonderword.luisbetancourt.fr)

Ce document présente de façon claire comment **WonderWord-UNI** est construit sous le capot : ses 4 services Docker, sa base de données, et le fonctionnement concret de la lecture, des révisions FSRS et de l’analyse vocale Praat.

---

## 1. Vue d’ensemble : 4 services qui travaillent ensemble

L’application est découpée en **4 conteneurs Docker** reliés par un réseau interne privé (`wonderword-network` dans [`docker-compose.yml`](../docker-compose.yml)) :

| Conteneur | Technologies utilisées | Port | Son rôle concret |
| :--- | :--- | :--- | :--- |
| `wonderword-client` | React 19, TypeScript, Vite 8, Tailwind CSS, Nginx | `3000` | L’interface web utilisée dans le navigateur : affichage des livres, prononciation au-dessus des mots (`<ruby>`), capture du micro en WAV 16 kHz et tracé des courbes vocales en SVG. |
| `wonderword-server` | Node.js 24, Fastify 5, Prisma ORM 6, JWT | `5000` | Le cœur du système : comptes utilisateurs, téléchargement et découpage des livres, calcul des révisions FSRS-4.5, cache des voix HD et relais sécurisé vers le moteur vocal. |
| `wonderword-postgres` | PostgreSQL 17 Alpine | `5432` (interne) | La base de données relationnelle qui stocke les comptes, les livres, les chapitres, les notes, les cartes de vocabulaire et le lexique français/allemand. |
| `wonderword-phonetics` | Python 3.12, FastAPI, `praat-parselmouth`, `espeak-ng`, `ffmpeg` | `8001` (interne) | L’atelier d’analyse acoustique : il reçoit un enregistrement vocal et mesure la mélodie, les voyelles, le rythme et les mots prononcés. |

> **Pourquoi isoler PostgreSQL et Python ?** Seuls le site web (`client`) et l’API Node (`server`) sont accessibles depuis l’extérieur. La base de données et le moteur Python restent invisibles sur Internet : toutes les demandes passent d’abord par Fastify, qui vérifie que l’utilisateur est bien connecté (jeton JWT) et limite la taille des fichiers audio à 15 Mo.

---

## 2. Organisation de la base de données (PostgreSQL & Prisma)

Le fichier [`server/prisma/schema.prisma`](../server/prisma/schema.prisma) définit **7 tables** simples et complémentaires :

1. **`User` (`users`)** : les informations du compte (e-mail, mot de passe chiffré avec Bcrypt ou identifiant Google, langue maternelle et langue apprise `fr`/`de`).
2. **`Book` (`books`)** : la fiche d’un livre (identifiant `slug`, titre, auteur, langue, niveau estimé, nombre total de chapitres et de mots).
3. **`Chapter` (`chapters`)** : le texte HTML propre de chaque chapitre, numéroté dans l’ordre (`@@unique([bookId, number])`).
4. **`UserBook` (`user_books`)** : relie un utilisateur aux livres qu’il a choisis, avec son chapitre actuel et son pourcentage d’avancement. **À la création d’un compte, cette table est vide** : chaque utilisateur construit sa propre bibliothèque.
5. **`ReaderAnnotation` (`reader_annotations`)** : les marque-pages (avec numéro de chapitre et de sous-page) et les passages surlignés en couleur.
6. **`VocabularyCard` (`vocabulary_cards`)** : les cartes de vocabulaire de l’utilisateur. Chaque carte garde le mot, sa prononciation API, son explication, **la phrase exacte du livre** (`contextSentence`), son état (`new`, `learning`, `review`, `mastered`) et ses compteurs de mémoire FSRS (`stability`, `difficulty`, `reps`, `lapses`, `lastReview`, `nextReview`). Un index sur `(userId, nextReview)` permet de trouver instantanément les cartes du jour.
7. **`CorpusLexicon` (`corpus_lexicon`)** : un lexique de **2 810 mots fréquents** classés du niveau **A1 au niveau C2** (1 894 en français et 916 en allemand), chargé automatiquement au démarrage par [`server/src/seed.ts`](../server/src/seed.ts).

---

## 3. Comment fonctionnent les briques principales ?

### 3.1 Importation et réparation automatique des livres (`server/src/services/catalog.ts`)
- **Catalogue fédéré :** l’onglet *Découvrir* interroge à la fois **Project Gutenberg** (via Gutendex et le miroir universitaire rapide de Waterloo `mirror.csclub.uwaterloo.ca`) et **DraCor** (théâtre classique français et allemand).
- **Nettoyage et chapitrage :** lors de l’importation, le serveur détecte l’encodage du texte (UTF-8 ou Windows-1252), retire les mentions légales en anglais de Gutenberg et découpe l’œuvre en chapitres équilibrés (`splitTextIntoChapters`).
- **Réparation automatique (`healBookChaptersIfTruncated`) :** si un livre en base ne contenait qu’un court extrait, son ouverture déclenche automatiquement le téléchargement du texte intégral en arrière-plan.

### 3.2 Détection des liaisons françaises (`client/src/lib/frenchLiaison.ts`)
En français, on ne lie pas tous les mots qui se terminent par une consonne devant une voyelle. Le module applique les vraies règles de prononciation :
- **Différence entre *h muet* et *h aspiré* :** une liste de plus de **150 familles de mots à *h aspiré*** (*haine, harpie, hasard, haut, héros, hibou, honte, huée, huit…*) empêche les fausses liaisons comme `des // harpies` tout en affichant bien `les‿hommes` (`/z/`).
- **Liaisons interdites prises en compte :** aucun arc `‿` n’est placé après `et` ou `ou`, devant `onze` ou `huit`, après une inversion sujet-verbe (`avez-vous // eu`), ni devant une consonne élidée (`dans l'océan`).
- **Info-bulle claire :** au survol de `‿`, le lecteur voit quel son prononcer (`/z/`, `/n/`, `/t/`, `/v/` ou `/ʁ/`).

### 3.3 Repérage des mots par niveau A1–C2 (`client/src/lib/corpusMatch.ts`)
- Pour garder une page agréable à lire, le lecteur sélectionne au maximum **5 mots différents par niveau (A1 à C2)** sur la page affichée.
- Un analyseur léger côté navigateur reconnaît les pluriels, les conjugaisons courantes et les formes fléchies allemandes (*Umlaute*, participes) pour les relier aux entrées de `corpus_lexicon`.
- Dès qu’un mot passe à l’état **Maîtrisé** (`mastered`), il disparaît aussitôt des mots soulignés dans tous les livres de la même langue.

### 3.4 Planification des révisions avec FSRS-4.5 (`server/src/services/fsrs.ts`)
Le module de vocabulaire utilise l’algorithme ouvert **FSRS-4.5** (modèle *Difficulty, Stability, Retrievability* à 17 poids) :
- Chaque carte possède une **stabilité $S$** (le nombre de jours pendant lesquels vous avez au moins 90 % de chances de vous en souvenir) et une **difficulté $D$** (de 1 à 10).
- La probabilité de se souvenir du mot après $t$ jours suit la courbe d’oubli :
  $$R(t, S) = \left(1 + \frac{19}{81} \cdot \frac{t}{S}\right)^{-0.5}$$
  Quand $t = S$, on obtient exactement $R = 90\%$, ce qui déclenche la révision au moment idéal.
- **Passage automatique en mot maîtrisé :** lorsqu’une carte dépasse **21 jours de stabilité** après au moins **4 révisions réussies**, elle passe automatiquement au statut `mastered`.

### 3.5 Voix haute définition et cache disque (`server/src/services/tts.ts`)
- **Synthèse Gemini HD :** les lectures de pages, les phrases de révision et les modèles de *Shadowing* utilisent `gemini-2.5-flash-preview-tts` (6 voix naturelles au choix), converti côté serveur en fichier audio `WAV` 24 kHz.
- **Cache à deux niveaux :** chaque audio généré est conservé en mémoire vive et sur un volume disque persistant (`/app/tts-cache`). Si la même phrase est réécoutée, elle est servie en moins de `200 ms` sans consommer de quota API.
- **Secours automatique :** pour l’écoute rapide d’un mot isolé (ou si aucune clé Gemini n’est configurée), le navigateur bascule sans erreur sur la synthèse vocale locale (Web Speech API).

### 3.6 Analyse de la prononciation avec Praat (`phonetics/app/analysis.py`)
Lorsqu’un utilisateur s’enregistre dans le Studio de Shadowing :
1. **Préparation du son dans le navigateur (`client/src/lib/phonetics.ts`) :** le micro est capturé avec réduction de bruit et contrôle automatique du volume (WebRTC), affiché en direct sur un VU-mètre, puis converti en **WAV mono 16 kHz** normalisé. Si le micro est coupé ou silencieux, l’utilisateur est prévenu immédiatement avant même d’envoyer le fichier.
2. **Mesures acoustiques Praat & adaptation à la voix :** Python extrait la hauteur de la voix ($F_0$), le volume (intensité) et les résonances des voyelles ($F_1, F_2, F_3$). Comme une voix féminine et une voix masculine n’ont pas les mêmes fréquences brutes, la fonction `estimate_vocal_tract_scale` utilise $F_3$ et $F_0$ pour normaliser les formants avant de comparer les voyelles aux sons attendus en français (`/i, y, u, e, ø, o…/`) ou en allemand (`/iː, yː, ʏ, øː…/`).
3. **Rythme et mélodie (DTW) :** le découpage en syllabes repère les baisses locales d’intensité dans la parole continue pour calculer la vraie vitesse d’élocution (`syll./s`) et les pauses ($\ge 250\text{ ms}$). L’algorithme **DTW** (*Dynamic Time Warping* sur coefficients MFCC) aligne temporellement l’essai de l’utilisateur sur l’audio HD du modèle pour donner un score de proximité rythmique fiable, même si les deux voix n’ont pas le même timbre.
4. **Vérification des mots prononcés (ASR) :** l’audio est transcrit par `gemini-2.5-flash` (ou Vosk hors ligne) et comparé mot à mot à la phrase attendue.

---

## 4. Liste des principales routes de l’API REST

| Route | Accès | Ce qu’elle fait |
| :--- | :---: | :--- |
| `POST /api/auth/register` · `login` · `google` | Public | Crée un compte vierge ou connecte l’utilisateur (e-mail/mot de passe ou Google). |
| `GET /api/auth/me` · `PUT /api/auth/me` | Connecté | Lit ou met à jour le profil et les langues choisies (`fr` / `de`). |
| `DELETE /api/auth/me/data` | Connecté | Efface uniquement les livres, notes et cartes du compte connecté pour repartir à zéro. |
| `GET /api/books/discover` | Public | Recherche paginée dans le catalogue public franco-allemand (Gutenberg & DraCor). |
| `POST /api/books/import` · `POST /api/books/custom` | Connecté | Importe un livre complet en chapitres ou enregistre un texte personnel depuis le Studio. |
| `GET /api/books/my-library` | Connecté | Renvoie uniquement les livres enregistrés par l’utilisateur connecté. |
| `GET /api/books/:id/chapters/:num` | Public/Conn. | Charge un chapitre (et répare automatiquement le livre s’il était incomplet). |
| `GET /api/books/corpus` | Public | Renvoie la liste des mots fréquents gradués de `A1` à `C2` (`fr` ou `de`). |
| `POST /api/books/analyze-word` | Public | Donne la prononciation API, des synonymes simples, la définition et une traduction d’appui. |
| `GET /api/books/vocabulary` · `POST /api/books/vocabulary` | Connecté | Liste les cartes avec leurs prochains intervalles FSRS, ou crée une carte enrichie automatiquement. |
| `POST /api/books/vocabulary/:cardId/review` | Connecté | Enregistre la réponse (`1` à `4`) et calcule la prochaine date de révision FSRS-4.5. |
| `PUT /api/books/vocabulary/:cardId` · `POST .../reset` | Connecté | Modifie le contenu d’une carte ou remet son calendrier de révision à zéro. |
| `PATCH /api/books/vocabulary/:cardId/status` | Connecté | Marque un mot comme maîtrisé (`mastered`) ou le remet en apprentissage. |
| `GET /api/tts/status` · `POST /api/tts/speak` | Public | Vérifie la disponibilité et génère l’audio haute définition mis en cache. |
| `GET /api/phonetics/health` · `POST /api/phonetics/analyze` | Public / Conn. | Vérifie l’état du moteur Praat et analyse un enregistrement vocal WAV 16 kHz. |
