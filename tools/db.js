// tools/db.js — the visit count lives in PostgreSQL, not in the process
// (factor VI), so every copy of the app sees one number and a restart
// loses nothing. `pool` is a pg Pool; the tests pass in a fake one.
function visitCounter(pool) {
  return {
    // Two copies starting together can both try to create the table; the
    // loser gets 23505 (duplicate key). The table exists then, so carry on.
    init: () => pool.query(
      'CREATE TABLE IF NOT EXISTS visits (id int PRIMARY KEY, n int NOT NULL)')
      .catch((err) => { if (err.code !== '23505') throw err; }),
    async hit() {
      const { rows } = await pool.query(
        'INSERT INTO visits (id, n) VALUES (1, 1) ' +
        'ON CONFLICT (id) DO UPDATE SET n = visits.n + 1 RETURNING n');
      return rows[0].n;
    },
    end: () => pool.end(),
  };
}
module.exports = { visitCounter };
