

import { hopIn } from "./path.js";

        

        

                                                                                                            

                               

export function routeInputs(q            )           {
  return q.path.hops.map(hopIn);
}

export function bestEdgeQuoter(quoters                       )             {
  return async (req) => {
    const answers = await Promise.all(quoters.map(async (q) => {
      try {
        return (await q(req))                    ;
      } catch {
        return null;
      }
    }));
    let best                   = null;
    for (const a of answers) if (a && a.outAmount > 0n && (best === null || a.outAmount > best.outAmount)) best = a;
    if (best === null) throw new RangeError("no edge route");
    return best;
  };
}
