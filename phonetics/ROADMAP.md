# Feuille de route — fiabilité FR/DE du laboratoire phonétique

> Document de travail pour compléter l'analyse acoustique de la Phase 4. Il fixe
> les trois chantiers restants, leurs critères d'acceptation et l'état actuel.
> **Aucune de ces phases n'est encore implémentée.**

## 1. État actuel : ce qui marche et à quel point

Il n'existe pas encore de corpus de validation : les chiffres ci-dessous sont
des **estimations d'ingénierie par couverture**, pas des précisions mesurées.
La seule façon d'obtenir un pourcentage défendable est la phase C.

| Aspect | État | Estimation |
| :--- | :--- | :--- |
| Backend acoustique (proxy → Praat → réponse) | Testé avec des WAV synthétiques et le proxy authentifié ; **pas** testé avec un vrai microphone | ~100 % fonctionnel |
| **Intégration dans l'UI actuelle** | Le `ShadowingView` capture un WAV, appelle `POST /api/phonetics/analyze` et affiche les valeurs réelles (courbe DTW, axes, conseils) ; **pas encore testé avec un vrai microphone** | **~100 % câblé, 0 % vérifié au micro** |
| Inventaire vocalique **français** | Tous les symboles du G2P français ont un prototype ; les nasales sont traitées sur un axe séparé | ~95 % de couverture |
| Inventaire vocalique **allemand** | Manquent `/ʏ/` (müssen), `/ɐ/` (Kinder) et les diptongues `/aɪ̯ aʊ̯ ɔʏ̯/` | ~70 % de couverture |
| Précision attendue **français** (audio propre, voyelles couvertes) | Non mesurée ; les tests synthétiques confondent encore `/u/` et `/o/` | 70–85 % |
| Précision attendue **allemand** | Non mesurée ; les trous ci-dessus pénalisent les mots courants | 45–60 % |
| Axe lexical (Vosk) | Désactivé par défaut, explicitement signalé comme indisponible | 0 % |
| Fiabilité **démontrée** (corpus, répétabilité) | Aucun corpus ni annotation experte | 0 % validé |

**Lecture rapide :** le moteur acoustique fonctionne et il est désormais branché
à l'interface : le WAV capturé part vers le proxy authentifié, puis vers Praat, et
les scores affichés viennent de la réponse. Il reste à le vérifier avec un vrai
microphone. L'analyse est plausible surtout pour le français, en audio propre, et
sans validation scientifique. Pour l'allemand, le moteur est bon mais la couche
phonologique est incomplète.

### Pourquoi pas 100 %

- Les formants varient avec la longueur du conduit vocal (homme/femme/enfant).
- Le G2P heuristique et l'IPA cible ne coïncident pas toujours avec la référence.
- Les diptongues et les nasales ne se réduisent pas à un centroïde F1/F2.
- Le bruit, la distance au micro et l'AGC dégradent le suivi des formants.
- Sans corpus annoté, on ne peut pas distinguer « ça marche » de « ça a l'air de marcher ».

L'objectif réaliste n'est donc pas « 100 % », mais **zéro affirmation fausse** :
verdicts fiables quand la confiance est suffisante, abstention explicite sinon.

---

## Préalable immédiat — rebrancher l'interface

Ce n'était pas l'une des trois phases, mais sans cela l'analyse restait
invisible pour l'utilisateur. **Fait le 30/11/2026 :**

- [x] Restaurer ou reporter dans le `ShadowingView` actuel l'appel à
  `POST /api/phonetics/analyze` (capture WAV, envoi, rendu des axes).
- [x] Supprimer les diagnostics simulés (« 100 % des unités », « −22 % »,
  courbe SVG statique) et les remplacer par les valeurs réelles.
- [x] Adapter les libellés au français, puisque le reste de l'interface a été
  unifié dans cette langue.
- [x] Vérifier que `client/src/lib/phonetics.ts` n'est plus orphelin et que le
  typecheck passe (`tsc -b`, `vite build`, `oxlint` sans erreur).
- [x] Vérifier que la réponse réelle du service correspond au type
  `PhoneticsAnalysis` (requête synthétique : clés identiques).
