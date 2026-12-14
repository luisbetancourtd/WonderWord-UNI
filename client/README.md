# WonderWord-UNI : Interface Web (`client/`)

Application front-end de **WonderWord-UNI**, développée avec **React 19**, **TypeScript**, **Vite 8** et **Tailwind CSS**.

## Fonctionnalités clés de l’interface

- **Identité éditoriale, 3 thèmes d’interface et 3 filtres de lecture** : palette « Cinq Pigments Littéraires » (*Prune, Sauge, Soleil, Terre, Bleuet*) et emblème SVG `BookOpenText` ([`BrandLogo.tsx`](src/components/common/BrandLogo.tsx)). Le thème (`data-theme` : *Éditorial*, *Kindle*, *Rosée*) change polices, arrondis, bordures et relief ; le filtre (`data-filter` : *Jour*, *Sépia doux*, *Mode Nuit*) se superpose au thème. Toutes les couleurs passent par des variables CSS ([`index.css`](src/index.css)), et un script dans `index.html` applique les deux attributs avant le premier rendu.
- **100 % Responsive (desktop jusqu’à iPhone SE 375 px)** : menu latéral repliable en tiroir mobile (`RailSidebar` + `TopBar`), swipe tactile sur le carrousel et le lecteur d’ouvrage, et onglets mobiles *Éditeur / Aperçu* dans le Studio.
- **6 espaces complets** :
  - `auth/AuthView.tsx` : connexion e-mail, Google OAuth, inscription, réinitialisation et accès évaluateur sans mot de passe (compte temporaire de 48 h).
  - `dashboard/DashboardView.tsx` : carrousel *Lecture en cours*, *Mot du jour* connecté au corpus A1–C2 non appris et métriques réelles.
  - `library/LibraryView.tsx` & `BookBackCoverModal.tsx` : recherche en direct (`320 ms`), filtres FR/DE et B1–C1, puces auteurs, tri et 4e de couverture avec extrait audio.
  - `reader/ReaderView.tsx` : Studio & Atelier (brouillon persisté en session) et Lecteur d’Ouvrage (mots-clés A1–C2, liaisons françaises cliquables `‿`, surlignages, signets et voix HD).
  - `vocabulary/VocabularyView.tsx` : révision espacée FSRS-4.5 en contexte, texte à trous, audio auto, *Réviser en avance* et annulation (`Ctrl+Z`).
  - `shadowing/ShadowingView.tsx` : écoute HD, capture micro WAV 16 kHz avec VU-mètre, courbes Praat/DTW et entraînement perceptif HVPT.
  - `settings/SettingsView.tsx` : profil, thème et filtre, lecture, voix HD, options FSRS et remise à zéro de la progression.
- **Bibliothèques locales (`src/lib/`)** : `api.ts` (client REST + JWT, messages d’erreur en français, évènement `wonderword:session-expired` sur `401`), `preferences.ts` (préférences persistées et migration de l’ancienne clé de thème), `corpusMatch.ts` (résolution morphologique A1–C2), `frenchLiaison.ts` (moteur phonologique, 305 formes à *h aspiré*), `tts.ts` (voix HD Gemini + secours Web Speech API) et `phonetics.ts` (capture WAV 16 kHz, messages d’erreur micro et tracés SVG).
- **État partagé (`src/App.tsx`)** : livre et chapitre actifs, compteurs de la barre latérale, déconnexion sur session expirée, bascule vers un autre livre quand le livre actif est retiré.

## Commandes utiles

```bash
npm install      # Installer les dépendances
npm run dev      # Démarrer le serveur Vite en mode développement (http://localhost:5173)
npm run build    # Vérifier les types TypeScript (tsc -b) et compiler le bundle de production
npm run lint     # Analyser le code avec Oxlint
```

En production (`client/Dockerfile`), le bundle compilé est servi par **Nginx** (`client/nginx.conf`) sur le port `3000`. Les fichiers JS et CSS portent une empreinte dans leur nom et peuvent rester en cache ; `index.html` est servi en `no-cache`, pour qu’un navigateur charge toujours la version déployée.
