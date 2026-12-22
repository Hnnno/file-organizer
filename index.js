const { assertSafeDirectories, ensureRuntimeDirs, getPaths } = require('./src/config');

assertSafeDirectories();
ensureRuntimeDirs();

const logger = require('./src/utils/logger');
const { startWatcher } = require('./src/watcher');
const { waitForIdle } = require('./src/tasks/fileProcessor');

const { inputDir, outputDir } = getPaths();

logger.info('File Organizer iniciado');
logger.info(`Vigilando: ${inputDir}`);
logger.info(`Destino:   ${outputDir}`);

const watcher = startWatcher();

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info(`Señal ${signal} recibida. Cerrando watcher...`);
  try {
    await watcher.close();
    await waitForIdle();
    logger.info('Watcher cerrado correctamente');
    process.exit(0);
  } catch (err) {
    logger.error(`Error al cerrar el watcher: ${err.message}`);
    process.exit(1);
  }
}

process.on('SIGINT', () => {
  shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
