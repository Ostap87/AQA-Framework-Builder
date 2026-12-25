package PKG;

import com.sun.net.httpserver.HttpServer;
import io.karatelabs.core.Runner;
import io.karatelabs.core.SuiteResult;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;
import java.util.stream.Stream;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

/**
 * Probe of karate-config.js (plan w3): planted credentials must not reach the Karate log or its reports, and the
 * requests stay as they are. Not part of a generated project: see README.md next to this file for how to run it.
 */
class KarateRedactionProbeTest {

    private static final String FEATURE = """
            Feature: planted credentials
              Scenario: login and call
                * def base = karate.properties['probe.url']
                * def secret = karate.properties['probe.secret']
                Given url base + '/token'
                And form field client_secret = secret + '-FORM'
                And form field grant_type = 'password'
                When method post
                Then status 200
                And match response.access_token == secret + '-BODY'
                * def token = response.access_token
                Given url base + '/users'
                And header Authorization = 'Bearer ' + secret + '-AUTH'
                And header X-API-Key = secret + '-APIKEY'
                And header Ocp-Apim-Subscription-Key = secret + '-OCP'
                And header X-Custom = 'Bearer ' + secret + '-CUSTOM'
                And cookie session = secret + '-COOKIE'
                And request { password: '#(secret + "-JSON")', nested: { refresh_token: '#(secret + "-REFRESH")' }, visible: 'VISIBLE-MARK' }
                When method post
                Then status 200
                Given url base + '/cut'
                And header X-Custom = 'Basic ' + secret + 'BASICBASICBASIC'
                And header Content-Type = 'application/json'
                And request { client_assertion: '#(secret + "-ASSERTION")', userPassword: '#(secret + "-CAMEL")' }
                When method post
                Then status 200
                Given url base + '/nested'
                When method get
                Then status 200
                Given url base + '/xml'
                And header X-Digest = 'Digest user="tester", password="' + secret + '-QUOTED"'
                And header X-Short = 'Basic ' + karate.properties['probe.basic']
                When method get
                Then status 200
                Given url base + '/names'
                When method get
                Then status 200
            """;

    /** Response bodies that no JSON path finds: cut off, JSON in a JSON string, XML, other names and letter case. */
    private static final java.util.Map<String, String> BODIES = java.util.Map.of(
            "/cut", "{\"visible\":\"VISIBLE-MARK\",\"access_token\":\"PLANTED-CUT\",\"rest\":",
            "/nested", "{\"payload\":\"{\\\"access_token\\\":\\\"PLANTED-NESTED\\\"}\"}",
            "/xml", "<r><access_token>PLANTED-XML</access_token><password><![CDATA[PLANTED-CDATA]]></password><secret><![CDATA["
                    + "x".repeat(8_190) + "PLANTED-LONGCDATA]]></secret><token><![CDATA[a]b PLANTED-CUTCDATA",
            "/names", "{\"accessToken\":\"PLANTED-NAME\",\"token\":\"PLANTED-SHORT\",\"apiKey\":\"PLANTED-APIKEYFIELD\",\"Password\":\"PLANTED-CASE\"}");

    @Test
    void credentialsStayOutOfTheLogAndTheReports() throws Exception {
        List<String> seen = new ArrayList<>();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            seen.add(exchange.getRequestHeaders().entrySet() + new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            String path = exchange.getRequestURI().getPath();
            byte[] body = BODIES.getOrDefault(path, "{\"access_token\":\"PLANTED-BODY\",\"visible\":\"VISIBLE-MARK\"}").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", path.equals("/xml") ? "application/xml" : path.equals("/cut") ? "text/plain" : "application/json");
            exchange.getResponseHeaders().add("Set-Cookie", "srv=PLANTED-SETCOOKIE; Path=/");
            exchange.getResponseHeaders().add("X-Auth-Token", "PLANTED-XAUTH");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        Path out = Path.of("target", "karate-probe");
        Path feature = Path.of("target", "karate-probe.feature");
        Files.createDirectories(feature.getParent());
        Files.writeString(feature, FEATURE);
        try {
            SuiteResult result = Runner.path(feature.toString())
                    .systemProperty("probe.url", "http://127.0.0.1:" + server.getAddress().getPort())
                    .systemProperty("probe.secret", "PLANTED")
                    .systemProperty("probe.basic", "UExBTlRFRA==")
                    .outputDir(out)
                    .outputHtmlReport(true).outputJunitXml(true).outputCucumberJson(true).outputJsonLines(true)
                    .parallel(1);
            Assertions.assertTrue(result.isPassed(), "the probe feature failed: " + result.getErrors());
        } finally {
            server.stop(0);
        }
        // What the server got is real: the mask must not change the requests.
        for (String real : List.of("PLANTED-FORM", "PLANTED-AUTH", "PLANTED-APIKEY", "PLANTED-OCP", "PLANTED-CUSTOM",
                "PLANTED-COOKIE", "PLANTED-JSON", "PLANTED-REFRESH", "PLANTED-ASSERTION", "PLANTED-CAMEL", "PLANTEDBASIC")) {
            Assertions.assertTrue(seen.toString().contains(real), "the server did not get " + real);
        }
        TreeSet<String> leaks = new TreeSet<>();
        boolean visible = false;
        try (Stream<Path> files = Files.walk(out)) {
            for (Path file : files.filter(Files::isRegularFile).toList()) {
                String text = read(file);
                visible |= text.contains("VISIBLE-MARK");
                var matcher = java.util.regex.Pattern.compile("PLANTED(?:-|BASIC)[A-Z]+|UExBTlRFRA").matcher(text);
                while (matcher.find()) {
                    leaks.add(out.relativize(file) + ": " + matcher.group());
                }
            }
        }
        System.out.println("PROBE-REPORT visible=" + visible + " leaks=" + leaks);
        Assertions.assertTrue(visible, "the reports hold no bodies: the probe proves nothing");
        Assertions.assertTrue(leaks.isEmpty(), leaks.toString());
    }

    private static String read(Path file) throws IOException {
        return new String(Files.readAllBytes(file), StandardCharsets.ISO_8859_1);
    }
}
