// Alternative startup file for hosts that require a CommonJS .js/.cjs entry.
import('./server-core.mjs').then(({ startServer }) => startServer())
  .catch(error => { console.error('Error de inicio del visor:', error.stack || error.message); process.exitCode = 1; });