- [ ] **Vérification restante :** un enregistrement réel au microphone dans le
  navigateur (permission, décodage Web Audio, rééchantillonnage, multipart).

Le câblage est donc fait ; il reste un test manuel avec un vrai micro, qui ne
peut pas être automatisé ici.

---

## Phase A — Cohérence linguistique FR/DE

**Objectif :** que la cible IPA, la référence DTW et l'inventaire vocalique
parlent le même langage pour les deux langues.

**Durée estimée :** 1–2 jours.

### Tâches

- [ ] **A1. IPA cible via `espeak-ng`.**
  - Ajouter `synthesize_ipa(text, language)` : `espeak-ng -v <voix> --ipa -q`.
  - Utiliser la **même voix** que `synthesize_reference` pour que l'IPA cible et
    l'audio de référence soient cohérents.
  - Mettre en cache le résultat (mémoire + lexique/BD) et exposer
    `targetIpaSource: "espeak" | "heuristic"` dans la réponse.
  - Repli sur le G2P actuel si `espeak-ng` est absent, en baissant la confiance.
- [ ] **A2. Profils de langue.**
  - Créer `phonetics/app/languages/fr.py` et `de.py` (ou un JSON par langue) :
    inventaire, prototypes F1/F2, diptongues, ligne de base syllabique, voix
    `espeak`, clés de conseils.
  - Supprimer les dictionnaires codés en dur dans `analysis.py`.
- [ ] **A3. Inventaire allemand complet.**
  - Ajouter `/ʏ/`, `/ɐ/`, `/ɛː/`, `/øː/`, `/yː/` aux symboles et prototypes.
  - Modéliser `/aɪ̯/`, `/aʊ̯/`, `/ɔʏ̯/` comme trajectoires F1/F2 (pas un centroïde).
