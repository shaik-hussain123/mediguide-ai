/** Start the MediGuide AI server: static front-end + JSON API on one origin. */
import { openDb } from './lib/db.js';
import { createApp } from './app.js';
import { config } from './lib/config.js';
import { checkAi, getVisionModel, getEndpoint } from './lib/ollama.js';

openDb();

// Startup health validation
async function validateOllama() {
  console.log('[Startup] Validating Ollama integration...');
  console.log('[Startup] Endpoint:', getEndpoint());
  console.log('[Startup] Vision model:', getVisionModel());

  try {
    const headers = {};
    const res = await fetch(`${getEndpoint()}/api/tags`, { headers, signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const data = await res.json();
      const models = data.models?.map(m => m.name) || [];
      console.log('[Startup] Available models:', models.join(', '));

      const visionModel = getVisionModel();
      if (models.some(m => m.includes(visionModel.replace(':latest', '')))) {
        console.log('[Startup] ✓ Vision model available:', visionModel);
      } else if (models.some(m => m.includes('llava'))) {
        console.warn('[Startup] Configured vision model is not installed:', visionModel);
        console.warn('[Startup] Using the LLaVA fallback. Install the configured model for better document reading.');
      } else {
        console.warn('[Startup] ⚠ No configured or fallback vision model is installed:', visionModel);
        console.warn('[Startup] Run: ollama pull', visionModel, 'or ollama pull llava:latest');
      }

      const textModels = ['llama3.2:latest'];
      const availableTextModels = textModels.filter(m => models.some(am => am.includes(m)));
      console.log('[Startup] ✓ Text models available:', availableTextModels.join(', '));

      if (availableTextModels.length === 0) {
        console.warn('[Startup] ⚠ No text models found. Run: ollama pull llama3.2');
      }
    } else {
      console.error('[Startup] ✗ Ollama /api/tags failed:', res.status);
    }
  } catch (e) {
    console.error('[Startup] ✗ Ollama unreachable:', e.message);
    console.error('[Startup] Ensure Ollama is running on', getEndpoint());
  }
}

const server = createApp();

// Run validation after server starts
setTimeout(validateOllama, 1000);

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\nPort ${config.port} is already in use — another process is listening there.\n`);
    console.error('Free it (Windows PowerShell):');
    console.error(`  Get-NetTCPConnection -LocalPort ${config.port} -State Listen | Select-Object OwningProcess`);
    console.error('  Stop-Process -Id <PID> -Force');
    console.error('\nOr start on another port:');
    console.error('  $env:PORT=5700; npm start\n');
    process.exit(1);
  }
  if (err.code === 'EACCES') {
    console.error(`\nPermission denied on port ${config.port}. Pick a port above 1024 with $env:PORT=<port>.\n`);
    process.exit(1);
  }
  throw err;
});

server.listen(config.port, () => {
  console.log(`MediGuide AI running at http://localhost:${config.port}`);
  console.log('Make an admin:  npm run make-admin -- you@example.com');
});
