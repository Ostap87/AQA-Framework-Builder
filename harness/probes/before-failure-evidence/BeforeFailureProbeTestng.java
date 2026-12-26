package PKG;

import org.testng.annotations.AfterMethod;
import org.testng.annotations.BeforeMethod;
import org.testng.annotations.Test;

/**
 * Probe of the failure evidence (plan w3): a test class whose configuration method fails while the page is open. The
 * run must FAIL with the original error. Not part of a generated project: see README.md next to this file.
 */
public class BeforeFailureProbeTest extends SUPERCLASS {

    @BeforeMethod(dependsOnMethods = "OPENER")
    public void prepare() {
        OPEN("data:text/html,<h1>PROBE-PAGE</h1>");
        if (!Boolean.getBoolean("probe.after")) {
            throw new IllegalStateException("PROBE-ORIGINAL before");
        }
    }

    @Test
    public void body() {
        throw new IllegalStateException("PROBE-ORIGINAL test");
    }

    @AfterMethod(alwaysRun = true)
    public void cleanUp() {
        if (Boolean.getBoolean("probe.after")) {
            throw new IllegalStateException("PROBE-ORIGINAL after");
        }
    }
}
