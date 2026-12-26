package PKG;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Probe of the failure evidence (plan w3): a test class whose set-up or clean-up fails while the page is open. Every
 * test of it must FAIL with the original error. Not part of a generated project: see README.md next to this file.
 */
class BeforeFailureProbeTest extends SUPERCLASS {

    private String test;

    @BeforeEach
    void prepare(org.junit.jupiter.api.TestInfo info) {
        test = info.getTestMethod().orElseThrow().getName();
        OPEN("data:text/html,<h1>PROBE-PAGE</h1>");
        if (test.equals("beforeFails")) {
            throw new IllegalStateException("PROBE-ORIGINAL before");
        }
    }

    @Test
    void beforeFails() {
        System.out.println("PROBE-BODY must not run");
    }

    @Test
    void afterFails() {
    }

    @Test
    void testAndAfterFail() {
        throw new IllegalStateException("PROBE-ORIGINAL test");
    }

    @AfterEach
    void cleanUp() {
        if (!test.equals("beforeFails")) {
            throw new IllegalStateException("PROBE-ORIGINAL after");
        }
    }
}
