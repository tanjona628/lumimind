import asyncio

import pytest

from app.config import settings
from app.services.integrations import ged_document


def test_ged_document_url_allows_only_configured_file_host_and_path(monkeypatch):
    monkeypatch.setattr(settings, "ged_base_url", "http://192.168.12.172:3000")

    url, content_type, _ = ged_document._url_document_ged(
        "http://192.168.12.172:3000/ged/open-files/uploads%2FDOCUMENTS%2FEXTERNE%2Fcours.pdf"
    )

    assert url.endswith("/ged/open-files/uploads%2FDOCUMENTS%2FEXTERNE%2Fcours.pdf")
    assert content_type == "application/pdf"


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1:8000/admin",
        "http://192.168.12.172:3000/api/users",
        "http://192.168.12.172:3000/ged/open-files/%2e%2e%2Fsecret.pdf",
    ],
)
def test_ged_document_url_rejects_hosts_and_paths_outside_the_ged(monkeypatch, url):
    monkeypatch.setattr(settings, "ged_base_url", "http://192.168.12.172:3000")

    with pytest.raises(ged_document.GedDocumentError):
        ged_document._url_document_ged(url)


def test_ged_document_download_preserves_encoded_path_without_following_redirects(monkeypatch):
    remote_urls = []
    client_options = []

    class MockResponse:
        status_code = 200
        headers = {"content-type": "application/pdf", "content-length": "3"}

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return None

        async def aiter_bytes(self):
            yield b"pdf"

    class MockClient:
        def __init__(self, **options):
            client_options.append(options)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return None

        def stream(self, method, url):
            assert method == "GET"
            remote_urls.append(url)
            return MockResponse()

    monkeypatch.setattr(settings, "ged_base_url", "http://192.168.12.172:3000")
    monkeypatch.setattr(ged_document.httpx, "AsyncClient", MockClient)

    content, content_type = asyncio.run(
        ged_document.telecharger_document_ged(
            "http://192.168.12.172:3000/ged/open-files/uploads%2FDOCUMENTS%2Fcours.pdf"
        )
    )

    assert content == b"pdf"
    assert content_type == "application/pdf"
    assert remote_urls == [
        "http://192.168.12.172:3000/ged/open-files/uploads%2FDOCUMENTS%2Fcours.pdf"
    ]
    assert client_options[0]["follow_redirects"] is False
