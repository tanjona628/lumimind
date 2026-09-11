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

cp .env.example .env           # adapter la config

uvicorn app.main:app --reload
```

## Documentation API

Une fois le serveur lancé :

- Swagger UI : http://localhost:8000/docs
- ReDoc : http://localhost:8000/redoc

## Structure

```
backend/
├── app.py                  # Point d'entrée uvicorn
├── requirements.txt
├── .env.example
├── app/
│   ├── main.py             # Instance FastAPI + CORS
│   ├── config.py           # Configuration pydantic-settings
│   ├── models/             # Modèles SQLAlchemy (français)
│   ├── schemas/            # Schémas Pydantic (français)
│   ├── services/           # Logique métier (français)
│   ├── routers/            # Endpoints API (technique anglais)
│   └── core/               # Sécurité, base de données
└── tests/
```