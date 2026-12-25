package PKG;

import BASE.api.ApiClient;
import com.sun.net.httpserver.HttpServer;
import io.restassured.RestAssured;
import io.restassured.config.LogConfig;
import io.restassured.response.Response;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.PrintStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

/**
 * Probe of api.HttpRedaction (plan z1): planted credentials must not reach allure-results or the REST Assured log,
 * and the requests and responses of the test must stay as they are. Not part of a generated project: see README.md
 * next to this file for how to run it.
 */
class HttpRedactionProbeTest {

    private static final String BODY = "{\"ok\":true,\"items\":[1,2]}";
    private static final List<String> HIDDEN_IN_LOG = List.of(
            "PLANTED-TOKEN-1", "PLANTED-PROXY-2", "PLANTED-APIKEY-3", "PLANTED-COOKIEHDR-4", "PLANTED-SETCOOKIE-7",
            "PLANTED-POSTTOKEN-8", "PLANTED-GLOBAL-9");

    @Test
    void credentialsStayOutOfTheLogAndTheReport() throws Exception {
        List<String> seen = new ArrayList<>();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            seen.add(exchange.getRequestMethod() + " authorization=" + exchange.getRequestHeaders().get("Authorization")
                    + " cookie=" + exchange.getRequestHeaders().get("Cookie")
                    + " key=" + exchange.getRequestHeaders().get("X-api-key")
                    + " type=" + exchange.getRequestHeaders().get("Content-type")
                    + " body=" + new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] body = BODY.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.getResponseHeaders().add("Set-Cookie", "srv=PLANTED-SETCOOKIE-7; Path=/");
            exchange.getResponseHeaders().add("X-Auth-Token", "PLANTED-TOKEN-1");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        PrintStream original = System.out;
        ByteArrayOutputStream captured = new ByteArrayOutputStream();
        Response got;
        Response posted;
        String requestLog;
        String validationLog;
        try {
            System.setOut(new PrintStream(captured, true, StandardCharsets.UTF_8));
            ApiClient client = new ApiClient("http://127.0.0.1:" + server.getAddress().getPort());
            got = client.request()
                    .header("Authorization", "Bearer PLANTED-TOKEN-1")
                    .header("proxy-authorization", "Basic PLANTED-PROXY-2")
                    .header("x-api-key", "PLANTED-APIKEY-3")
                    .header("Cookie", "sid=PLANTED-COOKIEHDR-4")
                    .log().all()
                    .when().get("/probe")
                    .then().log().all().extract().response();
            // A cookie of cookie(...): hidden in the report; REST Assured prints it in its log (documented limit).
            client.request().cookie("session", "PLANTED-COOKIE-5").log().all().when().get("/probe").then().log().all();
            // A String body: REST Assured 5 calls methods of its own request class while Allure reads the request.
            posted = client.request()
                    .header("Authorization", "Bearer PLANTED-POSTTOKEN-8")
                    .body("{\"name\":\"probe\"}")
                    .log().all()
                    .when().post("/probe")
                    .then().log().all().extract().response();
            // The global log configuration of the user is kept: a failed check prints the request and the response.
            requestLog = captured.toString(StandardCharsets.UTF_8);
            RestAssured.config = RestAssured.config()
                    .logConfig(LogConfig.logConfig().enableLoggingOfRequestAndResponseIfValidationFails());
            try {
                Assertions.assertThrows(AssertionError.class, () -> client.request()
                        .header("Authorization", "Bearer PLANTED-GLOBAL-9")
                        .when().get("/probe")
                        .then().statusCode(500));
            } finally {
                RestAssured.reset();
            }
            validationLog = captured.toString(StandardCharsets.UTF_8).substring(requestLog.length());
        } finally {
            System.setOut(original);
            server.stop(0);
        }
        String log = requestLog + validationLog;
        System.out.println("PROBE-LOG-BEGIN\n" + log + "\nPROBE-LOG-END");
        System.out.println("PROBE-SEEN " + seen);

        // The server got the real requests, and the test gets the real responses.
        Assertions.assertEquals(4, seen.size(), seen.toString());
        Assertions.assertTrue(seen.get(0).contains("authorization=[Bearer PLANTED-TOKEN-1]"), seen.get(0));
        Assertions.assertTrue(seen.get(0).contains("cookie=[sid=PLANTED-COOKIEHDR-4]"), seen.get(0));
        Assertions.assertTrue(seen.get(0).contains("key=[PLANTED-APIKEY-3]"), seen.get(0));
        Assertions.assertTrue(seen.get(1).contains("cookie=[session=PLANTED-COOKIE-5]"), seen.get(1));
        Assertions.assertTrue(seen.get(2).startsWith("POST authorization=[Bearer PLANTED-POSTTOKEN-8]"), seen.get(2));
        Assertions.assertTrue(seen.get(2).contains("type=[application/json"), seen.get(2));
        Assertions.assertTrue(seen.get(2).endsWith("body={\"name\":\"probe\"}"), seen.get(2));
        for (Response response : List.of(got, posted)) {
            Assertions.assertEquals(200, response.statusCode());
            Assertions.assertEquals(BODY, response.asString());
            Assertions.assertTrue(response.jsonPath().getBoolean("ok"));
            Assertions.assertEquals("PLANTED-SETCOOKIE-7", response.getCookie("srv"));
            Assertions.assertEquals("PLANTED-TOKEN-1", response.getHeader("X-Auth-Token"));
            Assertions.assertTrue(response.getHeader("Set-Cookie").contains("PLANTED-SETCOOKIE-7"));
        }

        // The REST Assured log of log(): the credential headers of requests and responses are masked.
        for (String planted : HIDDEN_IN_LOG) {
            System.out.println("PROBE-LOG " + planted + " " + (requestLog.contains(planted) ? "LEAK" : "masked"));
        }
        System.out.println("PROBE-LOG PLANTED-COOKIE-5 " + (log.contains("PLANTED-COOKIE-5") ? "printed (documented)" : "masked"));
        // The log of a failed check: the request headers are masked. REST Assured 5 and 6 print the response headers
        // as they are there (documented limit); REST Assured 7 masks them.
        boolean responseHeaders = validationLog.contains("PLANTED-TOKEN-1") || validationLog.contains("PLANTED-SETCOOKIE-7");
        System.out.println("PROBE-VALIDATION-LOG lines=" + validationLog.lines().count() + " request="
                + (validationLog.contains("PLANTED-GLOBAL-9") ? "LEAK" : "masked") + " responseHeaders="
                + (responseHeaders ? "printed (documented for REST Assured 5 and 6)" : "masked"));
        for (String planted : HIDDEN_IN_LOG) {
            Assertions.assertFalse(requestLog.contains(planted), "in the REST Assured log: " + planted);
        }
        Assertions.assertFalse(validationLog.contains("PLANTED-GLOBAL-9"), "in the log of the failed check");
        Assertions.assertTrue(validationLog.contains("Request method:"), "no log of the failed check: " + validationLog);
        Assertions.assertTrue(validationLog.contains("\"ok\": true"), "no response in the log of the failed check");

        // allure-results (when the project has Allure): nothing planted, and the response body is still formatted.
        Path results = Path.of(System.getProperty("allure.results.directory", "target/allure-results"));
        if (!Boolean.getBoolean("probe.allure")) {
            System.out.println("PROBE-ALLURE skipped (run with -Dprobe.allure=true in a project with Allure)");
            return;
        }
        List<String> leaks = new ArrayList<>();
        int files = 0;
        boolean formatted = false;
        boolean masked = false;
        try (Stream<Path> paths = Files.list(results)) {
            for (Path file : paths.toList()) {
                files++;
                String text = read(file);
                Matcher matcher = Pattern.compile("PLANTED-[A-Z]+-[0-9]").matcher(text);
                while (matcher.find()) {
                    leaks.add(file.getFileName() + ": " + matcher.group());
                }
                // Formatted JSON has a space after the colon; the quote is escaped in JSON (Allure 3) and HTML (Allure 2).
                formatted |= Pattern.compile("ok(\\\\?\"|&quot;): true").matcher(text).find();
                masked |= text.contains("[ BLACKLISTED ]");
            }
        }
        System.out.println("PROBE-ALLURE files=" + files + " formatted=" + formatted + " masked=" + masked + " leaks=" + leaks);
        Assertions.assertTrue(files > 0, "no allure-results files in " + results.toAbsolutePath());
        Assertions.assertEquals(List.of(), leaks);
        Assertions.assertTrue(masked, "no masked value in allure-results: the requests were not attached");
        Assertions.assertTrue(formatted, "the response body in allure-results is not formatted");
    }

    private static String read(Path file) throws IOException {
        return new String(Files.readAllBytes(file), StandardCharsets.ISO_8859_1);
    }
}
