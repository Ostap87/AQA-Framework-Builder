"""The user resource of the API under test as a pydantic model."""

from pydantic import BaseModel, ConfigDict, Field


class User(BaseModel):
    """A user as the API returns it (GET users/<id>).

    `User.model_validate(body)` checks a JSON body and returns it typed; a mismatch raises a ValidationError that lists
    every field that does not match, which fails the test with a readable message.
    """

    model_config = ConfigDict(populate_by_name=True)

    id: int | str
    username: str = Field(min_length=1)
    display_name: str | None = Field(default=None, alias="displayName")
    active: bool | None = None
