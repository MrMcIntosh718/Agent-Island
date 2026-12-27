// Defense against accidental network access in trusted Node projects.
// This is not an OS sandbox. Native executables do not use Node's hooks.
const net = require('node:net');
const dns = require('node:dns');
const { syncBuiltinESMExports } = require('node:module');
function local(host) {
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(String(host).toLowerCase());
}
function blocked() {
  throw Error('Agent Island blocked external networking during local verification');
}
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const a = Array.isArray(args[0]) ? args[0] : args;
  const opts = a[0];
  if (typeof opts === 'object' && opts.path) {
    if (/^\\\\(?!\.\\pipe\\)/i.test(opts.path)) blocked();
  } else if (typeof opts === 'string' && !/^\d+$/.test(opts)) {
    if (/^\\\\(?!\.\\pipe\\)/i.test(opts)) blocked();
  } else {
    const host = typeof opts === 'object' ? opts.host : typeof a[1] === 'string' ? a[1] : undefined;
    if (host && !local(host)) blocked();
  }
  return connect.apply(this, args);
};
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (...args) {
  if (typeof args[0] === 'number') {
    if (typeof args[1] === 'string') {
      if (!local(args[1])) blocked();
    } else args.splice(1, 0, '127.0.0.1');
  } else if (args[0]?.port !== undefined) {
    if (args[0].host && !local(args[0].host)) blocked();
    args[0] = { ...args[0], host: args[0].host || '127.0.0.1' };
  }
  return listen.apply(this, args);
};
for (const api of [dns, dns.promises]) {
  const lookup = api.lookup;
  api.lookup = (host, ...args) => local(host) ? lookup.call(api, host, ...args) : blocked();
  for (const key of Object.keys(api)) if (/^(resolve|reverse)/.test(key)) api[key] = blocked;
}
require('node:dgram').createSocket = blocked;
const originalFetch = globalThis.fetch;
globalThis.fetch = (input, options) => {
  if (!local(new URL(input.url ?? input).hostname)) return Promise.reject(Error('External fetch blocked'));
  return originalFetch(input, options);
};
syncBuiltinESMExports();
