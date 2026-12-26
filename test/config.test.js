const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs-extra');
const path = require('path');
const { createTempEnv } = require('./helpers');

const env = createTempEnv('fo-config-');
const { assertSafeDirectories, getPaths, PROJECT_ROOT, parseNonNegativeNumber } = require('../src/config');

describe('config', () => {
  after(async () => {
    await fs.remove(env.root);
  });

  it('resuelve rutas relativas respecto de la raíz del proyecto', () => {
    process.env.INPUT_DIR = './input';
    process.env.OUTPUT_DIR = './output';
    process.env.LOG_DIR = './logs';

    const paths = getPaths();
    assert.equal(paths.inputDir, path.resolve(PROJECT_ROOT, 'input'));
    assert.equal(paths.outputDir, path.resolve(PROJECT_ROOT, 'output'));
    assert.equal(paths.logDir, path.resolve(PROJECT_ROOT, 'logs'));

    process.env.INPUT_DIR = env.inputDir;
    process.env.OUTPUT_DIR = env.outputDir;
    process.env.LOG_DIR = env.logDir;
  });

  it('rechaza OUTPUT_DIR igual o anidado dentro de INPUT_DIR', () => {
    process.env.OUTPUT_DIR = env.inputDir;
    assert.throws(() => assertSafeDirectories(), /OUTPUT_DIR/);

    process.env.OUTPUT_DIR = path.join(env.inputDir, 'organizado');
    fs.ensureDirSync(process.env.OUTPUT_DIR);
    assert.throws(() => assertSafeDirectories(), /OUTPUT_DIR/);

    process.env.OUTPUT_DIR = env.outputDir;
  });

  it('rechaza LOG_DIR igual o anidado dentro de INPUT_DIR', () => {
    process.env.LOG_DIR = path.join(env.inputDir, 'logs');
    fs.ensureDirSync(process.env.LOG_DIR);
    assert.throws(() => assertSafeDirectories(), /LOG_DIR/);
    process.env.LOG_DIR = env.logDir;
  });

  it('acepta directorios hermanos fuera de INPUT_DIR', () => {
    assert.doesNotThrow(() => assertSafeDirectories());
  });

  it('usa el valor por defecto si el número de entorno está vacío o tiene solo espacios', () => {
    assert.equal(parseNonNegativeNumber(undefined, 1000), 1000);
    assert.equal(parseNonNegativeNumber('', 1000), 1000);
    assert.equal(parseNonNegativeNumber('   ', 30000), 30000);
    assert.equal(parseNonNegativeNumber('0', 1000), 0);
    assert.equal(parseNonNegativeNumber('  0  ', 30000), 0);
    assert.equal(parseNonNegativeNumber('250', 1000), 250);
    assert.equal(parseNonNegativeNumber('-1', 1000), 1000);
    assert.equal(parseNonNegativeNumber('no-es-numero', 30000), 30000);
  });
});
