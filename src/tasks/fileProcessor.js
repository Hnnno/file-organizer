const path = require('path');
const fse = require('fs-extra');
const logger = require('../utils/logger');
const { matchesFilter } = require('../utils/filters');

const OUTPUT_DIR = process.env.OUTPUT_DIR || './output';

async function processFile(filePath) {
  const fileName = path.basename(filePath);
  const ext = path.extname(fileName).toLowerCase().replace('.', '') || 'sin_extension';

  // Aplicar filtros antes de procesar
  const filterResult = matchesFilter(filePath);
  if (!filterResult.allowed) {
    logger.warn(`⏭️  Ignorado (${filterResult.reason}): ${fileName}`);
    return;
  }

  // Carpeta destino: output/<extension>/
  const destDir = path.join(OUTPUT_DIR, ext);
  const destPath = path.join(destDir, fileName);

  try {
    await fse.ensureDir(destDir);

    // Si ya existe un archivo con el mismo nombre, agregar sufijo numérico
    const finalPath = await resolveConflict(destPath);

    await fse.move(filePath, finalPath);
    logger.info(`✅ Movido → ${path.relative(process.cwd(), finalPath)}`);
  } catch (err) {
    logger.error(`❌ Error procesando ${fileName}: ${err.message}`);
  }
}

// Si existe conflicto de nombre, agrega _1, _2, etc.
async function resolveConflict(destPath) {
  if (!(await fse.pathExists(destPath))) return destPath;

  const dir = path.dirname(destPath);
  const ext = path.extname(destPath);
  const base = path.basename(destPath, ext);

  let i = 1;
  let newPath;
  do {
    newPath = path.join(dir, `${base}_${i}${ext}`);
    i++;
  } while (await fse.pathExists(newPath));

  return newPath;
}

module.exports = { processFile };
