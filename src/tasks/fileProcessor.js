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

let stabilityWork = Promise.resolve();

async function waitForIdle() {
  for (;;) {
    const currentWalk = walkChain;
    const currentProcessing = processingChain;
    const currentStability = stabilityWork;
    await Promise.all([currentWalk, currentProcessing, currentStability]);

    if (
      currentWalk === walkChain
      && currentProcessing === processingChain
      && currentStability === stabilityWork
      && inFlightStability.size === 0
    ) {
      pendingRerun.clear();
      return;
    }

    await sleep(0);
  }
}

function getWriteFinishOptions() {
  const stabilityFromEnv = Number(process.env.CHOKIDAR_STABILITY_MS);
  const timeoutFromEnv = Number(process.env.FILE_STABLE_TIMEOUT_MS);
  const stabilityThreshold = Number.isFinite(stabilityFromEnv) && stabilityFromEnv >= 0
    ? stabilityFromEnv
    : 1000;
  const configuredTimeout = Number.isFinite(timeoutFromEnv) && timeoutFromEnv >= 0
    ? timeoutFromEnv
    : 30000;
  const pollInterval = 100;
  const timeoutMs = Math.max(configuredTimeout, stabilityThreshold + pollInterval);
  return { stabilityThreshold, pollInterval, timeoutMs };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readRegularStats(filePath) {
  try {
    const stats = await fs.promises.lstat(filePath);
    if (stats.isSymbolicLink() || !stats.isFile()) {
      return null;
    }
    return { size: stats.size, mtimeMs: stats.mtimeMs };
  } catch (err) {
    if (err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

function sameSnapshot(left, right) {
  return Boolean(left && right && left.size === right.size && left.mtimeMs === right.mtimeMs);
}

async function waitForStableFile(filePath, deadline) {
  const { stabilityThreshold, pollInterval, timeoutMs } = getWriteFinishOptions();
  if (stabilityThreshold === 0) {
    return readRegularStats(filePath);
  }

  const limit = Number.isFinite(deadline) ? deadline : Date.now() + timeoutMs;
  let previous = null;
  let stableSince = null;

  while (true) {
    const snapshot = await readRegularStats(filePath);
    if (!snapshot) {
      return null;
    }

    const now = Date.now();
    if (sameSnapshot(previous, snapshot)) {
      if (stableSince !== null && now - stableSince >= stabilityThreshold) {
        return snapshot;
      }
    } else {
      stableSince = now;
    }

    previous = snapshot;

    if (now >= limit) {
      logger.warn(`⏭️  Tiempo de espera agotado esperando estabilidad: ${path.basename(filePath)}`);
      return null;
    }

    await sleep(Math.min(pollInterval, Math.max(0, limit - now)));
  }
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

async function moveExclusive(srcPath, destPath, expectedSnapshot) {
  const beforeMove = await readRegularStats(srcPath);
  if (!beforeMove || (expectedSnapshot && !sameSnapshot(expectedSnapshot, beforeMove))) {
    const err = new Error('source changed before move');
    err.code = 'ECHANGED';
    throw err;
  }

  let copied = false;
  try {
    await fs.promises.link(srcPath, destPath);
  } catch (err) {
    if (isNameConflict(err) || err.code === 'ENOENT') {
      throw err;
    }

    try {
      await fs.promises.copyFile(srcPath, destPath, fs.constants.COPYFILE_EXCL);
      copied = true;
    } catch (copyErr) {
      if (isNameConflict(copyErr) || copyErr.code === 'ENOENT') {
        throw copyErr;
      }
      await fse.move(srcPath, destPath, { overwrite: false });
      return;
    }
  }

  if (copied) {
    const afterCopy = await readRegularStats(srcPath);
    const destSnapshot = await readRegularStats(destPath);
    if (!sameSnapshot(beforeMove, afterCopy) || !destSnapshot || destSnapshot.size !== afterCopy.size) {
      await fs.promises.unlink(destPath).catch(() => {});
      const err = new Error('source changed during copy');
      err.code = 'ECHANGED';
      throw err;
    }
  }

  await fs.promises.unlink(srcPath);
}

async function moveWithRetry(srcPath, destDir, fileName, expectedSnapshot) {
  const { suffix, base } = getExtensionInfo(fileName);
  let attempt = 0;

  while (attempt < 1000) {
    const preferredPath = attempt === 0
      ? path.join(destDir, fileName)
      : path.join(destDir, `${base}_${attempt}${suffix}`);
    const candidatePath = await resolveConflict(preferredPath);

    try {
      await moveExclusive(srcPath, candidatePath, expectedSnapshot);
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

async function processFileNow(filePath, expectedSnapshot) {
  const fileName = path.basename(filePath);

  try {
    const inspection = await inspectRegularFile(filePath);

    if (!inspection.ok) {
      if (!inspection.skip) {
        logger.warn(`⏭️  Ignorado (${inspection.reason}): ${fileName}`);
      }
      return { changed: false };
    }

    const currentSnapshot = await readRegularStats(filePath);
    if (!currentSnapshot) {
      return { changed: false };
    }
    if (expectedSnapshot && !sameSnapshot(expectedSnapshot, currentSnapshot)) {
      return { changed: true };
    }

    const filterResult = matchesFilter(filePath);
    if (!filterResult.allowed) {
      logger.warn(`⏭️  Ignorado (${filterResult.reason}): ${fileName}`);
      return { changed: false };
    }

    const { outputDir } = getPaths();
    const { folder } = getExtensionInfo(fileName);
    const destDir = path.join(outputDir, folder);

    await fse.ensureDir(destDir);

    const latestSnapshot = await readRegularStats(filePath);
    if (!sameSnapshot(currentSnapshot, latestSnapshot)) {
      return { changed: true };
    }

    const finalPath = await moveWithRetry(filePath, destDir, fileName, latestSnapshot);
    logger.info(`✅ Movido → ${path.relative(getPaths().projectRoot, finalPath)}`);
    return { changed: false };
  } catch (err) {
    if (err.code === 'ENOENT') {
      return { changed: false };
    }
    if (err.code === 'ECHANGED') {
      return { changed: true };
    }
    logger.error(`❌ Error procesando ${fileName}: ${err.message}`);
    return { changed: false };
  }
}

const inFlightStability = new Map();
const pendingRerun = new Set();

async function processWhenStable(filePath) {
  const key = path.resolve(filePath);
  if (inFlightStability.has(key)) {
    pendingRerun.add(key);
    return inFlightStability.get(key);
  }

  const run = (async () => {
    try {
      do {
        pendingRerun.delete(key);
        try {
          const { timeoutMs } = getWriteFinishOptions();
          const deadline = Date.now() + timeoutMs;
          let settled = false;

          while (Date.now() < deadline) {
            const snapshot = await waitForStableFile(filePath, deadline);
            if (!snapshot) {
              settled = true;
              break;
            }

            const result = await processFile(filePath, snapshot);
            if (!result || !result.changed) {
              settled = true;
              break;
            }
          }

          if (!settled && !pendingRerun.has(key)) {
            logger.warn(`⏭️  El archivo cambió mientras esperaba para moverse: ${path.basename(filePath)}`);
          }
        } catch (err) {
          logger.error(`❌ Error esperando estabilidad de ${path.basename(filePath)}: ${err.message}`);
        }
      } while (pendingRerun.has(key));
    } finally {
      inFlightStability.delete(key);
    }
  })();

  inFlightStability.set(key, run);
  stabilityWork = Promise.all([stabilityWork, run]).then(
    () => undefined,
    () => undefined
  );
  return run;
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
        await processWhenStable(fullPath);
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

function processFile(filePath, expectedSnapshot) {
  return enqueue(() => processFileNow(filePath, expectedSnapshot));
}

function processDirectory(dirPath) {
  return enqueueWalk(() => walkDirectory(dirPath));
}

module.exports = {
  processFile,
  processDirectory,
  processWhenStable,
  resolveConflict,
  inspectRegularFile,
  waitForIdle,
  waitForStableFile,
};
