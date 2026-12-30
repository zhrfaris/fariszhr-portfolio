'use strict'
// Server-side, offline. No environment secrets, SQL, connection or network fallback.
const { readFileSync } = require('node:fs')
const { createHash } = require('node:crypto')
const { join } = require('node:path')
const expected = 'e23b19dc99a675346941c7523c53b356ab25f1b941d1f1939e06b59c80a01851'
module.exports = function verifyStudioLinkage() {
  if (process.platform !== 'linux' || process.arch !== 'x64' ||
      process.versions.node.split('.')[0] !== '24' || process.versions.modules !== '137') {
    throw Error('Unsupported native runtime')
  }
  const bytes = readFileSync(join(__dirname, 'addon.node'))
  if (createHash('sha256').update(bytes).digest('hex') !== expected) throw Error('Native integrity mismatch')
  const binding = require('./addon.node')
  if (binding.pqVersion !== 180007 || binding.tlsVersion !== 0x305000a0 ||
      typeof binding.PQ !== 'function' || typeof binding.PQ.prototype.$connect !== 'function') {
    throw Error('Native transport unavailable')
  }
  return Object.freeze({node:24,abi:137,libpq:180007,openssl:'3.5.10',linked:true})
}
if (require.main === module) console.log(JSON.stringify(module.exports()))
