from __future__ import annotations

import hashlib
from io import BytesIO
from pathlib import Path

import pytest
from botocore.exceptions import ClientError

from app.config import settings
from app.services.storage import object_storage


class _MemoryPaginator:
    def __init__(self, client: "_MemoryS3Client"):
        self.client = client

    def paginate(self, Bucket: str, Prefix: str):
        contents = [
            {"Key": object_key}
            for object_bucket, object_key in self.client.objects
            if object_bucket == Bucket and object_key.startswith(Prefix)
        ]
        return [{"Contents": contents}]


class _MemoryS3Client:
    def __init__(self):
        self.objects: dict[tuple[str, str], tuple[bytes, str]] = {}

    def upload_file(self, Filename, Bucket, Key, ExtraArgs):
        self.objects[(Bucket, Key)] = (
            Path(Filename).read_bytes(),
            ExtraArgs["ContentType"],
        )

    def put_object(self, Bucket, Key, Body, ContentType):
        self.objects[(Bucket, Key)] = (Body, ContentType)

    def get_object(self, Bucket, Key):
        content = self.objects.get((Bucket, Key))
        if content is None:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        return {"Body": BytesIO(content[0]), "ContentType": content[1]}

    def download_file(self, Bucket, Key, Filename):
        content = self.objects.get((Bucket, Key))
        if content is None:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        Path(Filename).write_bytes(content[0])

    def head_object(self, Bucket, Key):
        content = self.objects.get((Bucket, Key))
        if content is None:
            raise ClientError({"Error": {"Code": "404"}}, "HeadObject")
        return {
            "ContentLength": len(content[0]),
            "ETag": f'"{hashlib.md5(content[0]).hexdigest()}"',
        }

    def copy_object(self, Bucket, Key, CopySource):
        source = self.objects.get((CopySource["Bucket"], CopySource["Key"]))
        if source is None:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "CopyObject")
        self.objects[(Bucket, Key)] = source

    def head_bucket(self, Bucket):
        return {}

    def delete_object(self, Bucket, Key):
        self.objects.pop((Bucket, Key), None)

    def get_paginator(self, _operation):
        return _MemoryPaginator(self)

    def delete_objects(self, Bucket, Delete):
        for item in Delete["Objects"]:
            self.objects.pop((Bucket, item["Key"]), None)


@pytest.fixture(autouse=True)
def memory_object_storage(monkeypatch: pytest.MonkeyPatch):
    client = _MemoryS3Client()
    monkeypatch.setattr(object_storage, "_client", lambda: client)
    monkeypatch.setattr(settings, "object_storage_bucket", "test-bucket")
    yield client
