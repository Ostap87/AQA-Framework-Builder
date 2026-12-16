"""The device a hardware test talks to, the error it raises, and a free port for a simulator."""

import socket
from abc import ABC, abstractmethod
from types import TracebackType
from typing import Literal, Self


class DeviceError(Exception):
    """A device that does not answer, answers with an error or answers something the protocol does not expect."""


class Device(ABC):
    """A device under test (DUT) or an instrument the station talks to.

    A test opens it, identifies it for the test record, measures through the protocol-specific methods of the
    implementation and closes it; `with` does the opening and the closing::

        with ModbusDevice("192.168.0.10") as dut:
            record = TestRecord("psu-acceptance", dut.identify())
            ...
    """

    @abstractmethod
    def open(self) -> None:
        """Connects to the device; raises DeviceError when the device does not answer."""

    @abstractmethod
    def identify(self) -> str:
        """A short identity for the test record: model, serial number, firmware version or the address."""

    @abstractmethod
    def close(self) -> None:
        """Disconnects from the device; closing a device that is not open does nothing."""

    def __enter__(self) -> Self:
        self.open()
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        self.close()


def free_port(protocol: Literal["tcp", "udp"] = "tcp") -> int:
    """A free TCP or UDP port of 127.0.0.1 for a simulator whose library cannot listen on port 0 itself.

    Another process may take the port before the simulator binds it; that is rare, and the simulator then fails to
    start.
    """
    kind = socket.SOCK_STREAM if protocol == "tcp" else socket.SOCK_DGRAM
    with socket.socket(socket.AF_INET, kind) as probe:
        probe.bind(("127.0.0.1", 0))
        port: int = probe.getsockname()[1]
        return port