- [ ] **A4. Qualité du signal.**
  - Estimer le SNR (trames de parole vs silence), le clipping et la durée.
  - Si le signal est insuffisant : `quality: "insufficient"`, pas de score.
  - Passer `autoGainControl: false` dans `getUserMedia` (aujourd'hui `true`).
  - Adapter `maximum_formant` (≈4500–5000 Hz voix masculine, 5000–5500 féminine).
- [ ] **A5. Conseils localisés.**
  - Le backend renvoie des clés + paramètres (`vowel_mismatch`,
    `nasality_weak`, `pause_too_long`, …) au lieu de phrases françaises.
  - Le client les rend en espagnol ; le français reste disponible pour l'UI FR.
- [ ] **A6. Tests.**
  - Vérifier que chaque symbole produit par le G2P FR/DE a un prototype ou une
    règle explicite d'ignorance.
  - Ajouter des tests DE : `müssen` → `/ʏ/`, `Kinder` → `/ɐ/`, `Haus` → diptongue.
  - Test de non-régression FR (`/y/` vs `/u/`, nasales).

### Critères d'acceptation

1. `müssen`, `Kinder`, `Haus` produisent la bonne cible et un verdict cohérent.
2. Aucune chaîne française n'apparaît dans l'UI espagnole.
3. Un clip saturé ou trop bruité est refusé avec un message clair, sans score.
4. Les tests Python et le typecheck client passent.

---

## Phase B — Normalisation, alignement et confiance

**Objectif :** que la mesure soit robuste au locuteur et que le système sache
quand il ne sait pas.

**Durée estimée :** 3–5 jours.

### Tâches

- [ ] **B1. Normalisation par locuteur.**
  - Estimer un facteur de conduit vocal (ou appliquer Lobanov/Nearey sur
    log F1/log F2) à partir des voyelles du propre enregistrement.
  - Repli : élargir la tolérance et baisser la confiance si l'extrait est trop
    court pour estimer l'espace vocalique.
- [ ] **B2. Mesure au centre stable du noyau.**
  - Moyenne/médiane des trames de la portion centrale (50–60 %) du noyau, pas de
    toutes les trames.
  - Filtrer les trames non voisées et les formants aberrants.
- [ ] **B3. Alignement par DTW.**
  - Réutiliser le chemin DTW déjà calculé contre la référence pour associer
    chaque noyau de l'apprenant à son segment cible.
  - Repli sur l'alignement ordinal actuel avec `alignment: "coarse"` et
    confiance réduite.
- [ ] **B4. Confiance et abstention.**
  - Ajouter `confidence` (0–1) par axe à partir de : distance au prototype,
    durée du noyau, trames voisées, SNR, qualité du suivi.
  - Seuils : `≥ 0,7` verdict ; `0,4–0,7` approximatif ; `< 0,4` non concluant et
    exclu du score global.
- [ ] **B5. UI.**
  - Afficher la confiance et l'état « no concluyente » sans le présenter comme
    un échec de l'apprenant.
  - Mettre à jour les types dans `client/src/lib/phonetics.ts`.

### Critères d'acceptation

1. Un même enregistrement dont les formants sont décalés artificiellement de
   ±15 % reste correctement classé (test de robustesse au locuteur).
2. En ajoutant du bruit, la confiance baisse avant que le verdict ne devienne faux.
3. Les clips courts ou ambigus sont marqués non concluants, pas « incorrects ».
4. Aucune régression sur les 12 tests existants.

---

## Phase C — Validation et calibrage

**Objectif :** remplacer les estimations par des chiffres mesurés et démontrer
la fiabilité dans le cadre du master.

**Durée estimée :** 1–2 semaines (hors collecte des participants).

### Tâches

- [ ] **C1. Corpus.**
  - 15–20 locuteurs par langue (natifs + apprenants), 2–3 prises par énoncé.
  - Consentement, métadonnées (sexe, âge, micro, bruit), consignes identiques.
  - Annotation par un phonéticien : voyelle perçue, nasalité, `/ʁ/`, pauses.
- [ ] **C2. Métriques.**
  - Précision/rappel par voyelle, matrice de confusion, taux d'abstention.
  - Fiabilité test-retest (ICC) et corrélation DTW / jugement expert.
- [ ] **C3. Calibrage.**
  - Fixer les seuils par langue sur un jeu d'entraînement, puis évaluer sur un
    jeu de test séparé (ne jamais calibrer sur le test).
- [ ] **C4. Rapport.**
  - Documenter les résultats, les limites et les cas d'échec.
  - Mettre à jour `README.md` et `phonetics/README.md` avec les chiffres réels.

### Critères d'acceptation (proposition à valider)

| Indicateur | Cible |
| :--- | :--- |
| Acierto entre veredictos decididos (contrastes del shadowing: `/y/–/u/`, `/ʏ/–/ʊ/`, nasales) | ≥ 90 % |
| Falsos « correcto » | < 5 % |
| Tasa de abstención en audio limpio | ≤ 25 % |
| Fiabilidad test-retest (ICC) | ≥ 0,75 |
| Cobertura del inventario FR y DE | 100 % de los símbolos del G2P |

Si no se alcanzan, la decisión correcta es **abstenerse más** y no publicar una
precisión inflada.

---

## Orden, dependencias y riesgos

```text
P0 (interface rebranchée — vérification micro restante)
   └── A (cohérence linguistique)
          └── B (robustesse et confiance)
                 └── C (validation et calibrage)
```

- **A** no depende de nada y desbloquea el alemán.
- **B** necesita A para comparar contra objetivos correctos.
- **C** necesita A y B congelados; si se cambia el algoritmo después, hay que
  recalibrar.

Riesgos principales: diferencias entre la IPA de `espeak-ng` y la referencia
sintetizada, errores de seguimiento de formantes en voces agudas, corpus trop
petit pour conclure, et variabilité des micros. Chacun doit être documenté comme
limite, pas masqué.

## Hors périmètre (assumé)

- **Vosk / score lexical** : reste optionnel et désactivé par défaut ; il fera
  l'objet d'un chantier séparé (modèle FR + DE, taille de l'image, WER).
- **Notation clinique ou diplomatique** : le service reste un outil pédagogique
  d'indices acoustiques, pas un dispositif de diagnostic orthophonique.
- **Langues en, es, ru** : acceptées par l'API mais non validées ; ne pas les
  présenter comme fiables tant que la phase C ne les couvre pas.
