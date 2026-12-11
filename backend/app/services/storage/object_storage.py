from __future__ import annotations

from contextlib import contextmanager
from functools import lru_cache
import hashlib
import os
from pathlib import Path
import shutil
import tempfile
from typing import Iterator
from uuid import uuid4

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from app.config import settings

_CACHE_DIRECTORY = tempfile.TemporaryDirectory(prefix="lumimind-object-cache-")
_CACHE_ROOT = Path(_CACHE_DIRECTORY.name)
_CACHE_PATHS: dict[str, Path] = {}


@lru_cache(maxsize=1)
def _client():
    required = {
        "OBJECT_STORAGE_ENDPOINT_URL": settings.object_storage_endpoint_url,
        "OBJECT_STORAGE_BUCKET": settings.object_storage_bucket,
        "OBJECT_STORAGE_ACCESS_KEY": settings.object_storage_access_key,
        "OBJECT_STORAGE_SECRET_KEY": settings.object_storage_secret_key,
    }
    missing = [name for name, value in required.items() if not value.strip()]
    if missing:
        raise RuntimeError(
            "Le stockage MinIO n’est pas configuré dans Infisical : "
            + ", ".join(missing)
        )
    return boto3.client(
        "s3",
        endpoint_url=settings.object_storage_endpoint_url,
        aws_access_key_id=settings.object_storage_access_key,
        aws_secret_access_key=settings.object_storage_secret_key,
        region_name=settings.object_storage_region,
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


def _bucket() -> str:
    bucket = settings.object_storage_bucket.strip()
    if not bucket:
        raise RuntimeError("OBJECT_STORAGE_BUCKET n’est pas configuré dans Infisical.")
    return bucket


def verify_storage_ready() -> None:
    _client().head_bucket(Bucket=_bucket())


def put_file(key: str, file_path: Path, content_type: str) -> None:
    _client().upload_file(
        str(file_path),
        _bucket(),
        key,
        ExtraArgs={"ContentType": content_type},
    )
    cache_file(key, file_path)


def put_bytes(key: str, content: bytes, content_type: str) -> None:
    _client().put_object(
        Bucket=_bucket(),
        Key=key,
        Body=content,
        ContentType=content_type,
    )
    cache_file_from_bytes(key, content)


def get_object(key: str) -> tuple[bytes, str] | None:
    client = _client()
    try:
        response = client.get_object(Bucket=_bucket(), Key=key)
    except ClientError as error:
        if error.response.get("Error", {}).get("Code") in {"404", "NoSuchKey", "NotFound"}:
            return None
        raise
    body = response["Body"]
    try:
        return body.read(), response.get("ContentType", "application/octet-stream")
    finally:
        body.close()


def object_exists(key: str) -> bool:
    try:
        _client().head_object(Bucket=_bucket(), Key=key)
        return True
    except ClientError as error:
        if error.response.get("Error", {}).get("Code") in {"404", "NoSuchKey", "NotFound"}:
            return False
        raise


def list_object_keys(prefix: str) -> Iterator[str]:
    paginator = _client().get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=_bucket(), Prefix=prefix):
        for item in page.get("Contents", []):
            yield item["Key"]


def move_object(source_key: str, destination_key: str) -> None:
    if source_key == destination_key:
        return

    client = _client()
    bucket = _bucket()
    source = client.head_object(Bucket=bucket, Key=source_key)
    try:
        destination = client.head_object(Bucket=bucket, Key=destination_key)
    except ClientError as error:
        if error.response.get("Error", {}).get("Code") not in {"404", "NoSuchKey", "NotFound"}:
            raise
        client.copy_object(
            Bucket=bucket,
            Key=destination_key,
            CopySource={"Bucket": bucket, "Key": source_key},
        )
        destination = client.head_object(Bucket=bucket, Key=destination_key)

    if (
        source["ContentLength"] != destination["ContentLength"]
        or (
            source.get("ETag") is not None
            and destination.get("ETag") is not None
            and source["ETag"] != destination["ETag"]
        )
    ):
        raise RuntimeError(
            f"La copie de l'objet MinIO « {source_key} » n'a pas été vérifiée."
        )

    client.delete_object(Bucket=bucket, Key=source_key)
    _remove_cached_object(source_key)
    _remove_cached_object(destination_key)


def delete_object(key: str) -> None:
    _client().delete_object(Bucket=_bucket(), Key=key)
    _remove_cached_object(key)


def delete_prefix(prefix: str) -> None:
    client = _client()
    paginator = client.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=_bucket(), Prefix=prefix):
        objects = [{"Key": item["Key"]} for item in page.get("Contents", [])]
        if objects:
            client.delete_objects(Bucket=_bucket(), Delete={"Objects": objects})
    for key in list(_CACHE_PATHS):
        if key.startswith(prefix):
            _remove_cached_object(key)


def cached_object_path(key: str) -> Path:
    path = _cache_path(key)
    if key in _CACHE_PATHS and path.is_file():
        return path

    temporary = path.with_name(f".{path.name}.{uuid4().hex}.tmp")
    try:
        _client().download_file(_bucket(), key, str(temporary))
    except ClientError as error:
        if error.response.get("Error", {}).get("Code") in {"404", "NoSuchKey", "NotFound"}:
            path.unlink(missing_ok=True)
            _CACHE_PATHS.pop(key, None)
            return path
        raise
    else:
        os.replace(temporary, path)
        _CACHE_PATHS[key] = path
    finally:
        temporary.unlink(missing_ok=True)
    return path


def cache_file(key: str, source: Path) -> Path:
    path = _cache_path(key)
    temporary = path.with_name(f".{path.name}.{uuid4().hex}.tmp")
    shutil.copyfile(source, temporary)
    os.replace(temporary, path)
    _CACHE_PATHS[key] = path
    return path


def cache_file_from_bytes(key: str, content: bytes) -> Path:
    path = _cache_path(key)
    _write_cache(key, path, content)
    return path


def _cache_path(key: str) -> Path:
    suffix = Path(key).suffix
    return _CACHE_ROOT / f"{hashlib.sha256(key.encode()).hexdigest()}{suffix}"


def _write_cache(key: str, path: Path, content: bytes) -> None:
    temporary = path.with_name(f".{path.name}.{uuid4().hex}.tmp")
    temporary.write_bytes(content)
    os.replace(temporary, path)
    _CACHE_PATHS[key] = path


def _remove_cached_object(key: str) -> None:
    path = _CACHE_PATHS.pop(key, _cache_path(key))
    path.unlink(missing_ok=True)


@contextmanager
def temporary_file(key: str, suffix: str) -> Iterator[Path | None]:
    stored = get_object(key)
    if stored is None:
        yield None
        return
    content, _ = stored
    with tempfile.TemporaryDirectory(prefix="lumimind-object-") as directory:
        path = Path(directory) / f"source{suffix}"
        path.write_bytes(content)
        yield path
