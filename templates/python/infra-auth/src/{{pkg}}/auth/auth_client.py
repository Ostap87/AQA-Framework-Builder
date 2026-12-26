"""Gets OAuth 2.0 / OpenID Connect access tokens for the tests, with Authlib's client for requests.

The client credentials grant, or the password grant when a username is set: only for a test client of a test realm. The
password grant is deprecated by the OAuth 2.0 Security Best Current Practice (RFC 9700, section 2.4) and removed in
OAuth 2.1, and it fails for users with MFA or a federated login: prefer client credentials. The token endpoint comes
from `token_url` or from the provider's discovery document (`<issuer>/.well-known/openid-configuration`, whose issuer
must be the configured one); both, and the userinfo endpoint of the document, must use https, except on localhost (or
with allow_http, AUTH_ALLOW_HTTP=1; the endpoints of an https issuer always use https), and have no user info, @ after
the host (a literal @ is percent-encoded as %40), backslash or control character (a host another URL parser could read
differently); a redirect is an error, never followed. An example placeholder (`<tenant>`) left in a setting stops the
client before any request. The client authenticates with HTTP Basic
(client_secret_basic), or sends only its id when it has no secret (a public client). A Bearer token is cached until
shortly before it expires (30 seconds, or half its lifetime when that is shorter), for a day at most; a refresh token is
not used: the client gets a new token. An error names the endpoint (its query masked: `?***`), the HTTP status and the
provider's error code, never a secret, and is raised without the frames of Authlib. The tokens and the Authorization
values it returns have a masked repr (SecretText, Credential).
"""

import base64
import math
import re
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field, fields
from typing import Any, Final, NotRequired, TypedDict, cast
from urllib.parse import quote_plus, urlsplit

import requests
from authlib.integrations.requests_client import OAuth2Session
from urllib3.exceptions import LocationParseError
from urllib3.util import parse_url

# Refresh at most this long before the token expires (half the lifetime of a shorter token), so a request never
# carries a token that expires on the way.
REFRESH_MARGIN_SECONDS: Final = 30.0
# Without an expires_in a token counts as valid for 5 minutes.
DEFAULT_LIFETIME_SECONDS: Final = 300.0
# A token is kept for a day at most, whatever its expires_in (1e308 would keep it for ever).
MAX_LIFETIME_SECONDS: Final = 86400
TIMEOUT_SECONDS: Final = 30.0
LOOPBACK_HOSTS: Final = frozenset({"localhost", "127.0.0.1", "::1"})


class AuthError(RuntimeError):
    """A discovery or token request failed, or the settings cannot be used."""


class SecretText(str):
    """A secret (an access token) whose repr() is masked; its text (str(), ==, the bytes on the wire) is the value.

    Only repr() is masked: the arguments and the locals pytest prints (`--tb=long`, `--showlocals`), its repr of the
    dicts and lists that hold the value, logging with %r and tracebacks that show locals. pytest's text diff of a failed
    == or `in` shows the characters of a str, so the token fixtures (fixtures.py) replace the explanation of a
    comparison whose operands hold a SecretText (also in dataclass fields). A str made from it (str(), slices, +,
    format(), f-strings, .upper()) is a plain str that shows the value: assert on the length or the claims of a token.
    """

    __slots__ = ()

    def __repr__(self) -> str:
        return "'***'"


class Credential(SecretText):
    """An Authorization header value whose repr is masked (see SecretText)."""

    __slots__ = ()

    def __repr__(self) -> str:
        return "'Bearer ***'"


