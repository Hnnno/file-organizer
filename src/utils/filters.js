const path = require('path');
const fs = require('fs');

// ─── Configuración de filtros ──────────────────────────────────────────────
// Editar estas variables para personalizar qué archivos se procesan.

// Extensiones permitidas. Dejar vacío [] para permitir todas.
const ALLOWED_EXTENSIONS = process.env.ALLOWED_EXTENSIONS
  ? process.env.ALLOWED_EXTENSIONS.split(',').map((e) => e.trim().toLowerCase())
  : [];

// Extensiones bloqueadas. Tiene prioridad sobre ALLOWED_EXTENSIONS.
const BLOCKED_EXTENSIONS = process.env.BLOCKED_EXTENSIONS
  ? process.env.BLOCKED_EXTENSIONS.split(',').map((e) => e.trim().toLowerCase())
  : ['.tmp', '.part', '.crdownload'];

// Prefijos de nombre ignorados.
const IGNORED_PREFIXES = process.env.IGNORED_PREFIXES
  ? process.env.IGNORED_PREFIXES.split(',').map((p) => p.trim())
  : ['~', '.'];

// Antigüedad máxima en días. 0 = sin límite.
const MAX_AGE_DAYS = parseInt(process.env.MAX_AGE_DAYS || '0', 10);

// ─── Lógica de filtrado ────────────────────────────────────────────────────

function matchesFilter(filePath) {
  const fileName = path.basename(filePath);
  const ext = path.extname(fileName).toLowerCase();

  // Filtro por prefijo de nombre
  for (const prefix of IGNORED_PREFIXES) {
    if (fileName.startsWith(prefix)) {
      return { allowed: false, reason: `nombre empieza con "${prefix}"` };
    }
  }

  // Filtro por extensión bloqueada
  if (BLOCKED_EXTENSIONS.includes(ext)) {
    return { allowed: false, reason: `extensión bloqueada (${ext})` };
  }

  // Filtro por extensión permitida
  if (ALLOWED_EXTENSIONS.length > 0 && !ALLOWED_EXTENSIONS.includes(ext)) {
    return { allowed: false, reason: `extensión no permitida (${ext})` };
  }

  // Filtro por antigüedad
  if (MAX_AGE_DAYS > 0) {
    try {
      const stats = fs.statSync(filePath);
      const ageMs = Date.now() - stats.mtimeMs;
      const ageDays = ageMs / (1000 * 60 * 60 * 24);
      if (ageDays > MAX_AGE_DAYS) {
        return { allowed: false, reason: `archivo demasiado antiguo (${Math.floor(ageDays)} días)` };
      }
    } catch {
      // Si no se puede leer, dejar pasar
    }
  }

  return { allowed: true };
}

module.exports = { matchesFilter };
