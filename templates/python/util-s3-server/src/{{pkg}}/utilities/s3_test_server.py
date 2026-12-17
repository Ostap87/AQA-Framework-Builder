"""A throwaway S3-compatible server in a container for the tests.

RustFS (Apache-2.0) stands in for Amazon S3: MinIO no longer publishes images of its server and LocalStack's repository
is archived. The S3 clients talk to it as to any S3 endpoint.
"""

from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass

from testcontainers.core.container import DockerContainer
from testcontainers.core.wait_strategies import HttpWaitStrategy

S3_TEST_SERVER_IMAGE = "rustfs/rustfs:1.0.7"
_S3_PORT = 9000


@dataclass(frozen=True)
class S3TestServer:
    """The address and keys of a running server."""

    host: str
    port: int
    access_key: str
    secret_key: str

    @property
    def endpoint(self) -> str:
        """`http://host:port` of the S3 API."""
        return f"http://{self.host}:{self.port}"


@contextmanager
def s3_test_server() -> Iterator[S3TestServer]:
    """Starts the server with its own keys (the first start pulls the image) and removes it afterwards."""
    access_key, secret_key = "test-access-key", "test-secret-key"
    container = (
        DockerContainer(S3_TEST_SERVER_IMAGE)
        .with_exposed_ports(_S3_PORT)
        .with_env("RUSTFS_ACCESS_KEY", access_key)
        .with_env("RUSTFS_SECRET_KEY", secret_key)
        # `/health` answers before the S3 API does (which returns 503 for a moment); `/health/ready` waits for the API.
        .waiting_for(HttpWaitStrategy(_S3_PORT, "/health/ready"))
    )
    with container:
        yield S3TestServer(
            container.get_container_host_ip(), container.get_exposed_port(_S3_PORT), access_key, secret_key
        )
