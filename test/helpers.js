const fs = require('fs-extra');
const os = require('os');
const path = require('path');

function createTempEnv(prefix = 'file-organizer-') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const inputDir = path.join(root, 'input');
  const outputDir = path.join(root, 'output');
  const logDir = path.join(root, 'logs');

  fs.ensureDirSync(inputDir);
  fs.ensureDirSync(outputDir);
  fs.ensureDirSync(logDir);

  process.env.INPUT_DIR = inputDir;
  process.env.OUTPUT_DIR = outputDir;
  process.env.LOG_DIR = logDir;
  process.env.ALLOWED_EXTENSIONS = '';
  process.env.BLOCKED_EXTENSIONS = '.tmp,.part,.crdownload';
  process.env.IGNORED_PREFIXES = '~,.';
  process.env.MAX_AGE_DAYS = '0';
  process.env.CHOKIDAR_STABILITY_MS = '50';

  return { root, inputDir, outputDir, logDir };
}

async function waitFor(predicate, { timeout = 5000, interval = 40 } = {}) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  throw new Error(`Tiempo de espera agotado (${timeout} ms)`);
}

module.exports = { createTempEnv, waitFor };
