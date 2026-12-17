"""The SQL layer every driver shares: `sql()` keeps the values apart from the text of the statement."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Protocol

type Row = dict[str, Any]
"""A row of a result: column name to value."""


@dataclass(frozen=True)
class Sql:
    """A statement split at its `?` markers (a `??` already a `?` of the text), and their values in order."""

    parts: tuple[str, ...]
    values: tuple[Any, ...]


def sql(text: str, *values: Any) -> Sql:
    """A statement whose `?` markers stand for `values`: `sql("SELECT * FROM users WHERE id = ?", 7)`.

    The values are passed as driver parameters, apart from the text; the driver may quote them client-side (PyMySQL
    and pymssql do). Each `?` is a marker: write `??` for every `?` the SQL needs as text, in string literals and
    comments and in the PostgreSQL jsonb operators (`??`, `??|`, `??&`):
    `sql("SELECT 'why??' AS q WHERE id = ?", 7)`. Raises ValueError when the markers and the values differ in number.
    """
    parts = [""]
    for n, chunk in enumerate(text.split("??")):
        first, *rest = chunk.split("?")
        parts[-1] += ("?" if n > 0 else "") + first
        parts.extend(rest)
    if len(parts) - 1 != len(values):
        raise ValueError(f"The statement has {len(parts) - 1} ? markers and {len(values)} values: {text}")
    return Sql(tuple(parts), values)


@dataclass(frozen=True)
class Statement:
    """The text a driver runs, with its own markers, and the values of the markers.

    `values` is a tuple for the positional markers, a dict for the named ones, or None: the driver gets no parameters
    at all and reads nothing of the text.
    """

    text: str
    values: tuple[Any, ...] | dict[str, Any] | None


def to_statement(query: Sql, placeholder: Callable[[int], str], *, escape_percent: bool = False) -> Statement:
    """The text of `query` with `placeholder(n)` for its n-th marker (from 1).

    `escape_percent` doubles every `%` of the text, for the drivers that apply Python's % formatting to it.
    """
    parts = [part.replace("%", "%%") for part in query.parts] if escape_percent else list(query.parts)
    text = parts[0] + "".join(placeholder(n) + part for n, part in enumerate(parts[1:], start=1))
    return Statement(text, query.values)


class SqlDatabase(Protocol):
    """A connection to a SQL database; `open_database(url)` opens the one of the URL's scheme."""

    def query(self, statement: Sql) -> list[Row]:
        """Runs `statement` and returns its rows ([] for a statement without rows, such as INSERT)."""
        ...

    def close(self) -> None:
        """Closes the connection."""
        ...


class DbApiConnection(Protocol):
    """The part of a DB-API 2.0 connection (PEP 249) that `DbApiDatabase` uses."""

    def cursor(self) -> Any: ...

    def close(self) -> None: ...


class DbApiDatabase:
    """A `SqlDatabase` on a DB-API 2.0 connection in autocommit mode: every statement is committed when it ends."""

    def __init__(
        self,
        connection: DbApiConnection,
        statement_of: Callable[[Sql], Statement],
        *,
        lower_case_columns: bool = False,
    ) -> None:
        self._connection = connection
        self._statement_of = statement_of
        self._lower_case_columns = lower_case_columns

    def query(self, statement: Sql) -> list[Row]:
        """Runs `statement` and returns its rows ([] for a statement without rows, such as INSERT)."""
        driver_statement = self._statement_of(statement)
        cursor = self._connection.cursor()
        try:
            if driver_statement.values is None:
                cursor.execute(driver_statement.text)
            else:
                cursor.execute(driver_statement.text, driver_statement.values)
            if cursor.description is None:
                return []
            columns = [str(column[0]) for column in cursor.description]
            if self._lower_case_columns:
                columns = [column.lower() for column in columns]
            return [dict(zip(columns, row, strict=True)) for row in cursor.fetchall()]
        finally:
            cursor.close()

    def close(self) -> None:
        """Closes the connection."""
        self._connection.close()