@dataclass(frozen=True)
class AuthSettings:
    """Where and how to get a token; empty values are not sent. The secrets never show in repr() or ==."""

    # Issuer URL of the provider (discovery); ignored when token_url is set.
    issuer: str = ""
    # Token endpoint, for a provider without discovery; empty: from the discovery document.
    token_url: str = ""
    client_id: str = ""
    # Never commit it: it comes from AUTH_CLIENT_SECRET. Empty for a public client.
    client_secret: str = field(default="", repr=False, compare=False)
    # Space-separated scopes; empty: the provider's default.
    scope: str = ""
    # The API the token is for (Auth0, Okta custom servers); empty: not sent.
    audience: str = ""
    # A test user: the password grant instead of client credentials. Empty: client credentials.
    username: str = ""
    password: str = field(default="", repr=False, compare=False)
    # http to another host than localhost (a test provider in a container: AUTH_ALLOW_HTTP, 1, true or yes); never
    # for a real one.
    allow_http: bool = False

    def __repr__(self) -> str:
        # The user info and the query of a URL can hold a password or a key: masked like the secrets, which repr()
        # leaves out.
        shown = {item.name: getattr(self, item.name) for item in fields(self) if item.repr}
        shown.update(issuer=_masked(self.issuer), token_url=_masked(self.token_url))
        return f"{type(self).__name__}({', '.join(f'{name}={value!r}' for name, value in shown.items())})"


class Discovery(TypedDict):
    """The fields of the discovery document the client uses."""

    issuer: str
    token_endpoint: str
    # Checked as the token endpoint; call it without following a redirect (allow_redirects=False): it gets the token.
    userinfo_endpoint: NotRequired[str]


def _has_placeholder(value: str) -> bool:
    """Whether `value` still holds an example placeholder (`<tenant>`, also URL-encoded)."""
    return "<" in value or ">" in value or "%3c" in value.lower() or "%3e" in value.lower()


def _is_placeholder(secret: str) -> bool:
    """Whether `secret` is nothing but a placeholder (`<client-secret>`): a real one may contain < and >."""
    return re.fullmatch(r"\s*<[^<>]+>\s*", secret) is not None


def _unfilled_setting(settings: AuthSettings) -> str:
    """The name of the first setting (URLs aside: see _url_problem) with a placeholder left in it, or ""."""
    checks = (
        (_has_placeholder(settings.client_id), "the client id (AUTH_CLIENT_ID)"),
        (_has_placeholder(settings.scope), "the scope (AUTH_SCOPE)"),
        (_has_placeholder(settings.audience), "the audience (AUTH_AUDIENCE)"),
        (_is_placeholder(settings.client_secret), "the client secret (AUTH_CLIENT_SECRET)"),
        (_has_placeholder(settings.username), "the username (AUTH_USERNAME)"),
        (_is_placeholder(settings.password), "the password (AUTH_PASSWORD)"),
    )
    return next((what for unfilled, what in checks if unfilled), "")


# Named tuples: ruff format would drop the parentheses of a bare tuple for Python 3.14 (PEP 758), not valid in 3.13.
_URL_ERRORS = (ValueError, LocationParseError)
_NOT_SECONDS = (ValueError, TypeError, OverflowError)
# json raises RecursionError for an answer nested too deep ([[[...]]]).
_NOT_JSON = (ValueError, RecursionError)


# A scheme (RFC 3986, section 3.1), and user info without one (`user:password@host`): the user name holds no colon
# (section 3.2.1), so the match takes linear time also for a long text with many colons (minified JSON).
_SCHEME = re.compile(r"[A-Za-z][A-Za-z0-9+.-]*")
_SCHEMELESS_USER_INFO = re.compile(r"[^\s/@:]+:[^\s@]*@")


def _masked(url: str) -> str:
    """`url` for repr() and the errors: a plain URL (one host, no user info, no @ after the host, see _host_of) up to
    its path, its query or fragment masked (`https://idp/token?***`: a token URL can carry a key in its query,
    `?code=...`); of any other value all but the scheme masked, since a password with a / ? or # ends the authority
    early (`https://svc:12?pw@idp`) or the scheme is missing (`user:password@host`): better too much masked than a
    password shown."""
    if not url:
        return url
    if not _host_of(url):
        scheme, separator, _ = url.partition("://")
        return f"{scheme}://***" if separator and _SCHEME.fullmatch(scheme) else "***"
    end = re.search(r"[?#]", url)
    return url if end is None else f"{url[: end.start() + 1]}***"


