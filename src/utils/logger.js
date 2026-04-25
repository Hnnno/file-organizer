const { createLogger, format, transports } = require('winston');
const path = require('path');
const fse = require('fs-extra');

const LOG_DIR = process.env.LOG_DIR || './logs';
fse.ensureDirSync(LOG_DIR);

const logger = createLogger({
  level: 'info',
  format: format.combine(
    format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    format.printf(({ timestamp, level, message }) => `[${timestamp}] ${level.toUpperCase()}: ${message}`)
  ),
  transports: [
    // Consola con colores
    new transports.Console({
      format: format.combine(
        format.colorize(),
        format.timestamp({ format: 'HH:mm:ss' }),
        format.printf(({ timestamp, level, message }) => `[${timestamp}] ${level}: ${message}`)
      ),
    }),
    // Archivo general
    new transports.File({
      filename: path.join(LOG_DIR, 'app.log'),
      maxsize: 5 * 1024 * 1024, // 5MB
      maxFiles: 5,
      tailable: true,
    }),
    // Archivo solo errores
    new transports.File({
      filename: path.join(LOG_DIR, 'errors.log'),
      level: 'error',
    }),
  ],
});

module.exports = logger;
