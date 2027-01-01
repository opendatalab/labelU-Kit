'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULT_NPM_REGISTRY = 'https://registry.npmjs.org/';

function normalizeRegistry(registry) {
  const raw = String(registry || DEFAULT_NPM_REGISTRY).trim();
  return raw.endsWith('/') ? raw : `${raw}/`;
}

function getRegistry(pkg, env = {}) {
  return normalizeRegistry(
    (pkg && pkg.publishConfig && pkg.publishConfig.registry) ||
      env.NPM_CONFIG_REGISTRY ||
      env.npm_config_registry ||
      DEFAULT_NPM_REGISTRY,
  );
}

function isDefaultRegistry(registry, env = {}) {
  const defaultRegistry = normalizeRegistry(env.DEFAULT_NPM_REGISTRY || DEFAULT_NPM_REGISTRY);
  return normalizeRegistry(registry) === defaultRegistry;
}

function getDistTag(channel) {
  if (!channel) {
    return 'latest';
  }
  return /^\d/.test(channel) ? `release-${channel}` : channel;
}

function hasOidcContext(env = {}) {
  return Boolean(
    (env.ACTIONS_ID_TOKEN_REQUEST_URL && env.ACTIONS_ID_TOKEN_REQUEST_TOKEN) ||
      env.NPM_ID_TOKEN ||
      env.CIRCLE_OIDC_TOKEN_V2,
  );
}

function getNpmToken(env = {}) {
  const token = env.NPM_TOKEN;
  return typeof token === 'string' && token.trim() ? token.trim() : '';
}

function resolveAuthMode(env = {}) {
  if (hasOidcContext(env) && !getNpmToken(env)) {
    return 'oidc';
  }
  if (getNpmToken(env)) {
    return 'token';
  }
  return 'none';
}

function parseSemver(versionStr) {
  const match = String(versionStr || '')
    .trim()
    .match(/^v?(\d+)\.(\d+)\.(\d+)/);
  if (!match) {
    return null;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function isVersionGte(versionStr, target) {
  const parsed = parseSemver(versionStr);
  if (!parsed) {
    return false;
  }
  for (let i = 0; i < 3; i += 1) {
    if (parsed[i] !== target[i]) {
      return parsed[i] > target[i];
    }
  }
  return true;
}

function supportsOidcPublish(npmVersion) {
  return isVersionGte(npmVersion, [11, 5, 1]);
}

function supportsOidcDistTag(npmVersion) {
  const parsed = parseSemver(npmVersion);
  if (!parsed) {
    return false;
  }
  const [major, minor] = parsed;
  if (major > 12) {
    return true;
  }
  if (major === 12) {
    return minor >= 2;
  }
  if (major === 11) {
    return minor >= 21;
  }
  return false;
}

function getRepoUrl(pkg) {
  if (!pkg || !pkg.repository) {
    return '';
  }
  if (typeof pkg.repository === 'string') {
    return pkg.repository.trim();
  }
  return typeof pkg.repository.url === 'string' ? pkg.repository.url.trim() : '';
}

function isSshRepoUrl(url) {
  return /^(git@|ssh:\/\/|git\+ssh:\/\/)/i.test(String(url || '').trim());
}

function nerfDart(registry) {
  const parsed = new URL(normalizeRegistry(registry));
  return `//${parsed.host}${parsed.pathname}`;
}

function buildOidcEnv(env = {}) {
  const nextEnv = { ...env };
  // Ensure empty or stale auth token env vars do not interfere with npm native OIDC exchange.
  delete nextEnv.NPM_TOKEN;
  delete nextEnv.NODE_AUTH_TOKEN;
  delete nextEnv.npm_config__authToken;
  delete nextEnv.NPM_CONFIG__AUTHTOKEN;
  return nextEnv;
}

function readPackageJson(basePath) {
  const pkgPath = path.join(basePath, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    throw new Error(`Missing package.json at ${pkgPath}`);
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  if (!pkg.name) {
    throw new Error(`Missing "name" field in ${pkgPath}`);
  }
  return pkg;
}

function writeJsonVersion(filePath, version) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const indentMatch = raw.match(/^[ \t]+/m);
  const indent = indentMatch ? indentMatch[0] : 2;
  const trailingNewline = raw.endsWith('\n') ? '\n' : '';
  const parsed = JSON.parse(raw);
  parsed.version = version;
  fs.writeFileSync(filePath, `${JSON.stringify(parsed, null, indent)}${trailingNewline}`, 'utf8');
}

function defaultRunCommand(cmd, args, { cwd, env, stdout, stderr, captureOutput = false }) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';

    child.stdout.on('data', (chunk) => {
      out += chunk.toString();
      if (!captureOutput && stdout) {
        stdout.write(chunk);
      }
    });
    child.stderr.on('data', (chunk) => {
      err += chunk.toString();
      if (!captureOutput && stderr) {
        stderr.write(chunk);
      }
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout: out, stderr: err });
      } else {
        const error = new Error(
          `Command failed with exit code ${code}: ${cmd} ${args.join(' ')}${err ? `\n${err.trim()}` : ''}`,
        );
        error.exitCode = code;
        error.stdout = out;
        error.stderr = err;
        reject(error);
      }
    });
  });
}

