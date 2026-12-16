"""The Alembic environment: db/migrate.py passes the connection to migrate in `config.attributes`."""

from alembic import context
from sqlalchemy import Connection

connection = context.config.attributes.get("connection")
if not isinstance(connection, Connection):
    raise RuntimeError("Run the migrations through migrate(url) or upgrade(engine) in db/migrate.py")

context.configure(connection=connection, target_metadata=None)
with context.begin_transaction():
    context.run_migrations()
