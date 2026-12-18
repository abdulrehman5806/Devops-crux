// test/db.test.js — the counter's SQL, checked against a fake pool.
const { test } = require('node:test');
const assert = require('node:assert');
const { visitCounter } = require('../tools/db');

function fakePool() {
  const sql = [];
  return {
    sql,
    query: async (q) => { sql.push(q); return { rows: [{ n: 7 }] }; },
    end: async () => sql.push('END'),
  };
}

test('init creates the table if it is missing', async () => {
  const pool = fakePool();
  await visitCounter(pool).init();
  assert.match(pool.sql[0], /CREATE TABLE IF NOT EXISTS visits/);
});

test('init ignores the race when another copy created the table first', async () => {
  const race = Object.assign(new Error('duplicate key'), { code: '23505' });
  await visitCounter({ query: async () => { throw race; } }).init();
  const other = Object.assign(new Error('auth failed'), { code: '28P01' });
  await assert.rejects(visitCounter({ query: async () => { throw other; } }).init(), /auth failed/);
});

test('hit adds one in the database and returns the new count', async () => {
  const pool = fakePool();
  assert.strictEqual(await visitCounter(pool).hit(), 7);
  assert.match(pool.sql[0], /SET n = visits\.n \+ 1 RETURNING n/);
});

test('end closes the pool', async () => {
  const pool = fakePool();
  await visitCounter(pool).end();
  assert.deepStrictEqual(pool.sql, ['END']);
});
