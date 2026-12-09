# Plan 3h research — QAT (Qualification / Acceptance Testing) for hardware & firmware

Date: 2026-12-08. Method: Maven Central `maven-metadata.xml` fetched live on 2026-12-08 (`https://repo1.maven.org/maven2/<group path>/<artifact>/maven-metadata.xml`), GitHub REST API (`https://api.github.com/repos/<owner>/<repo>`: license, `pushed_at`, stars), and artifact POMs. Anything not fetched this session is marked **NOT VERIFIED** (general knowledge only). Maven "last release date" = `<lastUpdated>` of the metadata file.

## 0. Summary / recommendation

* "QAT" in hardware/firmware is a *process* (qualification vs acceptance vs production test) rather than a library. There is **no Java "QAT framework"**; the relevant pieces are (a) device I/O libraries, (b) simulators, (c) a measurement-with-limits + test-record layer. The generator should provide (b)/(c) patterns on top of (a).
* Recommended scope for 3h (6 options, all CI-smokeable with **in-process or pure-Java simulators, no native/virtual-port dependency**):
  1. **Modbus TCP** – `com.ghgande:j2mod` 3.4.0 (Apache-2.0) with in-process slave. (alt: `com.digitalpetri.modbus:modbus-tcp` 2.2.0, EPL-2.0, brand-new 2.x line)
  2. **MQTT** – HiveMQ MQTT Client 1.4.2 (Apache-2.0) + embedded broker (HiveMQ CE embedded 2026.5, Apache-2.0) or Moquette 0.17 (Apache-2.0).
  3. **OPC UA** – Eclipse Milo 0.6.16 (EPL-2.0) client + in-process server.
  4. **SNMP** – SNMP4J 3.13.2 (Apache-2.0) agent/manager over loopback UDP (agent simulator = SNMP4J-Agent; not verified, see §3).
  5. **Serial** – jSerialComm 2.11.4 (LGPL-3.0 OR Apache-2.0 dual per POM) with a *pure-Java fake* `SerialTransport` in smoke tests (real port only when opted-in); ports via socat/com0com are optional, not default.
  6. **SCPI over TCP** – no library needed: generated raw-socket client (`Socket`, line-terminated) + in-process fake SCPI server; JVisa is not recommended.
  Plus always-on generated code: `Device` abstraction, `TestStation`, `Measurement` with limits, JSON test-record writer.
* Defer: CAN, BLE/USB (usb4java: last release 2018), Pi4J GPIO (real, but mock platform exists → possible "later"), CoAP (Californium 4.0 only milestones on Central), Renode/QEMU/OpenOCD/labgrid wrappers (external-process option; optional "later"), ATML/STDF.
* Non-Java tools (OpenHTF, pytest-embedded, TestStand, Keysight, LAVA, labgrid, Twister) are out of generated code; integrate only through processes/protocols (see §2).

## 1. What QAT means in practice (brief)

| Term | Meaning | Typical features |
|---|---|---|
| Qualification test (DVT/design qualification) | Proves a *design/product type* meets spec under all conditions (temperature, EMC, vibration, protocol conformance); done on few samples | Long, exhaustive, requirement-traceable, often in lab/chambers |
| Acceptance test (FAT/SAT/UAT) | Customer (or internal QA) accepts a delivered unit/lot against agreed criteria | Subset of qualification, documented sign-off, test record per serial number |
| Production / manufacturing test (ICT/EOL/functional) | Per-unit pass/fail on the line | Fast, automated "test station", fixtures, limits, serial-number traceability |
| Firmware acceptance / HIL | Firmware runs on real or emulated target, with stimuli/measurements via instruments or simulators | Device under test (DUT) + instruments + test sequence + limits |

Concepts that map to code: *test station* (DUT + instruments + sequence), *measurements with limits* (value, unit, low/high, marginal, pass/fail), *test record* (DUT id, station, operator, start/end, phases, measurements, outcome). OpenHTF models exactly this (phases, measurements with validators, output callbacks) — source: https://github.com/google/openhtf (Apache-2.0, last push 2026-12-02, 734★ per GitHub API) and its docs https://openhtf.com/. Definitions of FAT/SAT/qualification vs production test are general industry usage — **NOT VERIFIED** by a single authoritative source in this session (suggested: IEEE 829 / IEC 62443-4-1 / ISO 9001 terms; ISTQB "acceptance testing" glossary https://glossary.istqb.org/).

