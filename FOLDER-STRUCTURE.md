# Structure Angular — LumiMind LPF

## Règle de nommage

- **Dossiers techniques/architecture** → **anglais** : `core`, `shared`, `features`, `layout`, `components`, `services`, `models`, `guards`, `auth`, `pipes`, `directives`, `styles`
- **Dossiers de rôle** → **français** : `manager`, `apprenant`
- **Fonctionnalités / pages / composants métier** → **français** : `tableau-de-bord`, `creation-cours`, `carte-kpi`, `etapeur`, `modale`, `panneau-cadrage`, ...
- **Extensions techniques de fichiers** → **anglais** : `.component.ts`, `.service.ts`, `.model.ts`, `.guard.ts`, `.pipe.ts`, `.directive.ts`, `.routes.ts`, `.html`, `.scss`

## Structure finale

```
src/
├── app/
│   ├── core/                                  # Technique (anglais)
│   │   ├── auth/
│   │   │   ├── auth.service.ts
│   │   │   ├── auth.guard.ts
│   │   │   └── auth.interceptor.ts
│   │   ├── models/
│   │   │   ├── role.model.ts
│   │   │   ├── utilisateur.model.ts
│   │   │   ├── cours.model.ts
│   │   │   ├── module.model.ts
│   │   │   ├── lecon.model.ts
│   │   │   ├── evaluation.model.ts
│   │   │   ├── question.model.ts
│   │   │   ├── sondage.model.ts
│   │   │   └── inscription.model.ts
│   │   ├── services/
│   │   │   ├── cours.service.ts
│   │   │   ├── evaluation.service.ts
│   │   │   ├── sondage.service.ts
│   │   │   ├── inscription.service.ts
│   │   │   └── ai-generation.service.ts
│   │   └── guards/
│   │       ├── manager.guard.ts
│   │       └── apprenant.guard.ts
│   │
│   ├── layout/                                # Technique (anglais)
│   │   ├── auth-layout/                       # Sans sidebar
│   │   └── app-layout/                        # Avec sidebar + topbar
│   │       └── components/
│   │           ├── topbar/
│   │           ├── manager-sidebar/
│   │           └── learner-sidebar/
│   │
│   ├── shared/                                # Technique (anglais)
│   │   ├── components/                        # Composants UI métier (français)
│   │   │   ├── carte-kpi/
│   │   │   ├── carte-cours/
│   │   │   ├── tableau-donnees/
│   │   │   ├── modale/
│   │   │   ├── barre-progression/
│   │   │   ├── etiquette/
│   │   │   ├── etapeur/
│   │   │   ├── controle-segmente/
│   │   │   ├── editeur-riche/
│   │   │   ├── chronologie/
│   │   │   ├── etat-vide/
│   │   │   ├── graphique-beignet/
│   │   │   └── selecteur-plage-dates/
│   │   ├── pipes/
│   │   │   ├── temps-depuis.pipe.ts
│   │   │   └── tronquer.pipe.ts
│   │   ├── directives/
│   │   │   └── cliquer-dehors.directive.ts
│   │   └── styles/
│   │       ├── _variables.scss
│   │       ├── _melanges.scss
│   │       ├── _typographie.scss
│   │       └── _grille-papier.scss
│   │
│   └── features/                              # Technique (anglais)
│       ├── auth/
│       │   ├── auth.routes.ts
│       │   └── auth-page/                     # fonctionnalité (français)
│       │
│       ├── manager/                           # rôle (français)
│       │   ├── manager.routes.ts
│       │   ├── tableau-de-bord/               # BF-02
│       │   │   └── components/ (apercu-kpi, fil-actualite, actions-rapides, tableau-cours)
│       │   ├── cours/                         # Catalogue / détail
│       │   │   ├── catalog-view/
│       │   │   ├── detail-view/
│       │   │   └── components/ (carte-cours-grille, carte-planification, tableau-apprenants)
│       │   ├── creation-cours/                # BF-03
│       │   │   └── components/ (panneau-cadrage, panneau-arborescence, panneau-editeur, modale-apercu)
│       │   ├── validation-n1/                 # BF-04
│       │   │   └── components/ (examen-structure, examen-contenu, actions-validation)
│       │   ├── moteur-evaluation/             # BF-05
│       │   │   └── components/ (cadrage-evaluation, arborescence-evaluation, editeur-questions)
│       │   ├── validation-n2/                 # BF-06
│       │   │   └── components/ (apercu-simulation, actions-validation)
│       │   ├── planification/                 # BF-07
│       │   │   └── components/ (configuration-notifications, parametres-session)
│       │   ├── publication/                   # BF-08
│       │   │   └── components/ (chronologie-cycle, commandes-publication, depublication-urgence)
│       │   ├── inscription/                   # BF-09
│       │   │   └── components/ (panneau-ciblage, panneau-analyses)
│       │   └── sondages/
│       │       └── components/ (liste-sondages)
│       │
│       └── apprenant/                         # rôle (français)
│           ├── apprenant.routes.ts
│           ├── tableau-de-bord/
│           │   └── components/ (apercu-kpi, mes-cours, grille-catalogue)
│           ├── lecteur-cours/
│           │   └── components/ (etape-contenu, etape-quiz)
│           ├── lecteur-quiz/
│           │   └── components/ (carte-question, barre-laterale-quiz, ecran-resultats)
│           └── sondages/
│               └── components/ (reponse-sondage)
│
├── app.component.ts / .html / .scss
├── app.config.ts
├── app.config.server.ts
├── app.routes.ts
└── app.routes.server.ts
```

## Routes

```
/                                      → redirection → /auth
/auth                                  → Authentification (BF-01)

/manager                               → Tableau de bord Manager (BF-02)
/manager/cours                         → Catalogue & métriques cours
/manager/cours/:id                     → Détail métriques d'un cours
/manager/creation                      → Création assistée IA (BF-03)
/manager/validation-n1                 → Validation Structure N1 (BF-04)
/manager/evaluation-ia                 → Moteur évaluation IA (BF-05)
/manager/validation-n2                 → Validation Simulation N2 (BF-06)
/manager/planification                 → Planification temporelle (BF-07)
/manager/publication                   → Publication & cycle de vie (BF-08)
/manager/inscription                   → Ciblage & affectation (BF-09)
/manager/sondages                      → Gestion des sondages

/apprenant                             → Tableau de bord Apprenant
/apprenant/parcours                    → Mes parcours en cours
/apprenant/catalogue                   → Catalogue formations
/apprenant/cours/:id                   → Lecteur de cours
/apprenant/quiz/:id                    → Lecteur QCM
/apprenant/sondages                    → Mes sondages
```

## Architecture

- **Routage** : lazy-loading par feature via `loadComponent` / `loadChildren`
- **Layouts** : `AuthLayout` (sans sidebar) et `AppLayout` (topbar + contenu) comme routes racine
- **Styles** : SCSS avec design tokens dans `shared/styles/_variables.scss`
- **Composants réutilisables** : `shared/components/` (carte-kpi, modale, etapeur, editeur-riche, ...)
- **Sidebars** : `manager-sidebar` et `learner-sidebar` dans le layout
- **Passage SCSS** : `styles.scss` racine, `app.scss`, composants en `.scss`
