"""The query of a database URL: `connect_options(url, option_types)` gives keyword arguments of a driver's connect."""

from collections.abc import Mapping
from typing import Any
from urllib.parse import parse_qsl, urlsplit

URL_KEYS = frozenset(
    {
        "as_dict",
        "autocommit",
        "database",
        "db",
        "conv",
        "cursorclass",
        "dbname",
        "dsn",
        "host",
        "passwd",
        "password",
        "port",
        "server",
        "service_name",
        "sid",
        "user",
    }
)
"""What the URL itself gives (user:password@host:port/database) or the database modules fix: never in its query."""

_TRUE = ("true", "1")
_FALSE = ("false", "0")


def reject_url_keys(url: str) -> None:
    """Raises ValueError when the query of `url` sets one of URL_KEYS (any case), for example ?password=...

    The URL gives these itself; a query that set them again would silently win over it. The message names the
    parameter, never its value or the URL.
    """
    for name, _ in parse_qsl(urlsplit(url).query, keep_blank_values=True):
        if name.lower() in URL_KEYS:
            raise ValueError(
                f"The query of the database URL sets {name}, which the URL itself gives"
                " (user:password@host:port/database) or the database module fixes: remove it from the query"
            )


def connect_options(url: str, option_types: Mapping[str, type] | None = None) -> dict[str, Any]:
    """The query parameters of `url` as keyword arguments of the driver's connect, for example connect_timeout=5.

    Only the options `option_types` names get a type: int, float, or bool (true, false, 1 or 0, any case). Every other
    value stays text, so application_name=007 stays "007". With
    `option_types={"connect_timeout": int, "ssl_disabled": bool}`,
    `mysql://app:secret@db:3306/tests?connect_timeout=5&ssl_disabled=true&charset=utf8mb4` gives
    `{"connect_timeout": 5, "ssl_disabled": True, "charset": "utf8mb4"}`. The last of a repeated parameter wins.
    Raises ValueError for a parameter of URL_KEYS (`reject_url_keys`) and for a typed value of another form.
    """
    reject_url_keys(url)
    types = option_types or {}
    return {
        name: _typed(name, value, types.get(name, str))
        for name, value in parse_qsl(urlsplit(url).query, keep_blank_values=True)
    }


def _typed(name: str, value: str, kind: type) -> Any:
    if kind is bool:
        if value.lower() in _TRUE + _FALSE:
            return value.lower() in _TRUE
    elif kind is str:
        return value
    else:
        try:
            return kind(value)
        except ValueError:
            pass
    raise ValueError(f"The query parameter {name} of the database URL is no {kind.__name__}: {value!r}")
