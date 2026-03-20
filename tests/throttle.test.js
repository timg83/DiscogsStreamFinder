import { createQueue } from '../utils/throttle.js';

describe('createQueue', () => {
  it('executes a single task and returns its result', async () => {
    const queue = createQueue(3);
    const result = await queue(() => Promise.resolve(42));
    expect(result).toBe(42);
  });

  it('runs at most maxConcurrent tasks simultaneously', async () => {
    const queue = createQueue(2);
    let running = 0;
    let maxRunning = 0;

    const task = () =>
      new Promise((resolve) => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        setTimeout(() => { running--; resolve(); }, 10);
      });

    await Promise.all([task, task, task, task].map((t) => queue(t)));
    expect(maxRunning).toBeLessThanOrEqual(2);
  });

  it('processes all tasks even when queue exceeds concurrency limit', async () => {
    const queue = createQueue(2);
    const results = [];
    for (const n of [1, 2, 3, 4, 5]) {
      results.push(await queue(() => Promise.resolve(n)));
    }
    expect(results).toEqual([1, 2, 3, 4, 5]);
  });

  it('propagates task errors without stopping the queue', async () => {
    const queue = createQueue(3);
    await expect(queue(() => Promise.reject(new Error('oops')))).rejects.toThrow('oops');
    const result = await queue(() => Promise.resolve('ok'));
    expect(result).toBe('ok');
  });
});
