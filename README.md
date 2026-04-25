# File Organizer

Automatización en Node.js que vigila una carpeta y organiza archivos automáticamente en subcarpetas por extensión al detectar nuevos archivos.

## Estructura

```
file-organizer/
├── src/
│   ├── watcher.js            # Vigilancia de carpeta con chokidar
│   ├── tasks/
│   │   └── fileProcessor.js  # Logica de organizacion
│   └── utils/
│       ├── filters.js        # Filtros por extension, nombre y fecha
│       └── logger.js         # Sistema de logs con winston
├── input/                    # Carpeta vigilada (poner archivos aqui)
├── output/                   # Carpeta destino (se crean subcarpetas automaticas)
├── logs/                     # Registros de actividad
├── .env                      # Configuracion (copiar desde .env.example)
├── .env.example
├── install.sh                # Script de instalacion automatica
└── index.js
```

## Instalacion

### Opcion 1 - Script automatico

```bash
bash install.sh
```

### Opcion 2 - Manual

```bash
npm install
cp .env.example .env
```

## Uso

```bash
# Produccion
npm start

# Desarrollo (con hot reload)
npm run dev
```

## Resultado

Al depositar un archivo en `input/`, se mueve automaticamente a `output/<extension>/`.

Ejemplos:
- `informe.pdf`  -> `output/pdf/informe.pdf`
- `foto.jpg`     -> `output/jpg/foto.jpg`
- `datos.csv`    -> `output/csv/datos.csv`
- `script.js`    -> `output/js/script.js`

Si ya existe un archivo con el mismo nombre, se agrega un sufijo: `informe_1.pdf`, `informe_2.pdf`, etc.

## Configuracion (.env)

| Variable             | Descripcion                                | Ejemplo           |
|----------------------|--------------------------------------------|-------------------|
| `INPUT_DIR`          | Carpeta a vigilar                          | `./input`         |
| `OUTPUT_DIR`         | Carpeta destino                            | `./output`        |
| `LOG_DIR`            | Carpeta de logs                            | `./logs`          |
| `ALLOWED_EXTENSIONS` | Extensiones permitidas (vacio = todas)     | `.pdf,.docx,.jpg` |
| `BLOCKED_EXTENSIONS` | Extensiones siempre bloqueadas             | `.tmp,.part`      |
| `IGNORED_PREFIXES`   | Prefijos de nombre a ignorar               | `~,.`             |
| `MAX_AGE_DAYS`       | Antiguedad maxima en dias (0 = sin limite) | `30`              |

## Logs

- `logs/app.log` — registro completo de actividad
- `logs/errors.log` — solo errores

---

## Implementaciones futuras

### Organizacion avanzada
- Subcarpetas por fecha (año/mes) ademas de extension
- Renombrado automatico con reglas personalizadas (timestamp, prefijos, etc.)
- Deteccion de duplicados por contenido (hash MD5/SHA)
- Soporte para copiar en lugar de mover segun el tipo de archivo

### Notificaciones
- Resumen por email al final del dia con los archivos procesados
- Alertas en Telegram o Discord cuando ocurre un error
- Notificaciones del sistema operativo (desktop notifications)

### Reportes y visibilidad
- Reporte diario/semanal en CSV o HTML con estadisticas
- Dashboard web simple para ver actividad en tiempo real
- Historial de movimientos con opcion de deshacer

### Reglas avanzadas
- Configuracion de reglas en un archivo JSON (ej: si el nombre contiene "factura" -> carpeta "facturas")
- Procesamiento de contenido: comprimir imagenes, convertir formatos, extraer texto de PDFs
- Integracion con APIs externas (Google Drive, Dropbox, S3)

### Robustez y operaciones
- Cola de procesamiento para manejar muchos archivos simultaneos
- Reintentos automaticos ante errores transitorios
- Modo dry-run para simular sin mover nada
- Ejecutarse como servicio del sistema (systemd, PM2)