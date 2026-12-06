# Plan 3d2 - Utilities (spec step 14): Maven Central verification (2026-12-06)

Method (same as the 3c, 3c2 and 3d research docs):
- `maven-metadata.xml` per artifact (`https://repo1.maven.org/maven2/<group path>/<artifact>/maven-metadata.xml`) for the version list. `<latest>`/`<release>` are never taken blindly: MapStruct (`1.7.0.Beta2`), Angus Mail (`2.1.0-M1`), Jakarta Mail API (`2.2.0-M1`) and Azure Storage Blob (`12.38.0-beta.1`) list pre-releases there. "Latest stable" = highest version after dropping alpha/beta/RC/M/CR; for Guava only `-jre`.
- Artifact POMs for dependencies and licences (licence taken from the POM or its parent POM); the POM `Last-Modified` header as the "Central date" (upload date, not the project announcement).
- Bytecode major version of the released jar (class-file major minus 44, `META-INF/versions` counted separately) as the Java floor, measured from the artifact. Lombok keeps most of its code as `.SCL.lombok` resources, so its number covers only the `.class` files.
- Transitive trees resolved with Maven 3.9.11 (`mvn dependency:tree` on a scratch POM per library in a temp directory outside the repo, no catalog pins, all scopes shown, so runtime-scoped dependencies such as OkHttp 5's Kotlin stdlib and the AWS HTTP clients are included), convergence checked with `maven-enforcer-plugin` 3.6.1 `-Drules=dependencyConvergence` (default excluded scope: test). Three combined POMs (all non-cloud libraries; the cloud SDKs plus MinIO; MinIO plus Bouncy Castle) show cross-library conflicts. JDK used locally: Temurin 21.0.12 (no JDK 25 on this machine, none installed).
- Existing pins: every `managedOnly: true` entry in `catalog/java/options/**/*.yaml` (22 coordinates), compared programmatically with the tree of each library.
- Local runs on JDK 21: a Maven project with Lombok + lombok-mapstruct-binding + MapStruct + Manifold (compile and run), and a JUnit 6.1.3 project with Mockito, GreenMail, Awaitility, Hibernate Validator + Expressly (Surefire 3.6.1, with and without the Mockito `-javaagent`).
- GitHub API (`/repos/<r>` and `/repos/<r>/commits?per_page=1`, unauthenticated) for archive state and last commit; Bitbucket API for Nimbus; READMEs, changelogs, release notes and docs from the official repositories and sites (links in each section).
- Anything not confirmed is marked **NOT VERIFIED**.

Baseline compared: `docs/decisions.md` ("### Крок 14 - Утиліти" and "Результати G9 -> Крок 13-14"), `docs/verification/part-4-steps-13-14.md` (2026-12-03) and `docs/research/2026-12-05-plan-3d-versions.md` (JUnit Pioneer / retries already covered there). Today is 2026-12-06; "1 day old" below means uploaded on 2026-12-05.

## 1. Version table (stable = no alpha/beta/RC/M/CR)

| Library | Coordinates | Latest stable (Central date) | Previous line (latest) | Newer / pre-release | Java floor (jar bytecode) | Licence (source) |
|---|---|---|---|---|---|---|
| Lombok | org.projectlombok:lombok | 1.18.48 (2026-09-01) | 1.18.46 (2026-04-21) | 1.18.49 is only a changelog heading on `master`, not on Central | 6 (182 classes, 1 at 9; logic in `.SCL.lombok` files); JDK 21: 1.18.30+, JDK 25: 1.18.40+ | MIT (POM) |
| Lombok MapStruct binding | org.projectlombok:lombok-mapstruct-binding | 0.2.0 (2020-12-04) | 0.1.0 (2020-02-27) | none | 8 (2 classes, 1 at 9) | MIT (POM) |
| Commons Lang3 | org.apache.commons:commons-lang3 | 3.22.0 (2026-11-08) | 3.21.0 (2026-09-25) | none | 8 (444 classes; MR 9: 1) | Apache-2.0 (parent `org.apache:apache`) |
| Commons IO | commons-io:commons-io | 2.22.0 (2026-04-19) | 2.21.0 (2025-11-04) | none | 8 (428; MR 9: 1) | Apache-2.0 (parent) |
| Commons Text | org.apache.commons:commons-text | 1.15.0 (2025-12-04) | 1.14.0 (2025-07-20) | none | 8 (168; MR 9: 1) | Apache-2.0 (parent) |
| Awaitility | org.awaitility:awaitility | 4.4.0 (2026-11-27) | 4.3.0 (2025-02-21) | none | 8 (82) | Apache-2.0 (POM "Apache 2.0", parent) |
| AspectJ weaver (re-check) | org.aspectj:aspectjweaver | 1.9.27 (2026-11-04; unchanged, catalog value) | 1.9.26 (2026-10-21) | none | 8 (943 classes at 8, 68 at 5) | EPL-2.0 (POM) |
| Manifold ext | systems.manifold:manifold-ext (processor) + manifold-ext-rt (runtime) | 2026.1.16 (2026-10-22) | 2026.1.15 (2026-09-17) | none (only 0.x alphas, old) | 8 (manifold-ext 26, -rt 67; manifold-util has 1 class at 17) | Apache-2.0 (parent POM) |
| MapStruct | org.mapstruct:mapstruct + mapstruct-processor | **1.6.3** (2024-11-09) | 1.6.2 (2024-09-16); 1.5.5.Final (2023-04-23, previous minor) | 1.7.0.Beta1 (2026-02-01), 1.7.0.Beta2 (2026-06-27) - `<latest>`/`<release>` | 8 (mapstruct 51 classes; processor 991 at 7, 617 at 8) | Apache-2.0 (POM) |
| Guava | com.google.guava:guava (`-jre`) | 33.8.0-jre (2026-11-02) | 33.7.2-jre (2026-09-29); 32.1.3-jre (2023-10-10) | none | 8 (1972; 1 at 9) | Apache-2.0 (parent) |
| Reflections | org.reflections:reflections | 0.10.2 (**2021-10-25**) | 0.10.1 (2021-10-07) | none | 8 (74) | WTFPL **and** Apache-2.0 (POM lists both) |
| ClassGraph 6 | io.github.classgraph:classgraph | 6.0.3 (**2026-12-04**) | 6.0.2 (2026-11-05) | none | **25** (102 classes) | MIT (parent POM) |
| ClassGraph 5 | io.github.classgraph:classgraph | 5.0.3 (**2026-12-04**) | 5.0.2 (2026-11-05) | - | **17** (105 classes) | MIT |
| ClassGraph 4 (EOL) | io.github.classgraph:classgraph | 4.8.201 (2026-12-04, backport) | - | - | 8 to 16 per README (jar not measured) | MIT |
| Apache PDFBox | org.apache.pdfbox:pdfbox | 3.0.8 (2026-07-08) | 3.0.7 (2026-03-06); 2.x line 2.0.37 (2026-07-12) | none | 8 (766) | Apache-2.0 (parent) |
| jsoup | org.jsoup:jsoup | 1.24.1 (2026-11-03) | 1.23.2 (2026-08-26) | none | 8 (339; MR 11: 5) | MIT (POM) |
| Apache POI (re-check) | org.apache.poi:poi-ooxml | 6.0.0 (2026-10-19; catalog default, unchanged) | 5.5.1 (2025-11-26; catalog second variant) | none | 17 (poi-ooxml 879, poi 1682) | Apache-2.0 (POM) |
| AWS SDK for Java v2 BOM | software.amazon.awssdk:bom | **2.60.0 (2026-12-04)** | 2.59.16 (2026-12-02) | none | 8 (s3: 2423 classes) | Apache-2.0 (parent POM) |
| AWS S3 module | software.amazon.awssdk:s3 | 2.60.0 (2026-12-04) | 2.59.16 | none | 8 | Apache-2.0 |
| Azure SDK BOM | com.azure:azure-sdk-bom | 1.3.10 (2026-11-12) | 1.3.9 (2026-10-12) | none | - | MIT (POM) |
| Azure Storage Blob | com.azure:azure-storage-blob | 12.37.2 (2026-11-04; resolved by the BOM) | 12.37.1 (2026-11-02) | 12.38.0-beta.1 (`<latest>`) | 8 (399; 1 at 11) | MIT (parent POM) |
| Google Cloud libraries-bom | com.google.cloud:libraries-bom | **26.95.0 (2026-12-05, 1 day old)** | 26.94.0 (2026-11-17) | none | - | Apache-2.0 (POM) |
| Google Cloud Storage | com.google.cloud:google-cloud-storage | **2.80.0 (2026-12-05, 1 day old)** | 2.79.0 (2026-11-17) | none | 8 (882) | Apache-2.0 (POM) |
| MinIO Java | io.minio:minio | 9.0.4 (2026-10-30) | 9.0.3 (2026-06-12); 8.x line 8.6.0 (2025-09-26) | none | 8 (446; 8.6.0: 382) | Apache-2.0 (POM) |
| Bouncy Castle provider | org.bouncycastle:bcprov-jdk18on | 1.87 (2026-11-11) | 1.86 (2026-09-11) | none | 8 (5764 classes; MR 9/11/15/17/23/25) | "Bouncy Castle Licence" (POM; MIT-style) |
| Bouncy Castle PKIX | org.bouncycastle:bcpkix-jdk18on | 1.87 (2026-11-11) | 1.86 (2026-09-11) | none | 8 (1072; MR 9: 1) | Bouncy Castle Licence (POM) |
| Nimbus JOSE + JWT | com.nimbusds:nimbus-jose-jwt | 10.11 (2026-11-27) | 10.10 (2026-09-17); 9.x line 9.48 (2024-12-20) | none | **8** (354 classes at 7, 221 at 8, 4 at 5, 1 at 9; MR 9: 1) | Apache-2.0 (POM) |
| Angus Mail | org.eclipse.angus:angus-mail | 2.0.5 (2025-09-23) | 2.0.4 (2025-07-29) | 2.1.0-M1 (`<latest>`/`<release>`) | 8 (205; 2 at 9) | EPL-2.0, GPL2 w/ CPE, EDL-1.0 (parent POM) |
| Jakarta Mail API | jakarta.mail:jakarta.mail-api | 2.1.5 (2025-09-19) | 2.1.4 (2025-08-26) | 2.2.0-M1 (`<latest>`) | 8 (149; 1 at 9) | EPL-2.0, GPL2 w/ CPE, EDL-1.0 (POM) |
| GreenMail | com.icegreen:greenmail, greenmail-junit5 | 2.1.16 (2026-12-01) | 2.1.15 (2026-10-25); 1.6.15 (2023-12-03, Jakarta EE 8 line) | none (no `greenmail-junit6`: 404) | 8 (229 / 2) | Apache-2.0 (parent POM) |
| Hibernate Validator | org.hibernate.validator:hibernate-validator | 9.2.0.Final (2026-11-20) | 9.1.6.Final (2026-11-01); 8.0.6.Final (2026-10-13, Java 11 line) | 9.2.0.Beta1/CR1/CR2 (superseded) | **17** (1214; 8.0.3: 11) | Apache-2.0 (POM) |
| Expressly (EL impl) | org.glassfish.expressly:expressly | 6.0.0 (2025-05-20) | 5.0.0 (2022-08-08) | 6.0.0-M1 | 17 (111) | EPL-2.0 / GPL-2.0 w/ Classpath Exception (parent POM) |
| Mockito core | org.mockito:mockito-core | 5.25.0 (2026-11-26) | 5.24.0 (2026-09-23); 4.11.0 (2022-12-28, Java 8 line) | none | **11** (590) | MIT (POM) |
| Mockito JUnit Jupiter | org.mockito:mockito-junit-jupiter | 5.25.0 (2026-11-26) | 5.24.0 | none | 11 (6) | MIT (POM) |
| JSch fork (mwiede) | com.github.mwiede:jsch | 2.28.9 (2026-12-02) | 2.28.8 (2026-10-10) | none | 8 (329; multi-release 9..24) | Revised BSD, ISC (POM) |

Sources (all under https://repo1.maven.org/maven2/): `org/projectlombok/{lombok,lombok-mapstruct-binding}`, `org/apache/commons/{commons-lang3,commons-text}`, `commons-io/commons-io`, `org/awaitility/awaitility`, `org/aspectj/aspectjweaver`, `systems/manifold/{manifold-ext,manifold-ext-rt,manifold-rt,manifold-util,manifold-all}`, `org/mapstruct/{mapstruct,mapstruct-processor}`, `com/google/guava/guava`, `org/reflections/reflections`, `io/github/classgraph/classgraph`, `org/apache/pdfbox/pdfbox`, `org/jsoup/jsoup`, `org/apache/poi/poi-ooxml`, `software/amazon/awssdk/{bom,s3}`, `com/azure/{azure-sdk-bom,azure-storage-blob}`, `com/google/cloud/{libraries-bom,google-cloud-storage}`, `io/minio/minio`, `org/bouncycastle/{bcprov-jdk18on,bcpkix-jdk18on}`, `com/nimbusds/nimbus-jose-jwt`, `org/eclipse/angus/angus-mail`, `jakarta/mail/jakarta.mail-api`, `com/icegreen/{greenmail,greenmail-junit5}`, `org/hibernate/validator/hibernate-validator`, `org/glassfish/expressly/expressly`, `org/mockito/{mockito-core,mockito-junit-jupiter}`, `com/github/mwiede/jsch`, each `/maven-metadata.xml`; POMs and jars at `<artifact>/<version>/<artifact>-<version>.pom|jar`.

Repository state (GitHub API, 2026-12-06; `archived` = false unless noted):

| Repository | Last commit | Note |
|---|---|---|
| projectlombok/lombok | 2026-10-22 | active |
| awaitility/awaitility | 2026-11-27 | active |
| manifold-systems/manifold | 2026-12-01 | active |
| mapstruct/mapstruct | 2026-07-25 | active; 1.7.0 still in beta |
| ronmamo/reflections | **2023-06-15** | not archived; README: "NOT under active development or maintenance" |
| classgraph/classgraph | 2026-12-04 | active |
| minio/minio-java | 2026-10-30 | active |
| greenmail-mail-test/greenmail | 2026-12-06 | active |
| mwiede/jsch | 2026-12-03 | active |
| jhy/jsoup | 2026-11-04 | active |
| hibernate/hibernate-validator | 2026-12-03 | active |
| google/guava | 2026-12-04 | active |
| aws/aws-sdk-java-v2 | 2026-12-05 | active |
| Azure/azure-sdk-for-java | 2026-12-05 | active |
| googleapis/java-storage | 2026-09-25 | **archived**; README: "ALL OF ITS CONTENT AND HISTORY HAS BEEN MOVED TO GOOGLE-CLOUD-JAVA" (`googleapis/google-cloud-java`, not archived, last push 2026-12-06) |
| bcgit/bc-java | 2026-12-04 | active |
| eclipse-ee4j/angus-mail | 2026-12-05 | active (last release 2025-09-23) |
| mockito/mockito | 2026-11-25 | active |
| apache/commons-text | 2026-11-30 | active (last release 2025-12-04) |
| apache/pdfbox | 2026-12-06 | active |
| Nimbus JOSE + JWT (Bitbucket `connect2id/nimbus-jose-jwt`) | 2026-12-02 | active |

Apache Commons Lang3/IO and POI repositories were not queried (GitHub API limit of 60 calls per hour reached); their Central release dates above are the activity evidence.

Notes to the table:
1. **1-day and 2-day-old releases** (precedent R-P1 in the 3d plan: Allure 3.2.0, one day old, was not taken): AWS SDK BOM 2.60.0 (2026-12-04; the AWS SDK ships almost daily, the tree is identical to 2.59.16), `libraries-bom` 26.95.0 and `google-cloud-storage` 2.80.0 (both 2026-12-05; resolved key versions identical to 26.94.0), ClassGraph 6.0.3 / 5.0.3 / 4.8.201 (2026-12-04). The baseline (2026-12-03) therefore had 2.59.16, 26.94.0 and 6.0.2/5.0.2. What the ClassGraph releases changed was not checked: **NOT VERIFIED**.
2. Java floors measured by bytecode: Lombok 6, everything else 8 except ClassGraph 6 (25), ClassGraph 5 (17), POI 6 (17), Hibernate Validator 9 (17), Expressly 6 (17), Mockito 5 (11). Part 4 lists AWS, Azure and Google Cloud as "not verified"; they are 8 for the representative module (AWS s3 2423 classes, Azure Storage Blob 399 classes plus 1 at 11, Google Cloud Storage 882 classes).
3. Nimbus 10.11 is **Java 8**, not 7 (baseline said "Java 7, bytecode 51"): 221 of its classes are class-file 52.

## 2. Findings per library

### 2.1 Lombok 1.18.48 (spec A, default on)
1. Java support from the official changelog (https://github.com/projectlombok/lombok/blob/master/doc/changelog.markdown): "Initial JDK21 support added" in **v1.18.30 (2023-09-20)**; "JDK22" 1.18.32; "JDK23" 1.18.36; "JDK24" 1.18.38; "**JDK25 support added**" in **v1.18.40 (2025-09-04)**; v1.18.42 (2025-09-18) fixes Javadoc parsing on JDK 25 for NetBeans and ErrorProne; v1.18.44 fixes `val`/`@ExtensionMethod` errors on JDK 25 (javac); "JDK26 support added" v1.18.46; "JDK27 support added" v1.18.48 (2026-09-01). Minimum: 1.18.30 for Java 21, 1.18.40 for Java 25 (1.18.42+ advisable); 1.18.48 satisfies both.
2. **Annotation processing on JDK 23+ is off by default.** Oracle JDK 23 release notes (JDK-8321314, https://www.oracle.com/java/technologies/javase/23-relnote-issues.html): "As of JDK 23, annotation processing is only run with some explicit configuration of annotation processing or with an explicit request to run annotation processing on the javac command line... To preserve the old behavior, `-proc:full` can be passed to javac". So on Java 25 a `provided` Lombok dependency alone does not run; the generated `maven-compiler-plugin` must list Lombok in `annotationProcessorPaths` (or pass `-proc:full`). On Java 21 classpath discovery still works (javac only prints a note). This resolves NOT VERIFIED item 6 of the 3d doc partly: on 25 the Lombok 1.18.26 that ExtentReports puts on the classpath is not run by javac unless the build configures processors.
3. Local run (JDK 21, compiler plugin 3.16.0): `@Data @Builder` classes compile with Lombok 1.18.48 in `annotationProcessorPaths`; works together with MapStruct (2.3).
4. Licence MIT (POM). No dependencies (tree: 1 artifact). Pin `org.projectlombok:lombok 1.18.48` already exists (ExtentReports, managedOnly).

### 2.2 Apache Commons Lang3 3.22.0, Commons IO 2.22.0, Commons Text 1.15.0
1. Lang3 and IO jars are multi-release (`Multi-Release: true`; only a `module-info` at 9 under `META-INF/versions`); main classes 8. Build JDK in the manifests: 27 / 21 / 25. No runtime dependencies for Lang3 and IO.
2. Commons Text 1.15.0 depends on **commons-lang3 3.20.0**, below the default 3.22.0 (see section 4).
3. Commons Text last release 2025-12-04, repo active (last commit 2026-11-30).
4. Existing pins already carry these exact versions (lang3 3.22.0, io 2.22.0, text 1.15.0).

### 2.3 Awaitility 4.4.0
1. Java 8 bytecode. Runtime dependency **hamcrest 2.1** (only one; tree = 2 artifacts). Not runner-bound.
2. Ran under JUnit 6.1.3 on JDK 21 (2.8).
3. Awaitility's README does not state a Java version: Java 21/25 support is not documented (only the bytecode floor and the local run).

### 2.4 AspectJ weaver 1.9.27 (re-check of `catalog/java/options/reports/aspectj.yaml`)
1. Confirmed unchanged: 1.9.27 (2026-11-04) is the latest, no pre-release. Official table (https://github.com/eclipse-aspectj/aspectj/blob/master/docs/release/JavaVersionCompatibility.adoc): 1.9.25 = Java 25, 1.9.26 = Java 26, 1.9.27 = Java 27; "During runtime, AspectJ still only requires Java 8+". Jar: 943 classes at 8, 68 at 5.
2. The catalog text ("Java 25 requires 1.9.25 or newer; the weaver itself only needs Java 8") is correct. Licence EPL-2.0 (POM).

### 2.5 Manifold (spec A)
1. Official docs: the main README says "Works with JDK LTS releases 8 - 25 + latest" and "Platforms: Java SE (8 - 27)"; the `manifold-ext` README says "It also works with Java versions 8 - 27". **Java 21 and 25 are documented as supported** (https://github.com/manifold-systems/manifold ; `manifold-deps-parent/manifold-ext/README.md`).
2. Minimal "manifold-ext" setup (from the module README, "Using this project" and "Maven"): compile dependency `systems.manifold:manifold-ext-rt` (pulls `manifold-rt` -> `manifold-util`); `maven-compiler-plugin` with `<fork>true</fork>`, `<compilerArgs><arg>-Xplugin:Manifold</arg></compilerArgs>` and `annotationProcessorPaths` containing `systems.manifold:manifold-ext` (pulls `systems.manifold:manifold`). The README's sample uses `maven.compiler.source/target` 25 and compiler plugin 3.16.0 (the generator's value). The two `-J--add-exports`/`--add-opens` arguments in the README are marked "ONLY for Java 26+", so they are not needed on 21/25. `manifold-all` is the umbrella artifact (not needed for the minimal setup). Optional: `Contains-Sources` manifest entry only if extensions are published in a jar.
3. Local run on JDK 21 with the exact setup above plus Lombok and MapStruct in the same `annotationProcessorPaths` (order: lombok, lombok-mapstruct-binding, mapstruct-processor, manifold-ext): an `@Extension` class adding `String.shout()` compiled and ran (`PersonDto(name=ann, age=3) ANN!`). Java 25 run: **NOT VERIFIED** (no JDK 25 here).
4. Dependencies: only Manifold's own five artifacts, no third-party ones. Apache-2.0. Repo active (last commit 2026-12-01). The README names no paid components ("Open source Manifold is free and licensed under the Apache 2.0 license").

### 2.6 MapStruct 1.6.3 and Lombok interplay
1. `<latest>`/`<release>` = 1.7.0.Beta2: the generator must take 1.6.3 (last stable, 2024-11-09, 2 years old; repo active, last commit 2026-07-25). Previous: 1.6.2, 1.5.5.Final.
2. Java: README "MapStruct requires Java 1.8 or later" (and "including support for Java 16+" records). Release notes: Java 21 added to the CI matrix in 1.6.0.Beta2/Beta1; "Test on JDK 25 and 26" appears **only in 1.7.0.Beta2** (pre-release); 1.7.0.Beta1 adds Java 21 Sequenced Collections support. Official statement that stable 1.6.3 supports Java 25: **NOT VERIFIED** (not documented); local compile+run on JDK 21 succeeded.
3. Lombok: reference guide section "14.2 Lombok" (https://mapstruct.org/documentation/stable/reference/html/): since Lombok 1.18.16 the extra annotation processor `org.projectlombok:lombok-mapstruct-binding` (0.2.0) is required, listed in `annotationProcessorPaths` together with `lombok` and `mapstruct-processor`. Verified locally in order lombok, lombok-mapstruct-binding, mapstruct-processor. `lombok-mapstruct-binding` 0.2.0 dates from 2020-12-04 (stable, no newer version).
4. Because of the JDK 23+ default (2.1 item 2) the processors must be in `annotationProcessorPaths` anyway. Tree: `mapstruct` has no dependencies; `mapstruct-processor` is declared separately (annotation processor path, not a compile dependency, to keep it off the runtime classpath).

### 2.7 Guava 33.8.0-jre
Latest `-jre` 33.8.0 (2026-11-02), `-android` flavour exists in parallel (33.8.0-android; do not use). Tree: failureaccess 1.0.3, listenablefuture 9999.0, jspecify 1.0.1, error_prone_annotations **2.52.0**, j2objc-annotations 3.1; **no** checker-qual in this version. The existing pin (`guava 33.8.0-jre`, Truth/Guice/WebDriverManager) equals it; the `error_prone_annotations` pin 2.53.0 is above the tree's 2.52.0 (raises, harmless). Repo active (last commit 2026-12-04).

### 2.8 Reflections 0.10.2 (D, flagged)
1. Release 2021-10-25 (5 years 1 month before today); last commit 2023-06-15; repository not archived; README first line: "Reflections library is currently NOT under active development or maintenance". Dual licence WTFPL and Apache-2.0 (POM).
2. Tree: javassist 3.28.0-GA, jsr305 3.0.2, slf4j-api **1.7.32**. Java 8 bytecode. Behaviour on Java 21/25: **NOT VERIFIED** (not run; javassist 3.28.0-GA is the version Reflections brings and nothing documents its class-file limit).
3. The step 14 line in `decisions.md` still says "останній реліз 0.10.2, >4 роки"; the G9 section says "понад 5 років тому" (see section 5).

### 2.9 ClassGraph (D)
1. Official README (https://github.com/classgraph/classgraph, JDK table): "ClassGraph 6 is the new mainline release, for JDK 25 and newer"; "ClassGraph 5 (`v5` branch) | 17 to 24 | A stop-gap for environments that cannot yet run JDK 25. It has the same API and behavior as ClassGraph 6"; "ClassGraph 4 | 8 to 16 | End of life. 4.8.199 is the last 4.x release, other than releases that backport fixes for serious bugs" (Central has 4.8.201). "ClassGraph 6 requires JDK 25 or newer." The 6.x API is new relative to 4.x; 5 and 6 share one API, so the generated code is the same for both.
2. Jars: 6.0.3 = 102 classes all at **Java 25** (Build-Jdk-Spec 25); 5.0.3 and 5.0.2 = 105 classes at **Java 17**. The decisions.md claim (6.x only JDK 25; Java 17/21 use 5.x) is **confirmed**; for Java 25 use 6.x (the README lists 5 for "17 to 24", so a 5.x run on 25 is undocumented).
3. Tree (any version): `classgraph` -> `classgraph-classpath` -> `classgraph-vfs` -> `classgraph-base` (4 artifacts, all same version, no third-party). `classgraph-bom` exists from 6.0.1 on (only needed with several ClassGraph artifacts). Optional Narcissus (`--enable-native-access` hint in the README) is not a dependency.
4. 5.0.3/6.0.3/4.8.201 are 2 days old (note 1 in section 1).

### 2.10 Apache PDFBox 3.0.8, jsoup 1.24.1, Apache POI (E)
1. PDFBox 3.0.8 (2026-07-08): tree pdfbox-io 3.0.8, fontbox 3.0.8, **commons-logging 1.4.0** (see section 4); Java 8; 2.x line 2.0.37 (2026-07-12) is still released (different API). Repo active.
2. jsoup 1.24.1: no dependencies; Java 8 (MR 11 for 5 classes). MIT.
3. POI re-check against `catalog/java/options/data/data-excel.yaml`: **no change**: 6.0.0 (2026-10-19, Java 17) default, 5.5.1 (2025-11-26) second variant, same pins (commons-io 2.22.0, commons-codec 1.23.0). The tree of 6.0.0 has 13 artifacts (poi, poi-ooxml-lite, xmlbeans 5.4.1, commons-compress 1.28.0, commons-io 2.22.0, commons-codec 1.23.0, commons-math3, SparseBitSet, curvesapi, **log4j-api 2.26.1**, commons-collections4 4.6.0). On its own, POI fails convergence (commons-io 2.22.0 vs 2.20.0 and commons-codec through commons-compress); the catalog pins fix exactly these two.

### 2.11 Cloud SDKs (F)
1. **AWS SDK v1 end of support**: the repository README (https://github.com/aws/aws-sdk-java) states "The AWS SDK for Java 1.x reached end-of-support on December 31, 2025. The SDK no longer receives updates or releases" (announcement: https://aws.amazon.com/blogs/developer/announcing-end-of-support-for-aws-sdk-for-java-v1-x-on-december-31-2025). **Confirmed** (31.12.2025, as in decisions.md). v1 "supports Java versions from 8 to 17".
2. **AWS SDK v2**: README "To run the SDK you will need Java 1.8+"; "We maintain full support on LTS releases: Java 8, Java 11, Java 17, and Java 21" (Java 25 is not named: **NOT VERIFIED** officially). s3 jar bytecode 8. Import `software.amazon.awssdk:bom` and add `s3` without version. Tree of `s3` (46 artifacts): `apache5-client` and `netty-nio-client` as **runtime** dependencies, netty **4.1.138.Final** (10 modules), httpclient5 5.6.4, httpcore5 5.4.3, slf4j-api **1.7.36**, all SDK modules at the BOM version.
3. **Azure SDK**: README "All libraries baseline on Java 8, with testing and forward support up until the latest Java long-term support release" (does not name Java 25 explicitly; bytecode 8, Build-Jdk-Spec 25). `azure-sdk-bom` 1.3.10 resolves `azure-storage-blob` 12.37.2, azure-core 1.61.0, azure-core-http-netty 1.17.0, azure-storage-common 12.36.2 (51 artifacts): jackson **2.18.11**, **netty 4.2.19.Final** (27 modules incl. native epoll/kqueue/QUIC/tcnative for all OS, tcnative 2.0.84), reactor-core 3.8.7, reactor-netty 1.3.7, slf4j-api 1.7.36, jspecify 1.0.0. On its own the Azure tree **fails convergence** (netty 4.2.19 vs 4.2.17 from reactor-netty on 8 modules; jspecify 1.0.0 vs 1.0.1).
4. **Google Cloud**: `libraries-bom` 26.95.0 and `google-cloud-storage` 2.80.0; README "Java 8 or above is required for using this client" (the README also says the repository `googleapis/java-storage` is deprecated and moved into `googleapis/google-cloud-java`; the README text still lists Java 11 and 17 as the best choices). Tree of `google-cloud-storage` (90 artifacts, the heaviest): guava **33.7.2-jre**, jackson-databind/-core/-datatype/-dataformat **2.22.4**, jackson-annotations **2.22**, protobuf-java 4.33.6, gRPC 1.85.1 (incl. `grpc-netty-shaded`, so no separate netty), gax 2.92.0, google-auth 1.59.0, opentelemetry 1.67.0, opencensus 0.31.1, gson 2.14.0, commons-codec 1.18.0, slf4j-api **2.0.16**, error_prone_annotations 2.50.0, checker-qual 3.49.0, httpclient 4.5.14 (Apache HttpClient 4), conscrypt. Converges on its own.
5. **MinIO 9.0.4** (Java 8; repo active): tree (22 artifacts): okhttp **5.5.1** (kotlin-stdlib 2.1.21 and okio 3.18.1 at runtime scope), jackson **2.21.x**, **bcprov-jdk18on 1.86**, guava 33.7.2-jre, commons-compress 1.28.0 (-> commons-io 2.20.0, commons-lang3 3.18.0), commons-codec 1.23.0, snappy-java, simple-xml-safe. On its own it **fails convergence** on commons-codec (1.19.0 via commons-compress vs 1.23.0). 9.0.x vs 8.6.0 API differences remain **NOT VERIFIED** (release notes only say "Refactor entire code for v9.0.0").
6. Heavy footprints: AWS 46, Azure 51, Google Cloud 90 artifacts for one storage module; all three together with MinIO are 181 artifacts (netty 4.1.138 from AWS and 4.2.19/4.2.17 from Azure side by side, jackson 2.18.11 vs 2.22.x). With `netty-nio-client` excluded from the AWS `s3` dependency the cross-AWS/Azure netty 4.1/4.2 conflict disappears (convergence errors 21 -> 15; the remaining 15 are Azure-internal netty/jspecify, jackson 2.18 vs 2.22, slf4j and commons-codec); whether the S3 sync client works without the Netty async client was not run: **NOT VERIFIED**.

### 2.12 Security libraries (G)
1. Bouncy Castle 1.87 (bcprov + bcpkix; bcpkix pulls **bcutil-jdk18on 1.87**): no other dependencies; Java 8 baseline with multi-release classes for 9/11/15/17/23/25; repo active (last commit 2026-12-04); licence text is the "Bouncy Castle Licence" (POM; MIT-style, see https://www.bouncycastle.org/licence.html). MinIO 9.0.4 depends on bcprov **1.86** (compile scope): with BC 1.87 declared the enforcer fails on bcprov 1.86 vs 1.87 (confirmed, combined POM) - needs a pin.
2. Nimbus JOSE + JWT 10.11: no dependencies (tree: 1 artifact), Java 8 effective floor (note 3), multi-release 9; Bitbucket repo active (last commit 2026-12-02). Optional Bouncy Castle is not a hard dependency.
3. JSch fork 2.28.9 (H): no dependencies; Java 8 baseline, multi-release jar. The fork README: "Java 8", ssh-ed25519/ssh-ed448 need Java 15 or Bouncy Castle (`bcprov-jdk18on`) on the classpath, curve25519-sha256/curve448-sha512 need Java 11 or Bouncy Castle, chacha20-poly1305 needs Bouncy Castle; `ssh-rsa` (SHA-1) keys are disabled by default. Active (last commit 2026-12-03).

### 2.13 Mail, validation, mocks (H)
1. **Angus Mail 2.0.5** (2.1.0-M1 is the metadata `<release>`): `angus-mail` -> `jakarta.activation-api` 2.1.4 (+ `angus-activation` 2.0.3 at runtime). `angus-mail` does **not** bring `jakarta.mail-api`: the API artifact `jakarta.mail:jakarta.mail-api` 2.1.5 must be declared too (compile). Release stream is slow (last release 2025-09-23) but the repository is active.
2. **GreenMail 2.1.16** (repo's roadmap: "Baseline: Jakarta EE 10, JakartaMail 2.1 / Angus Mail, Java 11"; README table "2.1.x = JakartaMail 2.1.x, Jakarta EE 10"): `greenmail` brings `jakarta.mail-api` 2.1.5, **`org.eclipse.angus:jakarta.mail` 2.0.5**, jakarta.activation-api 2.1.4, **slf4j-api 1.7.36** and **junit:junit 4.13.2 (compile)**; `greenmail-junit5` brings `junit-jupiter-api` **5.13.4** (compile; the parent POM property `junit5.version` = 5.13.4). `org.eclipse.angus:jakarta.mail` contains all 206 classes of `angus-mail` plus the API classes (355 total, 206 overlap): **when GreenMail is selected, declaring `angus-mail` too duplicates classes** (same version, harmless but redundant).
3. **GreenMail and JUnit 6**: no `greenmail-junit6` module (404), the README does not mention JUnit 6; GitHub issue #934 "Add support for junit 6" is **open** (created 2025-12-03) and a dependabot PR bumping `junit5.version` to 6.1.3 (#1050) is open. Not officially supported. Local run: `GreenMailExtension` (SMTP) passed on JUnit 6.1.3 / JDK 21 with `junit:junit` 4.13.2 on the test classpath (2.8). So the ⚠ in decisions.md is accurate for "not documented"; the extension works in practice in this one test.
4. **Hibernate Validator 9.2.0.Final**: docs (https://docs.jboss.org/hibernate/validator/9.2/reference/en-US/html_single/): "Hibernate Validator 9.2.0.Final and Jakarta Validation 3.1.1 require Java 17 or later"; "requires an implementation of Jakarta Expression Language for evaluating dynamic expressions in constraint violation messages... In a Java SE environment... you have to add an implementation", example `org.glassfish.expressly:expressly:6.0.0`; alternative `ParameterMessageInterpolator` (not spec-compliant). Tree: jakarta.validation-api 3.1.1, jboss-logging 3.6.3.Final, classmate 1.8.0, **hibernate-accessor 0.1.0** (new in 9.2), expressly 6.0.0 -> jakarta.el-api 6.0.1. Jar built with JDK 25 (Build-Jdk-Spec 25), bytecode 17. 8.0.6.Final is the Java 11 line (Jakarta Validation 3.0).
5. **Mockito 5.25.0**: README "Mockito 5 switches the default mockmaker to mockito-inline, and now requires Java 11"; Javadoc section 0.3 ("Explicitly setting up instrumentation for inline mocking (Java 21+)", https://raw.githubusercontent.com/mockito/mockito/main/mockito-core/src/main/java/org/mockito/Mockito.java): "Starting from Java 21, the JDK restricts the ability of libraries to attach a Java agent to their own JVM. As a result, the inline-mock-maker might not be able to function without an explicit setup to enable instrumentation, and the JVM will always display a warning"; Maven recipe: `maven-dependency-plugin` goal `properties` + Surefire `<argLine>@{argLine} -javaagent:${org.mockito:mockito-core:jar}</argLine>` (an empty `argLine` property must exist or the VM crashes). Tree: byte-buddy and byte-buddy-agent **1.18.17** (2026-11-01; `ClassFileVersion` constants up to JAVA_V28 checked with `javap`). `mockito-junit-jupiter` is built on `junit-jupiter-api` 5.13.4 (runtime scope).
6. **Mockito and JUnit 6**: no explicit statement in the README or Javadoc; the 5.25.0 release notes list "Allow mockito-junit-jupiter to resolve with JUnit 6 in OSGi (#3867)" (raises the OSGi import ceilings to 7 because "JUnit 6 renumbered Jupiter to 6.x and the Platform from 1.x to 6.x"). Local run: `MockitoExtension` with `@Mock`, `when/verify` and a final-class mock passed on **JUnit 6.1.3** (junit-bom 6.1.3) / JDK 21 / Surefire 3.6.1, with `-javaagent` and without it; without it Mockito printed "Mockito is currently self-attaching to enable the inline-mock-maker..." and the JVM printed "A Java agent has been loaded dynamically" warnings (test still passed). Java 25 runs: **NOT VERIFIED**; Mockito 5.22.0 release notes mention a JDK 25 fix ("Static mocking of UUID.class corrupted under JDK 25").

### 2.14 Exercised together (JDK 21, JUnit 6.1.3)
`mockito-core` 5.25.0 + `mockito-junit-jupiter` 5.25.0 + `greenmail-junit5` 2.1.16 + `awaitility` 4.4.0 + `hibernate-validator` 9.2.0.Final + `expressly` 6.0.0 under `junit-bom` 6.1.3 (the catalog's JUnit 6) and Surefire 3.6.1: 5 tests, 0 failures (Mockito stubbing/verification, final-class mock, GreenMail SMTP receive, a `@NotNull` violation with message interpolation through Expressly, an Awaitility poll).

## 3. Resolved dependency trees (versions of the requested libraries)

Scratch POMs with one library (or one BOM + module) each, no pins. "x N" = N modules at that version. Footprints: number of artifacts in `dependency:tree` (all scopes).

| Tree | Artifacts | guava | commons-lang3 | commons-io | commons-codec | slf4j-api | jackson | bouncycastle | netty | error_prone_annotations | checker-qual |
|---|---|---|---|---|---|---|---|---|---|---|---|
| lombok, aspectjweaver, jsoup, jsch, nimbus, mapstruct, manifold-* | 1-5 | - | - | - | - | - | - | - | - | - | - |
| commons-lang3 / commons-io / commons-text | 1 / 1 / 2 | - | 3.22.0 / - / **3.20.0** | - / 2.22.0 / - | - | - | - | - | - | - | - |
| awaitility | 2 | - | - | - | - | - | - | - | - | - | - |
| guava 33.8.0-jre | 6 | 33.8.0-jre | - | - | - | - | - | - | - | 2.52.0 | - |
| reflections | 4 | - | - | - | - | **1.7.32** | - | - | - | - | - |
| classgraph 5.0.3 / 6.0.3 | 4 | - | - | - | - | - | - | - | - | - | - |
| pdfbox | 4 | - | - | - | - | - | - | - | - | - | - |
| poi-ooxml 6.0.0 | 13 | - | 3.18.0 | 2.22.0 | 1.23.0 | - | - | - | - | - | - |
| aws bom 2.60.0 + s3 | 46 | - | - | - | - | **1.7.36** | - | - | 4.1.138.Final x10 | - | - |
| azure bom 1.3.10 + storage-blob | 51 | - | - | - | - | **1.7.36** | 2.18.11 x4 | - | 4.2.19.Final x27; tcnative 2.0.84 x7 | - | - |
| gcp libraries-bom 26.95.0 + storage | 90 | **33.7.2-jre** | - | - | 1.18.0 | 2.0.16 | 2.22.4 x4; annotations 2.22 | - | (grpc-netty-shaded, shaded) | 2.50.0 | 3.49.0 |
| minio 9.0.4 | 22 | 33.7.2-jre | 3.18.0 | 2.20.0 | 1.23.0 | - | 2.21.8 x2; annotations 2.21 | **1.86** | - | 2.50.0 | - |
| bcprov + bcpkix 1.87 | 3 | - | - | - | - | - | - | 1.87 x3 | - | - | - |
| angus-mail + jakarta.mail-api | 3 | - | - | - | - | - | - | - | - | - | - |
| greenmail + greenmail-junit5 | 12 | - | - | - | - | **1.7.36** | - | - | - | - | - |
| hibernate-validator + expressly | 7 | - | - | - | - | - | - | - | - | - | - |
| mockito-core + mockito-junit-jupiter | 4 | - | - | - | - | - | - | - | - | - | - |

Other transitive artifacts worth knowing: AWS `httpclient5` 5.6.4 / `httpcore5` 5.4.3 (runtime); Azure `reactor-core` 3.8.7, `jspecify` 1.0.0; GCP `gson` 2.14.0, `protobuf-java` 4.33.6, `jsr305` 3.0.2, `httpclient` 4.5.14, `jspecify` 1.0.1; MinIO `okhttp` 5.5.1 with `kotlin-stdlib` 2.1.21 and `org.jetbrains:annotations` 13.0 (runtime), `commons-compress` 1.28.0; PDFBox `commons-logging` 1.4.0; POI `log4j-api` 2.26.1, `commons-collections4` 4.6.0, `xmlbeans` 5.4.1; Reflections `javassist` 3.28.0-GA, `jsr305` 3.0.2; GreenMail `junit:junit` 4.13.2, `jakarta.activation-api` 2.1.4; Awaitility `hamcrest` 2.1; Mockito `byte-buddy(-agent)` 1.18.17.

Convergence (enforcer 3.6.1, compile/runtime scopes, no pins):

| Tree | Result |
|---|---|
| every single-library tree except the three below | 0 errors |
| poi-ooxml 6.0.0 | 2 errors: commons-io 2.22.0 vs 2.20.0; commons-codec 1.23.0 (existing pins fix both) |
| minio 9.0.4 | 1 error: commons-codec 1.19.0 (commons-compress) vs 1.23.0 |
| azure bom + storage-blob | 9 errors: netty 4.2.19.Final vs 4.2.17.Final on 8 modules; jspecify 1.0.0 vs 1.0.1 |
| minio + bcprov/bcpkix 1.87 | 2 errors: commons-codec; bcprov 1.86 vs 1.87 |
| all 25 non-cloud libraries together (ClassGraph 5.0.3) | 4 errors: slf4j-api 1.7.32 vs 1.7.36; commons-codec; commons-io; commons-lang3 (3.22.0 direct vs 3.18.0/3.20.0 transitive) |
| aws + azure + gcp + minio | 21 errors (netty 4.1.138 vs 4.2.19 vs 4.2.17, jackson 2.18.11 vs 2.22.x, jspecify, slf4j, commons-codec) |
| same without AWS `netty-nio-client` | 15 errors |

(The `libraries-bom` 26.94.0 run first failed with a local `.lastUpdated` file-access error on Windows, then passed on retry with identical results to 26.95.0.)

## 4. Conflicts with existing pins (`managedOnly` in `catalog/java/options`)

Existing pins (version, options that declare it): guava 33.8.0-jre (truth, guice, webdrivermanager); error_prone_annotations 2.53.0 (gson, playwright, selenide, truth, webdrivermanager); commons-lang3 3.22.0 (liquibase, selenide, webdrivermanager); commons-io 2.22.0 and commons-codec 1.23.0 (data-csv, data-excel, webdrivermanager); commons-text 1.15.0 and commons-collections4 4.6.0 (liquibase); commons-logging 1.3.5 (spring-di, spring-jdbc); slf4j-api 2.0.20 (easy-random, instancio, jedis, testcontainers); jackson-annotations 2.21 and httpclient5 5.6.5 (webdrivermanager); jakarta.activation-api 2.1.1 and jakarta.xml.bind-api 4.0.5 (hibernate); gson 2.15.0 (extentreports/gson option); kotlin-stdlib(-jdk8) 2.3.21 and `org.jetbrains:annotations` 26.1.0 (okhttp, retrofit); lombok 1.18.48 (extentreports); snakeyaml 2.7; datafaker 2.7.0; jboss-logging 3.6.3.Final; typesafe config 1.4.10. Other version management in the catalog: `jackson-bom` 2.21.9 (cucumber, serenity), `junit-bom` (runner options).

Pins are per option, so a pin applies only when its option is selected. Comparison with the utilities' trees:

**Downgrades (pin below what the library brings) - need a decision:**
1. **Google Cloud Storage + WebDriverManager:** the `jackson-annotations` pin 2.21 (webdrivermanager) would downgrade the 2.22 that `jackson-databind` 2.22.4 from `libraries-bom` uses. Whether databind 2.22 runs on annotations 2.21 is **NOT VERIFIED**; safer: raise the pin to the highest requested (2.22), or add a jackson BOM.
2. **Angus Mail / GreenMail + Hibernate (ORM):** the `jakarta.activation-api` pin 2.1.1 (hibernate) is below the 2.1.4 that Angus Mail 2.0.5 and GreenMail bring. Impact **NOT VERIFIED**; the pin should become 2.1.4 (the highest requested) if both can be selected.
3. **PDFBox + Spring (spring-di / spring-jdbc):** the `commons-logging` pin 1.3.5 is below the 1.4.0 PDFBox 3.0.8 brings. Impact **NOT VERIFIED**; the pin should become 1.4.0 (or be dropped if Spring accepts it).

**Pins that raise a lower transitive (fine, no action):** slf4j-api 2.0.20 over 1.7.32/1.7.36 (Reflections, AWS, Azure, GreenMail) and 2.0.16 (GCP) - runs with SLF4J 1.7-style callers only through the API, which was **not run** with these libraries; guava 33.8.0-jre over 33.7.2 (GCP, MinIO); error_prone_annotations 2.53.0 over 2.50.0/2.52.0; commons-lang3 3.22.0 over 3.18.0/3.20.0 (POI, MinIO, Commons Text); commons-io 2.22.0 over 2.20.0 (MinIO); commons-codec 1.23.0 over 1.18.0 (GCP) and 1.19.0 (MinIO via commons-compress); gson 2.15.0 over 2.14.0 (GCP); httpclient5 5.6.5 over 5.6.4 (AWS); kotlin-stdlib 2.3.21 and annotations 26.1.0 over MinIO's 2.1.21 and 13.0 (okhttp/retrofit pins).

**Missing pins (a utility option that fails convergence alone or in a likely combination; there is no pin today):**
1. Commons Lang3 (default on, 3.22.0 direct) with Commons Text, POI or MinIO: commons-lang3 pin (existing value 3.22.0) must be declared by these options, not only by liquibase/selenide/webdrivermanager.
2. MinIO: commons-codec 1.23.0 (existing value) alone; commons-io 2.22.0/commons-lang3 3.22.0 as above; with Bouncy Castle: **bcprov-jdk18on and bcpkix 1.87** pin (and `bcutil-jdk18on`).
3. Azure: netty (use `netty-bom` 4.2.19.Final or pin the 8 modules) and `jspecify` 1.0.1; with Google Cloud: jackson (2.18.11 vs 2.22.4) and jspecify; with AWS: netty 4.1 vs 4.2 (exclude `netty-nio-client` from AWS or pick one cloud).
4. Reflections/AWS/Azure/GreenMail bring slf4j-api 1.7.x, GCP 2.0.16; an slf4j-api pin (2.0.20 value) is needed whenever two of them (or a Log4j 2 slf4j2 bridge) are present.
5. Awaitility brings `hamcrest` 2.1; there is no Hamcrest option in the catalog today; if a Hamcrest option appears (3d doc lists 3.0), pin it.
6. GreenMail brings `junit:junit` 4.13.2 and (greenmail-junit5) `junit-jupiter-api` 5.13.4 at **compile** scope; the runner's `junit-bom` manages the Jupiter API version (5.14.5 or 6.1.3), so the JUnit 6 run in 2.14 was against a managed 6.1.3 API; the scope should be `test`, as the catalog does for test libraries.

**Scope notes for the catalog:** Lombok, MapStruct processor, Manifold-ext, `lombok-mapstruct-binding` belong in `annotationProcessorPaths` (not on the runtime classpath); Lombok and `mapstruct` as `provided`/`compile`; Mockito, GreenMail, Awaitility, Hibernate Validator + Expressly (when only used in tests) as `test`; AspectJ weaver as the Surefire `-javaagent` only (existing behaviour); Mockito needs a second `-javaagent` in the same `argLine`.

## 5. Differences from decisions.md / part-4

1. **ClassGraph:** decisions.md and part-4 say 6.0.2 and 5.0.2 and "4.8.200 EOL"; Central now has **6.0.3, 5.0.3 and 4.8.201 (all 2026-12-04)**. The rule "6.x is JDK 25 only; 5.x for Java 17/21" is **confirmed** by jar bytecode and the README (README range for 5 is "17 to 24"; README says 4.8.199 is the last 4.x apart from backports). 
2. **AWS SDK v2 BOM** moved from 2.59.16 to 2.60.0 (2026-12-04); **Google Cloud** from 26.94.0 to 26.95.0 / storage 2.80.0 (2026-12-05).
3. **Reflections tooltip:** step 14 text in decisions.md ("останній реліз 0.10.2, >4 роки") contradicts G9 ("понад 5 років тому") and the fact (2021-10-25, 5 years 1 month); the G9 wording is right. Also: the repository is not archived but unmaintained (last commit 2023-06-15).
4. **Previous releases:** Commons Lang3 previous is 3.21.0 (part-4: 3.20.0); Guava previous 33.7.2-jre (part-4: 33.5.0-jre); PDFBox 2.x line 2.0.37 (part-4: 2.0.35); Hibernate Validator 8.x line is 8.0.6.Final (part-4: 8.0.3.Final); jsoup previous 1.23.2.
5. **Nimbus** Java floor is 8, not 7 (221 classes at class-file 52).
6. **Java floors** now measured for AWS s3 (8), Azure Storage Blob (8, one class at 11), Google Cloud Storage (8), which part-4 left as NOT VERIFIED.
7. **Manifold:** part-4 "Java SE (8-27)" confirmed; additionally the minimal setup, the "Java 26+ only" extra flags and local proof on JDK 21 are new.
8. **MapStruct:** part-4 asked for official Java 21/25 support: stable 1.6.3 states only "Java 1.8 or later"; Java 21 CI since 1.6.0 betas; JDK 25/26 CI only in 1.7.0.Beta2. Official Java 25 statement for 1.6.3 is **absent**.
9. **GreenMail:** part-4 "no JUnit 6 module, not verified": open upstream issue #934 and dependabot PR #1050; works with JUnit 6.1.3 in a local test.
10. **Mockito:** part-4's `-javaagent` requirement confirmed from the Javadoc section 0.3; JUnit 6: no official statement, OSGi ceilings raised in 5.25.0, local run on 6.1.3 passed. decisions.md marks no ⚠ for Mockito with JUnit 6, which matches the evidence only as "works in practice, not documented".
11. **Lombok on Java 25:** new: JDK 23+ javac does not run classpath annotation processors without explicit configuration (JDK-8321314); part-4 already said the processor must be set explicitly in `maven-compiler-plugin`, now backed by Oracle's release note.
12. **AWS v1 EOS 31.12.2025** (decisions.md) confirmed from the SDK README.
13. **Google Cloud:** the representative repo `googleapis/java-storage` is archived (moved to `googleapis/google-cloud-java`); Maven artifacts unchanged.
14. **AspectJ, POI, Lombok, Commons IO/Text/Lang3, Guava, Awaitility, jsoup, PDFBox, MinIO, BC, Angus Mail, Hibernate Validator, Mockito, JSch:** versions in decisions.md/part-4 are unchanged and still the latest stable.

## 6. Recommendations for the catalog

Default version per G11 (most used today; previous line where still widely used; newer where it exists). Items 1-day-old are held back per the R-P1 precedent; the final call is the user's.

| Library | Default | Previous line (offer?) | Newer | Java floor / constraints | Licence / pricing flags |
|---|---|---|---|---|---|
| Lombok | 1.18.48 | none needed (1.18.46 optional) | - | needs >= 1.18.40 for Java 25, >= 1.18.30 for 21; configure via `annotationProcessorPaths` (JDK 23+) | MIT, free |
| Commons Lang3 / IO / Text | 3.22.0 / 2.22.0 / 1.15.0 | none | - | Java 8; Text brings lang3 3.20.0 -> pin lang3 | Apache-2.0 |
| Awaitility | 4.4.0 | 4.3.0 | - | Java 8; hamcrest 2.1 transitive | Apache-2.0 |
| AspectJ weaver | 1.9.27 (unchanged) | 1.9.26 not needed | - | Java 8 runtime; 25 needs >= 1.9.25 | EPL-2.0 |
| Manifold | 2026.1.16 (`manifold-ext-rt` + processor `manifold-ext`) | none | - | Java 21 and 25 documented (8-27); fork + `-Xplugin:Manifold`; Java 26+ needs extra flags | Apache-2.0, free |
| MapStruct | **1.6.3**, never `<release>` (1.7.0.Beta2) | 1.5.5.Final optional | 1.7.0 betas not offered | Java 8; Java 25 not officially stated (⚠ wording "not documented"); with Lombok add `lombok-mapstruct-binding` 0.2.0, order lombok, binding, processor | Apache-2.0 |
| Guava | 33.8.0-jre (existing pin) | 33.7.2-jre optional | - | Java 8; use `-jre` | Apache-2.0 |
| Reflections | 0.10.2 ⚠ | - | - | Java 8; unmaintained, last commit 2023-06-15; tooltip: "last release 0.10.2, October 2021 (over 5 years ago)" | WTFPL / Apache-2.0 |
| ClassGraph | Java 25: 6.x; Java 17/21: 5.x (`requiresJava`-style split, 4.x not offered); version 6.0.2/5.0.2 if 2-day-old releases are held back (6.0.3/5.0.3 otherwise) | 5.x for <= 24 | - | 6.x JDK 25+ only (bytecode 25), 5.x JDK 17+; README says 5 is for 17-24 | MIT |
| PDFBox | 3.0.8 | 2.0.37 (2.x API; optional) | - | Java 8 | Apache-2.0 |
| jsoup | 1.24.1 | 1.23.2 optional | - | Java 8 | MIT |
| POI | 6.0.0 (unchanged) | 5.5.1 (unchanged) | - | 6.x Java 17+ | Apache-2.0 |
| AWS SDK v2 | BOM 2.59.16 (2.60.0 is 2 days old; AWS ships daily) + `s3` | - | - | Java 8; v1 not offered (EOS 31.12.2025, confirmed); heavy (46 artifacts, netty 4.1); Java 25 not stated by AWS | Apache-2.0; service usage is paid by AWS |
| Azure SDK | `azure-sdk-bom` 1.3.10 + `azure-storage-blob` | 1.3.9 not needed | blob 12.38.0-beta.1 not offered | Java 8; heavy (51 artifacts, netty 4.2.19); pins for netty/jspecify | MIT; service usage paid by Azure |
| Google Cloud | `libraries-bom` 26.94.0 + `google-cloud-storage` (managed by the BOM) (26.95.0 / 2.80.0 are 1 day old) | - | - | Java 8; heaviest (90 artifacts, gRPC, protobuf, jackson 2.22); `java-storage` repo archived (monorepo `google-cloud-java`) | Apache-2.0; service usage paid by Google |
| MinIO | 9.0.4 | 8.6.0 (8.x API; offer only if 9.x API changes are a blocker) | - | Java 8; okhttp 5, bcprov 1.86, jackson 2.21 | Apache-2.0 |
| Bouncy Castle | bcprov + bcpkix 1.87 (+ bcutil) | 1.86 | - | Java 8, multi-release | Bouncy Castle Licence (MIT-style) |
| Nimbus JOSE + JWT | 10.11 | 9.48 (9.x) optional | - | Java 8 (not 7) | Apache-2.0 |
| Angus Mail | 2.0.5 + `jakarta.mail-api` 2.1.5 | 2.0.4 | 2.1.0-M1 not offered | Java 8; GreenMail already brings `org.eclipse.angus:jakarta.mail` (do not add both) | EPL-2.0 / GPL2 w/ CPE / EDL-1.0 (use as EPL-2.0 or EDL; note classpath exception) |
| GreenMail | 2.1.16 (`greenmail`; `greenmail-junit5` only for JUnit 5) | 1.6.15 (Jakarta EE 8, optional) | - | Java 8 bytecode (builds on 11+); JUnit 6: ⚠ undocumented (issue #934 open) but passed locally; brings junit 4 + slf4j 1.7.36 | Apache-2.0 |
| Hibernate Validator | 9.2.0.Final + `expressly` 6.0.0 (required in Java SE) | 8.0.6.Final (Java 11, Jakarta Validation 3.0; EL `expressly` 5.0.0) | - | Java 17+ for 9.x; EL implementation mandatory | Apache-2.0 (Expressly EPL-2.0 / GPLv2+CPE) |
| Mockito | 5.25.0 (`mockito-core`, `mockito-junit-jupiter`) | 5.24.0 not needed; 4.11.0 (Java 8) not offered | - | Java 11+; Java 21+ add `-javaagent` via Surefire `argLine` (maven-dependency-plugin `properties`); JUnit 6: undocumented but passed on 6.1.3 | MIT |
| JSch (mwiede) | 2.28.9 | 2.28.8 not needed | - | Java 8; ed25519/curve25519/chacha20 need Java 11/15 or Bouncy Castle | Revised BSD / ISC |

Conflicts with existing pins and required catalog changes (section 4): declare the commons-lang3/io/codec pins in the options that bring lower versions (Commons Text, POI, MinIO); add a Bouncy Castle pin with MinIO; add netty/jspecify pins for Azure and decide AWS + Azure + Google Cloud combinations (recommend mutual `disabled` or an explicit warning, they add 181 artifacts and 3 netty/jackson lines); resolve the three downgrades (jackson-annotations 2.21 vs Google Cloud 2.22, jakarta.activation-api 2.1.1 vs 2.1.4, commons-logging 1.3.5 vs PDFBox 1.4.0); drop `angus-mail` when GreenMail is selected; scope GreenMail test-only; keep `argLine` handling for Mockito and AspectJ side by side.

## 7. NOT VERIFIED

1. Every Java 25 run (no JDK 25 locally): Lombok, MapStruct, Manifold, Mockito, Hibernate Validator, GreenMail, Awaitility, ClassGraph 6, PDFBox, POI, cloud SDKs, Reflections.
2. An official statement that MapStruct 1.6.3 supports Java 25 (only the 1.7.0.Beta2 release notes mention JDK 25/26 testing); AWS SDK v2 official Java 25 support (README lists LTS up to 21); Azure SDK README does not name Java 25; Awaitility has no Java statement.
3. Official JUnit 6 support for GreenMail and Mockito (only local runs on JUnit 6.1.3 / JDK 21 and indirect evidence).
4. What ClassGraph 6.0.3 / 5.0.3 / 4.8.201 changed; behaviour of ClassGraph 5.x on JDK 25.
5. Reflections 0.10.2 (with javassist 3.28.0-GA) on Java 21/25.
6. MinIO 9.0.x vs 8.6.0 API differences; S3 sync client without `netty-nio-client`; AWS and Azure side by side at runtime (netty 4.1 vs 4.2); Azure SDK on jackson 2.22 / Google Cloud on jackson 2.18 / jackson-annotations 2.21 under databind 2.22.
7. Impact of the three pin downgrades (jakarta.activation-api 2.1.4 -> 2.1.1, commons-logging 1.4.0 -> 1.3.5, jackson-annotations 2.22 -> 2.21) and of slf4j-api 2.0.20 over the 1.7.x API callers in AWS/Azure/GreenMail/Reflections at runtime.
8. Repository state of Commons Lang3, Commons IO and Apache POI (GitHub rate limit; Central dates used instead).
9. Bytecode floor of ClassGraph 4.8.201 and of `azure-sdk-bom`/`libraries-bom`/`awssdk bom` (POM-only artifacts); the `.SCL.lombok` content of the Lombok jar.
10. Spec of the Bouncy Castle Licence text beyond the POM name (not read in full).
