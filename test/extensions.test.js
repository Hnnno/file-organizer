const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { getExtensionInfo } = require('../src/utils/extensions');

describe('compound extensions', () => {
  it('clasifica .tar.gz, .tar.bz2 y .tar.xz', () => {
    assert.equal(getExtensionInfo('backup.tar.gz').folder, 'tar.gz');
    assert.equal(getExtensionInfo('backup.tar.bz2').folder, 'tar.bz2');
    assert.equal(getExtensionInfo('backup.tar.xz').folder, 'tar.xz');
    assert.equal(getExtensionInfo('BACKUP.TAR.GZ').ext, '.tar.gz');
  });

  it('conserva el nombre base para resolver conflictos', () => {
    const info = getExtensionInfo('backup.tar.gz');
    assert.equal(info.base, 'backup');
    assert.equal(info.suffix, '.tar.gz');
  });

  it('usa sin_extension cuando no hay extensión', () => {
    assert.equal(getExtensionInfo('README').folder, 'sin_extension');
  });

  it('trata un punto final como archivo sin extensión', () => {
    assert.deepEqual(getExtensionInfo('archivo.'), {
      ext: '',
      folder: 'sin_extension',
      suffix: '',
      base: 'archivo.',
    });
    assert.deepEqual(getExtensionInfo('README.'), {
      ext: '',
      folder: 'sin_extension',
      suffix: '',
      base: 'README.',
    });
  });

  it('trata un nombre igual a una extensión compuesta como sin extensión', () => {
    assert.deepEqual(getExtensionInfo('.tar.gz'), {
      ext: '',
      folder: 'sin_extension',
      suffix: '',
      base: '.tar.gz',
    });
    assert.equal(getExtensionInfo('.tar.bz2').folder, 'sin_extension');
    assert.equal(getExtensionInfo('.TAR.XZ').ext, '');
  });
});
