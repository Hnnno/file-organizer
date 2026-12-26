const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs-extra');
const path = require('path');
const { createTempEnv } = require('./helpers');

const env = createTempEnv('fo-filters-');
const { matchesFilter, getFilterConfig, normalizeExtension } = require('../src/utils/filters');

describe('filters', () => {
  after(async () => {
    await fs.remove(env.root);
  });

  it('normaliza extensiones a minúsculas y con punto inicial', () => {
    assert.equal(normalizeExtension('PDF'), '.pdf');
    assert.equal(normalizeExtension('.JpG'), '.jpg');
  });

  it('descarta un punto suelto como extensión inválida', () => {
    assert.equal(normalizeExtension('.'), '');
    assert.equal(normalizeExtension('  .  '), '');
    process.env.ALLOWED_EXTENSIONS = '.,pdf';
    assert.deepEqual(getFilterConfig().allowedExtensions, ['.pdf']);
    process.env.ALLOWED_EXTENSIONS = '';
  });

  it('acepta ALLOWED_EXTENSIONS sin punto inicial', () => {
    process.env.ALLOWED_EXTENSIONS = 'pdf,docx';
    const filePath = path.join(env.inputDir, 'informe.pdf');
    fs.writeFileSync(filePath, 'ok');
    assert.equal(matchesFilter(filePath).allowed, true);

    const other = path.join(env.inputDir, 'foto.jpg');
    fs.writeFileSync(other, 'ok');
    assert.equal(matchesFilter(other).allowed, false);
    process.env.ALLOWED_EXTENSIONS = '';
  });

  it('usa bloqueos por defecto solo cuando BLOCKED_EXTENSIONS es undefined', () => {
    delete process.env.BLOCKED_EXTENSIONS;
    assert.deepEqual(getFilterConfig().blockedExtensions, ['.tmp', '.part', '.crdownload']);

    process.env.BLOCKED_EXTENSIONS = '';
    assert.deepEqual(getFilterConfig().blockedExtensions, []);

    const tmpFile = path.join(env.inputDir, 'parcial.tmp');
    fs.writeFileSync(tmpFile, 'x');
    assert.equal(matchesFilter(tmpFile).allowed, true);

    process.env.BLOCKED_EXTENSIONS = '.tmp,.part,.crdownload';
    assert.equal(matchesFilter(tmpFile).allowed, false);
  });

  it('normaliza BLOCKED_EXTENSIONS escritas sin punto', () => {
    process.env.BLOCKED_EXTENSIONS = 'tmp,part';
    assert.deepEqual(getFilterConfig().blockedExtensions, ['.tmp', '.part']);
    process.env.BLOCKED_EXTENSIONS = '.tmp,.part,.crdownload';
  });

  it('filtra strings vacíos en IGNORED_PREFIXES', () => {
    process.env.IGNORED_PREFIXES = '~,.,,';
    const config = getFilterConfig();
    assert.deepEqual(config.ignoredPrefixes, ['~', '.']);

    const filePath = path.join(env.inputDir, 'visible.txt');
    fs.writeFileSync(filePath, 'ok');
    assert.equal(matchesFilter(filePath).allowed, true);
    process.env.IGNORED_PREFIXES = '~,.';
  });

  it('trata MAX_AGE_DAYS inválido como 0', () => {
    process.env.MAX_AGE_DAYS = 'no-es-numero';
    assert.equal(getFilterConfig().maxAgeDays, 0);

    process.env.MAX_AGE_DAYS = '-3';
    assert.equal(getFilterConfig().maxAgeDays, 0);

    process.env.MAX_AGE_DAYS = '0';
  });

  it('clasifica extensiones compuestas como .tar.gz', () => {
    process.env.BLOCKED_EXTENSIONS = '.tar.gz';
    const filePath = path.join(env.inputDir, 'backup.tar.gz');
    fs.writeFileSync(filePath, 'gz');
    const result = matchesFilter(filePath);
    assert.equal(result.allowed, false);
    assert.match(result.reason, /\.tar\.gz/);
    process.env.BLOCKED_EXTENSIONS = '.tmp,.part,.crdownload';
  });
});
