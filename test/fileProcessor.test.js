const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs-extra');
const path = require('path');
const { createTempEnv } = require('./helpers');

const env = createTempEnv('fo-processor-');
const {
  processFile,
  processDirectory,
  processWhenStable,
  resolveConflict,
  waitForIdle,
  getWriteFinishOptions,
} = require('../src/tasks/fileProcessor');

describe('fileProcessor', () => {
  after(async () => {
    await fs.remove(env.root);
  });

  it('mueve un archivo regular a output/<extensión>', async () => {
    const src = path.join(env.inputDir, 'informe.pdf');
    await fs.writeFile(src, 'pdf');
    await processFile(src);

    assert.equal(await fs.pathExists(src), false);
    assert.equal(await fs.pathExists(path.join(env.outputDir, 'pdf', 'informe.pdf')), true);
  });

  it('resuelve conflictos de nombre con sufijos', async () => {
    const destDir = path.join(env.outputDir, 'txt');
    await fs.ensureDir(destDir);
    const destPath = path.join(destDir, 'nota.txt');
    await fs.writeFile(destPath, 'existente');

    const resolved = await resolveConflict(destPath);
    assert.equal(resolved, path.join(destDir, 'nota_1.txt'));
  });

  it('resuelve conflictos de extensiones compuestas', async () => {
    const destDir = path.join(env.outputDir, 'tar.gz');
    await fs.ensureDir(destDir);
    const destPath = path.join(destDir, 'backup.tar.gz');
    await fs.writeFile(destPath, 'existente');

    const resolved = await resolveConflict(destPath);
    assert.equal(resolved, path.join(destDir, 'backup_1.tar.gz'));
  });

  it('reintenta con el siguiente sufijo si el destino aparece en carrera', async () => {
    const destDir = path.join(env.outputDir, 'md');
    await fs.ensureDir(destDir);
    await fs.writeFile(path.join(destDir, 'carrera.md'), 'previo');

    const src = path.join(env.inputDir, 'carrera.md');
    await fs.writeFile(src, 'nuevo');
    await processFile(src);

    assert.equal(await fs.pathExists(path.join(destDir, 'carrera.md')), true);
    assert.equal(await fs.readFile(path.join(destDir, 'carrera_1.md'), 'utf8'), 'nuevo');
  });

  it('serializa archivos concurrentes con el mismo nombre', async () => {
    const first = path.join(env.inputDir, 'a', 'dup.txt');
    const second = path.join(env.inputDir, 'b', 'dup.txt');
    await fs.ensureDir(path.dirname(first));
    await fs.ensureDir(path.dirname(second));
    await fs.writeFile(first, 'uno');
    await fs.writeFile(second, 'dos');

    await Promise.all([processFile(first), processFile(second)]);

    const destA = path.join(env.outputDir, 'txt', 'dup.txt');
    const destB = path.join(env.outputDir, 'txt', 'dup_1.txt');
    assert.equal(await fs.pathExists(destA), true);
    assert.equal(await fs.pathExists(destB), true);
    assert.equal(await fs.pathExists(first), false);
    assert.equal(await fs.pathExists(second), false);
  });

  it('no mueve symlinks ni archivos fuera de INPUT_DIR', async () => {
    const outside = path.join(env.root, 'secreto.txt');
    await fs.writeFile(outside, 'secreto');
    const linkPath = path.join(env.inputDir, 'enlace.txt');
    await fs.symlink(outside, linkPath);

    await processFile(linkPath);

    assert.equal(await fs.pathExists(outside), true);
    assert.equal(await fs.pathExists(linkPath), true);
    assert.equal(await fs.pathExists(path.join(env.outputDir, 'txt', 'enlace.txt')), false);

    await processFile(outside);
    assert.equal(await fs.pathExists(outside), true);
    assert.equal(await fs.pathExists(path.join(env.outputDir, 'txt', 'secreto.txt')), false);
  });

  it('organiza .tar.gz en la carpeta tar.gz', async () => {
    const src = path.join(env.inputDir, 'datos.tar.gz');
    await fs.writeFile(src, 'archive');
    await processFile(src);
    assert.equal(await fs.pathExists(path.join(env.outputDir, 'tar.gz', 'datos.tar.gz')), true);
  });

  it('mueve archivos con punto final a output/sin_extension', async () => {
    const previousIgnored = process.env.IGNORED_PREFIXES;
    process.env.IGNORED_PREFIXES = '~';

    const src = path.join(env.inputDir, 'archivo.');
    await fs.writeFile(src, 'sin-ext');
    await processFile(src);

    assert.equal(await fs.pathExists(src), false);
    assert.equal(await fs.pathExists(path.join(env.outputDir, 'archivo.')), false);
    assert.equal(await fs.pathExists(path.join(env.outputDir, 'sin_extension', 'archivo.')), true);

    process.env.IGNORED_PREFIXES = previousIgnored;
  });

  it('usa valores por defecto si CHOKIDAR_STABILITY_MS o FILE_STABLE_TIMEOUT_MS están vacíos', () => {
    const previousStability = process.env.CHOKIDAR_STABILITY_MS;
    const previousTimeout = process.env.FILE_STABLE_TIMEOUT_MS;

    process.env.CHOKIDAR_STABILITY_MS = '';
    process.env.FILE_STABLE_TIMEOUT_MS = '   ';
    let options = getWriteFinishOptions();
    assert.equal(options.stabilityThreshold, 1000);
    assert.equal(options.timeoutMs, 30000);

    process.env.CHOKIDAR_STABILITY_MS = '0';
    process.env.FILE_STABLE_TIMEOUT_MS = '0';
    options = getWriteFinishOptions();
    assert.equal(options.stabilityThreshold, 0);
    assert.equal(options.timeoutMs, 100);

    process.env.CHOKIDAR_STABILITY_MS = previousStability;
    if (previousTimeout === undefined) {
      delete process.env.FILE_STABLE_TIMEOUT_MS;
    } else {
      process.env.FILE_STABLE_TIMEOUT_MS = previousTimeout;
    }
  });

  it('espera a que un archivo deje de crecer antes de moverlo desde una carpeta', async () => {
    const previousStability = process.env.CHOKIDAR_STABILITY_MS;
    process.env.CHOKIDAR_STABILITY_MS = '150';

    const dir = path.join(env.inputDir, 'copia');
    const src = path.join(dir, 'grande.bin');
    await fs.ensureDir(dir);
    await fs.writeFile(src, 'a');

    const writer = (async () => {
      for (let i = 0; i < 4; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 60));
        await fs.appendFile(src, 'b');
      }
    })();

    const processing = processDirectory(dir);
    await writer;
    await processing;
    await waitForIdle();

    const dest = path.join(env.outputDir, 'bin', 'grande.bin');
    assert.equal(await fs.pathExists(dest), true);
    assert.equal(await fs.readFile(dest, 'utf8'), 'abbbb');
    process.env.CHOKIDAR_STABILITY_MS = previousStability;
  });

  it('no bloquea otros movimientos si un archivo nunca se estabiliza', async () => {
    const previousStability = process.env.CHOKIDAR_STABILITY_MS;
    const previousTimeout = process.env.FILE_STABLE_TIMEOUT_MS;
    process.env.CHOKIDAR_STABILITY_MS = '120';
    process.env.FILE_STABLE_TIMEOUT_MS = '280';

    const dir = path.join(env.inputDir, 'inestable');
    const stuck = path.join(dir, 'stuck.txt');
    const ready = path.join(dir, 'listo.txt');
    const other = path.join(env.inputDir, 'otro.pdf');
    await fs.ensureDir(dir);
    await fs.writeFile(stuck, 'a');
    await fs.writeFile(ready, 'ok');
    await fs.writeFile(other, 'pdf');

    const timer = setInterval(() => {
      fs.appendFile(stuck, 'x').catch(() => {});
    }, 40);

    const walking = processDirectory(dir);
    await processFile(other);

    assert.equal(await fs.pathExists(path.join(env.outputDir, 'pdf', 'otro.pdf')), true);

    await walking;
    clearInterval(timer);

    assert.equal(await fs.pathExists(path.join(env.outputDir, 'txt', 'listo.txt')), true);
    assert.equal(await fs.pathExists(stuck), true);
    assert.equal(await fs.pathExists(path.join(env.outputDir, 'txt', 'stuck.txt')), false);

    process.env.CHOKIDAR_STABILITY_MS = previousStability;
    if (previousTimeout === undefined) {
      delete process.env.FILE_STABLE_TIMEOUT_MS;
    } else {
      process.env.FILE_STABLE_TIMEOUT_MS = previousTimeout;
    }
  });

  it('procesa archivos estables aunque el timeout sea menor que la ventana de estabilidad', async () => {
    const previousStability = process.env.CHOKIDAR_STABILITY_MS;
    const previousTimeout = process.env.FILE_STABLE_TIMEOUT_MS;
    process.env.CHOKIDAR_STABILITY_MS = '180';
    process.env.FILE_STABLE_TIMEOUT_MS = '40';

    const dir = path.join(env.inputDir, 'timeout-corto');
    const src = path.join(dir, 'estable.txt');
    await fs.ensureDir(dir);
    await fs.writeFile(src, 'ok');

    await processDirectory(dir);

    assert.equal(await fs.pathExists(path.join(env.outputDir, 'txt', 'estable.txt')), true);
    process.env.CHOKIDAR_STABILITY_MS = previousStability;
    if (previousTimeout === undefined) {
      delete process.env.FILE_STABLE_TIMEOUT_MS;
    } else {
      process.env.FILE_STABLE_TIMEOUT_MS = previousTimeout;
    }
  });

  it('reintenta si llega otro evento mientras el archivo ya se está procesando', async () => {
    const previousStability = process.env.CHOKIDAR_STABILITY_MS;
    const previousTimeout = process.env.FILE_STABLE_TIMEOUT_MS;
    process.env.CHOKIDAR_STABILITY_MS = '80';
    process.env.FILE_STABLE_TIMEOUT_MS = '220';

    const src = path.join(env.inputDir, 'reintento.txt');
    await fs.writeFile(src, 'a');

    const timer = setInterval(() => {
      fs.appendFile(src, 'b').catch(() => {});
    }, 30);

    const first = processWhenStable(src);
    const second = processWhenStable(src);
    await new Promise((resolve) => setTimeout(resolve, 120));
    clearInterval(timer);

    await Promise.all([first, second]);
    await waitForIdle();

    assert.equal(await fs.pathExists(path.join(env.outputDir, 'txt', 'reintento.txt')), true);
    process.env.CHOKIDAR_STABILITY_MS = previousStability;
    if (previousTimeout === undefined) {
      delete process.env.FILE_STABLE_TIMEOUT_MS;
    } else {
      process.env.FILE_STABLE_TIMEOUT_MS = previousTimeout;
    }
  });

  it('recorre directorios nuevos y omite ocultos y symlinks', async () => {
    const dir = path.join(env.inputDir, 'lote');
    await fs.ensureDir(dir);
    await fs.writeFile(path.join(dir, 'foto.jpg'), 'img');
    await fs.writeFile(path.join(dir, '.oculto.jpg'), 'hidden');
    const outside = path.join(env.root, 'afuera.jpg');
    await fs.writeFile(outside, 'out');
    await fs.symlink(outside, path.join(dir, 'atajo.jpg'));

    await processDirectory(dir);

    assert.equal(await fs.pathExists(path.join(env.outputDir, 'jpg', 'foto.jpg')), true);
    assert.equal(await fs.pathExists(path.join(dir, '.oculto.jpg')), true);
    assert.equal(await fs.pathExists(path.join(dir, 'atajo.jpg')), true);
    assert.equal(await fs.pathExists(outside), true);
  });
});
