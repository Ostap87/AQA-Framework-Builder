"""Checks JSON bodies against the JSON Schema files of this folder (jsonschema)."""

import json
from functools import cache
from pathlib import Path

from jsonschema import Draft7Validator

SCHEMAS_DIR = Path(__file__).resolve().parent


@cache
def _validator(file: str) -> Draft7Validator:
    """The validator of a JSON Schema file of this folder (for example `user.schema.json`), created once per file."""
    schema = json.loads((SCHEMAS_DIR / file).read_text(encoding="utf-8"))
    Draft7Validator.check_schema(schema)
    return Draft7Validator(schema)


def assert_json_schema(file: str, body: object) -> None:
    """Fails with every mismatch when `body` does not match the JSON Schema file `file` of this folder."""
    errors = sorted(_validator(file).iter_errors(body), key=lambda error: error.json_path)
    if errors:
        details = "\n".join(f"{error.json_path}: {error.message}" for error in errors)
        raise AssertionError(f"The response does not match {file}:\n{details}")
