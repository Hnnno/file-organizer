# File Organizer

Automatización en Node.js que vigila una carpeta y organiza archivos automáticamente en subcarpetas por extensión al detectar nuevos archivos.

Requiere **Node.js 18 o superior**.

## Estructura

```
file-organizer/
├── src/
│   ├── config.js             # Carga de .env, rutas y validación de directorios
│   ├── watcher.js            # Vigilancia de carpeta con chokidar
│   ├── tasks/
│   │   └── fileProcessor.js  # Lógica de organización
│   └── utils/
│       ├── extensions.js     # Extensiones simples y compuestas
│       ├── filters.js        # Filtros por extensión, nombre y fecha
│       └── logger.js         # Sistema de logs con winston
├── test/                     # Tests automatizados con node:test
├── input/                    # Carpeta vigilada (poner archivos aquí)
├── output/                   # Carpeta destino (se crean subcarpetas automáticas)
├── logs/                     # Registros de actividad
├── .env                      # Configuración (copiar desde .env.example)
├── .env.example
├── install.sh                # Script de instalación automática
└── index.js
```

## Instalación

### Opción 1 - Script automático

```bash
bash install.sh
```

El script instala dependencias (`npm ci` si existe `package-lock.json`), crea `.env` si hace falta y genera las carpetas definidas en `.env`.

### Opción 2 - Manual

```bash
npm install
cp .env.example .env
mkdir -p input output logs
```

Si cambiás `INPUT_DIR`, `OUTPUT_DIR` o `LOG_DIR` en `.env`, creá esas carpetas. Las rutas relativas se resuelven respecto de la raíz del proyecto.

## Uso

```bash
# Producción
npm start

# Desarrollo (con hot reload)
npm run dev

# Tests
npm test
```

Para detener el proceso, usá `Ctrl+C` (`SIGINT`) o enviá `SIGTERM`. El watcher se cierra de forma ordenada.

## Resultado

Al depositar un archivo en `input/`, se mueve automáticamente a `output/<extensión>/`.

Ejemplos:
- `informe.pdf`     -> `output/pdf/informe.pdf`
- `foto.jpg`        -> `output/jpg/foto.jpg`
- `datos.csv`       -> `output/csv/datos.csv`
- `backup.tar.gz`   -> `output/tar.gz/backup.tar.gz`
- `script.js`       -> `output/js/script.js`

Si ya existe un archivo con el mismo nombre, se agrega un sufijo: `informe_1.pdf`, `informe_2.pdf`, etc.

La vigilancia es **recursiva**: también se procesan archivos dentro de subcarpetas de `INPUT_DIR`. Si se mueve una carpeta completa a la entrada, se recorren sus archivos regulares y se organizan igual.

## Comportamiento de seguridad

- `OUTPUT_DIR` y `LOG_DIR` no pueden ser iguales ni estar dentro de `INPUT_DIR`. Si lo están, el arranque se detiene con un error.
- Los **symlinks** no se siguen ni se mueven. Solo se procesan archivos regulares cuya ruta real permanece dentro de `INPUT_DIR`.
- Los archivos y carpetas **ocultos** (cualquier segmento que empiece con `.`) se ignoran según la ruta relativa a `INPUT_DIR`. Por eso un `INPUT_DIR` como `/home/user/.descargas` funciona con normalidad.
- El procesamiento de archivos se serializa para evitar colisiones de nombres cuando llegan varios archivos a la vez.

## Configuración (.env)

| Variable             | Descripción                                                    | Ejemplo           |
|----------------------|----------------------------------------------------------------|-------------------|
| `INPUT_DIR`          | Carpeta a vigilar                                              | `./input`         |
| `OUTPUT_DIR`         | Carpeta destino                                                | `./output`        |
| `LOG_DIR`            | Carpeta de logs                                                | `./logs`          |
| `ALLOWED_EXTENSIONS` | Extensiones permitidas (vacío = todas). El punto es opcional   | `pdf,.docx,jpg`   |
| `BLOCKED_EXTENSIONS` | Extensiones siempre bloqueadas. Vacío desactiva el bloqueo     | `.tmp,.part`      |
| `IGNORED_PREFIXES`   | Prefijos de nombre a ignorar                                   | `~,.`             |
| `MAX_AGE_DAYS`       | Antigüedad máxima en días (`0` = sin límite)                    | `30`              |

Si `BLOCKED_EXTENSIONS` no está definida, se usan los valores por defecto `.tmp,.part,.crdownload`. Si `MAX_AGE_DAYS` no es un número finito mayor o igual a `0`, se registra un warning y el filtro de antigüedad queda desactivado.

## Logs

- `logs/app.log` — registro completo de actividad
- `logs/errors.log` — solo errores

Ambos archivos rotan al llegar a 5 MB y se conservan hasta 5 archivos.

---

## Implementaciones futuras

### Organización avanzada
- Subcarpetas por fecha (año/mes) además de extensión
- Renombrado automático con reglas personalizadas (timestamp, prefijos, etc.)
- Detección de duplicados por contenido (hash MD5/SHA)
- Soporte para copiar en lugar de mover según el tipo de archivo

### Notificaciones
- Resumen por email al final del día con los archivos procesados
- Alertas en Telegram o Discord cuando ocurre un error
- Notificaciones del sistema operativo (desktop notifications)

### Reportes y visibilidad
- Reporte diario/semanal en CSV o HTML con estadísticas
- Dashboard web simple para ver actividad en tiempo real
- Historial de movimientos con opción de deshacer

### Reglas avanzadas
- Configuración de reglas en un archivo JSON (ej: si el nombre contiene "factura" -> carpeta "facturas")
- Procesamiento de contenido: comprimir imágenes, convertir formatos, extraer texto de PDFs
- Integración con APIs externas (Google Drive, Dropbox, S3)

### Robustez y operaciones
- Reintentos automáticos ante errores transitorios
- Modo dry-run para simular sin mover nada
- Ejecutarse como servicio del sistema (systemd, PM2)
