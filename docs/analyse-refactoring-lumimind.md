# LumiMind — Analyse technique & plan de refactoring

> Document d'analyse produit lors de l'audit du dépôt `lumi-mind/lumimind`.
> Il regroupe **l'état des lieux backend**, **l'état des lieux frontend**, **la liste de la dette technique**,
> **l'analyse des lenteurs** et le **plan de découpage** détaillé.
> Aucun code n'a été modifié pour produire ce document.

---

## 1. Contexte et objectif

- **Projet** : LumiMind (plateforme de création/gestion de cours, quiz, sondages, évaluations et documents GED).
- **Repère de revue** : au-delà de **150 lignes**, vérifier si le fichier porte plusieurs
  responsabilités. Ce seuil n'est pas une limite absolue : ne pas déplacer du code uniquement pour
  réduire le nombre de lignes.
- **Contraintes** : la pile est figée (FastAPI/SQLAlchemy/Alembic/PostgreSQL + Keycloak côté backend ;
  Angular 22 standalone + Tailwind + Keycloak + TinyMCE/TipTap/pdfjs + Uploadcare côté frontend).
- **Méthode** : on conserve les **barrels de réexport** (`entities.py`, `schemas/entities.py`,
  `services/api/api.services.ts`) afin de garantir **zéro régression d'import** pendant la migration.

---

## 2. Architecture actuelle

### 2.1 Vue d'ensemble

```
lumimind/
├── backend/                 FastAPI + SQLAlchemy + Alembic
│   ├── app/
│   │   ├── core/            base DB, session GPAO, sécurité JWT
│   │   ├── models/          modèles SQLAlchemy (source réelle : entities.py)
│   │   ├── schemas/         contrats Pydantic
│   │   ├── routers/         routes HTTP (domaines + sous-packages)
│   │   ├── services/        logique métier
│   │   ├── config.py
│   │   └── main.py          app + lifespan + enregistrement des routers
│   ├── alembic/             migrations
│   ├── scripts/             utilitaires DB
│   └── tests/               pytest
└── frontend/                Angular 22 (SSR activé)
    └── src/
        ├── app/
        │   ├── core/        api/ · auth/ · guards/ · models/
        │   ├── pages/       apprenant/ · manager/ · admin/ · redirect/ · unauthorized/
        │   ├── services/    api/api.services.ts (monolithe HTTP + types)
        │   ├── app.routes.ts · app.config.ts · keycloak.config.ts
        │   ├── app.scss · styles.scss
        ├── environments/    env.dev.ts · env.prod.ts
        ├── main.ts · main.server.ts · server.ts
```

### 2.2 Backend (FastAPI)

- **Point d'entrée** : `app/main.py` (42 lignes) — `lifespan` exécute `parametrage.precharger_tables()`
  (autoload des tables GPAO) puis `ged.medias.cleanup_temp_media()`. Les routers sont enregistrés dans
  une boucle : `manager, user, parametrage, courses, quizzes, surveys, tests_evaluation, ged, document_editor`,
  puis route `/api/sante`.
- **Naming** : français majoritaire (`cours_service.py`, `parametrage.py`, `obtenir_session`,
  `precharger_tables`) ; quelques fichiers en anglais (`course_service.py`, `keycloak.py`).
- **Modèles SQLAlchemy** : **source unique = `models/entities.py` (484 lignes)**. Les fichiers
  `models/{cours,plpf,ged,evaluation,formation,utilisateur}.py` ne sont que des **shims de compatibilité
  de 5 lignes** ; `models/__init__.py` (70) réexporte tout ; `models/base_model.py` (17) fournit
  `uuid_value` + `TimestampMixin`.
- **Schémas Pydantic** : deux sources coexistent.
  - `schemas/entities.py` (263) : **contrat principal réellement utilisé par les routers**
    (`CourseCreate/Read`, `LessonCreate/Read`, `Quiz*`, `Assessment*`, `EvaluationTest*`, `Document*`, etc.).
    Il redéfinit `ApiModel` et `PlpfIds` **en doublon** de `schemas/base.py`.
  - `schemas/base.py` (14) : définit `ApiModel` et `PlpfIds`.
  - `schemas/cours.py` (195) : **contrat moderne** du domaine cours (`CourseCreateRequest`, `CourseUpdate`,
    `CourseListItem`, `CourseRead`, `CourseVersionRead`, `CourseCorrectionRequest`, `CourseLessonCreate`).
  - `schemas/formation.py` (27) et `schemas/ged.py` (27) : petits contrats annexes.
  - `schemas/__init__.py` (7) : `__all__` vide, pas de barrel.
