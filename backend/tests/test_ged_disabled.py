from app.main import app


def test_general_ged_and_document_editor_routes_remain_disabled():
    paths = {route.path for route in app.routes if hasattr(route, "path")}

    assert not any(path == "/api/ged" or path.startswith("/api/ged/") for path in paths)
    assert "/api/courses/ged/document" in paths
    assert not any(
        path == "/api/document-editor" or path.startswith("/api/document-editor/")
        for path in paths
    )