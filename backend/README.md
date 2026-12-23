# LumiMind — Backend FastAPI

## Description

API REST de la Plateforme de Formation LPF. Elle expose les 9 modules fonctionnels (BF-01 à BF-09) et sert le frontend Angular.

## Stack

- **FastAPI** — framework web asynchrone
- **SQLAlchemy 2.x** — ORM
- **Pydantic v2** — validation et schémas
- **Alembic** — migrations de base de données
- **Uvicorn** — serveur ASGI

## Démarrage

```bash
python -m venv .venv
.venv\Scripts\activate        # Windows
python -m pip install -r requirements.txt

infisical login                # une seule fois, si nécessaire
infisical init                 # associer ce dossier au projet Infisical
python app.py                  # secrets injectés automatiquement
```

## Migrations de base de données

Les modèles SQLAlchemy sont dans `app/models/entities.py` et Alembic gère les
migrations. Depuis le dossier `backend/` :

```powershell
$env:DATABASE_URL = "postgresql+psycopg2://USER:PASSWORD@HOST:5432/lumimind"
& .\.venv\Scripts\python.exe -m alembic upgrade head
```

Après une modification des modèles :

```powershell
& .\.venv\Scripts\python.exe -m alembic revision --autogenerate -m "description de la modification"
& .\.venv\Scripts\python.exe -m alembic upgrade head
```

La commande `upgrade head` ne supprime pas les tables existantes. Elle applique
les migrations manquantes sur la base indiquée par `DATABASE_URL`.

Après déploiement de la planification des cours, sondages et tests, appliquez
cette commande sur la base configurée pour l’API avant de démarrer la nouvelle
version. Elle ajoute les dates de publication et d’ouverture des modules :

```powershell
& .\.venv\Scripts\python.exe -m alembic upgrade head
```

Vérifiez que `DATABASE_URL` pointe vers la même base que celle utilisée par
l’API. Sans les migrations de planification (`w14c5678def0` et
`y16e7890fa12`), les publications programmées ne peuvent pas être traitées.

La planification des quiz, leurs destinataires et tentatives, ainsi que la
délégation d’administration des cours nécessitent également la migration
`z17f8901ab23`. La même commande `alembic upgrade head` l’applique avec les
migrations précédentes.

Le script utilise l'environnement Infisical `dev` par défaut. Ajoutez-y ces clés
backend avant le premier lancement : `DEBUG`, `DATABASE_URL`, `GPAO_DATABASE_URL`,
`REFERENCE_DATABASE_URL`,
`SECRET_KEY`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `ORIGINES_CORS`, `KEYCLOAK_URL`,
`KEYCLOAK_REALM`, `KEYCLOAK_CLIENT_ID`,
`KEYCLOAK_ADMIN_CLIENT_ID`, `KEYCLOAK_ADMIN_CLIENT_SECRET`,
`KEYCLOAK_GROUP_APPRENANT`, `KEYCLOAK_GROUP_MANAGER` et
`KEYCLOAK_GROUP_SUPERADMIN`. Ajoutez aussi `GROQ_API_KEY` pour la génération
de quiz, ainsi que `MAIL_API_URL`, `MAIL_TIMEOUT_SECONDS` et `MAIL_FROM_NAME`
pour les notifications de réclamations. `GPAO_DATABASE_URL` doit permettre à l'API de lire
`public.processus` et `geo.vue_activite_geo`, utilisés pour le paramétrage PLPF.
Les valeurs du fichier `.env` local ne sont plus chargées par l'application.

L'appartenance au groupe Keycloak `apprenant` n'est pas obligatoire : pour les
comptes sans rôle métier Keycloak, l'API accorde le rôle applicatif `apprenant`
si le matricule du jeton correspond à un opérateur actif de `public.operateur`.
Configurez de préférence un claim Keycloak `matricule` contenant le matricule
GPAO exact ; `preferred_username` est utilisé comme solution de repli. La base
GPAO doit être disponible pour cette vérification.

