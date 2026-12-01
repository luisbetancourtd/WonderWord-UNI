# Guide Utilisateur — WonderWord-UNI

> **Plateforme d’Immersion Littéraire, Mémorisation FSRS-4.5 & Laboratoire Phonétique (Français & Allemand)**  
> **Accès en ligne :** [https://wonderword.luisbetancourt.fr](https://wonderword.luisbetancourt.fr)

---

## 1. Premiers Pas : Un Espace Personnel Vierge

Lors de votre première inscription (par **adresse e-mail** ou en un clic via **Google**), WonderWord-UNI initialise un espace d’apprentissage **entièrement vierge** :
- **0 livre** dans votre bibliothèque personnelle (*Mes Livres*).
- **0 carte** dans votre paquet de vocabulaire FSRS.
- **0 mot lu** sur votre Tableau de bord.

Toute progression affichée dans l’application reflète donc exclusivement vos propres lectures, importations et révisions en **français (`fr`)** et en **allemand (`de`)**.

---

## 2. Tableau de Bord (*Tableau de bord*)

Le Tableau de bord rassemble votre activité quotidienne en un coup d’œil :
- **En-tête personnel :** Compteurs réels de *Mots lus*, *Livres importés* et *Série de jours actifs*.
- **Lecture en cours :** Dès qu’un ouvrage est importé, affiche sa couverture, votre avancement par chapitre, un extrait annoté en API (`<ruby>`) et le bouton **Continuer la lecture**.
- **Mot du jour :** Focus phonétique quotidien (ex. liaison obligatoire *les‿hommes* `/le.z‿ɔm/`) écoutable, enregistrable dans votre paquet FSRS ou transférable en 1 clic vers le Studio de Shadowing.
- **Cartes du jour (FSRS-4.5) :** Indique le nombre exact de cartes arrivées à échéance aujourd’hui et lance directement votre session de révision.

---

## 3. Bibliothèque Littéraire (*Bibliothèque*)

La Bibliothèque comporte deux onglets complémentaires :
1. **Mes Livres :** Votre collection personnelle. Cliquez sur une couverture pour lire l’ouvrage au chapitre courant, ouvrir sa quatrième de couverture ou le retirer de votre sélection.
2. **Découvrir (+70 000 ouvrages) :** Catalogue fédéré en direct reliant le patrimoine franco-allemand (**Project Gutenberg** & **DraCor** : *Saint-Exupéry, Baudelaire, Voltaire, Proust, Verne, Goethe, Kafka, Schiller, Grimm…*).
   - Filtrez par langue (**🇫🇷 Français** ou **🇩🇪 Deutsch**) ou recherchez un auteur/titre.
   - Cliquez sur **Importer** : le serveur télécharge le texte intégral, le découpe en chapitres équilibrés et l’ajoute à *Mes Livres*.

---

## 4. Atelier de Lecture Critique (*Atelier de Lecture*)

Accessible via deux modes complémentaires dans l’en-tête :

### Mode 1 — Studio & Atelier (`/reader`)
Idéal pour travailler un poème, un article ou votre propre document :
- **Saisie, collage ou import de fichier :** Collez n’importe quel texte (détection automatique de la langue) ou glissez un fichier `.TXT`, `.MD`, `.HTML` ou `.EPUB` (et PDF textuels non compressés), ou testez l’un des 4 extraits rapides FR/DE (*Saint-Exupéry, Baudelaire, Kafka, Goethe*).
- **Aperçu phonétique en direct :** Activez **Afficher API** (gloses `<ruby>`) et **Liaisons (`‿`)** (pour le français). Cliquez sur **Prévisualiser** pour enrichir les transcriptions API via le serveur.
- **Tous les mots sont cliquables :** Cliquez sur n’importe quel mot de l’aperçu pour ouvrir son panneau d’analyse, l’écouter ou l’ajouter à votre paquet FSRS.
- **Écoute HD & Sauvegarde :** Choisissez une voix neuronale **Gemini HD** en bas de page (*Écouter HD*), puis cliquez sur **Enregistrer en Bibliothèque** ou **Ouvrir** pour transformer votre texte en livre complet.

### Mode 2 — Lecteur d’Ouvrage (`/reader/1`)
Conçu pour la lecture longue sans fatigue visuelle :
- **Navigation fluide :** Pagination par sous-pages confortables (3 paragraphes par page), sélecteur direct de chapitre, tiroir **Sommaire**, et navigation aux touches clavier `←` / `→` (et `Échap` pour fermer les panneaux).
- **Barre de Corpus Fréquentiel A1–C2 par page :** Surligne jusqu’à 5 mots-clés cibles par niveau CECR sur la page courante. Cliquez sur un palier (`A1` à `C2`) pour filtrer la page et révéler automatiquement la phonétique `<ruby>` de ce niveau, ou basculez en **Mode Libre (tout cliquable)**.
- **Liaisons françaises (`‿`) :** Survolez l’arc `‿` pour voir la règle phonologique appliquée (voyelle ou *h muet*, consonne `/z/`, `/n/`, `/t/`, en excluant automatiquement les *h aspirés* comme *les harpies* ou *des huées*).
- **Audio V.O. HD :** Ouvrez **Audio V.O.** pour écouter la page courante lue par une voix neuronale Gemini HD (`0.8x`, `1.0x`, `1.2x`).
- **Signets & Surlignage :** Activez **Surligner** (4 pigments au choix) et sélectionnez un passage à la souris ; retrouvez tous vos signets (avec saut exact au chapitre et à la sous-page) dans le tiroir **Signets**.
- **Panneau d’Inspection Monolingue (au clic sur un mot) :**
  - Affiche le lemme, la transcription API, un bouton d’écoute instantanée, des **synonymes plus simples** et la **définition monolingue** (avec traduction de secours masquée par défaut).
  - **Ajouter au paquet FSRS (1:1)** : crée une carte ancrée dans la phrase exacte du livre.
  - **Marquer apprise (masquer partout)** : le mot disparaît immédiatement des mots surlignés dans tous vos livres et fait progresser l’indicateur `% Vocabulaire Maîtrisé`.
  - **Pratiquer en Shadowing** : envoie le mot et sa phrase vers le laboratoire phonétique.

---

## 5. Vocabulaire & Répétition Espacée (*Vocabulaire & FSRS*)

### Onglet 1 — Session FSRS (Flashcards 1:1)
- **Mode Cloze (texte à trous) :** Cochez cette option pour masquer le mot cible (`[…]`) dans sa phrase littéraire au recto et tester votre rappel actif à partir du contexte et de l’indice API.
- **Audio double :** Écoutez le mot isolé ou cliquez sur **Écouter la phrase HD** (voix Gemini).
- **Notation FSRS-4.5 en 4 niveaux :** Après avoir retourné la carte (`Espace`), évaluez votre rappel avec les touches `1` à `4` :
  - `[1] À revoir` (~10 min, la carte revient en fin de session)
  - `[2] Difficile` (~12 h / intervalle court)
  - `[3] Bien` (intervalle optimal à 90 % de rétention)
  - `[4] Facile` (intervalle étendu ; dès que la stabilité dépasse 21 jours avec 4 rappels, la carte passe automatiquement en **Maîtrisée ✓**).

### Onglet 2 — Gestion du Paquet
- Recherchez par mot ou citation, filtrez par langue (`FR` / `DE`) ou par statut (*À réviser*, *Apprentissage*, *En révision*, *Maîtrisées*).
- Ajoutez manuellement un mot via **+ Ajouter un mot** (transcription API et définition générées automatiquement), modifiez une carte, réinitialisez sa courbe FSRS ou lancez sa révision individuelle immédiate via le bouton **Réviser**.

---

## 6. Laboratoire de Shadowing & Gymnase HVPT (*Studio de Shadowing*)

1. **Choix de la phrase :** Envoyez une phrase depuis votre lecture/FSRS, cliquez sur l’un des **exercices d’entraînement FR / DE** (*Le Petit Prince `/ʁ/`*, *Baudelaire liaison `/z/`*, *Voyelles `/y/ & /ø/`*, *Nasales*, *Deutsch `/øː yː/`*) ou saisissez une **Phrase libre**.
2. **1. Écouter le Natif (HD) :** Écoutez le modèle neuronal Gemini HD au tempo souhaité (`0.75x`, `1.0x`, `1.25x`). Cet audio sert également de référence exacte pour l’alignement DTW.
3. **2. Enregistrer & Analyser :** Autorisez votre microphone, vérifiez la barre **Niveau micro** en direct en lisant la phrase à voix haute, puis arrêtez l’enregistrement.
4. **Lecture des résultats acoustiques Praat :**
   - **Courbe F0 (Hz) & Intensité (dB) :** Superpose votre mélodie (terracotta) à celle du locuteur natif (vert sauge) avec le score d’alignement **DTW (%)**.
   - **Axe 1 — Parole & Lexique :** Transcription exacte reconnue par IA et score d’intelligibilité lexicale sur 100.
   - **Axe 2 — Timbre & Formants (F1/F2) :** Voyelle mesurée en Hz, placement sur le **Trapèze Vocalique SVG** (normalisé selon votre conduit vocal), indice de nasalité et diagnostic du `/ʁ/` uvulaire français.
   - **Axe 3 — Prosodie & Fluidité :** Débit en syllabes/seconde, pauses d’hésitation et profil de tempo en 3 tiers (*Attaque / Milieu / Finale*), suivis de conseils articulatoires ciblés.
5. **Gymnase Phonétique HVPT (2AFC) :** En bas de page, entraînez votre oreille sur 6 paires minimales franco-allemandes (*tu/tout*, *rue/roue*, *pu/pou*, *bon/banc*, *fée/fait*, *schön/schon*) avec écoute comparative instantanée après chaque réponse.

---

## 7. Ergonomie Visuelle & Paramètres

- **3 Thèmes de lecture (barre supérieure) :** *Mode Papier Naturel* (jour), *Mode Sépia Reposant* (lecture longue) et *Mode Nuit Profonde* (contraste doux).
- **Profil & Paramètres :** Modifiez votre nom affiché, vos langues de référence/cible (`Français` / `Deutsch`), ou utilisez **Réinitialiser ma progression** pour remettre uniquement votre bibliothèque et vos cartes FSRS personnelles à zéro.