def _query_or_fragment(url: str, query: bool) -> str:
    """What `url` has that it may not, or "": a ? or #, wherever it is. No URL has a fragment (RFC 6749, section 3.2;
    OpenID Connect Discovery 1.0, section 3), and a query only when `query`: a token endpoint may, an issuer not."""
    if not query and ("?" in url or "#" in url):
        return "a query (?) or fragment (#)"
    return "a fragment (#)" if "#" in url else ""


def _may_hold_user_info(text: str) -> bool:
    """Whether `text` may hold the user info of a URL, a password: an @ anywhere after a // (also past a / ? or #), or
    user info without a scheme. The assert hook masks such a text, an @ in the query of a valid URL too."""
    start = text.find("//")
    return (start >= 0 and "@" in text[start:]) or _SCHEMELESS_USER_INFO.match(text) is not None


def _host_of(url: str) -> str | None:
    """The lowercase host of `url`, or None when urllib.parse and urllib3 (which requests sends through) could read
    another host: a backslash, user info, whitespace or a control character (`http://evil.example\\@localhost/`); or
    when an @ after the host (in the path, the query or the fragment) may end the user info of a password with a /, ?
    or # in it (`https://svc:12?pw@idp` reads as host svc, port 12): a literal @ goes percent-encoded, as %40."""
    if "\\" in url or any(ord(char) <= 0x20 or ord(char) == 0x7F for char in url):
        return None
    try:
        parts = urlsplit(url)
        sent_to = parse_url(url).host
    except _URL_ERRORS:
        return None
    if "@" in parts.netloc or "@" in parts.path or "@" in parts.query or "@" in parts.fragment:
        return None
    host = (parts.hostname or "").lower()
    return host if host == (sent_to or "").lower().strip("[]") else None


def _url_problem(url: str, what: str, settings: AuthSettings, query: bool, https_only: bool = False) -> str:
    """Why `url` cannot carry a secret, or "": one host for every parser, no #, no ? unless `query`, no placeholder
    left, https, or (unless `https_only`) http to localhost or with allow_http. The message masks the query of the URL
    (see _masked)."""
    host = _host_of(url)
    if host is None:
        # The URL is not shown: user info can hold a password.
        return (
            f"AuthClient: {what} must be a plain URL, without user info, an @ after its host (percent-encode a literal "
            "@ as %40), a backslash, whitespace or control characters."
        )
    refused = _query_or_fragment(url, query)
    if refused:
        # Not shown either: a password that looks like a port, then a ? (`https://svc:12?pw@idp`), reads as a query.
        return f"AuthClient: {what} must be a URL without {refused}."
    if _has_placeholder(url):
        # Not shown: a secret may be in the wrong variable.
        return f"AuthClient: replace the placeholder in {what}."
    scheme = urlsplit(url).scheme
    if host and scheme == "https":
        return ""
    if https_only:
        return f"AuthClient: {what} ({_masked(url)}) must be an https URL, as the issuer is."
    if host and scheme == "http" and (host in LOOPBACK_HOSTS or settings.allow_http):
        return ""
    return (
        f"AuthClient: {what} ({_masked(url)}) must be an https URL (http only to localhost, or with AUTH_ALLOW_HTTP=1)."
    )


def _check_url(url: str, what: str, settings: AuthSettings, query: bool = True, https_only: bool = False) -> str:
    """`url` when it can carry a secret (see _url_problem), or an AuthError."""
    # pytest leaves this frame out of a traceback, and `url` (which can hold a password in its user info) is deleted
    # before the raise, so neither --tb=long nor --full-trace prints it with the arguments of the frame.
    __tracebackhide__ = True
    problem = _url_problem(url, what, settings, query, https_only)
    if problem:
        del url
        raise AuthError(problem)
    return url


def _same_issuer(configured: str, announced: object) -> bool:
    """OpenID Connect Discovery 1.0, section 4.3: the issuer of the document is the configured one (one trailing slash
    aside)."""
    return isinstance(announced, str) and announced.removesuffix("/") == configured.removesuffix("/")


def _json_of(response: requests.Response) -> object:
    """The JSON body of `response`, or None."""
    try:
        return response.json()
    except _NOT_JSON:
        return None


