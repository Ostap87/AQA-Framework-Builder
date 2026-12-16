"""A minimal MQTT 3.1.1 broker in this process, so the QAT procedures publish and subscribe without a broker."""

import socket
import socketserver
import struct
import threading
from types import TracebackType
from typing import Self

_CONNECT, _PUBLISH, _PUBACK, _SUBSCRIBE, _UNSUBSCRIBE, _PINGREQ, _DISCONNECT = 1, 3, 4, 8, 10, 12, 14


def topic_matches(topic_filter: str, topic: str) -> bool:
    """Whether `topic` matches a subscription filter with the wildcards `+` (one level) and `#` (the rest)."""
    levels = topic.split("/")
    for i, part in enumerate(topic_filter.split("/")):
        if part == "#":
            return True
        if i >= len(levels) or part not in ("+", levels[i]):
            return False
    return len(topic_filter.split("/")) == len(levels)


def _remaining_length(length: int) -> bytes:
    encoded = bytearray()
    while True:
        byte, length = length % 128, length // 128
        encoded.append(byte | (0x80 if length else 0))
        if not length:
            return bytes(encoded)


def _string(data: bytes, offset: int) -> tuple[str, int]:
    (size,) = struct.unpack_from("!H", data, offset)
    return data[offset + 2 : offset + 2 + size].decode("utf-8"), offset + 2 + size


class _Server(socketserver.ThreadingTCPServer):
    daemon_threads = True
    allow_reuse_address = False

    def __init__(self) -> None:
        super().__init__(("127.0.0.1", 0), _Session)
        # The sessions and their subscriptions change on the threads of their connections: one lock guards them all.
        self.routes = threading.Lock()
        self.sessions: set[_Session] = set()


class _Session(socketserver.StreamRequestHandler):
    server: _Server

    def setup(self) -> None:
        super().setup()
        self.subscriptions: dict[str, int] = {}
        self._send_lock = threading.Lock()
        self._packet_id = 0

    def send(self, packet_type: int, flags: int, body: bytes) -> None:
        with self._send_lock:
            self._write(packet_type, flags, body)

    def _write(self, packet_type: int, flags: int, body: bytes) -> None:
        self.wfile.write(bytes([packet_type << 4 | flags]) + _remaining_length(len(body)) + body)

    def deliver(self, topic: str, payload: bytes, qos: int) -> None:
        encoded = topic.encode("utf-8")
        body = struct.pack("!H", len(encoded)) + encoded
        try:
            # Publishers deliver on their own threads: the packet id and the write share the lock.
            with self._send_lock:
                if qos:
                    self._packet_id = self._packet_id % 0xFFFF + 1
                    body += struct.pack("!H", self._packet_id)
                self._write(_PUBLISH, qos << 1, body + payload)
        except OSError:
            pass  # the subscriber went away; the broker forgets it when its connection ends

    def _read_packet(self) -> tuple[int, int, bytes] | None:
        header = self.rfile.read(1)
        if not header:
            return None
        length, shift = 0, 0
        while True:
            byte = self.rfile.read(1)
            if not byte:
                return None
            length |= (byte[0] & 0x7F) << shift
            shift += 7
            if not byte[0] & 0x80:
                break
        body = self.rfile.read(length)
        return header[0] >> 4, header[0] & 0x0F, body

    def handle(self) -> None:
        with self.server.routes:
            self.server.sessions.add(self)
        try:
            while (packet := self._read_packet()) is not None:
                packet_type, flags, body = packet
                if packet_type == _CONNECT:
                    self.send(2, 0, b"\x00\x00")  # CONNACK: no session present, accepted
                elif packet_type == _PUBLISH:
                    self._publish(flags, body)
                elif packet_type == _SUBSCRIBE:
                    self._subscribe(body)
                elif packet_type == _UNSUBSCRIBE:
                    offset = 2
                    while offset < len(body):
                        topic_filter, offset = _string(body, offset)
                        with self.server.routes:
                            self.subscriptions.pop(topic_filter, None)
                    self.send(11, 0, body[:2])  # UNSUBACK
                elif packet_type == _PINGREQ:
                    self.send(13, 0, b"")  # PINGRESP
                elif packet_type == _DISCONNECT:
                    break
        except OSError:
            pass  # the client or the broker closed the connection
        finally:
            with self.server.routes:
                self.server.sessions.discard(self)

    def _publish(self, flags: int, body: bytes) -> None:
        qos = (flags >> 1) & 0x03
        topic, offset = _string(body, 0)
        if qos:
            packet_id, offset = body[offset : offset + 2], offset + 2
            self.send(_PUBACK, 0, packet_id)
        payload = body[offset:]
        with self.server.routes:
            targets = [
                (session, max(granted))
                for session in self.server.sessions
                if (granted := [q for f, q in session.subscriptions.items() if topic_matches(f, topic)])
            ]
        for session, granted_qos in targets:
            session.deliver(topic, payload, min(qos, granted_qos))

    def _subscribe(self, body: bytes) -> None:
        offset, granted = 2, bytearray()
        while offset < len(body):
            topic_filter, offset = _string(body, offset)
            qos = min(body[offset], 1)  # QoS 2 is granted as QoS 1
            offset += 1
            with self.server.routes:
                self.subscriptions[topic_filter] = qos
            granted.append(qos)
        self.send(9, 0, body[:2] + bytes(granted))  # SUBACK


class MqttSimulator:
    """An MQTT 3.1.1 broker on 127.0.0.1 and a free port, in memory, for the QAT procedures.

    It accepts every client without credentials, routes PUBLISH to the matching subscriptions (wildcards `+` and `#`)
    at QoS 0 or 1 and answers PINGREQ; it keeps no retained messages and no sessions. Point the station at the real
    broker of the test network on the bench::

        with MqttSimulator() as broker, MqttDevice("127.0.0.1", broker.port, "dut-1") as dut:
            dut.publish("devices/dut-1/telemetry", "12.01")
    """

    def __init__(self) -> None:
        self._server = _Server()
        self.port: int = self._server.server_address[1]
        self._thread = threading.Thread(target=self._server.serve_forever, args=(0.05,), name="mqtt-simulator")
        self._thread.daemon = True
        self._thread.start()

    def close(self) -> None:
        if not self._thread.is_alive():
            return
        self._server.shutdown()
        with self._server.routes:
            sessions = list(self._server.sessions)
        for session in sessions:
            try:
                session.connection.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
        self._server.server_close()
        self._thread.join(timeout=5)

    def __enter__(self) -> Self:
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        self.close()
