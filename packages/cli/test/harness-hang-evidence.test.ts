import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ProcessInfo } from '../../../harness/command-limit.mjs';
import { stopCommand } from '../../../harness/command-limit.mjs';
import {
  collectStacks, commandLine, installHooks, otherProcesses, redact, stackEnvironment, stackTime, startLine, endLine, writeLogLine,
} from '../../../harness/hang-evidence.mjs';

let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'fb hang-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const started: ChildProcess[] = [];
afterEach(() => {
  for (const child of started.splice(0)) child.kill('SIGKILL');
});
async function until(condition: () => boolean, ms = 20_000): Promise<void> {
  const end = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > end) throw new Error('condition not met in time');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

// Built at run time, so that a secret scan of this repository does not report the test.
const SECRET = ['s3cr', 'et-Value9'].join('');
const GITHUB_TOKEN = `gh${'p'}_${'a1B2'.repeat(9)}`;

describe('secrets in what the harness writes about processes (W5)', () => {
  it.each([
    `mvnw -Dtest.password=${SECRET} test`,
    `mvnw -DAPI_KEY=${SECRET}`,
    `tool --token ${SECRET} run`,
    `tool "--token" "${SECRET}" run`,
    `tool --client-secret="${SECRET} with spaces" run`,
    `curl -u user:${SECRET} https://x.test`,
    `curl -H "Authorization: Bearer ${SECRET}"`,
    `curl -H "Authorization: Basic ${SECRET}"`,
    `git clone https://user:${SECRET}@example.test/r.git`,
    `git clone https://${SECRET}@example.test/r.git`,
    `sqlcmd "Server=db;User Id=sa;Password=${SECRET};Encrypt=true"`,
    `gh --with ${GITHUB_TOKEN}`,
    `{"password":"${SECRET}","user":"a"}`,
    `{'token': '${SECRET}'}`,
    `curl -d {\\"password\\":\\"${SECRET}\\"}`,
    `curl -H X-Api-Key:${SECRET}`,
    `curl -H "Authorization: token ${SECRET}"`,
    `curl -H "Cookie: theme=dark; sid=${SECRET}"`,
    `curl "https://x.test/?a=1&sig=${SECRET}"`,
    `DB_PASS=${SECRET} run`,
    `mvnw -Ddb.pass=${SECRET}`,
    `mvnw "-Dtest.password=a ${SECRET}" x`,
    `tool --password=a,${SECRET}`,
    `tool --password=a&${SECRET}`,
    `tool --password -${SECRET}`,
    `tool /password:${SECRET}`,
    `tool --password "a\\"${SECRET}" x`,
    `Server=db;Password=a ${SECRET};Encrypt=true`,
    `git clone https://user:a/${SECRET}@example.test/r.git`,
    `docker login -u me -p ${SECRET} registry`,
    `mysql -uroot -p${SECRET} db`,
    `msbuild "C:\\my dir\\" --password="${SECRET}"`,
    `msbuild -p:Dir="C:\\my dir\\" -p:Password="${SECRET}"`,
    `request failed: Basic ${Buffer.from(`user:${SECRET}`).toString('base64')} ${SECRET}`.replace(` ${SECRET}`, ''),
    `spawn ['tool', '--password', '${SECRET}']`,
    `passwords=["a", "${SECRET}"]`,
    `setx API_KEY ${SECRET}`,
    `os.environ['TOKEN']='${SECRET}'`,
    `[Environment]::SetEnvironmentVariable('TOKEN','${SECRET}')`,
    `podman login -u me -p ${SECRET} registry`,
    `docker -H x login -u me -p ${SECRET}`,
    `curl -b "sid=${SECRET}" https://x.test`,
    `JSESSIONID=${SECRET}`,
    `SSH_KEY=${SECRET}`,
    `password      =      ${SECRET}`,
    `sqlcmd -S db -U sa -P ${SECRET}`,
    `dotnet nuget push x.nupkg -k ${SECRET}`,
    `-----BEGIN PRIVATE KEY-----\n${SECRET}\n-----END PRIVATE KEY-----`,
    `x AKIA${'QWERTYUI'.repeat(2)}`,
    `x ey${'J'}${'a1b2'.repeat(4)}.${'c3d4'.repeat(4)}.sig`,
  ])('are masked: %s', (text) => {
    const shown = redact(text, {});
    expect(shown).not.toContain(SECRET);
    expect(shown).not.toContain('with spaces');
    expect(shown).not.toContain(GITHUB_TOKEN);
    expect(shown).not.toMatch(/QWERTYUI|a1b2a1b2/);
    expect(shown).not.toContain(Buffer.from(`user:${SECRET}`).toString('base64'));
    expect(shown).toContain('***');
  });

  it.each([
    ['GF_SECURITY_ADMIN_PASSWORD=12345678', 'GF_SECURITY_ADMIN_PASSWORD=***'],
    ['MINIO_ROOT_PASSWORD=12345678', 'MINIO_ROOT_PASSWORD=***'],
    ['--admin-password=12345678 x', '--admin-password=*** x'],
    ['accountPassword: 12345678', 'accountPassword: ***'],
    ['password=none!abc x', 'password=*** x'],
    ['password=null,abc x', 'password=*** x'],
    ['password=[a]abc x', 'password=*** x'],
    ['{"auth":true,"password":null,"user":"a"}', '{"auth":true,"password":null,"user":"a"}'],
  ])('are told from plain settings: %s', (text, shown) => {
    expect(redact(text, {})).toBe(shown);
  });

  it('are masked in arguments with white space, which are shown in quotes', () => {
    expect(commandLine('tool', ['--password', `open ${SECRET} now`, 'x'], {})).toBe('tool --password *** x');
    expect(commandLine('tool', [`--password=a ${SECRET}`, 'x'], {})).toBe('tool "--password=***" x');
  });

  it('are masked by value when an environment variable with a secret name holds them', () => {
    expect(redact(`java -jar x.jar ${SECRET}`, { DB_PASSWORD: SECRET })).toBe('java -jar x.jar ***');
    // A short value would mask half of the text; the name says nothing about other variables.
    expect(redact('run 1 of dev', { MY_TOKEN: '1', NAME: 'run 1' })).toBe('run 1 of dev');
    // One value may contain another, and PWD is the working directory.
    expect(redact(`x ${SECRET}-long`, { A_TOKEN: SECRET, DB_PASS: `${SECRET}-long` })).toBe('x ***');
    expect(redact('node /work/repo/x.mjs', { PWD: '/work/repo', OLDPWD: '/work' })).toBe('node /work/repo/x.mjs');
  });

  it('are the only thing that is masked', () => {
    for (const text of [
      'mvnw -B -q test -Psmoke -Denv=dev',
      'npx playwright test --grep @a11y --workers=1',
      'File "tests/auth/token.py", line 12 in get_token',
      'msedge.exe --type=renderer --user-data-dir=C:\\Temp\\playwright_chromiumdev_profile-a',
      'docker compose -f http://localhost:8080/x config -q',
      'http://localhost:8080/@vite/client',
      'docker run -u 1000:1000 x',
      'at getToken (file:///C:/x/node_modules/@playwright/test/lib/token.js:12:5)',
      'at org.x.TokenTest.login(TokenTest.java:33)',
      'basic authentication failed',
      'Basic Authentication is required',
      'python -u C:/a/b.py',
      'mysqladmin ping -h x -port 3',
      'auth: 3 tests',
      'auth: true',
      'max_tokens=512',
      'PASSWORD_MIN_LENGTH=8',
    ]) expect(redact(text, {})).toBe(text);
  });
});

