// Use a dedicated port so browser tests do not collide with a developer's running app.
process.env.PORT ||= process.env.E2E_PORT || '5601';
const [{ openDb }, { createApp }, { config }] = await Promise.all([
  import('../server/lib/db.js'),
  import('../server/app.js'),
  import('../server/lib/config.js'),
]);

openDb();
const server = createApp().listen(config.port);

const stop = () => {
  server.close(() => process.exit(0));
  server.closeAllConnections?.();
  server.closeIdleConnections?.();
  // Do not let a keep-alive or browser socket hang the Playwright runner.
  setTimeout(() => process.exit(0), 1000).unref();
};
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
