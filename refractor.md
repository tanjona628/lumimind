## Architecture Frontend : Angular

Tu as raison, tu parlais du frontend. La nuance importante : en Angular, on ne crée généralement pas de fichiers « controllers » comme dans un MVC classique. Le composant joue déjà le rôle d’intermédiaire entre l’écran et les services. Le problème éventuel est plutôt que certains composants concentrent trop de logique.

### Priorité des séparations

| Priorité | Composant | Pourquoi le découper |
| :--- | :--- | :--- |
| **Haute** | **QuizPage** | Il gère à la fois le chargement et les actions API, l’édition des brouillons et des questions, la génération par IA, ainsi que l’affichage. Extraire un service de façade pour les opérations et l’état du quiz, puis partager avec les sondages la logique commune de création de questions. |
| **Haute** | **SondagePage** | Même mélange : appels API, édition des questions, préparation et publication, aperçu. Une façade de sondage aiderait ; la logique de questions commune avec les quiz devrait être partagée plutôt que dupliquée. |
| **Moyenne** | **CoursPage** | La page charge les cours et les quiz, adapte les données de l’API, les regroupe par processus, puis gère suppression et validation. Extraire un catalogue/façade de cours ; conserver le composant pour les interactions d’écran. |
| **À surveiller, mais déjà bien découpé** | **CreationCoursPage** | Le composant est volumineux et porte beaucoup d’état. Toutefois, la sauvegarde, la coordination du cours et plusieurs opérations PDF sont déjà déléguées à des services spécialisés. Il ne faut donc pas tout déplacer dans un nouveau « controller » : cibler seulement les responsabilités encore trop liées entre elles. |
| **Moyenne à faible** | **AdminComponent** | La validation et l’évaluation sont déjà confiées à `ValidationService` et `EvaluationService`. Le prochain découpage utile serait plutôt un composant d’aperçu dédié, si cet écran continue de grossir. |

### Conclusion
« Aucun controller » ne signifie pas que le frontend n’a pas d’architecture. Il contient déjà des composants, des services API et des services métier. Les candidats prioritaires sont surtout `QuizPage`, `SondagePage` et `CoursPage` : leurs composants semblent être les meilleurs endroits où extraire des façades applicatives. Les composants devraient garder les événements et l’état strictly visuel ; les services/façades, les chargements, les opérations et les transformations métier.

---

## Architecture Backend : Gestion du code

Pour le backend, l’objectif n’est pas d’ajouter une couche appelée « controller » partout : avec FastAPI, les fonctions déclarées dans les routes remplissent déjà ce rôle. Il faut surtout que chaque couche ait une responsabilité claire.

Le projet a déjà une base d’architecture :
* **`routers`** pour les endpoints
* **`services`** pour des opérations métier
* **`models`** et **`schemas`**
* **`main.py`** pour assembler l’application
* **`env.py`** à sa place dans la configuration (il ne doit pas devenir un controller)

### Répartition recommandée
* **Router :** Reçoit la requête HTTP, vérifie les accès, appelle un service et traduit le résultat en réponse HTTP.
* **Service / Cas d’usage :** Applique les règles métier et coordonne les opérations.
* **Accès aux données :** Contient les requêtes SQLAlchemy complexes ou réutilisées. Une couche `repositories` peut être ajoutée là où elle apporte une vraie séparation, pas nécessairement pour chaque table.
* **Schema :** Définit les formats d’entrée et de sortie de l’API.
* **Model :** Représente les entités persistées.
* **Core / env :** Regroupe la configuration, la base de données et la sécurité.

### Où commencer dans ce code ?
1. **`parametrage.py` :** La première extraction utile. Il contient des routes, mais aussi de la découverte de tables et de la lecture de données GPAO. Déplacer cette logique dans un service — et éventuellement un repository si les accès SQL sont nombreux ou réutilisés — laisserait au router le seul rôle de gérer HTTP.
2. **`quizzes.py` :** Mérite d’être examiné pour séparer les endpoints des règles de quiz et des opérations déjà prises en charge par les services.

*Conseil :* Faites cette évolution progressivement, par fonctionnalité, plutôt qu’en réécrivant toute l’architecture d’un coup.

### Règle de revue et tests
* **Règle pour chaque endpoint :** Est-ce qu’il fait autre chose que gérer HTTP et déléguer ? Si oui, la logique métier ou l’accès aux données a probablement sa place ailleurs.
* **Stratégie de test :** Ajoutez des tests de service pour les règles métier et des tests d’API pour les statuts, les entrées et les permissions.