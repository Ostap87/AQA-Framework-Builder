package PKG;

import BASE.core.auth.AuthClient;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

/**
 * Probe of AuthClient (plan w3): a provider that stops inside its response ends the request after 30 seconds for every
 * parallel test at once, and a test that waits can be interrupted. Not part of a generated project: see README.md.
 */
class AuthStalledProviderProbeTest {

    @Test
    void parallelTestsGiveUpTogether() throws Exception {
        List<Socket> open = new CopyOnWriteArrayList<>();
        try (ServerSocket server = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))) {
            Thread provider = new Thread(() -> {
                try {
                    while (true) {
                        Socket socket = server.accept();
                        open.add(socket);
                        socket.getOutputStream().write("HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\n{\"a"
                                .getBytes(StandardCharsets.US_ASCII));
                        socket.getOutputStream().flush();
                    }
                } catch (java.io.IOException e) {
                    // The probe closed the server.
                }
            });
            provider.setDaemon(true);
            provider.start();
            AuthClient client = new AuthClient(new AuthClient.Settings(
                    "", "http://127.0.0.1:" + server.getLocalPort() + "/t", "id", "fake-secret", "", "", "", ""));
            long start = System.nanoTime();
            List<String> results = new CopyOnWriteArrayList<>();
            List<Thread> tests = new ArrayList<>();
            for (int i = 0; i < 4; i++) {
                Thread test = new Thread(() -> {
                    try {
                        client.accessToken();
                    } catch (IllegalStateException e) {
                        long seconds = (System.nanoTime() - start) / 1_000_000_000L;
                        results.add(Thread.currentThread().getName() + " " + seconds + " s: " + e.getMessage());
                    }
                }, "test-" + i);
                tests.add(test);
                test.start();
                Thread.sleep(300);
            }
            tests.get(3).interrupt();
            tests.get(3).join(2_000);
            Assertions.assertFalse(tests.get(3).isAlive(), "an interrupted test still waits");
            for (Thread test : tests) {
                test.join(40_000);
            }
            System.out.println("PROBE-STALL requests=" + open.size() + " " + results);
            Assertions.assertEquals(4, results.size(), "a test still waits: " + results);
            Assertions.assertEquals(1, open.size(), "every test asked the provider again");
            Assertions.assertFalse(results.toString().contains("fake-secret"), results.toString());
        }
    }
}
