/**
 * Minimal structured logger. Cloud Run sends JSON lines on stdout to Google
 * Cloud Logging, which reads the `severity` field. Never pass user messages here.
 */

/**
 * Writes one structured log line.
 * @param {'INFO'|'WARNING'|'ERROR'} severity
 * @param {string} message
 * @param {Record<string, unknown>} [fields]
 */
function write(severity, message, fields = {}) {
  const line = JSON.stringify({ severity, message, time: new Date().toISOString(), ...fields });
  if (severity === 'ERROR') console.error(line);
  else console.log(line);
}

export const logger = Object.freeze({
  info: (message, fields) => write('INFO', message, fields),
  warn: (message, fields) => write('WARNING', message, fields),
  error: (message, fields) => write('ERROR', message, fields),
});

/** A logger that discards everything, for tests. */
export const silentLogger = Object.freeze({ info() {}, warn() {}, error() {} });
