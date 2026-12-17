"""Commands on a server over SSH (paramiko), for tests that check what a host reports."""

import threading
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass

import paramiko


@dataclass(frozen=True)
class CommandResult:
    """What a remote command wrote and its exit code (-1 when the server sent none)."""

    exit_code: int
    stdout: str
    stderr: str


class SshConnection:
    """An open connection: each `run` executes one command in its own channel."""

    def __init__(self, client: paramiko.SSHClient, timeout: float) -> None:
        self._client = client
        self._timeout = timeout

    def run(self, command: str) -> CommandResult:
        _, stdout, stderr = self._client.exec_command(command, timeout=self._timeout)
        # Both streams share the channel window: a command that fills stderr while stdout is read would stall, so
        # stderr is drained on its own thread.
        errors: list[bytes] = []
        drain = threading.Thread(target=lambda: errors.append(stderr.read()), name="ssh-stderr", daemon=True)
        drain.start()
        out = stdout.read().decode(errors="replace")
        drain.join()
        err = b"".join(errors).decode(errors="replace")
        return CommandResult(stdout.channel.recv_exit_status(), out, err)


@contextmanager
def ssh_connection(
    host: str,
    port: int = 22,
    *,
    username: str,
    password: str | None = None,
    key_filename: str | None = None,
    host_key: paramiko.PKey | None = None,
    timeout: float = 10.0,
) -> Iterator[SshConnection]:
    """Connects with a password or a private key file and closes the connection afterwards.

    The server must be known: either its `host_key` is given or it is listed in the user's known_hosts; an unknown host
    is rejected rather than trusted on first use.
    """
    client = paramiko.SSHClient()
    client.load_system_host_keys()
    if host_key is not None:
        client.get_host_keys().add(host if port == 22 else f"[{host}]:{port}", host_key.get_name(), host_key)
    client.set_missing_host_key_policy(paramiko.RejectPolicy())
    try:
        client.connect(
            host,
            port,
            username=username,
            password=password,
            key_filename=key_filename,
            timeout=timeout,
            # With explicit credentials, the agent's and ~/.ssh keys are not tried first.
            allow_agent=password is None and key_filename is None,
            look_for_keys=password is None and key_filename is None,
        )
        yield SshConnection(client, timeout)
    finally:
        client.close()
