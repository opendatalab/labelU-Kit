'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const plugin = require('./semantic-release-npm-oidc');
const { _internals } = plugin;

function createTempPkg(pkgJson) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'labelu-oidc-test-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkgJson, null, 2));
  return dir;
}

function createLogger() {
  const logs = [];
  return {
    logs,
    log(...args) {
      logs.push(args.join(' '));
    },
  };
}

test('version helpers validate OIDC publish and dist-tag thresholds', () => {
  assert.equal(_internals.supportsOidcPublish('11.5.0'), false);
  assert.equal(_internals.supportsOidcPublish('11.5.1'), true);
  assert.equal(_internals.supportsOidcPublish('12.2.3'), true);

  assert.equal(_internals.supportsOidcDistTag('11.20.9'), false);
  assert.equal(_internals.supportsOidcDistTag('11.21.0'), true);
  assert.equal(_internals.supportsOidcDistTag('12.1.9'), false);
  assert.equal(_internals.supportsOidcDistTag('12.2.0'), true);
  assert.equal(_internals.supportsOidcDistTag('13.0.0'), true);
});

test('verifyConditions skips auth in dry-run mode without OIDC or NPM_TOKEN', async () => {
  const dir = createTempPkg({ name: '@labelu/test', version: '1.0.0' });
  try {
    const logger = createLogger();
    await plugin.verifyConditions(
      {},
      { cwd: dir, env: {}, options: { dryRun: true }, logger },
    );
    assert.ok(logger.logs.some((line) => line.includes('Dry-run')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('verifyConditions accepts GitHub Actions OIDC with npm >= 11.5.1 and HTTPS repo URL', async () => {
  const dir = createTempPkg({
    name: '@labelu/image',
    version: '1.5.2',
    repository: { type: 'git', url: 'https://github.com/opendatalab/labelU-Kit.git' },
  });
  const calls = [];
  _internals.setRunCommand(async (cmd, args) => {
    calls.push([cmd, args]);
    return { stdout: '12.2.3\n', stderr: '' };
  });
  try {
    await plugin.verifyConditions(
      {},
      {
        cwd: dir,
        env: {
          ACTIONS_ID_TOKEN_REQUEST_URL: 'https://token.actions.githubusercontent.com/',
          ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'jwt-request-token',
          NPM_TOKEN: '',
        },
        options: { dryRun: false },
        logger: createLogger(),
      },
    );
    assert.deepEqual(calls, [['npm', ['--version']]]);
  } finally {
    _internals.setRunCommand(null);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('verifyConditions rejects SSH repository URL and old npm CLI under OIDC', async () => {
  const sshDir = createTempPkg({
    name: '@labelu/image',
    version: '1.5.2',
    repository: { type: 'git', url: 'git@github.com:opendatalab/labelU-Kit.git' },
  });
  const oidcEnv = {
    ACTIONS_ID_TOKEN_REQUEST_URL: 'https://token.actions.githubusercontent.com/',
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'jwt-request-token',
  };
  try {
    _internals.setRunCommand(async () => ({ stdout: '12.2.3\n', stderr: '' }));
    await assert.rejects(
      () => plugin.verifyConditions({}, { cwd: sshDir, env: oidcEnv, options: {}, logger: createLogger() }),
      /SSH repository URL/,
    );

    _internals.setRunCommand(async () => ({ stdout: '10.9.4\n', stderr: '' }));
    await assert.rejects(
      () => plugin.verifyConditions({}, { cwd: sshDir, env: oidcEnv, options: {}, logger: createLogger() }),
      /npm >= 11\.5\.1/,
    );
  } finally {
    _internals.setRunCommand(null);
    fs.rmSync(sshDir, { recursive: true, force: true });
  }
});

test('publish invokes native npm publish without --userconfig or stale tokens under OIDC', async () => {
  const dir = createTempPkg({
    name: '@labelu/image',
    version: '1.5.3',
    publishConfig: { access: 'public' },
    repository: { type: 'git', url: 'https://github.com/opendatalab/labelU-Kit.git' },
  });
  let captured = null;
  _internals.setRunCommand(async (cmd, args, opts) => {
    captured = { cmd, args, env: opts.env };
    return { stdout: '', stderr: '' };
  });
  try {
    const info = await plugin.publish(
      {},
      {
        cwd: dir,
        env: {
          ACTIONS_ID_TOKEN_REQUEST_URL: 'https://token.actions.githubusercontent.com/',
          ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'jwt-request-token',
          NPM_TOKEN: '',
          NODE_AUTH_TOKEN: 'stale-token',
        },
        nextRelease: { version: '1.5.3', channel: null },
        logger: createLogger(),
      },
    );
    assert.equal(captured.cmd, 'npm');
    assert.deepEqual(captured.args, [
      'publish',
      dir,
      '--tag',
      'latest',
      '--registry',
      'https://registry.npmjs.org/',
      '--access',
      'public',
      '--loglevel',
      'verbose',
    ]);
    assert.equal('NPM_TOKEN' in captured.env, false);
    assert.equal('NODE_AUTH_TOKEN' in captured.env, false);
    assert.deepEqual(info, {
      name: 'npm package (@latest dist-tag)',
      url: 'https://www.npmjs.com/package/@labelu/image/v/1.5.3',
      channel: 'latest',
    });
  } finally {
    _internals.setRunCommand(null);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('addChannel validates npm CLI version and runs npm dist-tag add under OIDC', async () => {
  const dir = createTempPkg({
    name: '@labelu/image',
    version: '1.5.3',
    publishConfig: { access: 'public' },
  });
  const calls = [];
  _internals.setRunCommand(async (cmd, args) => {
    calls.push([cmd, args]);
    if (args[0] === '--version') {
      return { stdout: '12.2.3\n', stderr: '' };
    }
    return { stdout: '', stderr: '' };
  });
  try {
    const info = await plugin.addChannel(
      {},
      {
        cwd: dir,
        env: {
          ACTIONS_ID_TOKEN_REQUEST_URL: 'https://token.actions.githubusercontent.com/',
          ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'jwt-request-token',
        },
        nextRelease: { version: '1.5.3', channel: 'beta' },
        logger: createLogger(),
      },
    );
    assert.deepEqual(calls, [
      ['npm', ['--version']],
      ['npm', ['dist-tag', 'add', '@labelu/image@1.5.3', 'beta', '--registry', 'https://registry.npmjs.org/']],
    ]);
    assert.equal(info.channel, 'beta');
  } finally {
    _internals.setRunCommand(null);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('prepare updates package.json and npm-shrinkwrap.json directly without running npm version', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'labelu-oidc-prepare-'));
  const pkgPath = path.join(dir, 'package.json');
  const shrinkwrapPath = path.join(dir, 'npm-shrinkwrap.json');
  fs.writeFileSync(
    pkgPath,
    `${JSON.stringify(
      {
        name: '@labelu/audio-react',
        version: '1.6.3',
        dependencies: { '@labelu/components-react': '1.9.0' },
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  fs.writeFileSync(
    shrinkwrapPath,
    `${JSON.stringify({ name: '@labelu/audio-react', version: '1.6.3', lockfileVersion: 3 }, null, 2)}\n`,
    'utf8',
  );

  _internals.setRunCommand(async (cmd, args) => {
    throw new Error(`Unexpected command invocation during prepare: ${cmd} ${args.join(' ')}`);
  });

  try {
    await plugin.prepare(
      {},
      {
        cwd: dir,
        nextRelease: { version: '1.7.0' },
        logger: createLogger(),
      },
    );

    const updatedPkgRaw = fs.readFileSync(pkgPath, 'utf8');
    assert.ok(updatedPkgRaw.endsWith('\n'));
    const updatedPkg = JSON.parse(updatedPkgRaw);
    assert.equal(updatedPkg.version, '1.7.0');
    assert.equal(updatedPkg.dependencies['@labelu/components-react'], '1.9.0');

    const updatedShrinkwrap = JSON.parse(fs.readFileSync(shrinkwrapPath, 'utf8'));
    assert.equal(updatedShrinkwrap.version, '1.7.0');
  } finally {
    _internals.setRunCommand(null);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
