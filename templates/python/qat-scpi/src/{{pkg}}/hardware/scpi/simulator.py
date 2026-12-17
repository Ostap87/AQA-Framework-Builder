"""A simulated SCPI power supply on a TCP port of 127.0.0.1."""

import socketserver
import threading
from types import TracebackType
from typing import ClassVar, Self


class ScpiSimulator:
    """A programmable DC power supply that speaks SCPI, so a procedure runs without the instrument.

    It knows `*IDN?`, `*RST`, `*CLS`, `SOUR:VOLT`, `OUTP`, `MEAS:VOLT:DC?` and `SYST:ERR?` (short and long forms); any
    other command queues the SCPI error `-113,"Undefined header"`, as a real instrument does.
    """

    IDN: ClassVar[str] = "QAT,Simulated PSU,SN0001,1.2.3"

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._voltage = 0.0
        self._output = False
        self._errors: list[str] = []
        self._server = _Server(self)
        self.port: int = self._server.server_address[1]
        self._thread = threading.Thread(target=self._server.serve_forever, name="scpi-simulator", daemon=True)
        self._thread.start()

    @property
    def output_on(self) -> bool:
        """Whether the output is on, for example after the procedure switched it on."""
        with self._lock:
            return self._output

    def handle(self, line: str) -> str | None:
        """The answer of the instrument to one command line, or None for a command that does not answer."""
        if not line:
            return None
        raw_header, _, argument = line.partition(" ")
        header = raw_header.removeprefix(":").upper()
        argument = argument.strip().upper()
        with self._lock:
            match header:
                case "*IDN?":
                    return self.IDN
                case "*RST":
                    self._voltage = 0.0
                    self._output = False
                case "*CLS":
                    self._errors.clear()
                case "SOUR:VOLT" | "SOURCE:VOLTAGE":
                    try:
                        self._voltage = float(argument)
                    except ValueError:
                        self._errors.append(f'-104,"Data type error;{argument}"')
                case "SOUR:VOLT?" | "SOURCE:VOLTAGE?":
                    return f"{self._voltage:g}"
                case "OUTP" | "OUTPUT":
                    if argument in ("ON", "1"):
                        self._output = True
                    elif argument in ("OFF", "0"):
                        self._output = False
                    else:
                        self._errors.append(f'-104,"Data type error;{argument}"')
                case "OUTP?" | "OUTPUT?":
                    return "1" if self._output else "0"
                case "MEAS:VOLT:DC?" | "MEASURE:VOLTAGE:DC?" | "MEAS:VOLT?":
                    # A loaded supply reads a little under its set point; an off output reads 0.
                    return f"{self._voltage * 0.998:.4f}" if self._output else "0.0000"
                case "SYST:ERR?" | "SYSTEM:ERROR?":
                    return self._errors.pop(0) if self._errors else '0,"No error"'
                case _:
                    self._errors.append(f'-113,"Undefined header;{line}"')
            return None

    def close(self) -> None:
        self._server.shutdown()
        self._server.server_close()
        self._thread.join()

    def __enter__(self) -> Self:
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        self.close()


class _Server(socketserver.ThreadingTCPServer):
    daemon_threads = True
    allow_reuse_address = False

    def __init__(self, simulator: ScpiSimulator) -> None:
        super().__init__(("127.0.0.1", 0), _Handler)
        self.simulator = simulator


class _Handler(socketserver.StreamRequestHandler):
    server: _Server

    def handle(self) -> None:
        for raw in self.rfile:
            answer = self.server.simulator.handle(raw.decode("ascii", errors="replace").strip())
            if answer is not None:
                self.wfile.write(f"{answer}\n".encode("ascii"))
