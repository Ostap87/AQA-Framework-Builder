"""An SNMP v2c agent in this process, answering get and getNext for the objects a test puts."""

import socket
import threading
from types import TracebackType
from typing import Any, ClassVar, Self

from pyasn1.codec.ber import decoder, encoder
from pyasn1.error import PyAsn1Error
from pysnmp.proto import api, rfc1902

_V2C: Any = api.PROTOCOL_MODULES[api.SNMP_VERSION_2C]


def _key(oid: str) -> tuple[int, ...]:
    return tuple(int(part) for part in oid.strip(".").split("."))


class SnmpSimulator:
    """An SNMP v2c agent on a UDP port of 127.0.0.1, so an SNMP procedure runs without the device.

    It answers `get` and `getNext` for the scalar objects the test puts, built on pysnmp's protocol API, and always has
    `sysDescr` (`SYS_DESCR`) and `sysName` (`SYS_NAME`). It does not answer `set`, `getBulk` or another community.
    """

    COMMUNITY: ClassVar[str] = "public"
    SYS_DESCR: ClassVar[str] = "1.3.6.1.2.1.1.1.0"
    SYS_NAME: ClassVar[str] = "1.3.6.1.2.1.1.5.0"

    def __init__(self) -> None:
        self._values: dict[tuple[int, ...], Any] = {}
        self._lock = threading.Lock()
        self._socket = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self._socket.bind(("127.0.0.1", 0))
        # A blocked recvfrom does not wake up when another thread closes the socket on every platform: poll instead.
        self._socket.settimeout(0.2)
        self._stopped = threading.Event()
        self.port: int = self._socket.getsockname()[1]
        self.put(self.SYS_DESCR, "QAT simulated UPS, firmware 1.2.3")
        self.put(self.SYS_NAME, "dut-1")
        self._thread = threading.Thread(target=self._serve, name="snmp-simulator", daemon=True)
        self._thread.start()

    def put(self, oid: str, value: str | int) -> None:
        """Puts a scalar object: text becomes an OctetString, a number an Integer32."""
        with self._lock:
            self._values[_key(oid)] = rfc1902.Integer32(value) if isinstance(value, int) else rfc1902.OctetString(value)

    def put_counter(self, oid: str, value: int) -> None:
        """Puts a scalar object of type Counter32 (an error or packet counter)."""
        with self._lock:
            self._values[_key(oid)] = rfc1902.Counter32(value)

    def _serve(self) -> None:
        while not self._stopped.is_set():
            try:
                data, address = self._socket.recvfrom(65535)
            except TimeoutError:
                continue
            except ConnectionResetError:
                # Windows reports here that an earlier answer reached no one (ICMP port unreachable): keep serving.
                continue
            except OSError:
                return
            try:
                answer = self._answer(data)
            except PyAsn1Error:
                continue
            if answer is None:
                continue
            try:
                self._socket.sendto(answer, address)
            except OSError:
                # The manager is gone or the socket is closing: the next request decides.
                continue

    def _answer(self, data: bytes) -> bytes | None:
        message, _ = decoder.decode(data, asn1Spec=_V2C.Message())
        if str(_V2C.apiMessage.get_community(message)) != self.COMMUNITY:
            return None
        request = _V2C.apiMessage.get_pdu(message)
        is_get = request.isSameTypeWith(_V2C.GetRequestPDU())
        if not is_get and not request.isSameTypeWith(_V2C.GetNextRequestPDU()):
            return None
        bindings = []
        with self._lock:
            for oid, _ in _V2C.apiPDU.get_varbinds(request):
                key = tuple(oid)
                if is_get:
                    bindings.append((oid, self._values.get(key, _V2C.NoSuchObject(""))))
                    continue
                following = sorted(k for k in self._values if k > key)
                if following:
                    bindings.append((rfc1902.ObjectName(following[0]), self._values[following[0]]))
                else:
                    bindings.append((oid, _V2C.EndOfMibView("")))
        response = _V2C.apiPDU.get_response(request)
        _V2C.apiPDU.set_varbinds(response, bindings)
        _V2C.apiMessage.set_pdu(message, response)
        encoded: bytes = encoder.encode(message)
        return encoded

    def close(self) -> None:
        self._stopped.set()
        self._thread.join()
        self._socket.close()

    def __enter__(self) -> Self:
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        self.close()
