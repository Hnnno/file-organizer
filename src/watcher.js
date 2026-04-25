const chokidar = require('chokidar');
const path = require('path');
const logger = require('./utils/logger');
const { processFile } = require('./tasks/fileProcessor');

const INPUT_DIR = process.env.INPUT_DIR || './input';

function startWatcher() {
  const watcher = chokidar.watch(INPUT_DIR, {
    ignored: /(^|[\/\\])\../, // ignorar archivos ocultos
    persistent: true,
    ignoreInitial: false,     // procesar archivos ya existentes al iniciar
    awaitWriteFinish: {       // esperar a que el archivo termine de escribirse
      stabilityThreshold: 1000,
      pollInterval: 100,
    },
  });

  watcher
    .on('add', (filePath) => {
      logger.info(`📄 Archivo detectado: ${path.basename(filePath)}`);
      processFile(filePath);
    })
    .on('error', (error) => {
      logger.error(`Error en el watcher: ${error.message}`);
    })
    .on('ready', () => {
      logger.info('✅ Watcher listo y escuchando cambios...');
    });
}

module.exports = { startWatcher };
