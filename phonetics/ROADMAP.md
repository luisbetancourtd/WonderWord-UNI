# Feuille de route acoustique : Laboratoire phonétique (`wonderword-phonetics`)

> Document de suivi scientifique du microservice Praat/Parselmouth après la **Livraison 04 Finale** de WonderWord-UNI.  
> Il distingue clairement ce qui est **déjà livré et testé (`25/25` tests unitaires)** des **perspectives de recherche** envisagées pour la suite du projet.

---

## 1. Acquis livrés dans la version actuelle (Livraison 04)

Les chantiers critiques d’intégration, de robustesse vocale et d’axe lexical ont été implémentés et mis en production sur `wonderword.luisbetancourt.fr` :

- [x] **Câblage complet `ShadowingView` ↔ `/api/phonetics/analyze` ↔ Praat** : capture micro WebRTC en WAV mono 16 kHz, normalisation en pic, VU-mètre en direct et affichage des courbes réelles ($F_0$, carte vocalique, 3 axes, conseils pratiques).
- [x] **Normalisation automatique du conduit vocal (`estimate_vocal_tract_scale`)** : ajustement des formants $F_1 / F_2$ à partir de $F_3$ et $F_0$ pour corriger l’écart physiologique entre voix féminines et voix masculines (vérifié par `test_high_pitched_female_voice_normalizes_formants`).
- [x] **Découpage syllabique par creux d’intensité & alignement DTW sur audio HD** : comparaison rythmique directe contre l’enregistrement Gemini 2.5 Flash TTS (`reference_audio`), avec repli automatique `espeak-ng`.
- [x] **Axe lexical actif (ASR)** : transcription mot à mot via **Gemini 2.5 Flash** (`GEMINI_API_KEY`, avec garde-fou sur le budget de raisonnement) ou modèle **Vosk** hors ligne si monté, avec calcul du WER et abstention propre si non configuré.
- [x] **Inventaires vocaliques FR et DE étendus** : 12 voyelles orales + nasales en français ; 15 voyelles en allemand incluant `/ʏ/`, `/ɪ/`, `/ʊ/`, `/ø/`, `/y/`.
- [x] **Garde-fous qualité & non-hallucination** : rejet des fichiers invalides, neutralisation des silences (zéro fausse syllabe ni faux verdict `/ʁ/`), exclusion du score rythmique sur les clips courts (`< 0,9 s` ou monosyllabiques).
- [x] **Mesures fiables en phrase complète** : voyelle focale choisie par ordre syllabique, fenêtre `/ʁ/` centrée sur le mot cible (avec reconnaissance du [χ] dévoisé), rythme calé sur la vitesse d’écoute du modèle (`reference_rate`), plafonds de 600 caractères et 45 secondes, limite de 12 analyses par minute côté Node.
- [x] **Suite de 25 tests unitaires automatiques** (`phonetics/tests/test_analysis.py`) tous au vert.

---

## 2. Perspectives de recherche (post-Livraison 04)

### Chantier A : Enrichissement phonologique de l’allemand
- Ajouter `/ɐ/` (*Kinder*) et modéliser les diphtongues allemandes (`/aɪ̯, aʊ̯, ɔʏ̯/`) comme trajectoires $F_1/F_2$ plutôt que comme centroïdes statiques.
- Générer l’IPA cible via `espeak-ng --ipa` en cohérence stricte avec la voix de référence lorsque `espeak-ng` sert de secours, en exposant `targetIpaSource`.
- Externaliser les profils phonologiques FR/DE dans des fichiers de configuration dédiés (`languages/fr.py`, `languages/de.py`).

### Chantier B : Alignement forcé et indice de confiance explicite
- Introduire un alignement phonème par phonème (type *Montreal Forced Aligner* ou alignement par chemin DTW) pour localiser précisément chaque syllabe dans les phrases longues.
- Exposer un indice de confiance explicite (`0–1`) par axe (basé sur le rapport signal/bruit, la durée du noyau et la stabilité des formants) afin de marquer automatiquement comme *non concluant* tout enregistrement trop bruité.

### Chantier C : Validation empirique sur corpus annoté
- Collecter un corpus de validation (15–20 locuteurs natifs et apprenants en FR et DE, 2–3 prises par phrase) annoté par un phonéticien.
- Mesurer les métriques réelles (matrice de confusion sur `/y/–/u/`, `/ʏ/–/ʊ/` et nasales, taux d’abstention, fiabilité test-retest ICC) pour calibrer les seuils de décision sur des données expérimentales.

---

## 3. Périmètre assumé

- **Outil pédagogique, non clinique** : le laboratoire fournit des repères visuels et acoustiques d’entraînement, jamais un diagnostic orthophonique ni une certification normative.
- **Priorité linguistique FR / DE** : bien que le service accepte techniquement d’autres codes langue (`en`, `es`, `ru`), seuls le **français** et l’**allemand** sont officiellement couverts et recommandés dans WonderWord-UNI.
