"""Gets OAuth 2.0 / OpenID Connect access tokens for the tests, with Authlib's client for requests.

The client credentials grant, or the password grant when a username is set (only for a test client of a test realm:
providers such as Microsoft Entra ID discourage it). The token endpoint comes from `token_url` or from the provider's
discovery document (`<issuer>/.well-known/openid-configuration`); the client authenticates with HTTP Basic
(client_secret_basic), or sends only its id when it has no secret (a public client). A token is cached until 30 seconds
before it expires. An error names the endpoint, the HTTP status and the provider's error code, never a secret.
"""

import base64
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Final, NotRequired, TypedDict, cast
from urllib.parse import quote_plus

import requests
from authlib.integrations.requests_client import OAuth2Session

# Refresh this long before the token expires, so a request never carries a token that expires on the way.
REFRESH_MARGIN_SECONDS: Final = 30.0
# Without a usable expires_in a token counts as valid for 5 minutes.
DEFAULT_LIFETIME_SECONDS: Final = 300.0
TIMEOUT_SECONDS: Final = 30.0


class AuthError(RuntimeError):
    """A discovery or token request failed."""


@dataclass(frozen=True)
class AuthSettings:
    """Where and how to get a token; empty values are not sent. The secrets never show in repr()."""

    # Issuer URL of the provider (discovery); ignored when token_url is set.
    issuer: str = ""
    # Token endpoint, for a provider without discovery; empty: from the discovery document.
    token_url: str = ""
    client_id: str = ""
    # Never commit it: it comes from AUTH_CLIENT_SECRET. Empty for a public client.
    client_secret: str = field(default="", repr=False)
    # Space-separated scopes; empty: the provider's default.
    scope: str = ""
    # The API the token is for (Auth0, Okta custom servers); empty: not sent.
    audience: str = ""
    # A test user: the password grant instead of client credentials. Empty: client credentials.
    username: str = ""
    password: str = field(default="", repr=False)


class Discovery(TypedDict):
    """The fields of the discovery document the client uses."""

    issuer: str
    token_endpoint: str
    userinfo_endpoint: NotRequired[str]


def _client_secret_basic(
    client: Any, method: str, uri: str, headers: dict[str, str], body: str
) -> tuple[str, dict[str, str], str]:
    """RFC 6749 2.3.1: the id and the secret are form-encoded before they are joined (Authlib joins them raw)."""
    pair = f"{quote_plus(client.client_id, safe='')}:{quote_plus(client.client_secret, safe='')}"
    headers["Authorization"] = f"Basic {base64.b64encode(pair.encode()).decode()}"
    return uri, headers, body


def _check_token_response(endpoint: str) -> Callable[[requests.Response], requests.Response]:
    """A hook that runs before Authlib reads the response: a failed request becomes an AuthError with its status."""

    def check(response: requests.Response) -> requests.Response:
        try:
            body = response.json()
        except ValueError:
            body = None
        if response.ok and isinstance(body, dict) and isinstance(body.get("access_token"), str):
            return response
        # The provider's error code and text only: never the secret or the request.
        details = body if isinstance(body, dict) else {}
        reason = ": ".join(details[key] for key in ("error", "error_description") if isinstance(details.get(key), str))
        suffix = f" ({reason})" if reason else ""
        raise AuthError(f"AuthClient: the token endpoint {endpoint} answered HTTP {response.status_code}{suffix}.")

    return check


def _lifetime(expires_in: object) -> float:
    """Seconds of expires_in (some providers send a string), or the default when it is missing or not positive."""
    if not isinstance(expires_in, (int, float, str)):
        return DEFAULT_LIFETIME_SECONDS
    try:
        seconds = float(expires_in)
    except ValueError:
        return DEFAULT_LIFETIME_SECONDS
    return seconds if seconds > 0 else DEFAULT_LIFETIME_SECONDS


class AuthClient:
    """The tokens of one client of one provider; one instance can be shared by threads."""

    def __init__(self, settings: AuthSettings, now: Callable[[], float] = time.monotonic) -> None:
        """`now` (seconds) is for tests that move the clock."""
        self._settings = settings
        self._now = now
        self._discovery: Discovery | None = None
        self._token: tuple[str, float] | None = None
        self._lock = threading.Lock()

    @property
    def settings(self) -> AuthSettings:
        return self._settings

    def discovery(self) -> Discovery:
        """The provider's discovery document (fetched once; fetched again after a failure)."""
        if self._discovery is None:
            self._discovery = self._fetch_discovery()
        return self._discovery

    def token_endpoint(self) -> str:
        """The token endpoint: token_url, or the one of the discovery document."""
        return self._settings.token_url or self.discovery()["token_endpoint"]

    def access_token(self) -> str:
        """A valid access token: the cached one, or a new one when it expires within 30 seconds."""
        with self._lock:
            if self._token is None or self._token[1] - REFRESH_MARGIN_SECONDS <= self._now():
                self._token = self._request_token()
            return self._token[0]

    def authorization(self) -> str:
        """The Authorization header value of the current token."""
        return f"Bearer {self.access_token()}"

    def bearer_headers(self) -> dict[str, str]:
        """The headers of a request with the current token."""
        return {"Authorization": self.authorization()}

    def _fetch_discovery(self) -> Discovery:
        if not self._settings.issuer:
            raise AuthError("AuthClient: set the issuer (AUTH_ISSUER) or the token URL (AUTH_TOKEN_URL).")
        url = f"{self._settings.issuer.rstrip('/')}/.well-known/openid-configuration"
        try:
            response = requests.get(url, headers={"Accept": "application/json"}, timeout=TIMEOUT_SECONDS)
        except requests.RequestException as error:
            raise AuthError(f"AuthClient: the discovery document {url} is not reachable ({error}).") from error
        if not response.ok:
            raise AuthError(f"AuthClient: the discovery document {url} answered HTTP {response.status_code}.")
        try:
            document = response.json()
        except ValueError:
            document = None
        if not isinstance(document, dict) or not isinstance(document.get("token_endpoint"), str):
            raise AuthError(f"AuthClient: {url} has no token_endpoint.")
        return cast(Discovery, document)

    def _request_token(self) -> tuple[str, float]:
        settings = self._settings
        endpoint = self.token_endpoint()
        session = OAuth2Session(
            client_id=settings.client_id,
            client_secret=settings.client_secret or None,
            token_endpoint_auth_method="client_secret_basic" if settings.client_secret else "none",
            scope=settings.scope or None,
            default_timeout=TIMEOUT_SECONDS,
        )
        session.register_client_auth_method(("client_secret_basic", _client_secret_basic))
        session.register_compliance_hook("access_token_response", _check_token_response(endpoint))
        grant = (
            {"grant_type": "password", "username": settings.username, "password": settings.password}
            if settings.username
            else {"grant_type": "client_credentials"}
        )
        if settings.audience:
            grant["audience"] = settings.audience
        requested = self._now()
        with session:
            try:
                token = session.fetch_token(endpoint, **grant)
            except requests.RequestException as error:
                # The request carries the secret: only the kind of the failure is shown.
                raise AuthError(
                    f"AuthClient: the token endpoint {endpoint} is not reachable ({type(error).__name__})."
                ) from None
        return str(token["access_token"]), requested + _lifetime(token.get("expires_in"))


class BearerAuth(requests.auth.AuthBase):
    """Sends the current token of the client with every request of requests: `session.auth = BearerAuth(client)`."""

    def __init__(self, client: AuthClient) -> None:
        self._client = client

    def __call__(self, request: requests.PreparedRequest) -> requests.PreparedRequest:
        request.headers["Authorization"] = self._client.authorization()
        return request
