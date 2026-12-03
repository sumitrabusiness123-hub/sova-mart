'use strict';
// Entry point for the Windows .exe: hide Node's "experimental feature" notice, then start the server.
const original = process.emitWarning;
process.emitWarning = function (warning, ...args) {
  const type = typeof args[0] === 'string' ? args[0] : args[0] && args[0].type;
  if (type === 'ExperimentalWarning') return;
  return original.call(process, warning, ...args);
};
process.title = 'Shobha Mart';
require('../server');