## 2. Tools landscape (non-Java and cross-language)

| Tool | Language / license | Java generator integration | Verdict |
|---|---|---|---|
| OpenHTF | Python, Apache-2.0 (https://github.com/google/openhtf, pushed 2026-12-02) | Only via process / output files (JSON record). Could *mimic its data model* in Java | Out of scope as dependency; **copy the concepts** (phase/measurement/limits/record) |
| pytest-embedded | Python (Espressif) (https://github.com/espressif/pytest-embedded, pushed 2026-12-04); license shown as NOASSERTION by GitHub API → **NOT VERIFIED** (believed MIT) | External process (JUnit XML output) | Out of scope |
| Robot Framework | Python, Apache-2.0 (https://github.com/robotframework/robotframework) | Java keywords via Remote library: `org.robotframework:jrobotremoteserver` 4.1.3 (Apache-2.0, https://github.com/robotframework/jrobotremoteserver, Central lastUpdated 2026-11-29) | Technically feasible but Robot is a non-Java runner; project decisions exclude. Defer |
| NI TestStand / LabVIEW | Proprietary, paid (https://www.ni.com/en/shop/electronic-test-instrumentation/application-software-for-electronic-test-and-measurement/what-is-teststand.html) | TestStand can call Java? **NOT VERIFIED**; integration via .NET/DLL/REST | Out of scope |
| Keysight PathWave (Test Automation, etc.) | Proprietary | **NOT VERIFIED** (instrument control via SCPI/VISA is the realistic bridge) | Out of scope; SCPI covers instruments |
| LAVA (Linaro) | Python, GPLv2+ (**NOT VERIFIED**), https://docs.lavasoftware.org/lava/ | REST/XML-RPC API from any language | Out of scope |
| labgrid | Python (https://github.com/labgrid-project/labgrid, pushed 2026-12-07); license NOASSERTION in API → **NOT VERIFIED** (believed LGPL-2.1) | Coordinator uses crossbar/WAMP + gRPC-like protocol; no Java client known — **NOT VERIFIED** | Out of scope |
| Zephyr Twister | Python in Zephyr (Apache-2.0, https://github.com/zephyrproject-rtos/zephyr) | CLI process only | Out of scope |
| Renode | C#/.NET emulator (https://github.com/renode/renode, pushed 2026-12-08); license NOASSERTION → **NOT VERIFIED** (believed MIT) | External process: telnet monitor port (`--port`), or `--robot-server-port` / Robot keyword libs (https://renode.readthedocs.io/en/latest/introduction/testing.html) | Feasible as "firmware emulator" external-process option; deferred (needs Renode install; no Maven artifact) |
| QEMU | C (https://github.com/qemu/qemu, pushed 2026-12-04); GPL-2.0 (**NOT VERIFIED** via API) | Process + QMP (JSON over TCP/unix socket) / serial `-serial tcp:` | Feasible; deferred |
| OpenOCD | C, GPL-2.0 (https://github.com/openocd-org/openocd) | Process + telnet (4444) / Tcl RPC (6666) | Deferred (needs hardware probe) |

Realistic for Java generator: protocol/library-level options (Modbus, MQTT, OPC UA, SNMP, serial, SCPI). External-process wrappers (QEMU/Renode/OpenOCD) = later, as a generic "ProcessDevice" pattern.

## 3. Java libraries (Maven Central verified 2026-12-08)

| Area | Artifact (coords) | Latest stable on Central | Last release (Central) | License | GitHub activity | Notes |
|---|---|---|---|---|---|---|
| Serial | `com.fazecast:jSerialComm` | **2.11.4** | 2025-11-04 | LGPL-3.0 **or** Apache-2.0 (dual per POM `<licenses>`) | https://github.com/Fazecast/jSerialComm, pushed 2025-11-07, 1526★ | Bundles native libs inside jar (JNI-less JNA-free, extracts at runtime). Most popular. |
| Serial | `com.neuronrobotics:nrjavaserial` | 5.2.1 | 2020-05-22 | Apache-2.0 per POM (GitHub API: NOASSERTION) | https://github.com/NeuronRobotics/nrjavaserial, pushed 2026-11-26 (repo active, releases stale on Central) | RXTX fork, JNI |
| Serial | `org.scream3r:jssc` | 2.8.0 | 2014 | — | dead | Not recommended (`io.github.java-native:jssc` is a fork — **NOT VERIFIED**) |
| Serial | PureJavaComm / jrxtx | `org.openmuc:jrxtx` 1.0.1 (2018) | — | — | stale | Skip |
| Modbus | `com.ghgande:j2mod` | **3.4.0** | 2026-09-06 | Apache-2.0 | https://github.com/steveohara/j2mod, pushed 2026-09-06, 337★ | Master + slave (TCP/UDP/serial). `ModbusTCPListener` + `ProcessImage` = in-process slave. API detail from memory — **NOT VERIFIED** |
| Modbus | `net.wimpi:jamod` | 1.2 | 2012 | — | dead | Skip |
| Modbus | `com.digitalpetri.modbus:modbus-tcp` (2.x, new) | **2.2.0** | 2026-11-07 | EPL-2.0 | https://github.com/digitalpetri/modbus, pushed 2026-12-08, 866★ | 2.x has client+server (`modbus-tcp`); POM targets Java 17. Old 1.2.2 (`modbus-master-tcp`/`modbus-slave-tcp`) last 2024-03. |
| Industrial | `org.apache.plc4x:plc4j-api` / `plc4j-driver-modbus` / `plc4j-driver-can` | 1.0.0 | 2026-09-07 | Apache-2.0 | https://github.com/apache/plc4x, pushed 2026-12-08, 1810★ | Unified API; CAN driver exists (`plc4j-driver-can`, uses socketcan/"CANopen"? — **NOT VERIFIED**); large dependency tree. Candidate "later". |
| IEC 60870 | `org.openmuc:j60870` | 1.8.0 | 2026-07-17 | GPL-3.0? **NOT VERIFIED** | — | Skip |
| MQTT | `com.hivemq:hivemq-mqtt-client` | **1.4.2** | 2026-11-03 | Apache-2.0 | https://github.com/hivemq/hivemq-mqtt-client, pushed 2026-12-03, 1134★ | MQTT 3.1.1 + 5, async/reactive |
| MQTT | `org.eclipse.paho:org.eclipse.paho.client.mqttv3` | 1.2.5 | 2020-07-14 | EPL-2.0/EDL-1.0 dual (**NOT VERIFIED**; API NOASSERTION) | https://github.com/eclipse-paho/paho.mqtt.java, pushed 2024-08-14, 2299★ | Central release stale (2020); mqttv5.client also only 1.2.5 |
| MQTT embedded broker | `com.hivemq:hivemq-community-edition-embedded` | 2026.5 | 2026-05-27 | Apache-2.0 (per POM) | https://github.com/hivemq/hivemq-community-edition, pushed 2026-12-08, 1219★ | In-process broker (Java 11+; exact min **NOT VERIFIED**); heavier (Netty, Guice) |
| MQTT embedded broker | `io.moquette:moquette-broker` | 0.17 | 2023-08-02 | Apache-2.0 | https://github.com/moquette-io/moquette, pushed 2026-12-08, 2462★ | Lightweight; Central release old but repo active |
| MQTT container | `org.testcontainers:hivemq` | 1.21.4 (Testcontainers 1.x line) | 2025-12-16 | MIT (Testcontainers) | — | Testcontainers core now 2.0.5 (2026-04-20); module naming for 2.x **NOT VERIFIED** → check before using; needs Docker |
| CoAP | `org.eclipse.californium:californium-core` | **3.14.0** (stable; 4.0.0-M6 is milestone) | 3.14.0 present; latest metadata 2025-08-19 | EPL-2.0/EDL-1.0 (**NOT VERIFIED**) | https://github.com/eclipse-californium/californium, pushed 2026-11-30, 780★ | Server+client in-process easy; defer |
| OPC UA | `org.eclipse.milo:sdk-client` / `sdk-server` | **0.6.16** | 2025-04-21 | EPL-2.0 | https://github.com/eclipse-milo/milo, pushed 2026-12-08, 1396★ | Client + in-process server (`OpcUaServer`). Repo is active but Central latest 0.6.16 (April 2025) — a 1.0 line may exist elsewhere: **NOT VERIFIED** |
| SNMP | `org.snmp4j:snmp4j` | **3.13.2** | 2026-11-02 | Apache-2.0 (per POM) | https://github.com/snmp4j/snmp4j (API lookup returned nothing — **NOT VERIFIED** activity) | Manager side. Agent simulator needs `org.snmp4j:snmp4j-agent` — **NOT VERIFIED** version |
| USB | `org.usb4java:usb4java` | 1.3.0 | 2018-10-21 | MIT | https://github.com/usb4java/usb4java, pushed 2025-05-09, 313★ | JNI libusb; stale → defer |
| GPIO | `com.pi4j:pi4j-core` + `pi4j-plugin-mock` | **4.0.2** | 2026-06-08 | Apache-2.0 | https://github.com/Pi4J/pi4j, pushed 2026-11-23, 375★ | Mock platform exists on Central (`pi4j-plugin-mock`) → smoke-testable. Java min version (4.x) **NOT VERIFIED** |
| BLE | `com.github.hypfvieh:dbus-java-core` | 5.2.2 | 2026-09-26 | MIT | https://github.com/hypfvieh/dbus-java | Linux BlueZ only; defer. No dominant Java BLE lib — **NOT VERIFIED** |
| CAN | no verified Java lib. SocketCAN via JNI libs / PLC4X CAN driver. Linux `vcan` + `can-utils` (https://github.com/linux-can/can-utils, active) are needed for CI | — | — | — | — | **NOT VERIFIED / weak** → defer |
| SCPI/VISA | JVisa (NI/Keysight native VISA bindings), `jVISA` etc. | not found on Central under searched names | — | — | GitHub search for "jvisa/scpi java" returned no usable results in this session (query error) | **NOT VERIFIED**. Recommend raw TCP SCPI (port 5025 convention; LXI standard https://www.lxistandard.org/) implemented in generated code |
| Units | `tech.units:indriya` | 2.2.4 | 2026-05-17 | BSD-3-Clause (**NOT VERIFIED**) | JSR-385 reference impl; `javax.measure:unit-api` 2.2 | Optional for typed measurements; generated code can just carry a `String unit` |
| Test record formats | ATML (IEEE 1671) / STDF | no Java libs found | — | — | **NOT VERIFIED** | Generate JSON (OpenHTF-like) + JUnit XML/Allure attachments instead |
| Robot remote | `org.robotframework:jrobotremoteserver` | 4.1.3 | 2026-11-29 | Apache-2.0 | active | See §2 |

### Testing without hardware (per library)
* **Serial**: virtual ports — Linux `socat -d -d pty,raw,echo=0 pty,raw,echo=0` (http://www.dest-unreach.org/socat/), Windows `com0com` (https://sourceforge.net/projects/com0com/; needs driver install/signing, admin — poorly suited to hosted runners). jSerialComm ports enumerate real devices only. Recommendation: smoke tests use an in-memory `FakeSerialTransport`; optional profile `-Pserial-loopback` with socat on ubuntu only. Feasibility on windows-latest: **NOT VERIFIED**; assume not.
* **Modbus/OPC UA/MQTT/SNMP/CoAP**: loopback TCP/UDP on ephemeral ports, in-process servers; works on all runners.
* **Pi4J**: mock plugin.
* **Containers** (Testcontainers): Linux runners only (Docker); windows/macos hosted runners lack Linux containers (general GitHub Actions knowledge, **NOT VERIFIED** this session).

## 4. Recommended minimal scope for plan 3h

New wizard step **"Hardware / QAT"** (visible only when user selects "Hardware/firmware" project kind or enables the step); multi-select options:

| # | Option id | Maven | License | Simulator used in smoke test | Native? |
|---|---|---|---|---|---|
| 1 | `modbus-j2mod` | `com.ghgande:j2mod:3.4.0` | Apache-2.0 | in-process j2mod slave on 127.0.0.1:0 | no |
| 2 | `mqtt-hivemq` | `com.hivemq:hivemq-mqtt-client:1.4.2` (+ test: `io.moquette:moquette-broker:0.17` or `hivemq-community-edition-embedded:2026.5`) | Apache-2.0 | embedded broker | no |
| 3 | `opcua-milo` | `org.eclipse.milo:sdk-client:0.6.16` (+ `sdk-server` test scope) | EPL-2.0 | in-process OPC UA server | no |
| 4 | `snmp-snmp4j` | `org.snmp4j:snmp4j:3.13.2` | Apache-2.0 | loopback UDP responder (agent lib version NOT VERIFIED) | no |
| 5 | `serial-jserialcomm` | `com.fazecast:jSerialComm:2.11.4` | LGPL-3.0 OR Apache-2.0 | `FakeSerialTransport` (default) / socat (opt-in) | bundled natives |
| 6 | `scpi-socket` | none (generated code) | — | in-process fake SCPI TCP server | no |
| opt | `pi4j-gpio` | `com.pi4j:pi4j-core:4.0.2` + `pi4j-plugin-mock` | Apache-2.0 | mock platform | no (mock) — stretch |

Always generated when step is on (core, no deps beyond JUnit/AssertJ/Jackson-from-catalog):
* `Device` interface (`connect()`, `close()`, `identify()`), `DeviceFixture` JUnit extension (lifecycle + simulator wiring), `TestStation` (DUT serial, station id, operator from env).
* `Measurement` / `Limits` (low, high, unit, `Outcome PASS/FAIL/MARGINAL`), AssertJ-style `assertMeasurement(name, value, limits)`; soft-collection so all measurements are recorded before failing.
* `TestRecord` writer → JSON (OpenHTF-like fields) per run under `target/qat-records/`, attached to Allure when Allure is selected.
* Config via `qat.properties` / env (host, port, simulator on/off) — default simulator on so CI smoke passes.

Defer: CAN, BLE, USB, CoAP (until Californium 4.0 final or choose 3.14.0), PLC4X unified API, ATML/STDF, JVisa/native VISA, Renode/QEMU/OpenOCD wrappers (generic `ProcessDevice` later), Robot remote, labgrid/LAVA gateways, Testcontainers mosquitto.

## 5. Risks

| Risk | Detail | Mitigation |
|---|---|---|
| Native/JNI libs | jSerialComm bundles & extracts natives at runtime (temp dir write); nrjavaserial/usb4java use JNI | Default to fake transport; only jSerialComm offered |
| Virtual ports | socat Linux-only; com0com Windows needs driver install | Not required for smoke; opt-in |
| Licenses | jSerialComm dual LGPL-3.0/Apache-2.0 (choose Apache); EPL-2.0 for Milo/digitalpetri (weak copyleft, fine as dependency); HiveMQ CE Apache-2.0; Paho/Californium EPL/EDL **NOT VERIFIED** | Catalog SPDX field: use `Apache-2.0` for jSerialComm w/ note |
| Java 17/21/25 | digitalpetri 2.x POM targets 17 (`maven.compiler.target=17`). Others' minimum Java **NOT VERIFIED** (Milo 0.6.x believed Java 8/11, Pi4J 4 believed 21 — verify by CI before shipping) | Add matrix compile test for 17/21/25 |
| Stale Central releases | Paho 1.2.5 (2020), Moquette 0.17 (2023), usb4java (2018), Milo 0.6.16 (2025-04) | Prefer HiveMQ client; mark "maintenance" in catalog |
| Heavy transitive deps | HiveMQ CE embedded (Netty/Guice), Milo (Netty/BouncyCastle) – dependency conflicts with Selenide/Playwright/Testcontainers Netty versions | Smoke-test combined generated projects; consider Moquette for lightweight |
| Docker availability | Testcontainers options need Docker (Linux runners) | Make containers optional |
| Version freshness | Metadata read 2026-12-08: digitalpetri 2.2.0 (2026-11-07), HiveMQ client 1.4.2 (2026-11-03), SNMP4J 3.13.2 (2026-11-02) are within ~1 month — prefer previous minor if policy "not last few days"? They are >30 days old, acceptable; PLC4X 1.0.0 is 3 months old | Re-verify before implementation |

## 6. Gaps
* Could not verify: JVisa/SCPI Java libs, SNMP4J-Agent coordinates, Java minimum versions per library, licenses for Paho/Californium/Renode/QEMU/labgrid/pytest-embedded (GitHub API returned NOASSERTION), CAN libraries, Testcontainers 2.x module names, GitHub Actions windows serial/virtual-port feasibility.
* Suggested follow-ups: fetch each POM `<maven.compiler.release>` / `Automatic-Module-Name` and run a throwaway Maven project compiling on JDK 17/21/25 with each option; check j2mod slave example (https://github.com/steveohara/j2mod README) and Milo server example (https://github.com/eclipse-milo/milo/tree/main/milo-examples).
