# Documentation Technique : WonderWord-UNI

> **Projet de Master Humanités Numériques (Parcours NET), Université Paris 8**  
> **Langues principales :** Français (`fr`) & Allemand (`de`)  
> **Application en ligne :** [https://wonderword.luisbetancourt.fr](https://wonderword.luisbetancourt.fr)

Ce document présente de façon claire comment **WonderWord-UNI** est construit sous le capot : ses 4 services Docker, sa base de données PostgreSQL, ses moteurs linguistiques et acoustiques, sa sécurité et ses routes API REST.

---

## 1. Vue d’ensemble : 4 services qui travaillent ensemble

L’application est découpée en **4 conteneurs Docker** reliés par un réseau interne privé (`wonderword-network` dans [`docker-compose.yml`](../docker-compose.yml)) :

| Conteneur | Technologies utilisées | Port | Son rôle concret |
| :--- | :--- | :--- | :--- |
| `wonderword-client` | React 19, TypeScript, Vite 8, Tailwind CSS, Nginx | `3000` | L’interface web responsive (desktop jusqu’à iPhone SE 375 px) : 3 thèmes d’interface combinables avec 3 filtres de lecture, emblème SVG `BookOpenText`, prononciation au-dessus des mots (`<ruby>`), gestes tactiles, capture du micro en WAV 16 kHz et tracé des courbes vocales en SVG. |
| `wonderword-server` | Node.js 24, Fastify 5, Prisma ORM 6, JWT, Bcrypt | `5000` | Le cœur du système : comptes utilisateurs (e-mail + Google OAuth), téléchargement et découpage des livres, calcul des révisions FSRS-4.5 (avec restauration/annulation), cache des voix HD et relais sécurisé vers le moteur vocal. |
| `wonderword-postgres` | PostgreSQL 17 Alpine | `5432` (interne) | La base de données relationnelle qui stocke les 7 tables du projet : comptes, livres, chapitres, lectures, annotations, cartes de vocabulaire et lexique français/allemand. |
| `wonderword-phonetics` | Python 3.12, FastAPI, `praat-parselmouth`, `espeak-ng`, `ffmpeg` | `8001` (interne) | L’atelier d’analyse acoustique : il reçoit un enregistrement vocal et mesure la mélodie, les voyelles normalisées, le rythme DTW et les mots prononcés. |

> **Isolation réseau & sécurité :** Seuls le site web (`client`) et l’API Node (`server`) sont publiés par Nginx. PostgreSQL (`127.0.0.1:5432`) et Python/Praat (`127.0.0.1:8001`) ne sont jamais exposés publiquement : toutes les requêtes transitent par Fastify, qui vérifie le jeton JWT (signé par un secret généré localement par serveur), contrôle `email_verified` sur Google OAuth, n’expose jamais les liens de réinitialisation en production (`exposeAuthLinks`) et plafonne les enregistrements audio à 15 Mo.
>
> **Validation et limites :** les champs libres sont bornés côté serveur (nom affiché de 1 à 60 caractères, mot d’une carte limité à 120 caractères, langues contrôlées par liste fermée). L’analyse vocale refuse plus de 600 caractères de texte ou 45 secondes d’audio et accepte 12 analyses par minute et par compte (`429` + `Retry-After`). La route publique `POST /api/auth/evaluator` est plafonnée globalement à 40 créations par quart d’heure et 300 comptes temporaires actifs.

### Pourquoi cette architecture plutôt qu’un site statique (GitHub Pages) ou un BaaS propriétaire ?

| Option comparée | Atouts | Limites décisives pour WonderWord-UNI |
| :--- | :--- | :--- |
| **Site statique seul (GitHub Pages)** | Gratuit, zéro serveur à administrer *(conservé pour nos 4 Carnets de Bord)*. | Pas de comptes multi-appareils, blocages CORS sur Gutenberg/DraCor, impossible de protéger les clés API ou d’exécuter Praat/Python. |
| **BaaS + API vocale commerciale** *(ex. Firebase / Supabase + Azure Speech)* | Démarrage rapide, services managés. | Dépendance fournisseur (*vendor lock-in*), coûts au volume et boîtes noires propriétaires sans accès scientifique aux formants $F_1/F_2/F_3$. |
| **Full-stack Docker souveraine (retenue)** *(React + Fastify/PostgreSQL + Python/Praat)* | 100 % open-source, portable en 2 commandes Docker, Praat souverain, cache WAV disque `< 200 ms`, `0 €` sur *Azure for Students*. | Nécessite une VM Linux et un pipeline CI/CD (entièrement automatisé via `.github/workflows/deploy.yml`). |

---

## 2. Organisation de la base de données (PostgreSQL & Prisma)

Le fichier [`server/prisma/schema.prisma`](../server/prisma/schema.prisma) définit **7 tables** complémentaires :

1. **`User` (`users`)** : les informations du compte (e-mail, mot de passe chiffré avec Bcrypt ou identifiant Google `googleId`, langue maternelle et langue apprise `fr`/`de`, jetons de vérification/réinitialisation).
2. **`Book` (`books`)** : la fiche d’un livre (identifiant `slug`, titre, auteur, langue, niveau CECRL estimé, nombre total de chapitres et de mots).
3. **`Chapter` (`chapters`)** : le texte HTML propre de chaque chapitre, numéroté dans l’ordre (`@@unique([bookId, number])`).
4. **`UserBook` (`user_books`)** : relie un utilisateur aux livres qu’il a choisis, avec son chapitre actuel, son pourcentage d’avancement et sa date de dernière lecture (`lastReadAt`). **À la création d’un compte, cette table est vide** : chaque utilisateur construit sa propre bibliothèque.
5. **`ReaderAnnotation` (`reader_annotations`)** : les marque-pages (`type = "bookmark"`) et passages surlignés en couleur (`type = "highlight"`), rattachés à un livre et à un numéro de chapitre.
6. **`VocabularyCard` (`vocabulary_cards`)** : les cartes de vocabulaire de l’utilisateur. Chaque carte garde le mot, sa prononciation API, sa définition, sa traduction, **la phrase exacte du livre** (`contextSentence`), son état (`new`, `learning`, `review`, `mastered`) et ses compteurs FSRS (`stability`, `difficulty`, `elapsedDays`, `scheduledDays`, `reps`, `lapses`, `lastReview`, `nextReview`). Un index sur `(userId, nextReview)` accélère le chargement des cartes du jour.
7. **`CorpusLexicon` (`corpus_lexicon`)** : un lexique fréquentiel de **2 810 lemmes** classés du niveau **A1 au niveau C2**, chargé automatiquement au démarrage par [`server/src/seed.ts`](../server/src/seed.ts) :
   - **Français (`fr`) : 1 894 lemmes** (`A1`: 207 · `A2`: 111 · `B1`: 413 · `B2`: 697 · `C1`: 312 · `C2`: 154)
   - **Allemand (`de`) : 916 lemmes** (`A1`: 240 · `A2`: 107 · `B1`: 177 · `B2`: 163 · `C1`: 163 · `C2`: 66)

---

## 3. Comment fonctionnent les briques principales ?

### 3.1 Importation et réparation automatique des livres (`server/src/services/catalog.ts`)
- **Catalogue fédéré :** l’onglet *Découvrir* interroge à la fois **Project Gutenberg** (via Gutendex et le miroir universitaire rapide de Waterloo `mirror.csclub.uwaterloo.ca`) et **DraCor** (théâtre classique français et allemand), avec filtrage par langue (`fr`/`de`) et niveau (`B1–C1`).
- **Nettoyage et chapitrage :** lors de l’importation, le serveur détecte l’encodage du texte (UTF-8 ou Windows-1252), retire les mentions légales Gutenberg et découpe l’œuvre en chapitres équilibrés (`splitTextIntoChapters`).
- **Début de lecture propre (`stripLeadingFrontMatter`) :** beaucoup de numérisations ouvrent le chapitre 1 sur des crédits (*Produced by…*), des notes de transcription, une page de titre ou une table des matières. Le serveur retire ces paragraphes au début du premier chapitre, de façon prudente : il s’arrête au premier vrai paragraphe de prose et ne supprime jamais plus de 70 % du chapitre. Le même traitement s’exécute au démarrage sur les livres déjà en base (idempotent) et laisse intacts les textes personnels du Studio.
- **Réparation automatique (`healBookChaptersIfTruncated`) :** si un livre en base ne contenait qu’un court extrait, son ouverture déclenche automatiquement le téléchargement du texte intégral en arrière-plan.

### 3.2 Détection des liaisons françaises (`client/src/lib/frenchLiaison.ts`)
En français, on ne lie pas tous les mots qui se terminent par une consonne devant une voyelle. Le module applique les règles phonologiques du français :
- **Différence entre *h muet* et *h aspiré* :** **305 formes et lemmes à *h aspiré*** (*haine, harpie, hasard, haut, héros, hibou, honte, huée, huit…*) bloquent les fausses liaisons (`des // harpies`). Les mots à *h muet* gardent l’arc (`les‿hommes`, `/z/`).
- **Liaisons interdites prises en compte :** aucun arc `‿` après `et` ou `ou`, devant `onze` ou `huit`, après une inversion sujet-verbe (`avez-vous // eu`), ni devant une élision (`dans l'océan`).
- **Interaction bureau & tactile :** au survol **ou au toucher/clic** sur `‿`, l’info-bulle précise le phonème à réaliser (`/z/`, `/n/`, `/t/`, `/v/` ou `/ʁ/`).

### 3.3 Repérage des mots A1–C2, Tableau de bord et Lecteur (`corpusMatch.ts`, `DashboardView.tsx`, `ReaderView.tsx`)
- **Sélection par sous-page :** chaque chapitre est paginé par tranches de 3 paragraphes (navigation boutons, clavier ou swipe tactile). Le lecteur surligne au maximum **5 mots distincts par niveau (A1 à C2)** sur la sous-page active afin d’éviter toute surcharge visuelle.
- **Résolution morphologique :** un analyseur léger côté navigateur reconnaît les pluriels, conjugaisons courantes et formes fléchies allemandes (*Umlaute*, participes) pour les relier à `corpus_lexicon`.
- **Exclusion globale des mots acquis :** dès qu’un mot passe au statut `mastered`, il est retiré des soulignements dans tous les livres de la même langue **et** exclu du **Mot du jour** du Tableau de bord.
- **Confort Studio :** le brouillon du mode *Studio & Atelier* est persisté dans `sessionStorage` (`wonderword_studio_draft`), et les petits écrans basculent proprement entre *Éditeur* et *Aperçu*.

### 3.4 Planification des révisions avec FSRS-4.5 (`server/src/services/fsrs.ts`)
Le module de vocabulaire utilise l’algorithme ouvert **FSRS-4.5** (modèle *Difficulty, Stability, Retrievability* à 17 poids) :
- Chaque carte possède une **stabilité $S$** (jours avant que la probabilité de rappel ne tombe à 90 %) et une **difficulté $D$** (de 1 à 10).
- La probabilité de rappel après $t$ jours suit la courbe d’oubli :
  $$R(t, S) = \left(1 + \frac{19}{81} \cdot \frac{t}{S}\right)^{-0.5}$$
  Quand $t = S$, on obtient exactement $R = 90\%$.
- **Passage automatique en mot maîtrisé :** lorsqu’une carte dépasse **21 jours de stabilité** après au moins **4 révisions réussies**, elle passe automatiquement au statut `mastered`.
- **Annulation sécurisée (`POST /api/books/vocabulary/:cardId/restore`) :** pendant une séance, la commande `Ctrl+Z` (ou le bouton *Annuler*) renvoie l’instantané FSRS précédent au serveur afin d’annuler une erreur de saisie sans corrompre la courbe mémoire.

### 3.5 Voix haute définition et cache disque (`server/src/services/tts.ts`)
- **Synthèse Gemini HD :** les lectures de pages, les phrases du panneau mot, les révisions FSRS et les modèles de *Shadowing* utilisent `gemini-2.5-flash-preview-tts` (6 voix : *Aoede, Kore, Charon, Puck, Leda, Orus*), encapsulé côté serveur en `WAV` PCM 16 bits mono 24 kHz.
- **Cache à deux niveaux :** chaque audio généré est conservé en mémoire vive (LRU 60 entrées) et sur le volume disque persistant `/app/tts-cache` (`ttscache`). Une réécoute démarre en moins de `200 ms` sans nouvel appel API.
- **Secours automatique :** pour l’écoute instantanée d’un mot isolé, les extraits rapides de 4e de couverture ou en l’absence de clé `GEMINI_API_KEY`, le navigateur bascule sans erreur sur Web Speech API.

### 3.6 Analyse de la prononciation avec Praat (`phonetics/app/analysis.py`)
Lorsqu’un utilisateur s’enregistre dans le Studio de Shadowing :
1. **Capture navigateur (`client/src/lib/phonetics.ts`) :** le micro est capturé via WebRTC (réduction de bruit + VU-mètre temps réel), converti en **WAV mono 16 kHz** normalisé en pic, avec alerte immédiate si le signal est muet.
2. **Mesures Praat & normalisation du conduit vocal :** Python extrait $F_0$, l’intensité et les formants ($F_1, F_2, F_3$). La fonction `estimate_vocal_tract_scale` utilise $F_3$ et $F_0$ pour normaliser les formants entre voix féminines et masculines avant classification sur l’inventaire vocalique français (`/i, y, u, e, ø, o, ə, ɛ, œ, ɔ, a, ɑ/`) ou allemand (`/i, ɪ, y, ʏ, u, ʊ, e, ø, o, ə, ɛ, œ, ɔ, a, ɑ/`).
3. **Rythme et alignement DTW :** le découpage syllabique détecte les creux locaux d’intensité dans la parole continue pour estimer le débit (`syll./s`) et les pauses ($\ge 250\text{ ms}$). Le **DTW bandé** sur coefficients MFCC compare l’essai de l’utilisateur à l’audio HD du modèle (`reference_audio`, ou repli `espeak-ng`).
4. **Axe lexical (ASR) :** l’enregistrement est transcrit par `gemini-2.5-flash` (ou un modèle Vosk local si `VOSK_MODEL_PATH` est monté) et confronté mot à mot au texte cible (WER / taux de reconnaissance). La clé Gemini part dans l’en-tête `x-goog-api-key`, jamais dans l’URL.
5. **Garde-fous de mesure :** la voyelle focale est cherchée à la position attendue dans le mot cible (`_expected_nucleus_index`). Un `/ʁ/` dévoisé après consonne sourde ([χ], *craie*, *quatre*) reste classé uvulaire. Le débit de la voix modèle (`reference_rate`) sert de référence pour le rythme, et un clip trop court (`short_clip`) désactive cet axe : l’interface affiche alors *Non noté*. Le texte transmis à `espeak-ng` passe par l’entrée standard, pas par la ligne de commande.

### 3.7 État partagé entre les modules (`client/src/App.tsx`, `client/src/lib/api.ts`)
Les six espaces ne sont pas des pages isolées. `App.tsx` tient l’état commun et le transmet à chaque vue :
- **Livre et chapitre actifs** (`activeBookId`, `activeChapterNumber`) : ouverts depuis le Tableau de bord ou la Bibliothèque, repris par l’Atelier. Si le livre actif disparaît de *Mes Livres*, l’Atelier bascule sur un livre restant ; sans livre, il revient au mode Studio.
- **Compteurs de la barre latérale** (`refreshSidebarStats`) : recalculés après chaque import, retrait, révision ou remise à zéro.
- **Mot envoyé au Shadowing** (`localStorage.wonderword_shadowing_target`) : produit par le Tableau de bord, l’Atelier et le Vocabulaire au même format `{word, ipa, sentence, translation?, language, bookTitle}`, consommé par `ShadowingView`.
- **Préférences** (`client/src/lib/preferences.ts`) : thème d’interface (`wonderword_ui_theme`), filtre de lecture (`wonderword_reading_filter`), taille du texte, voix et vitesse HD, liaisons, seuil API, options FSRS. Un script dans `index.html` applique thème et filtre avant le premier rendu ; l’ancienne clé `wonderword_theme` est convertie automatiquement.
- **Session** : `apiFetch` émet l’évènement `wonderword:session-expired` quand une route protégée répond `401`. `App.tsx` déconnecte alors l’utilisateur et affiche un message sur l’écran de connexion. Les coupures réseau et les erreurs `502/503/504` donnent un message en français.
- **Remise à zéro** (`DELETE /api/auth/me/data`) : vide aussi le brouillon du Studio et le mot en attente dans le Shadowing, puis remet les compteurs à zéro.

---

## 4. Liste des routes de l’API REST

| Route | Accès | Ce qu’elle fait |
| :--- | :---: | :--- |
| `GET /api/health` | Public | Vérifie que le serveur Fastify répond. |
| `POST /api/auth/register` · `login` · `google` | Public | Crée un compte vierge ou connecte l’utilisateur (e-mail/Bcrypt ou Google OAuth avec `email_verified`). |
| `GET /api/auth/verify-email` · `POST .../forgot-password` · `reset-password` | Public | Valide une adresse e-mail ou réinitialise le mot de passe via jeton temporaire (1 h). |
| `POST /api/auth/evaluator` | Public (plafonné) | Ouvre un compte temporaire isolé à partir d’un simple nom (JWT de 48 h). Les comptes de plus de 48 h et les textes du Studio devenus orphelins sont purgés à chaque nouvelle ouverture. |
| `GET /api/auth/me` · `PUT /api/auth/me` | Connecté | Lit ou met à jour le profil : nom de 1 à 60 caractères, langue maternelle `fr`/`de`/`es`/`en`, langue cible `fr`/`de` (sinon `400`). |
| `DELETE /api/auth/me/data` | Connecté | Efface uniquement les livres, annotations et cartes du compte connecté pour repartir à zéro. |
| `GET /api/books/discover` | Public | Recherche paginée dans le catalogue public franco-allemand (Gutenberg, Waterloo & DraCor) avec filtres langue et `B1–C1`. |
| `POST /api/books/import` · `POST /api/books/custom` | Connecté | Importe une œuvre complète en chapitres ou enregistre un texte personnel depuis le Studio. |
| `POST /api/books/:id/add-to-library` | Connecté | Ajoute un livre du catalogue à *Mes Livres* (texte intégral chargé si nécessaire). |
| `GET /api/books/my-library` · `DELETE /api/books/:id/remove-from-library` · `DELETE /api/books/my-library/clear` | Connecté | Liste les livres personnels, retire un livre ou vide la bibliothèque. |
| `GET /api/books/:id` · `GET /api/books/:id/chapters/:num` | Public/Conn. | Charge la fiche d’un livre ou un chapitre (avec réparation automatique s’il était tronqué). |
| `PUT /api/books/:id/progress` | Connecté | Enregistre le chapitre courant, le pourcentage d’avancement et `lastReadAt`. |
| `GET / POST / DELETE /api/books/:id/annotations` | Connecté | Gère les marque-pages et surlignages en couleur persistés en base. |
| `GET /api/books/corpus` | Public | Renvoie le lexique fréquentiel gradué `A1` à `C2` (`fr` ou `de`). |
| `POST /api/books/analyze-word` | Public | Retourne la prononciation API, des synonymes simples, la définition et la traduction d’appui. |
| `GET / POST /api/books/vocabulary` | Connecté | Liste les cartes FSRS avec échéances calculées, ou crée une carte enrichie automatiquement. |
| `POST /api/books/vocabulary/:cardId/review` | Connecté | Enregistre la réponse (`1` à `4`) et calcule la prochaine date de révision FSRS-4.5. |
| `POST /api/books/vocabulary/:cardId/restore` | Connecté | Restaure l’instantané FSRS précédent après une action *Annuler* (`Ctrl+Z`). |
| `PUT / DELETE /api/books/vocabulary/:cardId` · `POST .../reset` | Connecté | Modifie, supprime ou remet à zéro le calendrier d’une carte. |
| `PATCH /api/books/vocabulary/:cardId/status` | Connecté | Marque un mot comme maîtrisé (`mastered`) ou le remet en apprentissage. |
| `GET /api/tts/status` · `POST /api/tts/speak` | Public / Conn. | Vérifie la disponibilité et génère l’audio haute définition WAV mis en cache (JWT requis pour `/speak`). |
| `GET /api/phonetics/health` · `POST /api/phonetics/analyze` | Public / Conn. | Vérifie l’état du moteur Praat/ASR et analyse un enregistrement vocal WAV 16 kHz (JWT requis pour `/analyze`). |
