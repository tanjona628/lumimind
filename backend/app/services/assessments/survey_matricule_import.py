from __future__ import annotations

import csv
from dataclasses import dataclass
from io import StringIO
from typing import Any
import unicodedata

from sqlalchemy.orm import Session

from app.services.integrations.gpao_groups import (
    find_assignable_users_by_matricules,
)

MAX_MATRICULE_FILE_BYTES = 5 * 1024 * 1024
_MATRICULE_HEADERS = {"matricule", "matricules", "nummatricule", "numeromatricule"}
_DELIMITERS = (";", ",", "\t")


class MatriculeImportError(ValueError):
    """Erreur de validation ou de lecture du fichier de matricules."""


@dataclass(frozen=True)
class ParsedMatricules:
    matricules: list[str]
    doublons: list[str]


def _normaliser_entete(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value.strip().casefold())
    return "".join(character for character in decomposed if not unicodedata.combining(character))


def lire_et_nettoyer_fichier_matricules(
    filename: str | None,
    content: bytes,
) -> ParsedMatricules:
    """Valide et parse un TXT avec une liste brute ou une colonne matricule."""
    if not filename or not filename.lower().endswith(".txt"):
        raise MatriculeImportError("Le fichier doit avoir l’extension .txt.")
    if len(content) > MAX_MATRICULE_FILE_BYTES:
        raise MatriculeImportError("Le fichier ne doit pas dépasser 5 Mo.")
    if not content:
        raise MatriculeImportError("Le fichier est vide.")

    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            text = content.decode("cp1252")
        except UnicodeDecodeError as error:
            raise MatriculeImportError(
                "Le fichier est illisible. Enregistrez-le en UTF-8 ou Windows-1252."
            ) from error

    text = text.replace("\r", "")
    lignes = text.splitlines()
    premiere_ligne = next((ligne for ligne in lignes if ligne.strip()), None)
    if premiere_ligne is None:
        raise MatriculeImportError("Le fichier ne contient aucun matricule.")

    delimiter = max(_DELIMITERS, key=premiere_ligne.count)
    if premiere_ligne.count(delimiter) == 0:
        values = [ligne.strip() for ligne in lignes]
    else:
        try:
            premiere_ligne_parsee = next(csv.reader([premiere_ligne], delimiter=delimiter, strict=True))
        except csv.Error as error:
            raise MatriculeImportError("Le tableau TXT est mal formé.") from error
        header_index = next(
            (
                index
                for index, value in enumerate(premiere_ligne_parsee)
                if _normaliser_entete(value).replace(" ", "") in _MATRICULE_HEADERS
            ),
            None,
        )
        if header_index is None:
            values = [ligne.strip() for ligne in lignes]
        else:
            try:
                reader = csv.reader(StringIO(text), delimiter=delimiter, strict=True)
                for row in reader:
                    if any(value.strip() for value in row):
                        break
                values = [
                    row[header_index].strip()
                    for row in reader
                    if len(row) > header_index
                ]
            except csv.Error as error:
                raise MatriculeImportError("Le tableau TXT est mal formé.") from error

    matricules: list[str] = []
    seen: dict[str, str] = {}
    doublons: list[str] = []
    seen_doublons: set[str] = set()
    for raw_value in values:
        value = raw_value.strip()
        if not value:
            continue
        key = value.lower()
        if key in seen:
            if key not in seen_doublons:
                doublons.append(seen[key])
                seen_doublons.add(key)
            continue
        seen[key] = value
        matricules.append(value)

    if not matricules:
        raise MatriculeImportError("Aucun matricule n’a été trouvé dans le fichier.")
    return ParsedMatricules(matricules=matricules, doublons=doublons)


def comparer_matricules_en_base(
    session: Session,
    matricules: list[str],
) -> list[dict[str, str]]:
    """Compare en bloc les matricules avec les utilisateurs actifs assignables GPAO."""
    return find_assignable_users_by_matricules(session, matricules)


def formater_resultat_import_matricules(
    parsed: ParsedMatricules,
    utilisateurs: list[dict[str, str]],
) -> dict[str, Any]:
    utilisateurs_par_cle: dict[str, list[dict[str, str]]] = {}
    for user in utilisateurs:
        key = user["matricule"].strip().lower()
        utilisateurs_par_cle.setdefault(key, []).append(user)

    presents: list[str] = []
    absents: list[str] = []
    ambigus: list[str] = []
    matching_users: list[dict[str, str]] = []
    for matricule in parsed.matricules:
        matches = utilisateurs_par_cle.get(matricule.lower(), [])
        if len(matches) == 1:
            presents.append(matricule)
            matching_users.append(matches[0])
        elif len(matches) > 1:
            absents.append(matricule)
            ambigus.append(matricule)
        else:
            absents.append(matricule)

    return {
        "total_fichier": len(parsed.matricules),
        "presents": presents,
        "absents": absents,
        "doublons_fichier": parsed.doublons,
        "ambigus": ambigus,
        "matching_users": matching_users,
        "resume": {"presents": len(presents), "absents": len(absents)},
    }