- **Routeurs** : mix de fichiers plats et de sous-packages. Le package `routers/courses/` **masque** le
  fichier orphelin `routers/courses.py`. Idem : `routers/ged/` est un package.
- **Services** : `services/course_service.py` (418, vivant) et `services/cours_service.py` (186, mort)
  sont deux implémentations **du même `CourseService`**.

### 2.3 Frontend (Angular 22 SSR)

- **Bootstrap** : `main.ts` / `main.server.ts` / `server.ts`, SSR actif (`outputMode: "server"`,
  `ssr.entry: src/server.ts`). `app.config.ts` + `keycloak.config.ts` (88 lignes) initialisent Keycloak.
- **Routage** : `app.routes.ts` (28) importe **statiquement** `ManagerComponent` et `UserComponent`
  (aucun `loadComponent`) → tout est chargé au démarrage.
- **Couche données** :
  - **Legacy** : `services/api/api.services.ts` (550) = monolithe HTTP + types, importé par **16 fichiers**.
  - **Moderne** : `core/api/*` (`admin-api` 21, `cours-api` 53, `ged-api` 41, `parametrage-api` 35,
    `file-upload` 24) + `core/models/*` (`cours.model.ts` 92, `ged.model.ts` 40, `parametrage.model.ts` 7),
    importé par **6 fichiers** (`editeur.component.ts`, `cours-saving.service(.spec).ts`, `ged.page.ts`,
    `ged-upload-dialog.component.ts`, `plpf-selection.service.ts`).
- **Auth** : `core/auth/auth.service.ts` (184), `core/auth/fournir-auth-de-test.ts` (14),
  `core/guards/role.guards.ts` (32).
- **Éditeurs riches** : TinyMCE (`editeur.component.ts` + `editeur.config.ts`, import statique +
  `scripts` global + copie `assets` dans `angular.json`), TipTap/`ngx-tiptap` (`simple-editor-reactive.ts`),
  DOMPurify, pdfjs (worker en asset, chargé dynamiquement), Uploadcare (`@uploadcare/file-uploader`).

---

## 3. Inventaire des fichiers (comptages réels)

> **Méthodologie** : les comptages sont réalisés avec
> `(Get-Content -LiteralPath $f).Count` / `[System.IO.File]::ReadAllLines($f)`.
> ⚠️ `Get-Content ... | Measure-Object -Line` **sous-compte** car il **ignore les lignes vides** :
> ne pas l'utiliser pour évaluer la taille des fichiers.

### 3.1 Backend

| Domaine | Fichier | Lignes |
|---|---|---:|
| models | `models/entities.py` | 484 |
| models | `models/__init__.py` | 70 |
| models | `models/base_model.py` | 17 |
| models | `models/{cours,plpf,ged,evaluation,formation,utilisateur}.py` (×6) | 5 chacun |
| schemas | `schemas/entities.py` | 263 |
| schemas | `schemas/cours.py` | 195 |
| schemas | `schemas/formation.py` | 27 |
| schemas | `schemas/ged.py` | 27 |
| schemas | `schemas/base.py` | 14 |
| schemas | `schemas/__init__.py` | 7 |
| routers | `routers/quizzes.py` | 458 |
| routers | `routers/courses/cours.py` | 346 |
| routers | `routers/ged/documents.py` | 286 |
| routers | `routers/surveys.py` | 246 |
| routers | `routers/parametrage.py` | 239 |
| routers | `routers/ged/references.py` | 224 |
| routers | `routers/tests_evaluation.py` | 222 |
| routers | `routers/document_editor.py` | 208 |
| routers | `routers/courses.py` **(mort, cassé)** | 158 |
| routers | `routers/ged/storage.py` | 109 |
| routers | `routers/ged/medias.py` | 108 |
| routers | `routers/ged/serializers.py` | 89 |
| routers | `routers/ged/lecture.py` | 77 |
| routers | `routers/courses/lecons.py` | 60 |
| routers | `routers/ged/config.py` | 35 |
| routers | `routers/courses/dependencies.py` | 23 |
| routers | `routers/ged/utilisateur.py` | 22 |
| routers | `routers/courses/__init__.py` | 14 |
| routers | `routers/ged/__init__.py` | 12 |
| routers | `routers/manager.py` / `user.py` | 10 |
| routers | `routers/__init__.py` | 1 |
| services | `services/course_service.py` | 418 |
| services | `services/cours_service.py` **(mort)** | 186 |
| services | `services/keycloak.py` | 164 |
| services | `services/lecon_service.py` | 80 |
| services | `services/utilisateur_service.py` | 40 |
| core | `core/base.py` | 62 |
| core | `core/securite.py` | 59 |
| core | `core/gpao.py` | 44 |
| core | `core/__init__.py` | 1 |
| main | `app/main.py` | 42 |
| tests | `tests/test_courses.py` | 656 |
| tests | `tests/test_assessments.py` | 522 |
| tests | `tests/test_ged.py` | 337 |
| tests | `tests/test_parametrage.py` | 188 |
| tests | `tests/test_auth.py` | 109 |
| tests | `tests/test_sante.py` | 51 |
| tests | `tests/test_document_editor.py` | 49 |
| tests | `tests/test_database_config.py` | 16 |
| migration | `alembic/versions/*` (16 migrations, max `0c6652520cbf_initial_schema.py` = 361) | ≤361 |
| scripts | `scripts/create_database.py` | 63 |
| scripts | `scripts/inspect_database.py` | 14 |

