// A page hidden for 5 minutes has its own timers slowed down to one per minute by the browser; not those of a worker.
setInterval(() => postMessage(0), 5000);
export {};
