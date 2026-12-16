"""Whether the tests can start containers: Testcontainers needs a running Docker engine."""

from functools import cache

import pytest
from testcontainers.core.docker_client import DockerClient


@cache
def docker_available() -> bool:
    """True when a Docker engine answers (asked once per test run)."""
    try:
        DockerClient().client.ping()
    except Exception:
        return False
    return True


def require_docker() -> None:
    """Skips the calling test or fixture when no Docker engine answers, so a run without Docker still passes."""
    if not docker_available():
        pytest.skip("Docker is not available")
