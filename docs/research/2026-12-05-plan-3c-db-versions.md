# Plan 3c - Database step: Maven Central verification (2026-12-05)

Method: `maven-metadata.xml` per artifact (https://repo1.maven.org/maven2/<group path>/<artifact>/maven-metadata.xml), artifact POMs, POM `Last-Modified` header as "release date" (Central upload date, not the project's announcement date), and the **bytecode major version of the released jar** (class-file major minus 44, excluding META-INF/versions) as the Java baseline. Jar bytecode is a floor measured from the artifact itself, not a vendor support statement. Where a vendor statement was not found: UNVERIFIED.

Sources (all official): repo1.maven.org POMs/jars/metadata; github.com/testcontainers/testcontainers-java (docs, releases API); github.com/hibernate/hibernate-orm (7.4 branch: H2Dialect.java, libs.versions.toml, README); github.com/flyway/flyway (LICENSE.txt, README); github.com/liquibase/liquibase (README); https://www.red-gate.com/products/flyway/editions/ ; github.com/mybatis/mybatis-3.

## 1. Version table (stable = no RC/M/beta/preview)

| Library | groupId:artifactId | Current stable | Central date | Previous line (latest) | Java baseline (jar bytecode) | License (SPDX) | Cost |
|---|---|---|---|---|---|---|---|
| JDBC (JDK) | - | - | - | - | JDK | - | free |
| Spring JDBC | org.springframework:spring-jdbc | 7.1.0 | 2026-11-19 | 6.2.19 (2026-06-08) | 7.x: Java 17; 6.2: Java 17 | Apache-2.0 | free |
| Jdbi 3 | org.jdbi:jdbi3-core | 3.55.0 | 2026-09-27 | none asked | Java 17 (503 classes at 17, 215 at 8) | Apache-2.0 | free |
| Hibernate ORM | org.hibernate.orm:hibernate-core | 7.4.17.Final | 2026-11-19 | 6.6.59.Final (2026-10-18) | 7.4: Java 17 (README: builds with JDK 25, emits Java 17); 6.6: Java 11 | 7.4: Apache-2.0; 6.6: LGPL-2.1-or-later (POM says "LGPL v2.1 or later") | free |
| MyBatis | org.mybatis:mybatis | 3.6.0 | 2026-10-23 | 3.5.19 | Java 11 (POM java.release.version=11) | Apache-2.0 | free |
| PostgreSQL JDBC | org.postgresql:postgresql | 42.7.15 | 2026-11-23 | - | Java 8 (MR classes for 11) | BSD-2-Clause | free |
| MySQL Connector/J | com.mysql:mysql-connector-j | 26.10.0 (NEW versioning, was 9.7.0) | 2026-10-20 | 9.7.0 | Java 8 | GPL-2.0-only WITH Universal FOSS Exception 1.0 (POM: "GPL v2 with Universal FOSS Exception, v1.0") | free (copyleft, see notes) |
| MariaDB Connector/J | org.mariadb.jdbc:mariadb-java-client | 4.0.0 | 2026-10-21 | 3.5.11 (Java 8 line) | 4.0.0: Java 17 (maven.compiler.release 17); 3.5.x: 8 | LGPL-2.1-or-later | free (copyleft, see notes) |
| Oracle JDBC | com.oracle.database.jdbc:ojdbc17 | 23.26.4.0.0 | 2026-10-29 | (ojdbc11/ojdbc8 exist; not checked) | Java 17 | Oracle Free Use Terms and Conditions (FUTC) - not an SPDX id | free to use under FUTC |
| MS SQL Server | com.microsoft.sqlserver:mssql-jdbc | 13.6.3.jre11 | 2026-11-26 | (13.6.x also has .jre8) | jre11: Java 11 | MIT | free |
| SQLite | org.xerial:sqlite-jdbc | 3.54.1.0 | 2026-10-29 | 3.53.4.0 | Java 8 (MR classes for 9) | Apache-2.0 | free |
| H2 | com.h2database:h2 | 2.5.252 | 2026-09-26 | 2.4.240 | Java 11 (MR classes for 21) | MPL-2.0 OR EPL-1.0 (dual; POM lists both) | free |
| MongoDB sync | org.mongodb:mongodb-driver-sync | 5.16.0 | 2026-12-03 | - | Java 8 | Apache-2.0 | free |
| Jedis | redis.clients:jedis | 8.1.0 | 2026-11-25 | 7.5.3 | Java 8 | MIT | free |
| Lettuce | io.lettuce:lettuce-core | 7.9.0.RELEASE | 2026-10-14 | 6.9.0.RELEASE; (8.0.0.BETA2 exists, not stable) | Java 8 | MIT | free |
| HikariCP | com.zaxxer:HikariCP | 7.1.0 | 2026-06-14 | 7.0.2 | Java 11 (74 classes at 11) | Apache-2.0 | free |
| Testcontainers BOM | org.testcontainers:testcontainers-bom | 2.0.5 | 2026-04-20 | 1.21.4 (2025-12-16; BOM 1.x is also `testcontainers-bom`) | Java 8 (core jar bytecode 8) | MIT | free |
| Flyway core | org.flywaydb:flyway-core | 13.13.0 | 2026-11-19 | 12.11.0 | Java 17 | Apache-2.0 (LICENSE.txt, flyway-parent POM) | Community free; Enterprise paid |
| Liquibase core | org.liquibase:liquibase-core | 5.0.4 | 2026-08-20 | 4.33.0 (2025-07-09) | 5.x: Java 17; 4.x: Java 8 | 5.x: FSL-1.1-ALv2; 4.33.0: Apache-2.0 (POM) | Community free (FSL, source-available, not OSI open source); Secure edition commercial |

## 2. BOMs

| Library | BOM coordinate | Verified (HTTP 200 on POM) |
|---|---|---|
| Spring Framework | org.springframework:spring-framework-bom:7.1.0 | yes |
| Jdbi | org.jdbi:jdbi3-bom:3.55.0 | yes |
| Hibernate ORM | org.hibernate.orm:hibernate-platform:7.4.17.Final | yes (not requested; exists) |
| MongoDB | org.mongodb:mongodb-driver-bom:5.16.0 | yes |
| Testcontainers | org.testcontainers:testcontainers-bom:2.0.5 | yes |
| MyBatis | none found (mybatis-bom 404) | - |
| Flyway | none found (flyway-bom 404) | - |
| Jedis / Lettuce / Hikari / Liquibase / JDBC drivers | none checked/known; UNVERIFIED | - |

## 3. Testcontainers 2.x exact artifactIds (all exist at 2.0.5; also listed in testcontainers-bom 2.0.5)

| Purpose | 2.x artifactId | 1.x artifactId (1.21.4) |
|---|---|---|
| core | org.testcontainers:testcontainers | org.testcontainers:testcontainers |
| JUnit Jupiter | org.testcontainers:testcontainers-junit-jupiter | org.testcontainers:junit-jupiter |
| PostgreSQL | org.testcontainers:testcontainers-postgresql | org.testcontainers:postgresql |
| MySQL | org.testcontainers:testcontainers-mysql | org.testcontainers:mysql |
| MariaDB | org.testcontainers:testcontainers-mariadb | org.testcontainers:mariadb |
| Oracle Free | org.testcontainers:testcontainers-oracle-free | org.testcontainers:oracle-free |
| MS SQL Server | org.testcontainers:testcontainers-mssqlserver | org.testcontainers:mssqlserver |
| MongoDB | org.testcontainers:testcontainers-mongodb | org.testcontainers:mongodb |

- 2.x core 2.0.5 has NO `junit:junit` dependency (1.21.4 core has `junit:junit:4.13.2` compile). So 2.x does not depend on JUnit 4.
- 2.x core compile deps: slf4j-api 1.7.36, commons-compress 1.28.0, duct-tape 1.0.8, docker-java-api 3.7.1, docker-java-transport-zerodep 3.7.1. testcontainers-junit-jupiter has only `testcontainers` as a dependency (JUnit Jupiter API is NOT transitive; build uses junit-bom 5.14.3 as `implementation`) - user must bring Jupiter.
- JUnit 5: works (built against 5.14.3). JUnit 6: UNVERIFIED (no statement in the module docs/build found).
- The 1.x line is superseded: last 1.x release 1.21.4 (2025-12-16); 2.0.5 is the latest 2.x (2026-04-20).

## 4. Transitive dependencies relevant to dependencyConvergence

| Library | Compile/runtime transitive set (non-optional) | Clash risk |
|---|---|---|
| spring-jdbc 7.1.0 / 6.2.19 | spring-beans, spring-core, spring-tx (same version). No slf4j. spring-core brings spring-jcl in 6.x (not checked further) | low; use spring-framework-bom |
| jdbi3-core 3.55.0 | slf4j-api (version managed in parent, exact value UNVERIFIED), io.leangen.geantyref:geantyref | slf4j |
| hibernate-core 7.4.17.Final | compile: jakarta.persistence-api 3.2.0, jakarta.transaction-api 2.0.1. runtime: jboss-logging 3.6.1.Final, hibernate-models 1.1.2 (-> jboss-logging 3.6.3.Final, runtime), byte-buddy 1.18.14, jakarta.xml.bind-api 4.0.4, jaxb-runtime 4.0.7, jakarta.inject-api 2.0.1, antlr4-runtime 4.13.2. NO jandex, NO classmate, NO hibernate-commons-annotations in 7.4 | jboss-logging convergence: 3.6.1 (core) vs 3.6.3 (hibernate-models) -> real convergence conflict candidate; byte-buddy clashes with Mockito/Spring-managed byte-buddy |
| hibernate-core 6.6.59.Final | compile: jakarta.persistence-api 3.1.0, jakarta.transaction-api 2.0.1. runtime: jboss-logging 3.5.0.Final, hibernate-commons-annotations 7.0.3.Final, io.smallrye:jandex 3.2.0, com.fasterxml:classmate 1.5.1, byte-buddy 1.17.8, jakarta.xml.bind-api 4.0.0, jaxb-runtime 4.0.2, jakarta.inject-api 2.0.1, antlr4-runtime 4.13.2 | byte-buddy, jboss-logging |
| mybatis 3.6.0 | none required (ognl, javassist, cglib, slf4j-api 2.0.20, log4j, commons-logging all optional) | none (optional slf4j) |
| postgresql 42.7.15 | checker-qual 3.55.1 (runtime) | low |
| mysql-connector-j 26.10.0 | com.google.protobuf:protobuf-java 4.36.1 (compile); oci-java-sdk-common optional | protobuf-java if app also uses protobuf/grpc |
| mariadb 4.0.0 | none required (slf4j-api 2.0.19 optional) | none |
| ojdbc17 | all optional (bcprov/bcpkix, gson, antlr4-runtime, azure*) | none by default |
| mssql-jdbc | all optional (azure*, gson, bouncycastle, antlr4-runtime) | none by default |
| sqlite-jdbc | slf4j-api 1.7.36 optional only | none by default |
| h2 2.5.252 | none | none |
| mongodb-driver-sync 5.16.0 | bson, mongodb-driver-core (5.16.0). Core: bson-record-codec (runtime); slf4j-api, netty, snappy, zstd-jni, jnr-unixsocket, kotlin, aws sdk, micrometer all optional | none by default |
| jedis 8.1.0 | slf4j-api 1.7.36 (property slf4j.version), commons-pool2 2.13.1, org.json:json 20260814, gson 2.15.0, redis-authx-core 0.2.0 | slf4j 1.7 vs 2.x; commons-pool2; gson |
| lettuce-core 7.9.0.RELEASE | netty-common/handler/transport/resolver-dns 4.2.17.Final, reactor-core 3.8.7, redis-authx-core 0.2.0. Netty codec-http, epoll/kqueue/io_uring, jackson, kotlin, micrometer etc. optional | netty (align with other netty users e.g. Mongo/Selenium), reactor-core (also pulled by Spring/Selenide stacks); reactive-streams via reactor |
| HikariCP 7.1.0 | slf4j-api 2.0.17 (property slf4j.version=2.0.17), javassist optional | slf4j 2.0.17 vs jedis/TC 1.7.36 (slf4j-api 1.7 vs 2.x convergence conflict) |
| testcontainers 2.0.5 | slf4j-api 1.7.36, commons-compress 1.28.0, duct-tape 1.0.8, docker-java-api/-transport-zerodep 3.7.1 (docker-java-api brings jackson-annotations; shaded transport) | slf4j 1.7.36 vs 2.0.x; commons-compress; jackson-annotations |
| flyway-core 13.13.0 | POM lists lombok and jetbrains annotations without scope in parsed output (likely provided via parent; not verified). Jackson is shaded/not declared (UNVERIFIED) | low |
| flyway-database-postgresql / flyway-mysql 13.13.0 | flyway-core (same version); postgresql module also flyway-database-cockroachdb | low |
| liquibase-core 5.0.4 | snakeyaml 2.6, commons-collections4 4.6.0, commons-text 1.15.0, opencsv 5.12.0, javax.xml.bind:jaxb-api 2.3.1, commons-lang3 3.20.0, commons-io 2.22.0 | commons-lang3, commons-io, commons-text, snakeyaml - clashes with TestContainers/Selenium/Spring-managed versions likely |
| liquibase-core 4.33.0 | opencsv 5.11.2, snakeyaml 2.4, jaxb-api 2.3.1, commons-collections4 4.5.0, commons-text 1.13.1, commons-lang3 3.17.0, commons-io 2.19.0 | same |

No jna, guava or kotlin as non-optional transitive of the above (kotlin only optional in lettuce/mongodb; jna optional via waffle in pgjdbc, not on classpath by default).

## 5. Flyway modules
- `org.flywaydb:flyway-core:13.13.0` (Apache-2.0). Database support is separate: `org.flywaydb:flyway-database-postgresql:13.13.0` (needed for PostgreSQL), `org.flywaydb:flyway-mysql:13.13.0` (MySQL; also MariaDB per Flyway docs, UNVERIFIED here). Both depend on flyway-core of the same version.
- Community edition is Apache-2.0: confirmed by LICENSE.txt and README in github.com/flyway/flyway; README states Redgate editions are not part of the open-source project.
- Enterprise is paid: editions page lists Community (free, "for individual developers and education") and Enterprise (quote-based, 28-day trial). A Teams/Standard edition was not mentioned on that page.

## 6. Compatibility facts
- H2 2.x runs fully in-process: `h2` jar has zero dependencies, embedded mode `jdbc:h2:mem:` needs no server (standard H2 embedded mode; Java 11 baseline). Verified from POM/jar only, not by running a test.
- SQLite runs in-process: `sqlite-jdbc` jar bundles 20 native libraries (Linux, FreeBSD, macOS, Windows etc., `org/sqlite/native/...`); `jdbc:sqlite::memory:` needs no server. No Docker needed. Not executed in this research.
- Hibernate 7.4 + H2: `H2Dialect` is in hibernate-core; MINIMUM_VERSION = 2.1.214. Hibernate 7.4 build tests against H2 2.4.240 (libs.versions.toml). H2 2.5.252 is newer than the tested version: compatibility UNVERIFIED (not run). Safer pin: 2.4.240. Hibernate 7.4 needs `jakarta.persistence-api` but it is a compile dependency of hibernate-core (3.2.0; 6.6 uses 3.1.0), so no extra declaration is required.
- SQLite with Hibernate: `SQLiteDialect` is NOT in hibernate-core (404); it lives in `org.hibernate.orm:hibernate-community-dialects` (latest metadata release shows 8.0.0.CR2; a 7.4.x version exists in the same version list, not checked).
- Jdbi + H2: jdbi3-core's own POM has h2 2.5.252 as a test dependency; works (plain JDBC). MyBatis + H2: mybatis master pom has h2 2.5.252 (test scope) - plain JDBC works. Neither was run here.

## 7. G9 re-check

| Decision | Result |
|---|---|
| Hibernate default 7.4.x, previous 6.6.x | CONFIRMED: 7.4.17.Final, 6.6.59.Final |
| "no 8.0 CR" | CHANGED: 8.0.0.CR1 and 8.0.0.CR2 (2026-11-24) are now on Central. Not stable, so default stays 7.4.x, but "no CR" is no longer true. 8.0 Final not present. |
| Oracle ojdbc17 | CONFIRMED: 23.26.4.0.0, Java 17 baseline, FUTC license |
| MS SQL jre11 variant | CONFIRMED with caveat: latest stable `13.6.3.jre11`; the newest metadata entry `14.1.0.jre11-preview` is a preview and metadata `<release>` points at it - never use the metadata release field for this artifact |
| Testcontainers 2.x new coordinates, 1.x previous | CONFIRMED (see section 3) |
| Flyway Enterprise paid | CONFIRMED (editions page) |
| Liquibase 5 is FSL | CONFIRMED: 5.0.4 POM license `FSL-1.1-ALv2`; 4.33.0 is Apache-2.0 |

## 8. Surprises / notes
1. Hibernate 8.0.0.CR1/CR2 exist (metadata `<release>` = 8.0.0.CR2). Always select by suffix `.Final`.
2. Hibernate 7.4 dropped jandex/classmate/hibernate-commons-annotations; uses hibernate-models; jboss-logging versions differ inside the tree (3.6.1 vs 3.6.3) - add a pin/exclusion or dependencyManagement to pass dependencyConvergence.
3. mysql-connector-j changed scheme to 26.x (26.10.0); previous 9.7.0. Under the same groupId `com.mysql`.
4. MariaDB 4.0.0 needs Java 17; the 3.5.x line is the Java 8/11 option.
5. Licensing: MySQL Connector/J is GPL-2.0 with Universal FOSS Exception; MariaDB is LGPL-2.1-or-later; Oracle uses FUTC; Liquibase 5 uses FSL-1.1-ALv2 (becomes Apache-2.0 two years after each release, per FSL template; not re-verified here). The generator should surface these license notes in the wizard. Hibernate 7.4 is Apache-2.0 while 6.6 is LGPL.
6. slf4j split: Hikari 7.1.0 -> 2.0.17, Jedis 8.1.0 and Testcontainers 2.0.5 -> 1.7.36, mariadb/mybatis optional 2.0.x. Add dependencyManagement for slf4j-api 2.0.x.
7. Java 17 floor is now required by: Spring 7.x, Jdbi 3.55, Hibernate 7.4, MariaDB 4.0, ojdbc17, Flyway 13, Liquibase 5. Only Hibernate 6.6/MyBatis 3.5.x/Liquibase 4 keep a lower floor.
8. Lettuce 8.0.0.BETA2 is metadata `<release>`; stable is 7.9.0.RELEASE.
9. Hikari 7.1.0 slf4j figure comes from the POM property; Spring/Jdbi BOM contents were only checked for existence, not fully diffed.
10. Item not verified: JUnit 6 compatibility of Testcontainers 2.x; H2 2.5.x with Hibernate 7.4; Jdbi's exact slf4j version; vendor-official Java baselines (only jar bytecode measured).
