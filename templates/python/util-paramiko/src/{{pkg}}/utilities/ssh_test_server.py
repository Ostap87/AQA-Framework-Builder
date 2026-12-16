"""An SSH server in the test process (paramiko) on a free local port, to test SSH client code without a real host.

It has a new host key per start, accepts one user with a password and answers commands from a table.
"""

import socket
import threading
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass

import paramiko
from paramiko.common import AUTH_FAILED, AUTH_SUCCESSFUL, OPEN_FAILED_ADMINISTRATIVELY_PROHIBITED, OPEN_SUCCEEDED

# A name, not a tuple in the except clause: Ruff's formatter drops its parentheses for Python 3.14 and later.
_HANDSHAKE_ERRORS = (paramiko.SSHException, OSError)


class _CommandTable(paramiko.ServerInterface):
    def __init__(self, username: str, password: str, commands: Mapping[str, str]) -> None:
        self._username = username
        self._password = password
        self._commands = commands

    def get_allowed_auths(self, username: str) -> str:
        return "password"

    def check_auth_password(self, username: str, password: str) -> int:
        if username == self._username and password == self._password:
            return AUTH_SUCCESSFUL
        return AUTH_FAILED

    def check_channel_request(self, kind: str, chanid: int) -> int:
        if kind == "session":
            return OPEN_SUCCEEDED
        return OPEN_FAILED_ADMINISTRATIVELY_PROHIBITED

    def check_channel_exec_request(self, channel: paramiko.Channel, command: bytes) -> bool:
        # paramiko expects a quick answer here; the command is answered on its own thread.
        threading.Thread(target=self._answer, args=(channel, command.decode()), daemon=True).start()
        return True

    def _answer(self, channel: paramiko.Channel, command: str) -> None:
        output = self._commands.get(command)
        if output is None:
            channel.sendall_stderr(f"unknown command: {command}\n".encode())
            channel.send_exit_status(127)
        else:
            channel.sendall(output.encode())
            channel.send_exit_status(0)
        # EOF, not close: this thread can overtake paramiko's reply to the exec request, and a channel closed before
        # that reply makes the client fail with "Channel closed"; the channel closes with the client or the server.
        channel.shutdown_write()


@dataclass(frozen=True)
class SshTestServer:
    """The address and host key of a running server (pass `host_key` to the client so it trusts this server)."""

    host: str
    port: int
    host_key: paramiko.PKey


@contextmanager
def ssh_test_server(username: str, password: str, commands: Mapping[str, str]) -> Iterator[SshTestServer]:
    """Starts the server; any command not in `commands` writes an error and exits with code 127."""
    host_key = paramiko.ECDSAKey.generate()
    listener = socket.create_server(("127.0.0.1", 0))
    listener.settimeout(0.2)
    stopped = threading.Event()
    transports: list[paramiko.Transport] = []

    def accept() -> None:
        while not stopped.is_set():
            try:
                connection, _ = listener.accept()
            except TimeoutError:
                continue
            except OSError:
                return
            connection.settimeout(None)
            transport = paramiko.Transport(connection)
            transport.add_server_key(host_key)
            transports.append(transport)
            try:
                transport.start_server(server=_CommandTable(username, password, commands))
            except _HANDSHAKE_ERRORS:
                # The client gave up during the handshake (for example, it rejected the host key).
                transport.close()

    acceptor = threading.Thread(target=accept, daemon=True)
    acceptor.start()
    try:
        yield SshTestServer("127.0.0.1", listener.getsockname()[1], host_key)
    finally:
        stopped.set()
        acceptor.join()
        listener.close()
        for transport in transports:
            transport.close()
