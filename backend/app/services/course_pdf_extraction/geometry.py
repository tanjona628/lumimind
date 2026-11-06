"""Calcul des limites et marges des r?gions PDF."""

from __future__ import annotations

from typing import Any

import pymupdf

def _bounds_tableau(table: Any) -> pymupdf.Rect:
    cellules = [
        pymupdf.Rect(cellule)
        for ligne in getattr(table, "rows", [])
        for cellule in ligne.cells
        if cellule is not None
    ]
    if not cellules:
        return pymupdf.Rect(table.bbox)
    return pymupdf.Rect(
        min(rectangle.x0 for rectangle in cellules),
        min(rectangle.y0 for rectangle in cellules),
        max(rectangle.x1 for rectangle in cellules),
        max(rectangle.y1 for rectangle in cellules),
    )


def _marger_rectangle_visuel(
    rectangle: pymupdf.Rect,
    limites: pymupdf.Rect,
    marge: float,
) -> pymupdf.Rect:
    return pymupdf.Rect(
        max(limites.x0, rectangle.x0 - marge),
        max(limites.y0, rectangle.y0 - marge),
        min(limites.x1, rectangle.x1 + marge),
        min(limites.y1, rectangle.y1 + marge),
    )


def _marger_rectangle_visuel_axes(
    rectangle: pymupdf.Rect,
    limites: pymupdf.Rect,
    marge_x: float,
    marge_y: float,
) -> pymupdf.Rect:
    return pymupdf.Rect(
        max(limites.x0, rectangle.x0 - marge_x),
        max(limites.y0, rectangle.y0 - marge_y),
        min(limites.x1, rectangle.x1 + marge_x),
        min(limites.y1, rectangle.y1 + marge_y),
    )
