// Preloaded into every server under test.
import Database from 'better-sqlite3';
// Blocks its event loop on demand, the way a synchronous disk write does: `child.send({ freeze: ms })`.
process.on('message', (m) => {
  if (m && typeof m.freeze === 'number') {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, m.freeze);
  }
});
// Several processes share a test's database: transactions start as writers here too, see
// testEnv in server.ts. Otherwise one that reads first can be told SQLITE_BUSY at once.
const make = Database.prototype.transaction;
Database.prototype.transaction = function (fn) { return make.call(this, fn).immediate; };
// Its test is gone, however that ended: nobody else would stop it.
process.on('disconnect', () => process.exit(1));
process.channel?.unref();