def _discovery_problem(document: object, issuer: str, url: str, settings: AuthSettings) -> str:
    """Why `document` (fetched from `url`) is not the discovery document of `issuer`, or "": it names the configured
    issuer, a token endpoint that follows the URL rules (see _url_problem) and, when it has one, a userinfo endpoint
    that follows the same rules (a test sends the bearer token to it), both https when the issuer is."""
    if not isinstance(document, dict) or not isinstance(document.get("token_endpoint"), str):
        return f"AuthClient: {url} has no token_endpoint."
    announced = document.get("issuer")
    if not _same_issuer(issuer, announced):
        shown = repr(_masked(announced)) if isinstance(announced, str) else "(none)"
        return f"AuthClient: {url} is the document of the issuer {shown}, not of {issuer}."
    https_only = urlsplit(issuer).scheme == "https"
    token = _url_problem(
        document["token_endpoint"], "the token endpoint of the discovery document", settings, True, https_only
    )
    if token:
        return token
    userinfo = document.get("userinfo_endpoint")
    if isinstance(userinfo, str) and userinfo:
        return _url_problem(userinfo, "the userinfo endpoint of the discovery document", settings, True, https_only)
    return ""


def _checked_discovery(document: object, issuer: str, url: str, settings: AuthSettings) -> Discovery:
    """`document` when it is the discovery document of `issuer` (see _discovery_problem), without a userinfo_endpoint
    that is no URL, or an AuthError."""
    # As in _check_url: pytest leaves this frame out of a traceback, and the document (whose URLs can hold a password in
    # their user info) is deleted before the raise, so neither --showlocals nor --full-trace prints it.
    __tracebackhide__ = True
    problem = _discovery_problem(document, issuer, url, settings)
    if problem:
        del document
        raise AuthError(problem)
    checked = cast(dict[str, object], document)
    userinfo = checked.get("userinfo_endpoint")
    if not (isinstance(userinfo, str) and userinfo):
        checked.pop("userinfo_endpoint", None)
    return cast(Discovery, checked)


def _grant(settings: AuthSettings) -> dict[str, str]:
    """The form of the token request; built here so no frame of the request keeps the password in a local."""
    grant = (
        {"grant_type": "password", "username": settings.username, "password": settings.password}
        if settings.username
        else {"grant_type": "client_credentials"}
    )
    if settings.audience:
        grant["audience"] = settings.audience
    return grant


def _client_secret_basic(
    client: Any, _method: str, uri: str, headers: dict[str, str], body: str
) -> tuple[str, dict[str, str], str]:
    """RFC 6749 2.3.1: the id and the secret are form-encoded before they are joined (Authlib joins them raw; it passes
    the HTTP method positionally, which this method does not need)."""
    pair = f"{quote_plus(client.client_id, safe='')}:{quote_plus(client.client_secret, safe='')}"
    headers["Authorization"] = f"Basic {base64.b64encode(pair.encode()).decode()}"
    return uri, headers, body


def _shown_endpoint(endpoint: str) -> str:
    """The token endpoint for an error message, its query masked (see _masked)."""
    return _masked(endpoint)


def _check_token_response(endpoint: str) -> Callable[[requests.Response], requests.Response]:
    """A hook that runs before Authlib reads the response: anything but a Bearer token becomes an AuthError."""

    def check(response: requests.Response) -> requests.Response:
        prefix = f"AuthClient: the token endpoint {_shown_endpoint(endpoint)} answered HTTP {response.status_code}"
        if 300 <= response.status_code < 400:
            raise AuthError(f"{prefix} (a redirect: the client does not follow it).")
        try:
            body = response.json()
        except _NOT_JSON:
            body = None
        details = body if isinstance(body, dict) else {}
        if not (response.ok and isinstance(details.get("access_token"), str)):
            # The provider's error code and text only: never the secret or the request.
            texts = [details[key] for key in ("error", "error_description") if isinstance(details.get(key), str)]
            reason = ": ".join(texts)
            raise AuthError(f"{prefix} ({reason})." if reason else f"{prefix}.")
        token_type = details.get("token_type")
        if not isinstance(token_type, str) or token_type.lower() != "bearer":
            kind = token_type if isinstance(token_type, str) else "none"
            raise AuthError(f"{prefix} with the token type {kind!r}; the client sends Bearer tokens only.")
        expires_in = details.get("expires_in")
        if expires_in is not None and not _is_seconds(expires_in):
            raise AuthError(f"{prefix} with an expires_in that is not a number of seconds.")
        return response

    return check


