const fs = require('fs');
const path = require('path');
const fse = require('fs-extra');

const PROJECT_ROOT = path.resolve(__dirname, '..');

require('dotenv').config({ path: path.join(PROJECT_ROOT, '.env') });

function resolveFromRoot(value, fallback) {
  const raw = (value && String(value).trim()) || fallback;
  return path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(PROJECT_ROOT, raw);
}

function parseNonNegativeNumber(raw, defaultValue) {
  if (raw === undefined || raw === null) {
    return defaultValue;
  }

  const trimmed = String(raw).trim();
  if (trimmed === '') {
    return defaultValue;
  }

  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) {
    return defaultValue;
  }

  return value;
}

function getPaths() {
  return {
    projectRoot: PROJECT_ROOT,
    inputDir: resolveFromRoot(process.env.INPUT_DIR, './input'),
    outputDir: resolveFromRoot(process.env.OUTPUT_DIR, './output'),
    logDir: resolveFromRoot(process.env.LOG_DIR, './logs'),
  };
}

function canonicalize(targetPath) {
  const resolved = path.resolve(targetPath);
  try {
    return fs.realpathSync(resolved);
  } catch {
    return resolved;
  }
}

function isSameOrInside(parentPath, childPath) {
  const parent = path.resolve(parentPath);
  const child = path.resolve(childPath);
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

function isPathInside(parentPath, childPath) {
  const parent = path.resolve(parentPath);
  const child = path.resolve(childPath);
  const relative = path.relative(parent, child);
  return relative !== '' && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative);
}

function assertSafeDirectories() {
  const { inputDir, outputDir, logDir } = getPaths();
  const inputReal = canonicalize(inputDir);
  const outputReal = canonicalize(outputDir);
  const logReal = canonicalize(logDir);

  if (isSameOrInside(inputReal, outputReal) || isSameOrInside(inputDir, outputDir)) {
    throw new Error(
      `Configuración inválida: OUTPUT_DIR (${outputDir}) no puede ser igual ni estar dentro de INPUT_DIR (${inputDir}).`
    );
  }

  if (isSameOrInside(inputReal, logReal) || isSameOrInside(inputDir, logDir)) {
    throw new Error(
      `Configuración inválida: LOG_DIR (${logDir}) no puede ser igual ni estar dentro de INPUT_DIR (${inputDir}).`
    );
  }
}

function ensureRuntimeDirs() {
  const { inputDir, outputDir, logDir } = getPaths();
  fse.ensureDirSync(inputDir);
  fse.ensureDirSync(outputDir);
  fse.ensureDirSync(logDir);
}

module.exports = {
  PROJECT_ROOT,
  getPaths,
  canonicalize,
  isSameOrInside,
  isPathInside,
  assertSafeDirectories,
  ensureRuntimeDirs,
  parseNonNegativeNumber,
};
