const chokidar = require('chokidar');
const path = require('path');
const logger = require('./utils/logger');
const { processWhenStable, processDirectory } = require('./tasks/fileProcessor');
const { getPaths, isSameOrInside, assertSafeDirectories, ensureRuntimeDirs } = require('./config');

function shouldIgnore(watchPath) {
  const { inputDir, outputDir, logDir } = getPaths();
  const resolved = path.resolve(watchPath);

  if (isSameOrInside(outputDir, resolved) || isSameOrInside(logDir, resolved)) {
    return true;
  }

  const relative = path.relative(path.resolve(inputDir), resolved);
  if (!relative) {
    return false;
  }

  if (relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative)) {
    return false;
  }

  return relative.split(path.sep).some((segment) => segment.startsWith('.'));
}

function startWatcher() {
  assertSafeDirectories();
  ensureRuntimeDirs();

  const { inputDir } = getPaths();
  const stabilityFromEnv = Number(process.env.CHOKIDAR_STABILITY_MS);
  const stabilityThreshold = Number.isFinite(stabilityFromEnv) && stabilityFromEnv >= 0
    ? stabilityFromEnv
    : 1000;

  const watcher = chokidar.watch(inputDir, {
    ignored: shouldIgnore,
    persistent: true,
    ignoreInitial: false,
    followSymlinks: false,
    awaitWriteFinish: {
      stabilityThreshold,
      pollInterval: 100,
    },
  });

  watcher
    .on('add', (filePath) => {
      logger.info(`📄 Archivo detectado: ${path.basename(filePath)}`);
      processWhenStable(filePath);
    })
    .on('change', (filePath) => {
      logger.info(`📄 Archivo modificado: ${path.basename(filePath)}`);
      processWhenStable(filePath);
    })
    .on('addDir', (dirPath) => {
      if (path.resolve(dirPath) === path.resolve(inputDir)) {
        return;
      }
      logger.info(`📁 Carpeta detectada: ${path.basename(dirPath)}`);
      processDirectory(dirPath);
    })
    .on('error', (error) => {
      logger.error(`Error en el watcher: ${error.message}`);
    })
    .on('ready', () => {
      logger.info('✅ Watcher listo y escuchando cambios...');
    });

  return watcher;
}

module.exports = { startWatcher, shouldIgnore };
