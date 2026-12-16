"""Amazon S3 or any S3-compatible storage through boto3, with the settings from the environment."""

import os
from collections.abc import Mapping
from dataclasses import dataclass

import boto3
from botocore.config import Config
from mypy_boto3_s3 import S3Client


@dataclass(frozen=True)
class S3Settings:
    """Where the client connects: None leaves the value to boto3 (its configuration files and AWS_* variables)."""

    region: str | None = None
    endpoint: str | None = None

    @property
    def path_style(self) -> bool:
        """S3-compatible servers take `endpoint/bucket/key` addresses rather than `bucket.endpoint/key`."""
        return self.endpoint is not None


def s3_settings(env: Mapping[str, str] = os.environ) -> S3Settings:
    """S3_ENDPOINT selects an S3-compatible server (with AWS_REGION or us-east-1); S3_REGION overrides the region."""
    endpoint = env.get("S3_ENDPOINT") or None
    region = env.get("S3_REGION") or None
    if endpoint is not None and region is None:
        region = env.get("AWS_REGION") or "us-east-1"
    return S3Settings(region=region, endpoint=endpoint)


def s3_client(
    settings: S3Settings | None = None, *, access_key: str | None = None, secret_key: str | None = None
) -> S3Client:
    """A client for the settings (the environment by default); keys come from boto3's default chain unless given."""
    settings = settings or s3_settings()
    return boto3.client(
        "s3",
        region_name=settings.region,
        endpoint_url=settings.endpoint,
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        config=Config(s3={"addressing_style": "path"}) if settings.path_style else None,
    )


def put_text(s3: S3Client, bucket: str, key: str, text: str, content_type: str = "text/plain") -> None:
    s3.put_object(Bucket=bucket, Key=key, Body=text.encode(), ContentType=content_type)


def get_text(s3: S3Client, bucket: str, key: str) -> str:
    return s3.get_object(Bucket=bucket, Key=key)["Body"].read().decode()


def list_keys(s3: S3Client, bucket: str, prefix: str = "") -> list[str]:
    """Every key under the prefix, page by page."""
    keys: list[str] = []
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
        keys.extend(item["Key"] for item in page.get("Contents", []) if "Key" in item)
    return keys


def delete_object(s3: S3Client, bucket: str, key: str) -> None:
    s3.delete_object(Bucket=bucket, Key=key)
