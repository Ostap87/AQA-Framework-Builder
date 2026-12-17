"""The query of a database URL: `connect_options(url)` turns its parameters into keyword arguments of a driver."""

import re
from typing import Any
from urllib.parse import parse_qsl, urlsplit

_DIGITS = re.compile(r"[0-9]+")


def connect_options(url: str) -> dict[str, Any]:
    """The query parameters of `url` as keyword arguments of the driver's connect, for example connect_timeout=5.

    `mysql://app:secret@db:3306/tests?connect_timeout=5&ssl_disabled=true` gives
    `{"connect_timeout": 5, "ssl_disabled": True}`: digits become an int, true and false (any case) a bool, every
    other value stays text. The last of a repeated parameter wins.
    """
    return {name: _option_value(value) for name, value in parse_qsl(urlsplit(url).query, keep_blank_values=True)}


def _option_value(value: str) -> Any:
    if _DIGITS.fullmatch(value):
        return int(value)
    if value.lower() in ("true", "false"):
        return value.lower() == "true"
    return value
