const fs = require('fs');
const path = require('path');
const logger = require('./logger');
const { getExtensionInfo } = require('./extensions');

const DEFAULT_BLOCKED_EXTENSIONS = ['.tmp', '.part', '.crdownload'];
const DEFAULT_IGNORED_PREFIXES = ['~', '.'];

let invalidMaxAgeWarned = false;

function normalizeExtension(ext) {
  const trimmed = String(ext).trim().toLowerCase();
  if (!trimmed || trimmed === '.') return '';
  const withDot = trimmed.startsWith('.') ? trimmed : `.${trimmed}`;
  if (withDot === '.' || withDot.slice(1).trim() === '') return '';
  return withDot;
}

function parseExtensionList(raw, defaultsWhenUndefined) {
  if (raw === undefined) {
    return defaultsWhenUndefined ? [...defaultsWhenUndefined] : [];
  }

  return raw
    .split(',')
    .map(normalizeExtension)
    .filter(Boolean);
}

function parseIgnoredPrefixes(raw) {
  if (raw === undefined) {
    return [...DEFAULT_IGNORED_PREFIXES];
  }

  return raw
    .split(',')
    .map((prefix) => prefix.trim())
    .filter(Boolean);
}

function parseMaxAgeDays(raw) {
  if (raw === undefined || String(raw).trim() === '') {
    return 0;
  }

  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    if (!invalidMaxAgeWarned) {
      logger.warn(`MAX_AGE_DAYS inválido ("${raw}"). Se usará 0 (filtro de antigüedad desactivado).`);
      invalidMaxAgeWarned = true;
    }
    return 0;
  }

  return value;
}

function getFilterConfig() {
  return {
    allowedExtensions: parseExtensionList(process.env.ALLOWED_EXTENSIONS, []),
    blockedExtensions: parseExtensionList(process.env.BLOCKED_EXTENSIONS, DEFAULT_BLOCKED_EXTENSIONS),
    ignoredPrefixes: parseIgnoredPrefixes(process.env.IGNORED_PREFIXES),
    maxAgeDays: parseMaxAgeDays(process.env.MAX_AGE_DAYS),
  };
}

function matchesFilter(filePath) {
  const fileName = path.basename(filePath);
  const { ext } = getExtensionInfo(fileName);
  const { allowedExtensions, blockedExtensions, ignoredPrefixes, maxAgeDays } = getFilterConfig();

  for (const prefix of ignoredPrefixes) {
    if (fileName.startsWith(prefix)) {
      return { allowed: false, reason: `nombre empieza con "${prefix}"` };
    }
  }

  if (ext && blockedExtensions.includes(ext)) {
    return { allowed: false, reason: `extensión bloqueada (${ext})` };
  }

  if (allowedExtensions.length > 0 && !allowedExtensions.includes(ext)) {
    return { allowed: false, reason: `extensión no permitida (${ext || 'sin extensión'})` };
  }

  if (maxAgeDays > 0) {
    try {
      const stats = fs.lstatSync(filePath);
      const ageMs = Date.now() - stats.mtimeMs;
      const ageDays = ageMs / (1000 * 60 * 60 * 24);
      if (ageDays > maxAgeDays) {
        return { allowed: false, reason: `archivo demasiado antiguo (${Math.floor(ageDays)} días)` };
      }
    } catch {
      // Si no se puede leer, dejar pasar
    }
  }

  return { allowed: true };
}

module.exports = {
  matchesFilter,
  getFilterConfig,
  normalizeExtension,
  parseMaxAgeDays,
};
