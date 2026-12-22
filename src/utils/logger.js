const { createLogger, format, transports } = require('winston');
const path = require('path');
const fse = require('fs-extra');
const { getPaths } = require('../config');

const { logDir } = getPaths();
fse.ensureDirSync(logDir);

const fileRotation = {
  maxsize: 5 * 1024 * 1024, // 5MB
  maxFiles: 5,
  tailable: true,
};

const logger = createLogger({
  level: 'info',
  format: format.combine(
    format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    format.printf(({ timestamp, level, message }) => `[${timestamp}] ${level.toUpperCase()}: ${message}`)
  ),
  transports: [
    new transports.Console({
      format: format.combine(
        format.colorize(),
        format.timestamp({ format: 'HH:mm:ss' }),
        format.printf(({ timestamp, level, message }) => `[${timestamp}] ${level}: ${message}`)
      ),
    }),
    new transports.File({
      filename: path.join(logDir, 'app.log'),
      ...fileRotation,
    }),
    new transports.File({
      filename: path.join(logDir, 'errors.log'),
      level: 'error',
      ...fileRotation,
    }),
  ],
});

module.exports = logger;
