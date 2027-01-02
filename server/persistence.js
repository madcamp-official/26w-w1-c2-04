// Deferred, ordered writes keep database I/O out of the simulation tick.
export function persistence(db) {
  let tail = Promise.resolve(), failure = null;
  const run = (method, ...args) => {
    const snapshot = args.map(arg => arg && typeof arg === 'object' && 'code' in arg && 'members' in arg ? Object.fromEntries(['id','code','mode','gameMode','origin','visibility','mapId','timeLimit','hostId','state'].map(k=>[k,arg[k]])) : structuredClone(arg));
    const job = tail.then(() => new Promise(resolve => setImmediate(resolve))).then(() => {
      if (failure) throw failure;
      return db[method](...snapshot);
    });
    tail = job.catch(error => { failure = error; console.error('[persistence]', method, error.message); });
    return job;
  };
  const write = (method, ...args) => { void run(method, ...args).catch(() => {}); };
  return { run, write, async flush() { await tail; if (failure) throw failure; } };
}
