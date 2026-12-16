"""Mailpit (MIT): an SMTP server that keeps every message and shows them through a REST API.

The tests send mail to it over SMTP (or through its API) and read back what arrived.
"""

import json
import time
import urllib.parse
import urllib.request
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Any

from testcontainers.core.container import DockerContainer
from testcontainers.core.wait_strategies import HttpWaitStrategy

MAILPIT_IMAGE = "axllent/mailpit:v1.35.1"
_SMTP_PORT = 1025
_HTTP_PORT = 8025


@dataclass(frozen=True)
class MailAddress:
    name: str
    address: str


@dataclass(frozen=True)
class MailAttachment:
    file_name: str
    content_type: str
    size: int


@dataclass(frozen=True)
class MailSummary:
    """A message in a list (`GET /api/v1/messages` and `/api/v1/search`)."""

    id: str
    sender: MailAddress
    to: list[MailAddress]
    subject: str
    snippet: str


@dataclass(frozen=True)
class Mail:
    """A whole message (`GET /api/v1/message/{id}`)."""

    id: str
    sender: MailAddress
    to: list[MailAddress]
    subject: str
    text: str
    html: str
    attachments: list[MailAttachment]


def _address(raw: dict[str, Any]) -> MailAddress:
    return MailAddress(str(raw["Name"]), str(raw["Address"]))


def _addresses(raw: list[dict[str, Any]] | None) -> list[MailAddress]:
    return [_address(item) for item in raw or []]


class MailpitClient:
    """The REST API of a Mailpit server."""

    def __init__(self, base_url: str) -> None:
        self.base_url = base_url

    def messages(self, query: str | None = None) -> list[MailSummary]:
        """The newest messages first; `query` uses Mailpit's search syntax (`subject:"Order 1" to:anna@example.com`)."""
        path = "/api/v1/messages" if query is None else f"/api/v1/search?query={urllib.parse.quote(query)}"
        return [
            MailSummary(
                str(item["ID"]),
                _address(item["From"]),
                _addresses(item["To"]),
                str(item["Subject"]),
                str(item["Snippet"]),
            )
            for item in self._request("GET", path)["messages"]
        ]

    def message(self, message_id: str) -> Mail:
        raw = self._request("GET", f"/api/v1/message/{urllib.parse.quote(message_id)}")
        return Mail(
            str(raw["ID"]),
            _address(raw["From"]),
            _addresses(raw["To"]),
            str(raw["Subject"]),
            str(raw["Text"]),
            str(raw["HTML"]),
            [
                MailAttachment(str(item["FileName"]), str(item["ContentType"]), int(item["Size"]))
                for item in raw["Attachments"] or []
            ],
        )

    def wait_for_message(self, query: str, timeout: float = 10.0) -> Mail:
        """Waits until a message matches `query` and returns it; raises TimeoutError after `timeout` seconds."""
        deadline = time.monotonic() + timeout
        while True:
            found = self.messages(query)
            if found:
                return self.message(found[0].id)
            if time.monotonic() >= deadline:
                raise TimeoutError(f"No message matches {query} within {timeout} s")
            time.sleep(0.2)

    def delete_all(self) -> None:
        self._request("DELETE", "/api/v1/messages")

    def send(self, sender: str, to: list[str], subject: str, text: str) -> str:
        """Sends a message through Mailpit's HTTP API, without an SMTP client; returns its ID."""
        body = {
            "From": {"Email": sender},
            "To": [{"Email": address} for address in to],
            "Subject": subject,
            "Text": text,
        }
        return str(self._request("POST", "/api/v1/send", body)["ID"])

    def _request(self, method: str, path: str, body: object = None) -> Any:
        request = urllib.request.Request(self.base_url + path, method=method)
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            request.add_header("Content-Type", "application/json")
        with urllib.request.urlopen(request, data, timeout=10) as response:
            # A DELETE answers with plain text (`ok`), the rest with JSON.
            if "json" not in response.headers.get("Content-Type", ""):
                return None
            return json.load(response)


@dataclass(frozen=True)
class MailpitServer:
    """A running server: where to send (SMTP, any sender without a login) and the client to read."""

    smtp_host: str
    smtp_port: int
    client: MailpitClient


@contextmanager
def start_mailpit() -> Iterator[MailpitServer]:
    """Starts Mailpit in a container (the first start pulls the image) and removes it afterwards."""
    container = (
        DockerContainer(MAILPIT_IMAGE)
        .with_exposed_ports(_SMTP_PORT, _HTTP_PORT)
        .waiting_for(HttpWaitStrategy(_HTTP_PORT, "/readyz"))
    )
    with container:
        host = container.get_container_host_ip()
        yield MailpitServer(
            host,
            container.get_exposed_port(_SMTP_PORT),
            MailpitClient(f"http://{host}:{container.get_exposed_port(_HTTP_PORT)}"),
        )
