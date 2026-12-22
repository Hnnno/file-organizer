const fs = require('fs');
const path = require('path');
const fse = require('fs-extra');
const logger = require('../utils/logger');
const { matchesFilter } = require('../utils/filters');
const { getExtensionInfo } = require('../utils/extensions');
const { getPaths, isPathInside, isSameOrInside } = require('../config');

let processingChain = Promise.resolve();
let walkChain = Promise.resolve();

function enqueue(task) {
  const run = processingChain.then(task, task);
  processingChain = run.then(
    () => undefined,
    (err) => {
      logger.error(`Error en la cola de procesamiento: ${err.message}`);
    }
  );
  return run;
}

function enqueueWalk(task) {
  const run = walkChain.then(task, task);
  walkChain = run.then(
    () => undefined,
    (err) => {
      logger.error(`Error recorriendo carpetas: ${err.message}`);
    }
  );
  return run;
}

function waitForIdle() {
  return Promise.all([walkChain, processingChain]).then(() => undefined);
}

function getWriteFinishOptions() {
  const stabilityFromEnv = Number(process.env.CHOKIDAR_STABILITY_MS);
  const timeoutFromEnv = Number(process.env.FILE_STABLE_TIMEOUT_MS);
  const stabilityThreshold = Number.isFinite(stabilityFromEnv) && stabilityFromEnv >= 0
    ? stabilityFromEnv
    : 1000;
  const timeoutMs = Number.isFinite(timeoutFromEnv) && timeoutFromEnv >= 0
    ? timeoutFromEnv
    : 30000;
  return { stabilityThreshold, pollInterval: 100, timeoutMs };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForStableFile(filePath) {
  const { stabilityThreshold, pollInterval, timeoutMs } = getWriteFinishOptions();
  if (stabilityThreshold === 0) {
    return true;
  }

  const startedAt = Date.now();
  let previous = null;
  let stableFor = 0;

  while (stableFor < stabilityThreshold) {
    if (Date.now() - startedAt >= timeoutMs) {
      logger.warn(`⏭️  Tiempo de espera agotado esperando estabilidad: ${path.basename(filePath)}`);
      return false;
    }

    let stats;
    try {
      stats = await fs.promises.lstat(filePath);
    } catch (err) {
      if (err.code === 'ENOENT') {
        return false;
      }
      throw err;
    }

    if (stats.isSymbolicLink() || !stats.isFile()) {
      return false;
    }

    if (previous && previous.size === stats.size && previous.mtimeMs === stats.mtimeMs) {
      stableFor += pollInterval;
    } else {
      stableFor = 0;
    }

    previous = stats;
    if (stableFor < stabilityThreshold) {
      await sleep(pollInterval);
    }
  }

  return true;
}

async function inspectRegularFile(filePath) {
  const { inputDir, outputDir, logDir } = getPaths();

  let stats;
  try {
    stats = await fs.promises.lstat(filePath);
  } catch (err) {
    if (err.code === 'ENOENT') {
      return { ok: false, skip: true };
    }
    throw err;
  }

  if (stats.isSymbolicLink() || !stats.isFile()) {
    return { ok: false, reason: 'no es un archivo regular' };
  }

  const resolvedPath = path.resolve(filePath);
  if (isSameOrInside(outputDir, resolvedPath) || isSameOrInside(logDir, resolvedPath)) {
    return { ok: false, reason: 'está dentro de OUTPUT_DIR o LOG_DIR' };
  }

  const realInput = await fs.promises.realpath(inputDir);
  const realFile = await fs.promises.realpath(filePath);
  if (!isPathInside(realInput, realFile)) {
    return { ok: false, reason: 'resuelve fuera de INPUT_DIR' };
  }

  return { ok: true };
}

async function resolveConflict(destPath) {
  if (!(await fse.pathExists(destPath))) return destPath;

  const dir = path.dirname(destPath);
  const fileName = path.basename(destPath);
  const { base, suffix } = getExtensionInfo(fileName);

  let i = 1;
  let newPath;
  do {
    newPath = path.join(dir, `${base}_${i}${suffix}`);
    i++;
  } while (await fse.pathExists(newPath));

  return newPath;
}

function isNameConflict(err) {
  return err.code === 'EEXIST' || err.message === 'dest already exists.';
}

async function moveExclusive(srcPath, destPath) {
  try {
    await fs.promises.link(srcPath, destPath);
  } catch (err) {
    if (isNameConflict(err) || err.code === 'ENOENT') {
      throw err;
    }

    try {
      await fs.promises.copyFile(srcPath, destPath, fs.constants.COPYFILE_EXCL);
    } catch (copyErr) {
      if (isNameConflict(copyErr) || copyErr.code === 'ENOENT') {
        throw copyErr;
      }
      await fse.move(srcPath, destPath, { overwrite: false });
      return;
    }
  }

  await fs.promises.unlink(srcPath);
}

async function moveWithRetry(srcPath, destDir, fileName) {
  const { suffix, base } = getExtensionInfo(fileName);
  let attempt = 0;

  while (attempt < 1000) {
    const preferredPath = attempt === 0
      ? path.join(destDir, fileName)
      : path.join(destDir, `${base}_${attempt}${suffix}`);
    const candidatePath = await resolveConflict(preferredPath);

    try {
      await moveExclusive(srcPath, candidatePath);
      return candidatePath;
    } catch (err) {
      if (isNameConflict(err)) {
        attempt += 1;
        continue;
      }
      throw err;
    }
  }

  throw new Error(`No se pudo resolver un nombre libre para ${fileName}`);
}

async function processFileNow(filePath) {
  const fileName = path.basename(filePath);

  try {
    const inspection = await inspectRegularFile(filePath);

    if (!inspection.ok) {
      if (!inspection.skip) {
        logger.warn(`⏭️  Ignorado (${inspection.reason}): ${fileName}`);
      }
      return;
    }

    const filterResult = matchesFilter(filePath);
    if (!filterResult.allowed) {
      logger.warn(`⏭️  Ignorado (${filterResult.reason}): ${fileName}`);
      return;
    }

    const { outputDir } = getPaths();
    const { folder } = getExtensionInfo(fileName);
    const destDir = path.join(outputDir, folder);

    await fse.ensureDir(destDir);
    const finalPath = await moveWithRetry(filePath, destDir, fileName);
    logger.info(`✅ Movido → ${path.relative(getPaths().projectRoot, finalPath)}`);
  } catch (err) {
    if (err.code === 'ENOENT') {
      return;
    }
    logger.error(`❌ Error procesando ${fileName}: ${err.message}`);
  }
}

async function collectRegularFiles(dirPath, files) {
  const { inputDir, outputDir, logDir } = getPaths();
  const resolvedDir = path.resolve(dirPath);

  if (isSameOrInside(outputDir, resolvedDir) || isSameOrInside(logDir, resolvedDir)) {
    return;
  }

  let dirStats;
  try {
    dirStats = await fs.promises.lstat(resolvedDir);
  } catch (err) {
    if (err.code === 'ENOENT') return;
    throw err;
  }

  if (dirStats.isSymbolicLink() || !dirStats.isDirectory()) {
    logger.warn(`⏭️  Ignorado (no es un directorio regular): ${resolvedDir}`);
    return;
  }

  const realInput = await fs.promises.realpath(inputDir);
  const realDir = await fs.promises.realpath(resolvedDir);
  if (realDir !== realInput && !isPathInside(realInput, realDir)) {
    logger.warn(`⏭️  Ignorado (directorio fuera de INPUT_DIR): ${resolvedDir}`);
    return;
  }

  const entries = await fs.promises.readdir(resolvedDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(resolvedDir, entry.name);

    try {
      if (entry.name.startsWith('.')) {
        continue;
      }

      if (entry.isSymbolicLink()) {
        logger.warn(`⏭️  Ignorado (symlink): ${entry.name}`);
        continue;
      }

      if (entry.isDirectory()) {
        await collectRegularFiles(fullPath, files);
        continue;
      }

      if (entry.isFile()) {
        files.push(fullPath);
      }
    } catch (err) {
      if (err.code === 'ENOENT') {
        continue;
      }
      logger.error(`❌ Error procesando ${entry.name}: ${err.message}`);
    }
  }
}

async function walkDirectory(dirPath) {
  const resolvedDir = path.resolve(dirPath);

  try {
    const files = [];
    await collectRegularFiles(resolvedDir, files);

    await Promise.all(files.map(async (fullPath) => {
      try {
        const stable = await waitForStableFile(fullPath);
        if (stable) {
          await processFile(fullPath);
        }
      } catch (err) {
        if (err.code === 'ENOENT') {
          return;
        }
        logger.error(`❌ Error procesando ${path.basename(fullPath)}: ${err.message}`);
      }
    }));
  } catch (err) {
    if (err.code === 'ENOENT') {
      return;
    }
    logger.error(`❌ Error recorriendo ${resolvedDir}: ${err.message}`);
  }
}

function processFile(filePath) {
  return enqueue(() => processFileNow(filePath));
}

function processDirectory(dirPath) {
  return enqueueWalk(() => walkDirectory(dirPath));
}

module.exports = {
  processFile,
  processDirectory,
  resolveConflict,
  inspectRegularFile,
  waitForIdle,
  waitForStableFile,
};