### 3.2 Frontend

| Domaine | Fichier | Lignes |
|---|---|---:|
| admin | `pages/admin/admin.component.scss` | 1005 |
| manager | `pages/manager/creation-cours/creation-cours.page.ts` | 854 (audit initial ; 614 après extraction du workspace) |
| manager | `pages/manager/quiz/quiz.page.ts` | 809 |
| manager | `pages/manager/quiz-generation/quiz-generation.page.html` | 569 |
| services | `services/api/api.services.ts` | 550 |
| manager | `pages/manager/manager.ts` | 545 |
| manager | `pages/manager/sondage/sondage.page.ts` | 522 |
| manager | `pages/manager/sondage/sondage.page.html` | 426 |
| manager | `pages/manager/cours/cours.page.html` | 418 |
| manager | `pages/manager/quiz-generation/quiz-generation.page.ts` | 416 |
| admin | `pages/admin/admin.component.html` | 401 |
| manager | `pages/manager/manager.html` | 397 |
| manager | `pages/manager/cours/cours.page.ts` | 369 |
| manager | `pages/manager/creation-cours/creation-cours.page.html` | 353 (audit initial ; 65 après extraction du workspace) |
| manager | `.../components/editeur/editeur.component.scss` | 338 |
| manager | `.../components/editeur/editeur.component.ts` | 310 |
| manager | `pages/manager/tests/tests.page.ts` | 281 |
| admin | `pages/admin/services/evaluation.service.ts` | 276 |
| global | `app.scss` | 258 |
| manager | `pages/manager/quiz/quiz.page.html` | 237 |
| admin | `pages/admin/admin.component.spec.ts` | 235 |
| manager | `pages/manager/ged/ged.page.ts` | 220 |
| manager | `.../components/arborescence/arborescence.component.scss` | 218 |
| manager | `pages/manager/tests/tests.page.html` | 209 |
| admin | `pages/admin/admin.component.ts` | 207 |
| manager | `pages/manager/quiz/editor/quiz-editor.component.html` | 197 |
| manager | `pages/manager/shared/plpf-selection.service.ts` | 184 |
| manager | `pages/manager/cours/data/cours-apercu.ts` | 184 |
| auth | `core/auth/auth.service.ts` | 184 |
| manager | `.../components/arborescence/arborescence.component.html` | 164 |
| admin | `pages/admin/services/validation.service.ts` | 162 |
| manager | `pages/manager/quiz/data/quizs-apercu.ts` | 159 |
| manager | `pages/manager/manager.spec.ts` | 157 |
| manager | `.../creation-cours/services/arborescence.service.ts` | 155 |
| manager | `pages/manager/components/sidebar/sidebar.component.html` | 151 |
| manager | `.../components/editeur/editeur.component.html` | 150 |
| manager | `.../ged/components/ged-upload-dialog/ged-upload-dialog.component.css` | 142 |
| manager | `.../ged/components/ged-upload-dialog/ged-upload-dialog.component.html` | 139 |
| manager | `pages/manager/sondage/data/sondages-apercu.ts` | 136 |
| manager | `pages/manager/ged/ged.page.html` | 132 |
| manager | `.../creation-cours/services/arborescence.service.spec.ts` | 127 |
| global | `styles.scss` | 147 |
| core | `core/models/cours.model.ts` | 92 |
| config | `keycloak.config.ts` | 88 |
| manager | `.../components/arborescence/arborescence.component.ts` | 87 |
| manager | `.../services/cours-saving.service.spec.ts` | 84 |
| manager | `.../ged/utils/ged-documents.utils.ts` | 83 |
| manager | `.../components/creation-metadata-dialog/*.css` | 83 |
| manager | `pages/manager/cours/cours.page.spec.ts` | 81 |
| manager | `.../components/simple-editor-reactive/simple-editor-reactive.html` | 75 |
| manager | `.../components/sidebar/sidebar.component.scss` | 72 |
| manager | `.../components/creation-metadata-dialog/*.ts` | 69 |
| core | `core/models/ged.model.ts` | 40 |
| core | `core/api/*` | 21–53 |
| core | `core/guards/role.guards.ts` | 32 |
| core | `core/api/file-upload.service.ts` | 24 |
| core | `core/models/parametrage.model.ts` | 7 |

