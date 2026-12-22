const fs = require('fs');
const path = require('path');
const fse = require('fs-extra');
const logger = require('../utils/logger');
const { matchesFilter } = require('../utils/filters');
const { getExtensionInfo } = require('../utils/extensions');
const { getPaths, isPathInside, isSameOrInside } = require('../config');

let processingChain = Promise.resolve();

function enqueue(task) {
  const run = processingChain.then(task, task);
  processingChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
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
    await fs.promises.unlink(srcPath);
  } catch (err) {
    if (err.code !== 'EXDEV') {
      throw err;
    }
    await fse.move(srcPath, destPath, { overwrite: false });
  }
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

  try {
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

async function walkDirectory(dirPath) {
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

    if (entry.name.startsWith('.')) {
      continue;
    }

    if (entry.isSymbolicLink()) {
      logger.warn(`⏭️  Ignorado (symlink): ${entry.name}`);
      continue;
    }

    if (entry.isDirectory()) {
      await walkDirectory(fullPath);
      continue;
    }

    if (entry.isFile()) {
      await processFileNow(fullPath);
    }
  }
}

function processFile(filePath) {
  return enqueue(() => processFileNow(filePath));
}

function processDirectory(dirPath) {
  return enqueue(() => walkDirectory(dirPath));
}

module.exports = {
  processFile,
  processDirectory,
  resolveConflict,
  inspectRegularFile,
};