describe('masking a long text (W5)', () => {
  it.each(['a', 'password', 'token.', '--password ', 'password="', ' -u  ', 'a://', 'bearer '])('takes no quadratic time: %s', (part) => {
    const text = part.repeat(200_000 / part.length);
    const begin = performance.now();
    redact(text, {});
    // Linear time is below 0.1 s; quadratic time was minutes.
    expect(performance.now() - begin).toBeLessThan(5_000);
  });
});

describe('the start and the end of every command in the combo log (W5)', () => {
  it('name the command, the time, the exit code and the duration, without secrets and on lines of their own', () => {
    const at = Date.UTC(2026, 11, 26, 10, 0, 0);
    const line = commandLine('mvnw', ['-q', `-Dpassword=${SECRET}`, 'a\n  b'], {});
    expect(line).toBe('mvnw -q -Dpassword=*** "a b"');
    expect(startLine(line, at)).toBe('--- [2026-12-26T10:00:00.000Z] start: mvnw -q -Dpassword=*** "a b"');
    expect(endLine(line, { code: 3 }, at, at + 12_340)).toBe('--- [2026-12-26T10:00:12.340Z] end (exit code 3, 12.3 s): mvnw -q -Dpassword=*** "a b"');
    expect(endLine(line, { code: 1, error: new Error(`spawn --token ${SECRET}`) }, at, at)).toContain('end (spawn --token ***, 0.0 s)');
    const log = join(tmp, 'lines.log');
    writeLogLine(log, 'first');
    writeFileSync(log, 'tests\\test_config.py ..', { flag: 'a' });
    writeLogLine(log, 'second');
    expect(readFileSync(log, 'utf8')).toBe('first\ntests\\test_config.py ..\nsecond\n');
  });

  it('keep a very long command line short', () => {
    expect(commandLine('node', ['-e', 'x'.repeat(5000)], {}).length).toBeLessThanOrEqual(300);
    // Masked before it is cut: half a token has no known shape.
    expect(commandLine('node', ['x'.repeat(280), GITHUB_TOKEN], {})).not.toContain('gh' + 'p_');
  });
});