Fichiers frontend **> 100 lignes** concernés par le découpage : ~55 (tous domaines confondus, .ts/.html/.scss/.css).

### 3.3 Note sur `app.routes.ts`

`app.routes.ts` (28 lignes) ne contient que 6 routes, toutes en **import statique**. C'est un fichier court
mais c'est **la principale cause de chargement eager** (voir section 5).

---

## 4. Dette technique

### 4.1 Code mort

| Fichier | Lignes | Nature |
|---|---:|---|
| `backend/app/routers/courses.py` | 158 | **Cassé** : la ligne 5 est un appel orphelin `success = CourseService.delete_course(db, course_id)` sans imports ni fonction. **Masqué** par le package `app/routers/courses/` (importé par `main.py` via `from app.routers import courses`). À supprimer. |
| `backend/app/services/cours_service.py` | 186 | **Doublon mort** de `services/course_service.py`. Définit une seconde classe `CourseService` (avec `_resoudre_reference`, `_verifier_references`, `_appliquer`) qui n'est importée par personne. À supprimer. |

Vérification de non-usage : `main.py` importe `from app.routers import courses, ...` → résout le **package**
`app/routers/courses/__init__.py`, jamais le module plat du même nom. Aucun `import cours_service` dans
`app/` en dehors du fichier lui-même.

### 4.2 Doublons réels

1. **`CourseService.get_lessons` défini deux fois** dans `services/course_service.py`
   (lignes **288–291** et **389–392**), corps identiques. La seconde définition écrase la première.
2. **Résolution des références PLPF dupliquée** dans 3 endroits :
   - `services/course_service.py` → `_resolve_reference` (ligne 131) ;
   - `services/cours_service.py` → `_resoudre_reference` (ligne 15, module mort) ;
   - `routers/ged/references.py` → `sync_reference` / `resolve_plpf` (lignes 156 / 204).
   → centraliser dans `app/services/references_plpf.py`.
3. **`ApiModel` + `PlpfIds` redéfinis** dans `schemas/entities.py` (lignes 7 / 11) **et** `schemas/base.py`
   (lignes 4 / 8). → `schemas/entities.py` doit importer depuis `schemas/base.py`.
4. **Deux implémentations `CourseService`** (vivante + morte, cf. 4.1).
5. **Cascade PLPF ré-implémentée côté frontend** dans 4 endroits (`manager.ts`,
   `creation-cours.page.ts`, `quiz-generation.page.ts`, `ged`) alors que `PlpfSelectionService` (184)
   existe déjà.
6. **Logique d'édition d'évaluation partagée ~90 %** entre `quiz.page.ts` et `sondage.page.ts`
   (création de question vide, CRUD options/matrice, construction du payload, échelle NPS/RATING).

### 4.3 Shims / fichiers de compatibilité

- **Backend modèles** : `models/{cours,plpf,ged,evaluation,formation,utilisateur}.py` = 5 lignes chacun,
  simples réexports depuis `models/entities.py`. Ils constituent le point naturel de découpage
  (plan Backend Phase 1) : transformer ces shims en **vraies sources** et réduire `entities.py` à un barrel.
- **Backend schémas** : `schemas/base.py` est la vraie source de `ApiModel`/`PlpfIds` ; `schemas/entities.py`
  duplique au lieu d'importer.
- **Frontend** : `services/api/api.services.ts` sert de barrel/types legacy ; il doit devenir un simple
  réexport vers `core/models/*` et `core/api/*` (plan Frontend Phase 0).

---

## 5. Analyse des lenteurs (démarrage / reload)

Classées par **impact décroissant**.

### 5.1 Aucun lazy loading (impact majeur)

- `app.routes.ts` importe statiquement `ManagerComponent` (`pages/manager/manager.ts`) et
  `UserComponent` (`pages/apprenant/apprenant`).
- `manager.ts` (545) importe **statiquement** toutes les pages du manager (quiz, sondage, cours,
  création-cours, gestion, tests, ged, paramétrage…), y compris `// QuizPage,` commenté dans `imports`.
- Conséquence : le **chunk initial** embarque l'intégralité de l'application ; TinyMCE, TipTap,
  ToastUI/pdfjs, Uploadcare, DOMPurify sont dans le bundle de démarrage.
- **Correction** : `loadComponent` par route + `loadChildren`/`loadComponent` par page (Frontend Phase 1),
  et `@defer` pour les blocs lourds (éditeurs) dans les templates.

