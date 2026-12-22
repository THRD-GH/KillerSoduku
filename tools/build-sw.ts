/** Writes dist/sw.js after a build. How it works is in tools/kit/service-worker.ts. */
import { writeServiceWorker } from './kit/service-worker.ts';

writeServiceWorker({
  prefix: 'ks',
  // The Classic packs are 1.2 MB and most players open one or two levels, so
  // each is kept the first time it is played.
  onDemand: /^packs\/level-\d+\.json$/,
});
