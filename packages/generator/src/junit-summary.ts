/**
 * The Python script of the "Summarise the test results" step in the generated GitHub Actions workflows of every language
 * (C-6; fix round 1 B-3, N-1, N-3, N-4, N-5, QA I-4). The step env gives `JUNIT_REPORTS` (glob patterns, space-separated),
 * `TITLE` and, in Python, `DEDUPE_RERUNS: 'true'`: pytest-rerunfailures writes every rerun as one more `<testcase>`, so
 * only the last result of a (report, classname, name) counts and the reruns get a column of their own.
 *
 * The script never fails the job: any error becomes a `::warning::` and the step also has `continue-on-error: true`.
 * A file that is not readable XML with a `testsuites` or `testsuite` root is skipped with a warning; without a report file
 * the summary says "No JUnit report found", and when none of them is readable it says that (QA I-4, h2 QA F-3).
 * One blank line separates the functions, as the generated files never have two blank lines in a row.
 * With some reports unreadable, a line under the table says that the counts are incomplete.
 * Test names are HTML-escaped inside `<code>`, and the Markdown punctuation in them becomes numeric character references
 * (`<code>` alone does not stop Markdown: `__init__` or `[a](b)` in a name would be formatted). Workflow command data is
 * escaped (`%`, CR, LF) as the runner expects.
 */
export const JUNIT_SUMMARY_SCRIPT = `import glob, html, os, re, sys, xml.etree.ElementTree as ET

sys.stdout.reconfigure(errors='replace')

def command_data(text):
    return str(text).replace('%', '%25').replace('\\r', '%0D').replace('\\n', '%0A')

def shown(name):
    name = ' '.join(name.split())
    if len(name) > 200:
        name = name[:197] + '...'
    text = re.sub(r'[\\\\\`*_\\[\\]~]', lambda match: f'&#{ord(match[0])};', html.escape(name))
    return f'<code>{text}</code>'

def summarise():
    dedupe = os.environ.get('DEDUPE_RERUNS') == 'true'
    files = sorted({path for pattern in os.environ['JUNIT_REPORTS'].split()
                    for path in glob.glob(pattern, recursive=True) if os.path.isfile(path)})
    results = {}
    runs = 0
    reports = 0
    unreadable = 0
    for path in files:
        try:
            report = ET.parse(path).getroot()
        except (ET.ParseError, LookupError, OSError, ValueError) as error:
            unreadable += 1
            print('::warning::' + command_data(f'{path} is not a JUnit XML report: {error}'))
            continue
        if report.tag not in ('testsuites', 'testsuite'):
            unreadable += 1
            print('::warning::' + command_data(f'{path} is not a JUnit XML report: the root is <{report.tag}>'))
            continue
        reports += 1
        for index, case in enumerate(report.iter('testcase')):
            runs += 1
            name = '.'.join(part for part in (case.get('classname'), case.get('name')) if part)
            if case.find('failure') is not None or case.find('error') is not None:
                outcome = 'failed'
            elif case.find('skipped') is not None:
                outcome = 'skipped'
            else:
                outcome = 'passed'
            key = (path, case.get('classname'), case.get('name')) if dedupe else (path, index)
            results[key] = (outcome, name)
    counts = dict(passed=0, failed=0, skipped=0)
    for outcome, _ in results.values():
        counts[outcome] += 1
    failed = [name for outcome, name in results.values() if outcome == 'failed']
    lines = [f"### {os.environ['TITLE']}", '']
    if not reports and unreadable:
        lines.append(f'No counts: no JUnit report could be read (unreadable files: {unreadable}).')
    elif not reports:
        lines.append('No JUnit report found: the tests did not run, did not finish, or wrote no report.')
    elif dedupe:
        lines += ['| Passed | Failed | Skipped | Reruns |', '| ---: | ---: | ---: | ---: |']
        lines.append(f"| {counts['passed']} | {counts['failed']} | {counts['skipped']} | {runs - len(results)} |")
    else:
        lines += ['| Passed | Failed | Skipped |', '| ---: | ---: | ---: |']
        lines.append(f"| {counts['passed']} | {counts['failed']} | {counts['skipped']} |")
    if reports and unreadable:
        lines += ['', f'Report files that could not be read: {unreadable}. The counts are incomplete.']
    if failed:
        lines += ['', 'Failed tests:', ''] + [f'- {shown(name)}' for name in failed[:30]]
        if len(failed) > 30:
            lines.append(f'- and {len(failed) - 30} more (the uploaded reports have them all)')
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as summary:
        summary.write('\\n'.join(lines) + '\\n')

try:
    summarise()
except Exception as error:
    print('::warning::' + command_data(f'test summary skipped: {error!r}'))
`;

/** `JUNIT_SUMMARY_SCRIPT` with every non-empty line indented by `indent` spaces (the body of a YAML `run: |`). */
export function junitSummaryScript(indent: number): string {
  const pad = ' '.repeat(indent);
  return JUNIT_SUMMARY_SCRIPT.trimEnd()
    .split('\n')
    .map((line) => (line === '' ? '' : pad + line))
    .join('\n');
}
