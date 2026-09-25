# Architecture Angular de l'application

## Hiérarchie recommandée

```text
app/
├── core/
│   ├── auth/
│   ├── config/
│   └── guards/
├── features/
│   ├── auth/
│   └── manager/
├── layout/
│   ├── header/
│   ├── sidebar/
│   └── app-layout/
├── pages/
│   ├── apprenant/
│   ├── manager/
│   └── superadmin/
├── services/
│   ├── api/
│   ├── auth/
│   └── redirect/
├── shared/
│   ├── components/
│   ├── directives/
│   └── utils/
├── app.routes.ts
├── app.config.ts
├── app.ts
└── app.scss
```

## Ce qui a été mis en place

- Les fichiers critiques sont documentés par commentaires.
- La structure actuelle est cohérente et reste compatible Angular.
- Les rôles et router restent séparés dans des fichiers spécifiques.
- Les services sont aisément identifiables par leur responsabilité.

## À suivre pour un refacto complet

1. Regrouper les blocs métier dans `features/`.
2. Centraliser les services globaux dans `core/`.
3. Déplacer les composants réutilisables vers `shared/`.
4. Renommer les fichiers selon un standard unique.
5. Ajouter des modules petits et spécialisés si la base grandit.
