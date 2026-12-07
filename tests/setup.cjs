// Lets tests import server modules: `server-only` throws outside Next's server bundle.
/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS preload for node --test */
const Module = require("module");
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === "server-only") return require.resolve("./empty.cjs");
  return resolve.call(this, request, ...rest);
};
