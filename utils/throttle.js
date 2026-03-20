export function createQueue(maxConcurrent = 3) {
  let running = 0;
  const queue = [];

  function next() {
    if (running >= maxConcurrent || queue.length === 0) return;
    const { fn, resolve, reject } = queue.shift();
    running++;
    Promise.resolve()
      .then(() => fn())
      .then((result) => { running--; resolve(result); next(); })
      .catch((err) => { running--; reject(err); next(); });
  }

  return function enqueue(fn) {
    return new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject });
      next();
    });
  };
}
