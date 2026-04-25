require('dotenv').config();
const { startWatcher } = require('./src/watcher');
const logger = require('./src/utils/logger');

logger.info('File Organizer iniciado');
logger.info(`Vigilando: ${process.env.INPUT_DIR || './input'}`);
logger.info(`Destino:   ${process.env.OUTPUT_DIR || './output'}`);

startWatcher();