def _is_seconds(value: object) -> bool:
    """Whether Authlib can read `value` as expires_in (it calls int() on it, with the token in its locals): a JSON
    true, NaN and Infinity are not a number of seconds."""
    if isinstance(value, bool) or (isinstance(value, float) and not math.isfinite(value)):
        return False
    try:
        int(cast(str, value))
    except _NOT_SECONDS:
        return False
    return True


def _lifetime(expires_in: object) -> float:
    """Seconds of expires_in (some providers send a string), read with int() as Authlib reads it (10**400 does not
    overflow a float): 0 when it is not positive (the token is not cached), MAX_LIFETIME_SECONDS at most."""
    if expires_in is None:
        return DEFAULT_LIFETIME_SECONDS
    return float(min(max(int(cast(str, expires_in)), 0), MAX_LIFETIME_SECONDS))


class AuthClient:
    """The tokens of one client of one provider; one instance can be shared by threads."""

    def __init__(self, settings: AuthSettings, now: Callable[[], float] = time.monotonic) -> None:
        """`now` (seconds) is for tests that move the clock."""
        self._settings = settings
        self._now = now
        self._discovery: Discovery | None = None
        # The token and the time to renew it.
        self._token: tuple[SecretText, float] | None = None
        self._lock = threading.Lock()

    @property
    def settings(self) -> AuthSettings:
        return self._settings

    def discovery(self) -> Discovery:
        """A copy of the provider's discovery document (fetched and checked once; fetched again after a failure): a test
        that changes it does not change the endpoints of the client."""
        if self._discovery is None:
            self._discovery = self._fetch_discovery()
        return self._discovery.copy()

    def token_endpoint(self) -> str:
        """The token endpoint: token_url, or the one of the discovery document, which is https when the issuer is."""
        if self._settings.token_url:
            return _check_url(self._settings.token_url, "the token URL (AUTH_TOKEN_URL)", self._settings)
        # AUTH_ALLOW_HTTP and localhost are for an http test provider: the document of an https issuer cannot send the
        # credentials over http, to another host or to whatever listens on a local port. The endpoint is no local (a
        # frame would show it, user info and all, under --showlocals), and the issuer is read once discovery() has
        # checked it.
        return _check_url(
            self.discovery()["token_endpoint"],
            "the token endpoint of the discovery document",
            self._settings,
            https_only=urlsplit(self._settings.issuer).scheme == "https",
        )

    def access_token(self) -> SecretText:
        """A valid access token (its repr is masked: see SecretText): the cached one, or a new one when it is about to
        expire."""
        with self._lock:
            if self._token is None or self._token[1] <= self._now():
                self._token = self._request_token()
            return self._token[0]

    def authorization(self) -> str:
        """The Authorization header value of the current token (its repr is masked: see Credential)."""
        return Credential(f"Bearer {self.access_token()}")

    def bearer_headers(self) -> dict[str, str]:
        """The headers of a request with the current token."""
        return {"Authorization": self.authorization()}

    def _fetch_discovery(self) -> Discovery:
        if not self._settings.issuer:
            raise AuthError("AuthClient: set the issuer (AUTH_ISSUER) or the token URL (AUTH_TOKEN_URL).")
        # Checked before it is a local: a frame would show a URL with user info under --showlocals. An issuer has no
        # query or fragment (OpenID Connect Discovery 1.0, section 3; RFC 8414, section 2).
        issuer = _check_url(self._settings.issuer, "the issuer (AUTH_ISSUER)", self._settings, query=False)
        url = f"{issuer.rstrip('/')}/.well-known/openid-configuration"
        try:
            response = requests.get(
                url, headers={"Accept": "application/json"}, timeout=TIMEOUT_SECONDS, allow_redirects=False
            )
        except requests.RequestException as error:
            raise AuthError(f"AuthClient: the discovery document {url} is not reachable ({error}).") from None
        if response.status_code != 200:
            raise AuthError(f"AuthClient: the discovery document {url} answered HTTP {response.status_code}.")
        # No local holds the document: its URLs can hold a password in their user info (see _checked_discovery).
        return _checked_discovery(_json_of(response), issuer, url, self._settings)

    def _request_token(self) -> tuple[SecretText, float]:
        # Before any request: an example value must not reach the provider. The settings are not a local yet, for pytest
        # prints the locals of this frame under --showlocals: a value may be a secret in the wrong variable.
        unfilled = _unfilled_setting(self._settings)
        if unfilled:
            raise AuthError(f"AuthClient: replace the placeholder in {unfilled}.")
        endpoint = self.token_endpoint()
        settings = self._settings
        session = OAuth2Session(
            client_id=settings.client_id,
            client_secret=settings.client_secret or None,
            token_endpoint_auth_method="client_secret_basic" if settings.client_secret else "none",
            scope=settings.scope or None,
            default_timeout=TIMEOUT_SECONDS,
        )
        session.register_client_auth_method(("client_secret_basic", _client_secret_basic))
        session.register_compliance_hook("access_token_response", _check_token_response(endpoint))
        requested = self._now()
        failure = ""
        with session:
            try:
                token = session.fetch_token(endpoint, allow_redirects=False, **_grant(settings))
                lifetime = _lifetime(token.get("expires_in"))
            except AuthError as error:
                failure = str(error)
            except requests.RequestException as error:
                # The request carries the secret: only the kind of the failure is shown.
                failure = (
                    f"AuthClient: the token endpoint {_shown_endpoint(endpoint)} is not reachable "
                    f"({type(error).__name__})."
                )
            except Exception as error:
                # Authlib's errors, an answer it cannot read, anything else: never raised with the frames of Authlib.
                failure = (
                    f"AuthClient: the token endpoint {_shown_endpoint(endpoint)} sent an unusable answer "
                    f"({type(error).__name__})."
                )
        if failure:
            # Raised here, with no cause: the frames of Authlib keep the request form (the password) and the answer.
            # The endpoint (whose query can hold a key) and the session (its hook holds the endpoint) are deleted
            # first: pytest prints the locals of this frame under --showlocals.
            del endpoint, session
            raise AuthError(failure)
        return SecretText(token["access_token"]), requested + lifetime - min(REFRESH_MARGIN_SECONDS, lifetime / 2)


