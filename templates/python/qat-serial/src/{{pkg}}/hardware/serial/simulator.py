"""A device behind a serial port in memory, answering with a firmware function."""

import threading
from collections.abc import Buffer, Callable

import serial

type Firmware = Callable[[str], str]
"""The firmware of the fake: the answer line to one command line."""


class SimulatedPort(serial.SerialBase):
    """A pyserial port in memory whose other end answers every command line with `firmware(command)`."""

    def __init__(self, firmware: Firmware, written: list[str]) -> None:
        self._firmware = firmware
        self._written = written
        self._pending = b""
        self._answers = bytearray()
        self._lock = threading.Lock()
        super().__init__(baudrate=115_200)
        self.port = "sim://qat-simulated-device"

    def open(self) -> None:
        self.is_open = True

    def close(self) -> None:
        self.is_open = False

    def _reconfigure_port(self) -> None:
        """Baud rate, parity and the other settings mean nothing in memory."""

    @property
    def in_waiting(self) -> int:
        with self._lock:
            return len(self._answers)

    def reset_input_buffer(self) -> None:
        with self._lock:
            self._answers.clear()

    def reset_output_buffer(self) -> None:
        with self._lock:
            self._pending = b""

    def read(self, size: int = 1, /) -> bytes:
        if not self.is_open:
            raise serial.PortNotOpenError()
        with self._lock:
            data = bytes(self._answers[:size])
            del self._answers[:size]
            return data

    def write(self, b: Buffer, /) -> int:
        if not self.is_open:
            raise serial.PortNotOpenError()
        data = bytes(memoryview(b))
        with self._lock:
            self._pending += data
            while b"\n" in self._pending:
                line, _, self._pending = self._pending.partition(b"\n")
                command = line.decode(errors="replace").removesuffix("\r")
                self._written.append(command)
                self._answers += f"{self._firmware(command)}\r\n".encode()
        return len(data)


class SerialSimulator:
    """A device behind a serial port in memory, so a console procedure runs without the device.

    Hand `link` to a `SerialDevice`; `written` lists the command lines the device received.
    """

    def __init__(self, firmware: Firmware) -> None:
        self.written: list[str] = []
        self.link = SimulatedPort(firmware, self.written)
