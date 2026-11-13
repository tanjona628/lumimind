import argparse
import sys
from dataclasses import replace
from pathlib import Path

import pymupdf


def main() -> None:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from app.services.courses import course_pdf_crop

    parser = argparse.ArgumentParser(
        description="Affiche le diagnostic des tableaux et figures d'un PDF."
    )
    parser.add_argument("pdf", type=Path)
    parser.add_argument("page_debut", type=int)
    parser.add_argument("page_fin", type=int)
    parser.add_argument("--seuil", type=float, default=course_pdf_crop.CONFIG.seuil_structure)
    arguments = parser.parse_args()
    config = replace(course_pdf_crop.CONFIG, seuil_structure=arguments.seuil)

    document = pymupdf.open(arguments.pdf)
    try:
        if (
            arguments.page_debut < 1
            or arguments.page_fin < arguments.page_debut
            or arguments.page_fin > document.page_count
        ):
            parser.error("La plage de pages ne correspond pas au PDF.")
        for numero in range(arguments.page_debut, arguments.page_fin + 1):
            page = document[numero - 1]
            limites = pymupdf.Rect(page.rect)
            if page.rotation:
                limites *= page.derotation_matrix
            tableaux = course_pdf_crop._preparer_tableaux(page, limites, config)
            acceptes = [item for item in tableaux if item["type"] == "tableau"]
            rejetes = [item for item in tableaux if item["type"] == "figure"]
            for item in tableaux:
                score = item["score"]
                motif = score.rejet
                if motif is None and item["type"] == "figure":
                    motif = "score inférieur au seuil"
                origine = "tableau" if item["type"] == "tableau" else "tableau_non_structure"
                print(
                    f"page={numero} type={item['type']} origine={origine} "
                    f"score={score.score:.3f} rejet={motif or '-'}"
                )
            collecte = course_pdf_crop._collecter(page, limites)
            for item in course_pdf_crop._figures(page, acceptes, rejetes, collecte, config):
                if item["origine"] == "tableau_non_structure":
                    continue
                print(
                    f"page={numero} type=figure origine={item['origine']} "
                    f"score=- rejet=-"
                )
    finally:
        document.close()


if __name__ == "__main__":
    main()