### 5.2 SSR activé en développement (impact majeur sur le reload)

- `angular.json` : `outputMode: "server"` + `ssr.entry: src/server.ts`.
- `ng serve` compile **browser + server** et exécute le rendu serveur → chaque rebuild/reload est
  nettement plus lent et la sortie double.
- **Correction** : proposer un target de dev sans SSR (`"ssr": false` sur la configuration `development`,
  ou un projet `frontend:serve` spécifique) ; garder le SSR uniquement pour la configuration `production`.

### 5.3 Bibliothèques lourdes en imports statiques (impact élevé)

- **TinyMCE** : `editeur.component.ts` importe `EditorModule` (ligne 16) statiquement, `angular.json`
  copie tout `node_modules/tinymce` en assets et charge `tinymce.min.js` en script global.
- **TipTap** : `simple-editor-reactive.ts` importe `@tiptap/starter-kit`, extensions `code-block-lowlight`,
  `image`, `link`, `placeholder`, `youtube` + `ngx-tiptap` (lignes 5–8) statiquement.
- **DOMPurify** : `editeur.component.ts` (ligne 17).
- **Seul `pdfjs` est déjà chargé dynamiquement** (`creation-cours.page.ts`).
- **Budgets** `angular.json` : initial `maximumWarning 1800kB` / `maximumError 2.5MB` (très permissifs),
  `anyComponentStyle 12kB/16kB` (or `admin.component.scss` = 1005 lignes → risque de dépassement).
- **Correction** : `import()` dynamique dans les composants d'édition + `@defer` + `isPlatformBrowser`
  (déjà utilisé dans `editeur.component.ts`), charger TinyMCE/CSS/workers seulement à l'ouverture de
  l'éditeur ; ne pas charger les scripts TinyMCE globalement.

### 5.4 Fichiers sources volumineux (impact moyen, sur la compilation)

- `admin.component.scss` 1005, `creation-cours.page.ts` 829, `quiz.page.ts` 809,
  `quiz-generation.page.html` 569, `manager.ts` 545, `sondage.page.ts` 522, `api.services.ts` 550…
- Impact : temps de compilation/resolution TS et SCSS plus élevés, difficultés de rechargement à chaud.
- **Correction** : découpage (plans Backend/Frontend ci-dessous).

### 5.5 Keycloak sur IP LAN + `loadUserProfile` (impact moyen)