class BearerAuth(requests.auth.AuthBase):
    """Sends the current token of the client with every request of requests: `session.auth = BearerAuth(client)`.

    A failed request raises from the frames of http.client, whose arguments hold the request bytes with the token:
    pytest prints them under `--tb=long` and `--showlocals`. AuthorizedSession leaves those frames out.
    """

    def __init__(self, client: AuthClient) -> None:
        self._client = client

    def __call__(self, request: requests.PreparedRequest) -> requests.PreparedRequest:
        request.headers["Authorization"] = self._client.authorization()
        return request


class AuthorizedSession(requests.Session):
    """A requests session with the client's current token in every request (BearerAuth), whose failures are raised
    again with the same type and message but without the frames of requests, urllib3 and http.client."""

    def __init__(self, client: AuthClient) -> None:
        super().__init__()
        self.auth = BearerAuth(client)

    def send(self, request: requests.PreparedRequest, **kwargs: Any) -> requests.Response:
        result = _attempt(super().send, request, kwargs)
        if isinstance(result, requests.RequestException):
            # Raised here, outside the except block: no cause and no library frame in the report.
            raise result
        return result


def _attempt(
    send: Callable[..., requests.Response], request: requests.PreparedRequest, kwargs: dict[str, Any]
) -> requests.Response | requests.RequestException:
    try:
        return send(request, **kwargs)
    except requests.RequestException as error:
        # The same request and response (their reprs hold no header): only the frames are left out.
        clean = type(error)(str(error), request=error.request, response=error.response)
    return clean
