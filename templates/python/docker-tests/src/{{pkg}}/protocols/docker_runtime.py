"""Whether a container runtime is reachable, for the tests marked `docker`."""

from functools import cache

from testcontainers.core.docker_client import DockerClient


@cache
def docker_available() -> bool:
    """Whether Testcontainers reaches a container runtime (Docker Desktop, Docker Engine, Podman or another
    Docker-compatible one), checked once per test process. The `docker` tests skip themselves when it is False, so a
    machine without Docker still runs them green."""
    try:
        DockerClient().client.ping()
    except Exception:
        return False
    return True