describe('the stacks of hung Python and Node.js processes (W5)', () => {
  it('are taken shortly before the nearest limit, and not at all without one', () => {
    expect(stackTime(1_000_000, 600_000, undefined)).toBe(1_580_000);
    // The combo runs out of time first.
    expect(stackTime(1_000_000, 600_000, 1_100_000)).toBe(1_080_000);
    expect(stackTime(1_000_000, 0, 1_100_000)).toBe(1_080_000);
    // A short limit keeps three quarters of its time.
    expect(stackTime(1_000_000, 8_000, undefined)).toBe(1_006_000);
    expect(stackTime(1_000_000, 0, undefined)).toBeUndefined();
  });

  it('need only environment variables, which keep the values that are there', () => {
    const env = stackEnvironment({ A: '1', NODE_OPTIONS: '--max-old-space-size=99', PYTHONPATH: 'x' }, { hooks: 'C:\\my hooks', dir: 'D', at: 5 });
    expect(env).toMatchObject({ A: '1', HARNESS_STACKS_DIR: 'D', HARNESS_STACKS_AT: '5' });
    expect(env['PYTHONPATH']).toBe(`C:\\my hooks${delimiter}x`);
    expect(env['NODE_OPTIONS']).toBe('--max-old-space-size=99 --require "C:/my hooks/node-stack.cjs"');
    const plain = { A: '1' };
    expect(stackEnvironment(plain, undefined)).toBe(plain);
  });

  const armed = (name: string, ms: number) => {
    const dir = join(tmp, name);
    mkdirSync(dir, { recursive: true });
    return { dir, env: stackEnvironment(process.env, { hooks: installHooks(join(tmp, 'hooks')), dir, at: Date.now() + ms }) };
  };

  it('Node.js: what keeps the process alive, without its environment', async () => {
    const { dir, env } = armed('node', 5_000);
    const child = spawn(process.execPath, ['-e', 'const s=require("node:net").createServer().listen(0,"127.0.0.1");s'], {
      env: { ...env, MY_VARIABLE: 'must-not-appear' }, stdio: 'ignore',
    });
    started.push(child);
    await until(() => existsSync(join(dir, `node-${child.pid}.txt`)) && readFileSync(join(dir, `node-${child.pid}.txt`), 'utf8').includes('end of report'));
    const text = collectStacks(dir, [], {});
    expect(text).toContain(`--- stacks of process ${child.pid} (node)`);
    expect(text).toMatch(/"type":"tcp"/);
    expect(text).toMatch(/JavaScript stack/);
    expect(text).not.toContain('must-not-appear');
  }, 30_000);

  it('Node.js: one report with the stacks of the workers', async () => {
    const { dir, env } = armed('node-worker', 5_000);
    const code = 'new (require("node:worker_threads").Worker)("setInterval(()=>{},1000)",{eval:true})';
    const child = spawn(process.execPath, ['-e', code], { env, stdio: 'ignore' });
    started.push(child);
    await until(() => collectStacks(dir, [], {}).includes('end of report'));
    expect(collectStacks(dir, [], {})).toContain('JavaScript stack of worker 1');
    expect(collectStacks(dir, [], {}).match(/active resources/g)).toHaveLength(1);
  }, 30_000);

  it('Node.js: a program that ends in time is not kept waiting and leaves nothing', () => {
    const { dir, env } = armed('node-short', 60_000);
    const before = Date.now();
    const result = spawnSync(process.execPath, ['-e', 'console.log("done")'], { env, encoding: 'utf8' });
    expect(result).toMatchObject({ status: 0, stdout: 'done\n', stderr: '' });
    expect(Date.now() - before).toBeLessThan(20_000);
    expect(collectStacks(dir, [], {})).toBe('');
  }, 30_000);

  // A real Python; only a workstation without one may skip it.
  const python = ['python3', 'python'].find((name) => spawnSync(name, ['--version'], { encoding: 'utf8' }).stdout?.startsWith('Python 3'));
  it.skipIf(python === undefined && !process.env['CI'])('Python: every thread, also while the main thread is blocked in a call', async () => {
    const { dir, env } = armed('python', 5_000);
    const script = join(tmp, 'hang.py');
    writeFileSync(script, 'import threading\ndef wait_in_teardown():\n    threading.Event().wait()\nthreading.Thread(target=wait_in_teardown).start()\nlock = threading.Lock()\nlock.acquire()\ndef blocked_main():\n    lock.acquire()\nblocked_main()\n');
    const child = spawn(python!, [script], { env, stdio: 'ignore' });
    started.push(child);
    await until(() => /blocked_main/.test(collectStacks(dir, [], {})));
    const text = collectStacks(dir, [], {});
    expect(text).toMatch(/--- stacks of process \d+ \(python\)/);
    expect(text).toContain('wait_in_teardown');
    expect(child.exitCode).toBeNull();
  }, 30_000);

  it.skipIf(python === undefined && !process.env['CI'])('Python: a hook that cannot work changes nothing', () => {
    const { dir, env } = armed('python-broken', 60_000);
    for (const broken of [{ HARNESS_STACKS_AT: 'soon' }, { HARNESS_STACKS_DIR: join(dir, 'missing') }]) {
      const result = spawnSync(python!, ['-c', 'print(42)'], { env: { ...env, ...broken }, encoding: 'utf8' });
      expect([result.status, result.stdout.trim(), result.stderr]).toEqual([0, '42', '']);
    }
  }, 30_000);

  it('are cut when they are huge', () => {
    const dir = join(tmp, 'huge');
    mkdirSync(dir);
    writeFileSync(join(dir, 'python-7.txt'), 'File "x.py", line 1\n'.repeat(100_000));
    expect(collectStacks(dir, [], {}).length).toBeLessThan(300_000);
  });

  // The timer of faulthandler crashed more than half of the busy Python 3.12 and 3.13 processes on Windows.
  it.skipIf(python === undefined && !process.env['CI'])('Python: a busy program survives the dump', async () => {
    const { dir, env } = armed('python-busy', 5_000);
    const script = join(tmp, 'busy.py');
    writeFileSync(script, 'import json, os, time\ndef fib(n):\n    return n if n < 2 else fib(n - 1) + fib(n - 2)\nend = float(os.environ["HARNESS_STACKS_AT"]) / 1000 + 2\nwhile time.time() < end:\n    fib(12)\n    exec(compile("def f(x):\\n  return [y for y in range(x)]\\nf(9)", "g", "exec"))\n    json.loads(json.dumps({"a": [1] * 20}))\n');
    const codes = await Promise.all(Array.from({ length: 8 }, () => new Promise((resolve) => spawn(python!, [script], { env, stdio: 'ignore' }).on('close', resolve))));
    expect(codes).toEqual(Array(8).fill(0));
    expect(collectStacks(dir, [], {}).match(/--- stacks of process/g)).toHaveLength(8);
  }, 60_000);

  it.skipIf(python === undefined && !process.env['CI'])('Python: a program that ends in time is unchanged and leaves no text', () => {
    const { dir, env } = armed('python-short', 60_000);
    const result = spawnSync(python!, ['-W', 'error', '-X', 'dev', '-c', 'print("done")'], { env, encoding: 'utf8' });
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('done');
    expect(result.stderr).toBe('');
    expect(readdirSync(dir).length).toBeGreaterThan(0);
    expect(collectStacks(dir, [], {})).toBe('');
  }, 30_000);

  it('say so when a Python or Node.js process of the command left none', () => {
    const dir = join(tmp, 'none');
    mkdirSync(dir, { recursive: true });
    const p = (pid: number, name: string): ProcessInfo => ({ pid, ppid: 1, created: 0, name, executable: name, command: name });
    const text = collectStacks(dir, [p(7, 'node.exe'), p(8, 'python3.15'), p(9, 'java')], {});
    expect(text).toMatch(/no stacks of process 7 \(node\.exe\)/);
    expect(text).toMatch(/no stacks of process 8 \(python3\.15\)/);
    expect(text).not.toContain('process 9');
    // Armed, but without a stack: another reason than a missing hook.
    writeFileSync(join(dir, 'python-8.txt'), '');
    expect(collectStacks(dir, [p(8, 'python3.15')], {})).toMatch(/process 8 .*stopped before the time/);
    expect(collectStacks(undefined, [p(7, 'node.exe')], {})).toBe('');
    // On Windows the python.exe of a virtual environment only starts the real one, which wrote its stacks.
    writeFileSync(join(dir, 'python-31.txt'), 'File "x.py", line 1 in main\n');
    const venv = collectStacks(dir, [p(30, 'python.exe'), { ...p(31, 'python.exe'), ppid: 30 }], {});
    expect(venv).toContain('--- stacks of process 31');
    expect(venv).not.toContain('no stacks');
  });
});

