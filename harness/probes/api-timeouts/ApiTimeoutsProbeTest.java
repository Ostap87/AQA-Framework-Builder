package PKG;

import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

/**
 * Probe of the timeouts of the API clients (plan w3): every client of the project must give up on a server that accepts
 * the connection and never answers, and on one that stops in the middle of the body. Not part of a generated project:
 * see README.md next to this file for how to run it.
 */
class ApiTimeoutsProbeTest {

    private static final int READ_TIMEOUT_SECONDS = 2;
    /** Generous: the first REST Assured call also starts Groovy, which takes several seconds on a busy machine. */
    private static final int LIMIT_SECONDS = 20;

    @Test
    void everyClientGivesUp() throws Exception {
        List<String> failures = new ArrayList<>();
        int clients = 0;
        for (boolean stalledBody : new boolean[] {false, true}) {
            try (ServerSocket server = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))) {
                List<Socket> open = serve(server, stalledBody);
                System.setProperty("demo.sut.enabled", "false");
                System.setProperty("api.base.url", "http://127.0.0.1:" + server.getLocalPort());
                System.setProperty("api.read.timeout.seconds", String.valueOf(READ_TIMEOUT_SECONDS));
                for (String name : List.of("api.services.UserService", "api.retrofit.RetrofitUserService",
                        "api.okhttp.OkHttpUserService", "api.httpclient.HttpClientUserService",
                        "api.playwright.PlaywrightUserService")) {
                    Class<?> type;
                    try {
                        type = Class.forName("BASE." + name);
                    } catch (ClassNotFoundException e) {
                        continue;
                    }
                    clients++;
                    String line = name + (stalledBody ? " body=stalled " : " answer=none ") + call(type);
                    System.out.println("PROBE-TIMEOUT " + line);
                    if (!line.contains("gave-up")) {
                        failures.add(line);
                    }
                }
                for (Socket socket : open) {
                    socket.close();
                }
            } finally {
                System.clearProperty("demo.sut.enabled");
                System.clearProperty("api.base.url");
                System.clearProperty("api.read.timeout.seconds");
            }
        }
        Assertions.assertTrue(clients > 0, "no API client found: is BASE the base package?");
        Assertions.assertTrue(failures.isEmpty(), failures.toString());
    }

    private static String call(Class<?> type) throws Exception {
        Object service;
        if (type.getSimpleName().equals("UserService")) {
            Class<?> client = Class.forName("BASE.api.ApiClient");
            service = type.getConstructor(client).newInstance(client.getMethod("create").invoke(null));
        } else {
            service = type.getMethod("create").invoke(null);
        }
        ExecutorService executor = Executors.newSingleThreadExecutor(task -> {
            Thread thread = new Thread(task);
            thread.setDaemon(true);
            return thread;
        });
        long start = System.nanoTime();
        Future<Object> result = executor.submit(() -> type.getMethod("getUser", long.class).invoke(service, 1L));
        try {
            result.get(LIMIT_SECONDS, TimeUnit.SECONDS);
            return "answered";
        } catch (TimeoutException e) {
            return "still-waiting after " + LIMIT_SECONDS + " s";
        } catch (ExecutionException e) {
            Throwable cause = e;
            while (cause.getCause() != null) {
                cause = cause.getCause();
            }
            long millis = Duration.ofNanos(System.nanoTime() - start).toMillis();
            boolean onTime = millis >= READ_TIMEOUT_SECONDS * 900L;
            return (onTime ? "gave-up" : "failed-early") + " after " + millis + " ms: " + cause.getClass().getSimpleName()
                    + " at " + cause.getStackTrace()[0];
        } finally {
            executor.shutdownNow();
        }
    }

    /** Accepts every connection and keeps it open: without a byte, or with the headers and a part of the body. */
    private static List<Socket> serve(ServerSocket server, boolean stalledBody) {
        List<Socket> open = new java.util.concurrent.CopyOnWriteArrayList<>();
        Thread thread = new Thread(() -> {
            try {
                while (true) {
                    Socket socket = server.accept();
                    open.add(socket);
                    if (stalledBody) {
                        socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n"
                                + "Content-Length: 100\r\n\r\n{\"id\":").getBytes(StandardCharsets.US_ASCII));
                        socket.getOutputStream().flush();
                    }
                }
            } catch (IOException e) {
                // The probe closed the server.
            }
        });
        thread.setDaemon(true);
        thread.start();
        return open;
    }
}
