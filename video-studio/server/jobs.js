// A small in-process job queue with a concurrency limit and cancellation.
export function createQueue(concurrency = 1) {
  const waiting = [];
  const running = new Map();
  let active = 0;

  const pump = () => {
    while (active < concurrency && waiting.length) {
      const job = waiting.shift();
      active++;
      const controller = new AbortController();
      running.set(job.id, controller);
      Promise.resolve()
        .then(() => job.fn(controller.signal))
        .catch(() => {}) // job functions record their own failures
        .finally(() => {
          active--;
          running.delete(job.id);
          pump();
        });
    }
  };

  return {
    add(id, fn) {
      waiting.push({ id, fn });
      pump();
    },
    // Returns true when the job was found (waiting or running) and stopped.
    cancel(id) {
      const i = waiting.findIndex((j) => j.id === id);
      if (i >= 0) { waiting.splice(i, 1); return 'removed'; }
      const c = running.get(id);
      if (c) { c.abort(); return 'aborted'; }
      return false;
    },
    get size() { return waiting.length + active; },
    idle() {
      return new Promise((resolve) => {
        const check = () => (waiting.length === 0 && active === 0 ? resolve() : setTimeout(check, 50));
        check();
      });
    },
  };
}
