const path = require('path');

module.exports = {
  branches: ['release', { name: 'beta', prerelease: true }, { name: 'alpha', prerelease: true }],
  plugins: [
    [
      {
        parserOpts: {
          noteKeywords: ['BREAKING CHANGE', 'BREAKING CHANGES'],
        },
      },
    ],
    '@semantic-release/commit-analyzer',
    '@semantic-release/release-notes-generator',
    path.resolve(__dirname, 'scripts/semantic-release-npm-oidc.js'),
    [
      '@semantic-release/github',
      {
        successComment: false,
        failTitle: false,
      },
    ],
    [
      '@semantic-release/git',
      {
        assets: ['package.json'],
        message: 'chore(release): ${nextRelease.version} [skip ci] \n\n${nextRelease.notes}',
      },
    ],
  ],
};