let runCommand = defaultRunCommand;

async function withTempNpmrc(registry, fn) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'labelu-npmrc-'));
  const npmrcPath = path.join(tmpDir, '.npmrc');
  try {
    fs.writeFileSync(npmrcPath, `${nerfDart(registry)}:_authToken=\${NPM_TOKEN}\n`, { mode: 0o600 });
    return await fn(npmrcPath);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function getNpmVersion(cwd, env) {
  const { stdout } = await runCommand('npm', ['--version'], {
    cwd,
    env,
    captureOutput: true,
  });
  return stdout.trim();
}

function getReleaseInfo(pkg, version, distTag, registry, env) {
  return {
    name: `npm package (@${distTag} dist-tag)`,
    url: isDefaultRegistry(registry, env)
      ? `https://www.npmjs.com/package/${pkg.name}/v/${version}`
      : undefined,
    channel: distTag,
  };
}

function shouldPublish(pluginConfig = {}, pkg = {}) {
  return pluginConfig.npmPublish !== false && pkg.private !== true;
}

function resolveBasePath(pluginConfig = {}, cwd) {
  return pluginConfig.pkgRoot ? path.resolve(cwd, pluginConfig.pkgRoot) : cwd;
}

async function verifyConditions(pluginConfig = {}, context) {
  const { cwd, env = process.env, options = {}, logger, stdout, stderr } = context;
  const basePath = resolveBasePath(pluginConfig, cwd);
  const pkg = readPackageJson(basePath);

  if (!shouldPublish(pluginConfig, pkg)) {
    return;
  }

  if (options.dryRun) {
    logger.log('Dry-run mode: skipping npm registry authentication check for %s', pkg.name);
    return;
  }

  const registry = getRegistry(pkg, env);
  const authMode = resolveAuthMode(env);

  if (authMode === 'oidc') {
    const oidcEnv = buildOidcEnv(env);
    const npmVersion = await getNpmVersion(basePath, oidcEnv);
    if (!supportsOidcPublish(npmVersion)) {
      throw new Error(
        `npm OIDC Trusted Publishing requires npm >= 11.5.1, but found npm v${npmVersion}. Upgrade Node.js (>= 22.14 / 24) and run "npm install -g npm@latest".`,
      );
    }

    const repoUrl = getRepoUrl(pkg);
    if (isSshRepoUrl(repoUrl)) {
      throw new Error(
        `Package ${pkg.name} uses an SSH repository URL (${repoUrl}), which fails npm OIDC provenance verification. Update repository.url to an HTTPS URL (e.g. https://github.com/opendatalab/labelU-Kit.git).`,
      );
    }

    logger.log(
      'Verified npm OIDC Trusted Publishing environment (npm v%s) for %s on %s',
      npmVersion,
      pkg.name,
      registry,
    );
    return;
  }

  if (authMode === 'token') {
    logger.log('NPM_TOKEN detected: verifying token authentication for %s on %s', pkg.name, registry);
    await withTempNpmrc(registry, async (npmrcPath) => {
      await runCommand('npm', ['whoami', '--userconfig', npmrcPath, '--registry', registry], {
        cwd: basePath,
        env,
        stdout,
        stderr,
      });
    });
    return;
  }

  throw new Error(
    `No npm authentication configured for ${pkg.name} (${registry}). Enable GitHub Actions OIDC ("permissions: id-token: write") with npm Trusted Publishing, or provide NPM_TOKEN for manual publishing.`,
  );
}

async function prepare(pluginConfig = {}, context) {
  const {
    cwd,
    nextRelease: { version },
    logger,
  } = context;
  const basePath = resolveBasePath(pluginConfig, cwd);
  const pkgPath = path.join(basePath, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    throw new Error(`Missing package.json at ${pkgPath}`);
  }

  logger.log('Write version %s to package.json in %s', version, basePath);
  writeJsonVersion(pkgPath, version);

  const shrinkwrapPath = path.join(basePath, 'npm-shrinkwrap.json');
  if (fs.existsSync(shrinkwrapPath)) {
    logger.log('Write version %s to npm-shrinkwrap.json in %s', version, basePath);
    writeJsonVersion(shrinkwrapPath, version);
  }
}

async function publish(pluginConfig = {}, context) {
  const {
    cwd,
    env = process.env,
    stdout,
    stderr,
    nextRelease: { version, channel },
    logger,
  } = context;
  const basePath = resolveBasePath(pluginConfig, cwd);
  const pkg = readPackageJson(basePath);

  if (!shouldPublish(pluginConfig, pkg)) {
    logger.log(
      'Skip publishing %s to npm registry (%s)',
      pkg.name,
      pluginConfig.npmPublish === false ? 'npmPublish is false' : 'package is private',
    );
    return false;
  }

  const registry = getRegistry(pkg, env);
  const distTag = getDistTag(channel);
  const authMode = resolveAuthMode(env);

  const baseArgs = ['publish', basePath, '--tag', distTag, '--registry', registry];
  if (pkg.publishConfig && pkg.publishConfig.access) {
    baseArgs.push('--access', pkg.publishConfig.access);
  }

  if (authMode === 'oidc') {
    logger.log(
      'Publishing %s@%s to %s on dist-tag %s via npm OIDC Trusted Publishing',
      pkg.name,
      version,
      registry,
      distTag,
    );
    await runCommand('npm', [...baseArgs, '--loglevel', 'verbose'], {
      cwd: basePath,
      env: buildOidcEnv(env),
      stdout,
      stderr,
    });
  } else if (authMode === 'token') {
    logger.log('Publishing %s@%s to %s on dist-tag %s via NPM_TOKEN', pkg.name, version, registry, distTag);
    await withTempNpmrc(registry, async (npmrcPath) => {
      await runCommand('npm', [...baseArgs, '--userconfig', npmrcPath], {
        cwd: basePath,
        env,
        stdout,
        stderr,
      });
    });
  } else {
    throw new Error(`Cannot publish ${pkg.name}@${version}: neither npm OIDC context nor NPM_TOKEN is available.`);
  }

  logger.log('Published %s@%s to dist-tag @%s on %s', pkg.name, version, distTag, registry);
  return getReleaseInfo(pkg, version, distTag, registry, env);
}

async function addChannel(pluginConfig = {}, context) {
  const {
    cwd,
    env = process.env,
    stdout,
    stderr,
    nextRelease: { version, channel },
    logger,
  } = context;
  const basePath = resolveBasePath(pluginConfig, cwd);
  const pkg = readPackageJson(basePath);

  if (!shouldPublish(pluginConfig, pkg)) {
    logger.log(
      'Skip adding %s to npm channel (%s)',
      pkg.name,
      pluginConfig.npmPublish === false ? 'npmPublish is false' : 'package is private',
    );
    return false;
  }

  const registry = getRegistry(pkg, env);
  const distTag = getDistTag(channel);
  const authMode = resolveAuthMode(env);

  if (authMode === 'oidc') {
    const oidcEnv = buildOidcEnv(env);
    const npmVersion = await getNpmVersion(basePath, oidcEnv);
    if (!supportsOidcDistTag(npmVersion)) {
      throw new Error(
        `npm OIDC dist-tag requires npm >= 11.21.0 or >= 12.2.0 (found v${npmVersion}) and "Allow npm dist-tag" enabled in package Trusted Publisher settings.`,
      );
    }
    logger.log('Adding %s@%s to dist-tag @%s on %s via npm OIDC', pkg.name, version, distTag, registry);
    await runCommand('npm', ['dist-tag', 'add', `${pkg.name}@${version}`, distTag, '--registry', registry], {
      cwd: basePath,
      env: oidcEnv,
      stdout,
      stderr,
    });
  } else if (authMode === 'token') {
    logger.log('Adding %s@%s to dist-tag @%s on %s via NPM_TOKEN', pkg.name, version, distTag, registry);
    await withTempNpmrc(registry, async (npmrcPath) => {
      await runCommand(
        'npm',
        ['dist-tag', 'add', `${pkg.name}@${version}`, distTag, '--userconfig', npmrcPath, '--registry', registry],
        {
          cwd: basePath,
          env,
          stdout,
          stderr,
        },
      );
    });
  } else {
    throw new Error(`Cannot add dist-tag for ${pkg.name}@${version}: neither npm OIDC context nor NPM_TOKEN is available.`);
  }

  return getReleaseInfo(pkg, version, distTag, registry, env);
}

const plugin = {
  verifyConditions,
  prepare,
  publish,
  addChannel,
};

Object.defineProperty(plugin, '_internals', {
  enumerable: false,
  value: {
    getRegistry,
    getDistTag,
    hasOidcContext,
    resolveAuthMode,
    supportsOidcPublish,
    supportsOidcDistTag,
    isSshRepoUrl,
    buildOidcEnv,
    writeJsonVersion,
    setRunCommand(fn) {
      runCommand = fn || defaultRunCommand;
    },
  },
});

module.exports = plugin;
