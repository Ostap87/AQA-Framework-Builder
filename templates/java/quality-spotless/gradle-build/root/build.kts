// Spotless: ./gradlew check checks the Java sources (no unused imports, no trailing whitespace, LF line endings, a final
// newline); ./gradlew spotlessApply fixes them. To format the code as well, add a formatter step inside java {}, for
// example palantirJavaFormat() or googleJavaFormat(), and run spotlessApply once.
configure<com.diffplug.gradle.spotless.SpotlessExtension> {
    // .gitattributes keeps every source file LF, so the check does not depend on Git or the OS.
    lineEndings = com.diffplug.spotless.LineEnding.UNIX
    java {
        removeUnusedImports()
        trimTrailingWhitespace()
        endWithNewline()
    }
}
