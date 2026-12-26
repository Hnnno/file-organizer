const path = require('path');

const COMPOUND_EXTENSIONS = ['.tar.gz', '.tar.bz2', '.tar.xz'];

function getExtensionInfo(fileName) {
  const lower = fileName.toLowerCase();

  for (const compound of COMPOUND_EXTENSIONS) {
    if (lower === compound) {
      return {
        ext: '',
        folder: 'sin_extension',
        suffix: '',
        base: fileName,
      };
    }

    if (fileName.length > compound.length && lower.endsWith(compound)) {
      const suffix = fileName.slice(fileName.length - compound.length);
      return {
        ext: compound,
        folder: compound.slice(1),
        suffix,
        base: fileName.slice(0, fileName.length - compound.length),
      };
    }
  }

  const suffix = path.extname(fileName);
  const ext = suffix.toLowerCase();
  if (!ext || ext === '.') {
    return {
      ext: '',
      folder: 'sin_extension',
      suffix: '',
      base: fileName,
    };
  }

  return {
    ext,
    folder: ext.slice(1),
    suffix,
    base: path.basename(fileName, suffix),
  };
}

module.exports = { COMPOUND_EXTENSIONS, getExtensionInfo };
