#!/usr/bin/env node
// tools/server.js
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadConfig } = require('./config');
const { visitCounter } = require('./db');
const { version } = require('../package.json');

function log(fields) {
  console.log(JSON.stringify({ time: new Date().toISOString(), ...fields }));
}

function createServer(config, counter) {
  return http.createServer((req, res) => {
    const started = Date.now();

    res.on('finish', () => log({
      method: req.method,
      path: req.url,
      status: res.statusCode,
      ms: Date.now() - started,
    }));

    const { pathname } = new URL(req.url, 'http://localhost');

    if (pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', version, env: config.appEnv }));
      return;
    }

    if (pathname === '/visits') {
      if (!counter) return sendJson(res, 503, { error: 'no database configured' });
      // served_by is the container's hostname: which copy answered.
      counter.hit().then(
        (visits) => sendJson(res, 200, { visits, served_by: os.hostname() }),
        (err) => {
          log({ msg: 'database error', error: err.message });
          sendJson(res, 500, { error: 'database unavailable' });
        });
      return;
    }

    if (pathname === '/') {
      fs.readdir(config.siteDir, (err, names) => {
        const pages = (names || []).filter((n) => n.endsWith('.html'));
        const links = pages.map((p) => `<p><a href="/${p}">${p}</a></p>`);
        sendHtml(res, links.join('\n'));
      });
      return;
    }

    const name = path.basename(pathname);

    fs.readFile(path.join(config.siteDir, name), (err, body) => {
      if (err || !name.endsWith('.html')) {
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('not found\n');
        return;
      }
      sendHtml(res, body);
    });
  });
}

function sendHtml(res, body) {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(body);
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function start(config, counter) {
  const server = createServer(config, counter);

  server.listen(config.port, () => log({
    msg: 'listening',
    port: server.address().port,
    env: config.appEnv,
    startup_ms: Math.round(process.uptime() * 1000),
  }));

  return server;
}

function shutdown(server, signal, counter) {
  log({ msg: 'shutting down', signal });
  server.close(() => {
    log({ msg: 'stopped' });
    if (counter) counter.end(); // close the database connections too
  });
}

module.exports = { createServer, start, shutdown };

if (require.main === module) {
  let config;

  try {
    config = loadConfig();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }

  let counter = null;
    if (config.dbUrl) {
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString: config.dbUrl });
    // Without this handler, losing an idle connection crashes the process.
    // The pool opens a new connection on the next query, so only log it.
    pool.on('error', (err) => log({
      msg: 'database connection lost', error: err.message }));
    counter = visitCounter(pool);
  }

  // Fail fast: no database at start-up means exit 1, not a half-working app.
  Promise.resolve(counter && counter.init()).then(() => {
    const server = start(config, counter);
    process.on('SIGTERM', () => shutdown(server, 'SIGTERM', counter));
    process.on('SIGINT', () => shutdown(server, 'SIGINT', counter));
  }, (err) => {
    // "localhost" means two addresses (::1 and 127.0.0.1), so a refusal
    // arrives as one AggregateError holding an error for each.
    const why = err.errors ? err.errors.map((e) => e.message).join(', ') : err.message;
    console.error(`cannot reach the database: ${why}`);
    process.exit(1);
  });
}
