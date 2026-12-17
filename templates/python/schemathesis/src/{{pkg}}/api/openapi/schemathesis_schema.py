"""users.yaml as a Schemathesis schema: property-based tests of the users API."""

import schemathesis
from schemathesis import GenerationMode
from schemathesis.specs.openapi.schemas import OpenApiSchema

from . import USERS_SPEC


def users_schema(*, negative: bool = False, max_examples: int = 25) -> OpenApiSchema:
    """The users API schema; `@users_schema().parametrize()` makes a test per operation, run with generated requests.

    In each test `case.call_and_validate(base_url=...)` sends a request and checks the response: no server error, a
    documented status code, content type and headers, a body that matches the schema. With `negative=True` the tests
    also send requests that violate the schema and expect the API to reject them (status 4xx). Hypothesis runs
    `max_examples` requests per operation and remembers the failing ones in .hypothesis/ for the next run.
    """
    schema = schemathesis.openapi.from_path(USERS_SPEC)
    modes = [GenerationMode.POSITIVE, GenerationMode.NEGATIVE] if negative else [GenerationMode.POSITIVE]
    schema.config.generation.update(modes=modes, max_examples=max_examples)
    return schema
