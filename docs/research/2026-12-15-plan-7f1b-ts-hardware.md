# Research for plan 7f1b: the Hardware / QAT step for TypeScript

Probe run on 2026-12-15 (Windows 11, Node.js 24 and 22 through fnm; npm 11, pnpm and Yarn through Corepack; Microsoft
Edge as the browser). A prototype project (every device client with its simulator and one procedure each) ran 12 tests;
then three generated projects (npm single with every option and Pino; pnpm `multi` with every option and the web and
API examples; Yarn single on Node.js 22 with Modbus, SNMP, SCPI and serial ports) ran `typecheck`, `lint`,
`format:check`, `test` and `test:smoke`: 16 / 20 / 14 tests (smoke 11 / 13 / 9). The hardware specs of the npm
project also ran 30 times each with parallel workers (360 passed).

## modbus-serial and port 0

`ServerTCP` of modbus-serial 8.0.25 takes `options.port || 502`, so port 0 (any free port) is read as "not set" and
the server listens on 502. The first prototype passed with one worker; with parallel workers a quarter of the Modbus
tests hung, because every server after the first got `EADDRINUSE`, which modbus-serial emits as `serverError`, and
never `initialized`. On Linux port 502 needs root, so every run would hang. The simulator now takes a free port first
(`freePort()` of the QAT core, as the OPC UA and SNMP simulators do), waits for `initialized` or `serverError`, and
tries another port on `EADDRINUSE`; it no longer reads the private `_server` to learn its port.

## The Java step and its TypeScript analogs

| Java (`hardware`) | TypeScript | Why |
|---|---|---|
| `modbus-j2mod` (Modbus TCP) | `modbus-serial` 8.0.25 | The most used Modbus client of npm, TCP and RTU; it also has `ServerTCP`, so the simulator needs no second package |
| `mqtt-hivemq` (MQTT) | `mqtt` 5.17.0 (MQTT.js) with `aedes` 2.1.0 as the broker of the simulator | MQTT.js is the reference client of Node.js (MQTT 3.1.1 and 5); Aedes is an in-process broker, so the example needs no Mosquitto container |
| `opcua-milo` (OPC UA) | `node-opcua` 2.193.0 | The only maintained OPC UA stack of Node.js; client and server in one package |
| `snmp-snmp4j` (SNMP) | `net-snmp` 3.29.3 (+ `@types/net-snmp` 3.23.0) | Client and agent (SNMPv1, v2c, v3) in pure JavaScript; the types are on DefinitelyTyped |
| `scpi-socket` (generated, raw TCP) | `scpi-socket` (generated, `node:net`) | Same as Java: SCPI over port 5025 is line-based text, so a socket is enough and no package is added |
| `serial-jserialcomm` (serial ports) | `serialport` 13.0.0 | The serial library of Node.js; `SerialPortMock` (from `@serialport/binding-mock`, a dependency) gives the simulator an in-memory port |

The QAT core of Java (limits with a marginal band, a test record that collects every measurement, JSON evidence, the
station and operator) is ported as `src/hardware/qat/`; the record is attached to the Playwright report with
`test.info().attach`.

## Install scripts and Node.js versions

- Only `@serialport/bindings-cpp` (a dependency of `serialport` and of `modbus-serial`) has an install script
  (`node-gyp-build`). It ships prebuilt binaries for Windows (x64, ia32, arm64), macOS (x64 and arm64), Linux (x64, arm, arm64) and Android, so the script is not
  needed: npm gets `allowScripts: { "@serialport/bindings-cpp": false }` and pnpm `allowBuilds` (pnpm 12 stops the
  install with `ERR_PNPM_IGNORED_BUILDS` for a package it is not told about); Yarn 4.19 disables build scripts of
  dependencies without a setting in `.yarnrc.yml` (`YN0004`). In all three probes the native binding loaded from the prebuilds (the test that
  lists the serial ports of the machine passed). No other option runs a script.
- `aedes` 2.x and `mqtt-packet` need Node.js 22.19 or later; `node-opcua` needs 22.13 or later. Both options warn when
  `node-22` is chosen (the project's `engines` floor stays the one of the build option); Node.js 24 has no warning.
- `node-opcua` publishes almost daily (2.193.0 … 2.196.0 between 2026-12-11 and 2026-12-14); the catalog keeps the
  verified version and the freshness bot proposes the next one.
- `node-opcua` creates a self-signed application certificate (a PKI folder in the user's profile) on its first run,
  which takes a few seconds; the example allows two minutes for its test.

## Layout

`src/hardware/**` goes to the `framework-hardware` module and `tests/hardware/**` to `hardware-tests` (the engine has
both modules since the Java step). The device clients and simulators are written even without the examples, so a team
starts from a working client; the specs come only with `includeExamples`. Devices do not log: the record is the
evidence, and a procedure logs with the project's logger if it wants to.

## Alternatives not chosen

| Option | Why not |
|---|---|
| `jsmodbus` 5 | Client and server too, but fewer downloads than modbus-serial (about 39 000 against 50 000 a week) and a stream-based API; either would do |
| `async-mqtt` | A promise wrapper of MQTT.js, last published 2022; MQTT.js 5 has promise methods itself |
| A Mosquitto container for MQTT | Needs Docker; Aedes runs in the test process on any machine |
| `snmp-native` | Last published 2022, about 4 000 downloads a week against 112 000 of net-snmp, and no agent for the simulator |
| A Modbus or OPC UA container as the simulator | Needs Docker and is slower; both packages include a server |
