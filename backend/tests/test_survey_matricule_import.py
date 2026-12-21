import pytest

from app.services.assessments import survey_matricule_import as matricule_import


def test_reads_plain_text_without_losing_leading_zeroes_or_blank_line_cleanup():
    parsed = matricule_import.lire_et_nettoyer_fichier_matricules(
        "matricules.txt",
        b"\xef\xbb\xbf00123\r\n\r\n00456\r\n",
    )

    assert parsed.matricules == ["00123", "00456"]
    assert parsed.doublons == []


@pytest.mark.parametrize(
    "encoded",
    [
        b"matricule;nom;prenom\n00123;Martin;Ada\n",
        b"nom,matricule,prenom\nMartin,00123,Ada\n",
        b"nom\tprenom\tmatricule\nMartin\tAda\t00123\n",
    ],
)
def test_detects_header_and_delimiter(encoded: bytes):
    parsed = matricule_import.lire_et_nettoyer_fichier_matricules(
        "liste.TXT",
        encoded,
    )

    assert parsed.matricules == ["00123"]


def test_falls_back_to_windows_1252_and_handles_leading_empty_lines():
    parsed = matricule_import.lire_et_nettoyer_fichier_matricules(
        "liste.txt",
        "\r\nmatricule;nom;prenom\n0008;André;Léa\n".encode("cp1252"),
    )

    assert parsed.matricules == ["0008"]


def test_deduplicates_trimmed_case_insensitive_values_and_reports_duplicates():
    parsed = matricule_import.lire_et_nettoyer_fichier_matricules(
        "liste.txt",
        b"00123\n 00123 \nAbC\nabc\n",
    )

    assert parsed.matricules == ["00123", "AbC"]
    assert parsed.doublons == ["00123", "AbC"]


@pytest.mark.parametrize(
    ("filename", "content", "message"),
    [
        ("liste.csv", b"00123", "extension .txt"),
        ("liste.txt", b"", "vide"),
        ("liste.txt", b"\n \r\n", "aucun matricule"),
        ("liste.txt", b"0" * (5 * 1024 * 1024 + 1), "5 Mo"),
    ],
)
def test_rejects_invalid_files(filename: str, content: bytes, message: str):
    with pytest.raises(matricule_import.MatriculeImportError, match=message):
        matricule_import.lire_et_nettoyer_fichier_matricules(filename, content)


def test_formats_found_missing_and_ambiguous_matricules():
    parsed = matricule_import.ParsedMatricules(
        matricules=["00123", "00456", "00789"],
        doublons=["00123"],
    )
    users = [
        {"id": "00123", "matricule": " 00123 ", "nom": "Ada Martin"},
        {"id": "duplicate-1", "matricule": "00456", "nom": "A. Martin"},
        {"id": "duplicate-2", "matricule": "00456", "nom": "A. Martin"},
    ]

    result = matricule_import.formater_resultat_import_matricules(parsed, users)

    assert result["total_fichier"] == 3
    assert result["presents"] == ["00123"]
    assert result["absents"] == ["00456", "00789"]
    assert result["ambigus"] == ["00456"]
    assert result["doublons_fichier"] == ["00123"]
    assert result["resume"] == {"presents": 1, "absents": 2}


def test_database_comparison_uses_one_bulk_lookup(monkeypatch: pytest.MonkeyPatch):
    calls: list[tuple[object, list[str]]] = []

    def find_users(session: object, matricules: list[str]) -> list[dict[str, str]]:
        calls.append((session, matricules))
        return []

    monkeypatch.setattr(matricule_import, "find_assignable_users_by_matricules", find_users)
    session = object()

    assert matricule_import.comparer_matricules_en_base(session, ["001", "002"]) == []
    assert calls == [(session, ["001", "002"])]