describe('processes beside the command that may belong to the combo (W5)', () => {
  const p = (pid: number, ppid: number, created: number, name: string): ProcessInfo => ({ pid, ppid, created, name, executable: name, command: `${name} --token=${SECRET}` });
  const since = 100_000;
  const tree = [p(10, 1, 101_000, 'node.exe')];
  const processes = [
    p(1, 0, 0, 'harness'), ...tree,
    p(20, 999, 102_000, 'msedge.exe'), // The parent has ended.
    p(21, 999, 102_000, 'helper.exe'), // Any name counts when the parent has ended.
    p(22, 1, 102_000, 'chrome.exe'),
    p(23, 1, 102_000, 'notepad.exe'),
    p(process.pid, 999, 102_000, 'node.exe'), // The harness itself.
    p(27, 1, 102_000, 'chrome-headless-shell.exe'),
    p(24, 999, 5_000, 'msedge.exe'), // Older than the combo.
    p(25, 26, 102_000, 'thing.exe'), p(26, 1, 150_000, 'reused.exe'), // Its parent's id was taken by a younger process.
  ];

  it('are the ones started since the combo began whose parent has ended, or with a name a test run uses', () => {
    expect(otherProcesses(processes, tree, since).map((q) => [q.pid, q.orphan])).toEqual([[20, true], [21, true], [22, false], [27, false], [25, true]]);
  });

  it('are listed but left running, and their command lines appear only on CI, masked', async () => {
    const orphaning = `const c=require('node:child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)','--','--token=${SECRET}'],{stdio:'ignore',detached:true});c.unref();console.log(c.pid)`;
    const begin = Date.now();
    const pid = Number(spawnSync(process.execPath, ['-e', orphaning], { encoding: 'utf8' }).stdout);
    try {
      const command = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
      started.push(command);
      for (const [name, env, shown] of [['ci', { CI: 'true' }, true], ['local', {}, false]] as const) {
        const dumpPath = join(tmp, `others-${name}.log`);
        // Only the first call finds the command; the second still lists the others.
        const stacks = join(tmp, `stacks-${name}`);
        mkdirSync(stacks);
        writeFileSync(join(stacks, 'python-1.txt'), 'in wait_for_browser');
        stopCommand(command.pid!, { reason: `x --token ${SECRET}`, dumpPath, mark: 'no-such-mark', since: begin, env, stacks });
        const text = readFileSync(dumpPath, 'utf8');
        const line = text.split('\n').find((l) => l.startsWith(`${pid} `));
        expect(line).toBeDefined();
        expect(line!.includes('setInterval')).toBe(shown);
        expect(text).toContain('left running');
        expect(text).toContain('in wait_for_browser');
        expect(text).not.toContain(SECRET);
      }
      expect(() => process.kill(pid, 0)).not.toThrow();
    } finally {
      process.kill(pid, 'SIGKILL');
    }
  }, 60_000);
});