Pour l’extraction des documents « Lien GED », configurez `GED_BASE_URL` avec
l’origine de la GED (par défaut `http://192.168.12.172:3000`). Le relais backend
n’accepte que les fichiers PDF, DOCX, PPTX et XLSX sous `/ged/open-files/` sur
cette origine ; aucun hôte arbitraire n’est contacté.

L'aperçu des fichiers DOCX, PPTX et XLSX du lien GED est converti en PDF par
LibreOffice sur le backend. Les PDF sont relayés sans conversion. Installez
LibreOffice Writer, Calc et Impress sur l'hôte et rendez `soffice` accessible
dans le `PATH`, ou construisez l'image `backend/Dockerfile`, qui contient
LibreOffice et les polices de substitution pour Carlito/Calibri et
Caladea/Cambria. Le binaire peut être précisé avec `LIBREOFFICE_BINARY`.

Le cache des PDF convertis est temporaire et écrit dans le dossier temporaire
du système par défaut. `GED_PDF_CACHE_DIR` peut le rediriger vers un autre
dossier local inscriptible ; ce cache est régénérable et ne contient pas la
copie de référence des fichiers métier. Une seule conversion est exécutée à la
fois par processus, c'est pourquoi l'image lance Uvicorn avec un worker. Les
variables de configuration et secrets requis par l'application doivent être
injectés par l'environnement de déploiement.

