import os
import shutil
import subprocess
import sys
from pathlib import Path


def main() -> int:
    # Evite une boucle si le script est rappelé sous Infisical
    if (
        os.getenv("INFISICAL_LOADED") == "true"
        or os.getenv("PYTHON_ENV", "dev") == "prod"
    ):
        import uvicorn

        uvicorn.run(
            "app.main:app",
            host="0.0.0.0",
            port=8000,
            reload=False,
            proxy_headers=True,
            forwarded_allow_ips="*",
        )
        return 0
    infisical = shutil.which("infisical")
    if infisical is None:
        print(
            "Infisical est introuvable. Installez le CLI puis relancez le script.",
            file=sys.stderr,
        )
        return 1

    backend_directory = Path(__file__).resolve().parent

    infisical_command = [
        infisical,
        "run",
        f"--env={os.getenv('INFISICAL_ENV', 'dev')}",
    ]

    project_id = os.getenv("INFISICAL_PROJECT_ID")
    if project_id:
        infisical_command.append(f"--projectId={project_id}")

    # Transmet les arguments de lancement
    infisical_command.extend(
        [
            "--",
            sys.executable,
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "0.0.0.0",
            "--port",
            "8000",
            "--reload",
        ]
    )

    # Indique à l'environnement enfant que les secrets sont chargés
    env = os.environ.copy()
    env["INFISICAL_LOADED"] = "true"

    try:
        return subprocess.call(infisical_command, cwd=backend_directory, env=env)
    except FileNotFoundError:
        print(
            "Impossible de lancer Infisical. Vérifiez que le CLI est installé et accessible.",
            file=sys.stderr,
        )
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
