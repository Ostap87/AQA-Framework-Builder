// SpotBugs: ./gradlew check analyses the compiled main and test classes and fails on medium and high priority bugs
// (spotbugsMain, spotbugsTest; HTML reports in target/reports/spotbugs). config/spotbugs/exclude.xml lists the bug
// patterns a test framework triggers by design.
configure<com.github.spotbugs.snom.SpotBugsExtension> {
    effort = com.github.spotbugs.snom.Effort.DEFAULT
    reportLevel = com.github.spotbugs.snom.Confidence.MEDIUM
    excludeFilter = rootProject.file("config/spotbugs/exclude.xml")
}
tasks.withType<com.github.spotbugs.snom.SpotBugsTask>().configureEach {
    reports.create("html") {
        required = true
    }
}