- `env.dev.ts` : `apiUrl: http://localhost:8000/api` **mais** `keycloak.url: http://192.168.12.170/keycloak`.
- La séquence de démarrage fait un aller-retour réseau vers une IP LAN (latence, risque
  d'indisponibilité) + chargement du profil utilisateur.
- **Correction** : utiliser `http://localhost/keycloak` en dev (via proxy) ou documenter/paramétrer
  l'hôte ; différer `loadUserProfile()` après le premier rendu.

### 5.6 Backend `lifespan` bloquant (impact moyen sur le premier démarrage)

- `main.py` : avant de servir la moindre requête, `parametrage.precharger_tables()` **autoload les tables
  GPAO** (réflexion SQLAlchemy = requêtes `information_schema`) puis `cleanup_temp_media()`.
- **Correction** : rendre le préchargement **paresseux/idempotent** (mise en cache au premier accès réel),
  ou l'exécuter dans une tâche de fond sans bloquer l'`uvicorn` startup.

### 5.7 Divers

- `styles.scss` (147) + `app.scss` (258) : CSS global non découpé.
- `ged-upload-dialog.component.css` (142) + `@uploadcare/file-uploader` chargé au niveau app.

---

## 6. Plan de refactoring backend

Objectif : **aucun fichier > 100 lignes**, sans casser les imports (barrels conservés).

### Phase 0 — Nettoyage (sans risque)

1. **Supprimer** `backend/app/routers/courses.py` (158, cassé/masqué).
2. **Supprimer** `backend/app/services/cours_service.py` (186, doublon mort).
3. **Supprimer** la définition dupliquée de `CourseService.get_lessons`
   (`services/course_service.py:389-392`, garder `288-291`).
4. Vérifier `python -c "import app.main"` + `pytest`.

### Phase 1 — Modèles (`models/`)

Transformers les shims en sources réelles et faire de `entities.py` un barrel :

| Nouveau fichier | Contenu | Cible |
|---|---|---:|
| `models/utilisateur.py` | `User`, `UserRole`, `Role`, `LearnerProfile`, `ManagerProfile` | ~80 |
| `models/plpf.py` | `Processus`, `LigneProduction`, `Plan`, `Fonction` | ~70 |
| `models/cours.py` | `Course`, `CourseModule`, `Lesson`, `CourseVersion`, `CourseValidation`, `CourseGeneration`, `CourseAssignment`, `CourseDocument`, `LessonDocument`, `Enrollment`, `Progression` | ~100 |
| `models/evaluation.py` | `Quiz`, `Question`, `AnswerChoice`, `AttemptAnswer`, `Survey`, `EvaluationTest`, `EvaluationAttempt`, `TrainingSession` | ~100 |
| `models/ged.py` | `Document`, `DocumentVersion`, `DocumentHistory`, `Notification` | ~80 |
| `models/entities.py` | barrel : `from app.models.<domaine> import *` + `__all__` | ~10 |

- Déplacer les imports `models/entities.py` → `models/<domaine>` dans le code, puis réduire `entities.py`.
- Conserver `models/__init__.py` (barrel) tel quel.

### Phase 2 — Schémas (`schemas/`)

1. `schemas/entities.py` **importe** `ApiModel`/`PlpfIds` depuis `schemas/base.py` (fin du doublon).
2. Éclater `schemas/entities.py` (263) :

| Nouveau fichier | Contenu | Cible |
|---|---|---:|
| `schemas/cours_crud.py` | `CourseCreate`, `CourseRead`, `LessonCreate`, `LessonRead` | ~60 |
| `schemas/quiz.py` | `QuizQuestion`, `QuizCreate`, `QuizGenerationRequest`, `QuizRead` | ~70 |
| `schemas/assessment.py` | `AssessmentOption`, `AssessmentQuestionType`, `AssessmentQuestion`, `AssessmentDraftCreate`, `AssessmentRead` | ~70 |
| `schemas/evaluation.py` | `EvaluationTestCreate`, `EvaluationTestRead` | ~40 |
| `schemas/ged.py` | `DocumentCreate`, `DocumentVersionRead`, `DocumentRead`, `ValidationCreate`, `HistoryRead` | fusionner avec l'existant | ~60 |
| `schemas/formation.py` | `SessionCreate`, `EnrollmentCreate`, `ProgressionUpdate` | fusionner avec l'existant | ~40 |
| `schemas/entities.py` | barrel de réexport (compatibilité) | ~15 |

- `schemas/cours.py` (195) → découper en `schemas/cours/` (request, update, read, list, version) si > 100.

### Phase 3 — Services (`services/`)

1. Éclater `services/course_service.py` (418) en package `services/cours/` :
   - `__init__.py` (façade `CourseService` qui agrège, ~30)
   - `creation.py` (`create_course`, `_creer_sous_chapitres`, `_synchroniser_lecons`, `_synchroniser_modules`)
   - `lecture.py` (`get_course`, `get_lessons`, `get_courses`, `get_courses_by_user`)
   - `mise_a_jour.py` (`update_course`, `add_lesson`, `update_lesson`, `delete_lesson`)
   - `suppression.py` (`delete_course`)
   - `references_plpf.py` (centralisation `_resolve_reference` + `_validate_course_references`)
2. Éclater `services/keycloak.py` (164) en package `services/keycloak/`
   (`recherche_utilisateurs.py`, `provisionnement.py`, `jetons.py`…).
3. Déplacer `_resolve_reference`/`sync_reference`/`resolve_plpf` vers `services/references_plpf.py`
   (partagé entre cours et GED).
4. `lecon_service.py` (80) et `utilisateur_service.py` (40) : à conserver/splitter seulement si dépassement.

### Phase 4 — Routeurs (`routers/`)

Créer un sous-package par routeur > 100 lignes (patron déjà en place pour `courses/` et `ged/`) :

| Routeur actuel | Découpage |
|---|---|
| `quizzes.py` (458) | package `quizzes/` : `__init__` (router), `validation.py` (les `_validate_*`, `_normalize_legacy_question`), `serialisation.py` (`_read_quiz`, `_public_questions`, `_canonical_request`), `crud.py`, `workflow.py` (publier/valider/soumettre) |
| `courses/cours.py` (346) | `courses/cours.py` → `creation.py`, `lecture.py`, `workflow.py`, `suppression.py`, `plpf_labels.py` (`_avec_libelles_plpf`) |
| `surveys.py` (246) | package `surveys/` : `validation.py` (`_parse_draft`), `serialisation.py` (`_read`), `crud.py`, `workflow.py` |
| `tests_evaluation.py` (222) | package `tests_evaluation/` (crud / validation / workflow) |
| `parametrage.py` (239) | package `parametrage/` (routes + `precharger_tables`) |
| `document_editor.py` (208) | package `document_editor/` |
| `ged/documents.py` (286) | découper en `documents_crud.py` / `documents_versions.py` / `documents_workflow.py` |
| `ged/references.py` (224) | extraire `REFERENCE_SPECS` + `source_table`/`source_record` vers `ged/gpao_source.py` ; garder `resolve_plpf` |

### Phase 5 — Tests (`tests/`)

Éclater les gros fichiers en packages avec un `conftest.py` commun :

| Fichier actuel | Découpage |
|---|---|
| `test_courses.py` (656) | `tests/courses/` (`test_creation.py`, `test_lecture.py`, `test_workflow.py`, `test_suppression.py`) |
| `test_assessments.py` (522) | `tests/quizzes/` + `tests/surveys/` |
| `test_ged.py` (337) | `tests/ged/` (`test_documents.py`, `test_upload.py`, `test_references.py`) |
| `test_parametrage.py` (188) | `tests/parametrage/` |
| `tests/conftest.py` | fixtures partagées (client, session, GPAO) |

---

## 7. Plan de refactoring frontend

Objectif : **aucun fichier > 100 lignes**, lazy loading et imports dynamiques.

### Phase 0 — Socle données (barrel & modèles)

1. **Éclater `services/api/api.services.ts` (550)** en conservant un barrel de compatibilité :
   - Nouveaux modèles : `core/models/quiz.model.ts`, `core/models/assessment.model.ts`,
     `core/models/evaluation.model.ts`, `core/models/utilisateur.model.ts` (+ étendre
     `cours.model.ts` 92, `ged.model.ts` 40, `parametrage.model.ts` 7).
   - Nouveaux services : `core/api/quiz-api.service.ts`, `core/api/survey-api.service.ts`,
     `core/api/test-api.service.ts` (+ étendre `cours-api` 53, `ged-api` 41, `admin-api` 21,
     `parametrage-api` 35).
   - `services/api/api.services.ts` → **barrel de réexport** (~30) qui réexporte types + services ;
     les **16 importeurs** continuent de fonctionner sans modification.
2. Migrer progressivement les 16 importeurs legacy vers `core/api/*` + `core/models/*` (même mécanique
   que les 6 déjà migrés), puis supprimer le barrel.

### Phase 1 — Bootstrap & lazy loading (impact lenteur n°1)

1. `app.routes.ts` : remplacer `component:` par `loadComponent:` (ou `loadChildren` par section).
2. Éclater `manager.ts` (545) :
   - `manager.ts` → **shell** (~110) : layout + router-outlet + navigation ;
   - `manager/services/manager-plpf.service.ts` (cascade PLPF du shell) ;
   - `manager/services/manager-assignation.service.ts` (assignation utilisateurs) ;
   - `manager/manager.config.ts` (menu / constantes / mapping routes ↔ labels).
3. Éclater `manager.html` (397) en partials (`manager/sections/*.html`).
4. Passer les pages en `loadComponent` et les éditeurs lourds en `@defer` / `import()`.

### Phase 2 — Unifier la cascade PLPF

- Supprimer les réimplémentations dans `manager.ts`, `creation-cours.page.ts`,
  `quiz-generation.page.ts`, `ged` ; tout passer par `pages/manager/shared/plpf-selection.service.ts` (184).
- Si le service dépasse 100 lignes après ajout, le scinder
  (`plpf-selection.service.ts` + `plpf-cascade.ts` pour les appels `parametrage`).

### Phase 3 — Module partagé d'édition d'évaluation (quiz + sondage)

Créer `pages/manager/assessment/` :
- `models/assessment.models.ts` (types question/settings) ;
- `services/assessment-api.service.ts` + `assessment-validation.ts` ;
- `utils/assessment.utils.ts` (création question vide, options, matrice, payload, échelle NPS/RATING) ;
- `components/assessment-editor/` + `components/assessment-question/` + `components/assessment-settings/`.
- `quiz.page.ts` (809) et `sondage.page.ts` (522) consomment ce module → chaque page retombe < 100 lignes
  par composant/section.

### Phase 4 — Découpage des pages volumineuses

| Page | Fichiers actuels | Découpage |
|---|---|---|
| quiz | `quiz.page.ts` 809, `.html` 237, `editor/quiz-editor.component.html` 197 | shell + sections (`liste`, `editeur`, `apercu`, `settings`) + `quiz.page.service.ts` |
| sondage | `sondage.page.ts` 522, `.html` 426 | idem (réutilise le module assessment) |
| creation-cours | page d'orchestration + composants `parcours-document-cours`, `classification-cours`, `editeur-modules-pdf`, `creation-cours-workspace` ; services de persistance, coordination, aperçu, workflow et affichage PDF | L'extraction du workspace déplace les transitions d'affichage et la navigation de l'arborescence. La page fait 614 lignes et conserve le chargement, la sauvegarde, les erreurs globales et les opérations métier ; poursuivre uniquement si une responsabilité distincte reste identifiable |
| quiz-generation | `quiz-generation.page.ts` 416, `.html` 569 | shell + `services/quiz-generation.service.ts` + sections (`source`, `parametres`, `apercu`, `resultat`) |
| cours | `cours.page.ts` 369, `.html` 418 | shell + `services/cours-detail.service.ts` + sections |
| tests | `tests.page.ts` 281, `.html` 209 | shell + sections |
| ged | `ged.page.ts` 220, `.html` 132 | shell + `services/ged.page.service.ts` + sections (déjà partiellement en composants) |

- `creation-cours/components/editeur/` : `editeur.component.ts` (310), `.scss` (338), `.html` (150),
  `editeur.config.ts` (108) → scinder le composant (toolbar, contenu, médias) et le SCSS en partials.
- `creation-cours/components/arborescence/` : `.scss` (218), `.html` (164), `.ts` (87),
  `services/arborescence.service.ts` (155, `spec` 127) → scinder service + styles.
- `cours/data/cours-apercu.ts` (184), `quiz/data/quizs-apercu.ts` (159),
  `sondage/data/sondages-apercu.ts` (136) → éclater en fichiers de données par thème (Phase 6).

### Phase 5 — Admin

- `admin.component.ts` (207) → shell + `services/apercu-cours.service.ts` ;
- `admin/services/evaluation.service.ts` (276) → scinder (liste / validation / détail) ;
- `admin/services/validation.service.ts` (162) → scinder ;
- `admin.component.html` (401) → partials ;
- `admin.component.scss` (1005) → `admin/styles/_partials/*.scss` importés depuis un fichier principal court
  (attention au budget `anyComponentStyle`).

### Phase 6 — Données statiques, styles globaux, tests

- Éclater les fichiers `*-apercu.ts` (cours 184, quiz 159, sondage 136) par catégorie.
- `app.scss` (258) + `styles.scss` (147) → partials Tailwind/utilitaires.
- `ged/components/ged-upload-dialog/ged-upload-dialog.component.css` (142) + `.html` (139) + `.ts` (117)
  → scinder.
- Tests volumineux à découper : `admin.component.spec.ts` (235), `manager.spec.ts` (157),
  `arborescence.service.spec.ts` (127), `creation-cours.page.spec.ts` (114),
  `cours-saving.service.spec.ts` (84), `cours.page.spec.ts` (81).

---

## 8. Ordre d'exécution recommandé

1. **Frontend Phase 1 (lazy loading)** — gain de lenteur immédiat et observable, risque faible.
2. **Frontend Phase 0 (barrel données)** — met fin au monolithe `api.services.ts` sans toucher aux importeurs.
3. **Backend Phase 0 (nettoyage)** — supprime le code mort, aucun risque fonctionnel.
4. **Frontend Phase 2 (cascade PLPF unifiée)** — déduplication à faible risque.
5. **Frontend Phase 3 (module assessment partagé)** — débloque le découpage quiz + sondage.
6. **Backend Phases 1→5** — modèles, schémas, services, routeurs, tests.
7. **Frontend Phases 4→6** — pages, admin, styles/données/tests.

---

## 9. Vérifications

- **Backend**
  - `python -c "import app.main"` (vérifie l'import des routers et le mapping SQLAlchemy).
  - `pytest` (suite complète ; tests par domaine après découpage).
- **Frontend**
  - `npm run build` (vérifier les budgets et l'absence de cycles d'import).
  - `npm test` (Vitest).
  - `npm start` puis contrôle des tailles de chunks initiaux (avant/après lazy loading).
- **Après chaque phase** : vérifier qu'aucun fichier ne dépasse **100 lignes**.
  Commande de contrôle :
  ```powershell
  Get-ChildItem -Recurse -File -Include *.py,*.ts,*.html,*.scss,*.css |
    ForEach-Object { [PSCustomObject]@{ L=(Get-Content -LiteralPath $_.FullName).Count; P=$_.FullName } } |
    Where-Object { $_.L -gt 100 } | Sort-Object L -Descending
  ```

---

## 10. Règles de contribution retenues

- **≤ 100 lignes par fichier** (hors barrels de réexport explicitement bornés).
- **Un fichier = une responsabilité** (modèle, schéma, service, routeur, section, style).
- **Pas de duplication** : les références PLPF, la validation d'évaluation et la cascade frontend ont
  chacune **un seul point d'entrée**.
- **Imports dynamiques** pour tout ce qui est lourd (éditeurs, pdf, upload, SSR-only).
- **Zéro régression d'import** pendant la migration : les barrels (`entities.py`, `schemas/entities.py`,
  `api.services.ts`) restent en place jusqu'à la fin de la migration de leurs consommateurs.
