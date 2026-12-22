const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs-extra');
const path = require('path');
const { createTempEnv, waitFor } = require('./helpers');

const env = createTempEnv('fo-watcher-');
const hiddenRoot = path.join(env.root, '.descargas');
const hiddenInput = path.join(hiddenRoot, 'inbox');
fs.ensureDirSync(hiddenInput);

const { shouldIgnore, startWatcher } = require('../src/watcher');
const { waitForIdle } = require('../src/tasks/fileProcessor');

describe('watcher', () => {
  let watcher;

  after(async () => {
    if (watcher) {
      await watcher.close();
      await waitForIdle();
    }
    await fs.remove(env.root);
  });

  it('evalúa archivos ocultos solo sobre la ruta relativa a INPUT_DIR', () => {
    process.env.INPUT_DIR = hiddenInput;
    assert.equal(shouldIgnore(path.join(hiddenInput, 'factura.pdf')), false);
    assert.equal(shouldIgnore(path.join(hiddenInput, '.secreto.pdf')), true);
    assert.equal(shouldIgnore(path.join(hiddenInput, '.cache', 'x.pdf')), true);
    process.env.INPUT_DIR = env.inputDir;
  });

  it('ignora explícitamente OUTPUT_DIR y LOG_DIR', () => {
    process.env.OUTPUT_DIR = path.join(env.inputDir, 'salida');
    process.env.LOG_DIR = path.join(env.inputDir, 'registros');
    assert.equal(shouldIgnore(process.env.OUTPUT_DIR), true);
    assert.equal(shouldIgnore(path.join(process.env.OUTPUT_DIR, 'pdf', 'a.pdf')), true);
    assert.equal(shouldIgnore(process.env.LOG_DIR), true);
    process.env.OUTPUT_DIR = env.outputDir;
    process.env.LOG_DIR = env.logDir;
  });

  it('procesa renombres, carpetas movidas y respeta INPUT_DIR oculto', async () => {
    process.env.INPUT_DIR = hiddenInput;
    process.env.OUTPUT_DIR = env.outputDir;
    process.env.LOG_DIR = env.logDir;

    watcher = startWatcher();
    await new Promise((resolve) => watcher.on('ready', resolve));

    const blocked = path.join(hiddenInput, 'borrador.crdownload');
    await fs.writeFile(blocked, 'parcial');
    await waitFor(async () => fs.pathExists(blocked));
    await fs.rename(blocked, path.join(hiddenInput, 'final.pdf'));

    await waitFor(async () => fs.pathExists(path.join(env.outputDir, 'pdf', 'final.pdf')));

    const incoming = path.join(env.root, 'carpeta-movida');
    await fs.ensureDir(incoming);
    await fs.writeFile(path.join(incoming, 'desde-carpeta.txt'), 'hola');
    await fs.move(incoming, path.join(hiddenInput, 'carpeta-movida'));

    await waitFor(async () => fs.pathExists(path.join(env.outputDir, 'txt', 'desde-carpeta.txt')));

    await fs.writeFile(path.join(hiddenInput, '.no-mover.txt'), 'oculto');
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(await fs.pathExists(path.join(hiddenInput, '.no-mover.txt')), true);
    assert.equal(await fs.pathExists(path.join(env.outputDir, 'txt', '.no-mover.txt')), false);
  });
});