Exemple de construction et lancement local (fournir également les variables
de configuration du backend via l'environnement ou un gestionnaire de secrets) :

```powershell
Set-Location backend
docker build -t lumimind-api .
docker volume create lumimind_ged_cache
docker run -d --name lumimind-api -p 8000:8000 `
  -v lumimind_ged_cache:/data/cache `
  -e GED_BASE_URL=http://192.168.12.172:3000 `
  lumimind-api
```

`REFERENCE_DATABASE_URL` doit pointer vers la base `reference` contenant les vues
`ged.geo_groupe_gpao` et `ged.matricule_gpao_groupe`, utilisées pour l'assignation par groupe.

Le client `KEYCLOAK_ADMIN_CLIENT_ID` doit être un client confidentiel Keycloak
avec l'authentification client et les comptes de service activés. Son compte de
service doit avoir les rôles `query-users` et `view-users` de `realm-management`
dans le realm configuré. Son secret va dans `KEYCLOAK_ADMIN_CLIENT_SECRET` ; ne
pas réutiliser le client public utilisé par le frontend.

`KEYCLOAK_CLIENT_ID` désigne le client frontend (`lumimind`) : le backend s'en
sert uniquement pour valider l'audience et lire les rôles des jetons utilisateur.
Le client frontend reste public et n'a pas de secret. Seul le client Admin possède
un secret, conservé côté backend dans Infisical.

Pour choisir un autre environnement, définissez `INFISICAL_ENV`. Si le projet
n'est pas associé par `.infisical.json`, définissez aussi
`INFISICAL_PROJECT_ID`.

```powershell
$env:INFISICAL_ENV = "dev"
$env:INFISICAL_PROJECT_ID = "<project-id>"
python app.py
```

### Stockage MinIO des fichiers

Tous les fichiers métier persistants (documents de cours, images de réponses et
pages de modules) sont stockés dans un bucket MinIO privé. Le backend ne bascule
pas vers un stockage local si MinIO est absent. L'API vérifie l'accès au bucket
au démarrage et journalise une erreur si le stockage est indisponible, mais
continue de démarrer pour laisser accessibles les routes qui n'en dépendent pas.
Les opérations de fichiers échouent tant que MinIO n'est pas rétabli. Les copies
temporaires utilisées pour valider ou traiter un document sont placées dans le
dossier temporaire du système et supprimées à l'arrêt du processus.

Ajoutez ces secrets dans l'environnement Infisical sélectionné par
`INFISICAL_ENV`, puis créez le bucket privé une fois dans MinIO :

- `OBJECT_STORAGE_ENDPOINT_URL` : URL de l'API S3, par exemple `http://127.0.0.1:9000`
- `OBJECT_STORAGE_BUCKET` : nom du bucket déjà créé, par exemple `lumimind`
- `OBJECT_STORAGE_ACCESS_KEY` et `OBJECT_STORAGE_SECRET_KEY` : identifiants MinIO
- `OBJECT_STORAGE_REGION` : région S3, généralement `us-east-1` pour MinIO

L'endpoint et les identifiants restent côté backend. Ne rendez pas le bucket
public et ne placez pas ces secrets dans le frontend ou dans Git.

Les clés MinIO suivent une structure stable basée sur les UUID, sans intégrer
les titres ou noms de fichiers modifiables :

```text
courses/{course-id}/documents/{document-id}/document.{format}
courses/{course-id}/source/document.{format}
courses/{course-id}/modules/{module-id}/pages/{page}.webp
quizzes/option-images/{image-id}
```

Les dossiers visibles dans la console sont des préfixes S3. Les noms d'origine
et les titres restent dans la base de données. Utilisez des buckets séparés
pour `dev` et la production afin d'éviter de mélanger les fichiers de test.

Avant le premier démarrage, transférez les anciens fichiers du disque vers les
clés standardisées. Le mode `--dry-run` compte les fichiers sans les transférer :

```powershell
infisical run --env=dev -- python -m app.scripts.migrate_local_storage_to_minio --dry-run
```

Après avoir vérifié le compte, exécutez la migration réelle :

```powershell
infisical run --env=dev -- python -m app.scripts.migrate_local_storage_to_minio
```

Si des fichiers ont déjà été transférés avec les anciens préfixes MinIO,
arrêtez temporairement le backend, prévisualisez leur déplacement, puis lancez
la migration. Elle copie chaque objet vers la nouvelle clé, vérifie taille et
ETag, puis supprime l'ancienne clé uniquement après vérification réussie :

```powershell
infisical run --env=dev -- python -m app.scripts.migrate_minio_key_layout --dry-run
infisical run --env=dev -- python -m app.scripts.migrate_minio_key_layout
```

Les deux scripts sont idempotents. La migration depuis les anciens dossiers
locaux ne supprime pas les fichiers source.

## Documentation API

Une fois le serveur lancé :

- Swagger UI : http://localhost:8000/docs
- ReDoc : http://localhost:8000/redoc

## Structure

```
backend/
├── app.py                  # Point d'entrée uvicorn
├── requirements.txt
├── app/
│   ├── main.py             # Instance FastAPI + CORS
│   ├── config.py           # Configuration pydantic-settings
│   ├── models/             # Modèles SQLAlchemy (français)
│   ├── schemas/            # Schémas Pydantic (français)
│   ├── services/           # Logique métier organisée par domaine
│   │   ├── assessments/    # Quiz, sondages et évaluations
│   │   ├── courses/        # Cours, PDF, DOCX et validations
│   │   ├── identity/       # Identité et utilisateurs
│   │   └── integrations/   # GPAO, GED et services externes
│   ├── routers/            # Endpoints API, organisés par domaine
│   └── core/               # Sécurité, base de données
└── tests/
```

## Carte des modules

| Domaine | Routeur | Responsabilité principale |
| --- | --- | --- |
| Administration | `app/routers/manager.py` (`/api/admin`) | Données de l’espace manager |
| Utilisateur | `app/routers/user.py` (`/api/user`) | Données de l’espace apprenant |
| Paramétrage | `app/routers/parametrage.py` (`/api/parametrage`) | Référentiels de processus, lignes, plans et fonctions depuis GPAO |
| Cours | `app/routers/courses/` (`/api/courses`) | Endpoints des cours et leçons ; règles métier dans `app/services/courses/` |
| Quiz | `app/routers/quizzes.py` (`/api/quizzes`) | Brouillons, modification, publication et lecture apprenant sans corrigé |
| Sondages | `app/routers/surveys.py` (`/api/surveys`) | Création, modification, publication et suppression des brouillons |
| GED | `app/routers/ged.py` (`/api/ged`) | Documents, versions et téléchargements |
| Éditeur documentaire | `app/routers/document_editor.py` (`/api/document-editor`) | Intégration de l’éditeur OnlyOffice |

## Suivre une requête

1. `app/main.py` enregistre les routeurs et les événements de démarrage.
2. Le routeur valide les entrées, applique les dépendances d’accès et appelle le traitement requis.
3. Les règles métier sont regroupées dans `app/services/` par domaine. L’extraction PDF est notamment séparée entre `app/services/courses/course_pdf_crop.py` et `app/services/courses/course_pdf_extraction/`.
4. Les contrats HTTP sont dans `app/schemas/`, les entités SQLAlchemy dans `app/models/`, et les connexions dans `app/core/`.

L’extraction visuelle des PDF combine les tableaux PyMuPDF, les images intégrées, les dessins vectoriels et les contours OpenCV; PyMuPDF-Layout complète la détection lorsqu’il est disponible. Les légendes sont associées aux visuels et les éléments répétés entre pages sont filtrés. Les tableaux reconnus restent éditables en HTML, tandis que les figures sont ajoutées comme images.

## Quiz et sondages

Les routes quiz et sondage acceptent le contrat `LUMIMIND_ASSESSMENT_V1` (version `1.0`), valident les réglages et conservent les brouillons en base. Ce contrat est propre à LumiMind : il ne garantit pas la conformité IMS QTI/SCORM ni l’import direct dans Moodle ou LimeSurvey. Prévoir un adaptateur d’export/import avant d’annoncer cette interopérabilité.

La migration `c34e567fa890_assessment_settings_surveys` ajoute les réglages aux quiz et crée la table des sondages. En développement, après configuration de la base, appliquer les migrations avec `alembic upgrade head`. Les tests d’acceptation incluent des exemples complets (consignation machine et retour de formation) et vérifient notamment la persistance, les validations, la publication et le masquage des corrigés aux apprenants :

```powershell
python -m pytest tests\test_assessments.py -q
```

La génération de quiz utilise l’API Groq. Ajoutez `GROQ_API_KEY` aux secrets de l’environnement Infisical `dev`; la clé reste côté backend et n’est jamais renvoyée au frontend. Le modèle par défaut est `openai/gpt-oss-120b`. L’API Groq applique des limites d’utilisation et une tarification selon le modèle et le compte; consultez les tarifs et les limites en vigueur sur GroqCloud.

Le backend utilise `GROQ_MODEL` (par défaut `openai/gpt-oss-120b`) et `GROQ_TIMEOUT_SECONDS` (par défaut `60`). La génération transmet uniquement le texte enregistré du module, de ses chapitres et sous-chapitres, avec une réponse JSON structurée. Les PDF/DOCX et leurs images ne sont pas analysés. Le contenu textuel complet est limité à 24 000 caractères et aucun chapitre n’est tronqué silencieusement. La génération renvoie un brouillon non persisté; le quiz n’est créé qu’après l’enregistrement explicite de l’enseignant.

### Notifications par email

La création d’une réclamation notifie par email les utilisateurs porteurs du
rôle `reclamation_responsable` pour le processus concerné. L’envoi passe par
`MAIL_API_URL` (par défaut
`http://192.168.12.170/luminess-emailing/api`) via l’endpoint `sendmail` en
multipart/form-data. Un échec d’envoi est journalisé mais n’annule pas la
création de la réclamation. Les variables sont `MAIL_API_URL`,
`MAIL_TIMEOUT_SECONDS` (défaut `5`) et `MAIL_FROM_NAME`.

## Tests

Depuis `backend/`, `python -m pytest -q` lance la suite complète.

| Fichier | Sujet |
| --- | --- |
| `tests/test_auth.py` | Authentification et autorisations |
| `tests/test_database_config.py` | Configuration de la base et fallback local |
| `tests/test_document_editor.py` | Endpoints de l’éditeur documentaire |
| `tests/test_assessments.py` | Persistance et règles métier des quiz et sondages |
| `tests/test_sante.py` | Vérification de santé de l’API |