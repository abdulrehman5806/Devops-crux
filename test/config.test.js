const { test } = require('node:test');
const assert = require('node:assert');
const { loadConfig } = require('../tools/config');

test('defaults when nothing is set', () => {
  assert.deepStrictEqual(loadConfig({}), {
    port: 3000,
    siteDir: 'out',
    appEnv: 'development',
    dbUrl: null
  });
});

test('the environment overrides the defaults', () => {
  const c = loadConfig({
    PORT: '8080',
    SITE_DIR: 'public',
    APP_ENV: 'qa',
    DB_URL: 'postgres://u:p@db:5432/x'
  });

  assert.deepStrictEqual(c, {
    port: 8080,
    siteDir: 'public',
    appEnv: 'qa',
    dbUrl: 'postgres://u:p@db:5432/x'
  });
});

test('a bad PORT stops the service before it starts', () => {
  assert.throws(
    () => loadConfig({ PORT: 'eighty' }),
    /PORT must be a whole/
  );
});
