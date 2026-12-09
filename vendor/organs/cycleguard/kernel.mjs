// kernel.mjs
// CycleGuard: pure functions for detecting cycles in a directed graph
// via Kahn's algorithm. No I/O, no throwing — bad input returns
// { ok:false, why:... }.

function isValidNodeValue(n) {
  if (typeof n === 'string') return true;
  if (typeof n === 'number' && Number.isFinite(n)) return true;
  return false;
}

/**
 * cycleGuard(nodes, edges)
 * nodes: array of unique strings/finite numbers
 * edges: array of [from, to] pairs, both endpoints must be in nodes
 *
 * Returns on success:
 *   { ok:true, isDAG:true,  order: [...] }        — a valid topological order
 *   { ok:true, isDAG:false, cycleNodes: [...] }    — nodes that Kahn's algorithm
 *                                                     could never reduce to
 *                                                     in-degree 0 (i.e. the set
 *                                                     stuck in / behind a cycle)
 * Returns on bad input:
 *   { ok:false, why: '<reason>' }
 */
export function cycleGuard(nodes, edges) {
  try {
    if (!Array.isArray(nodes)) {
      return { ok: false, why: 'nodes must be an array' };
    }
    if (!Array.isArray(edges)) {
      return { ok: false, why: 'edges must be an array' };
    }
    for (const n of nodes) {
      if (!isValidNodeValue(n)) {
        return { ok: false, why: 'invalid node value' };
      }
    }
    const nodeSet = new Set(nodes);
    if (nodeSet.size !== nodes.length) {
      return { ok: false, why: 'duplicate node in nodes list' };
    }
    for (const edge of edges) {
      if (!Array.isArray(edge) || edge.length !== 2) {
        return { ok: false, why: 'edge must be a 2-element array' };
      }
      const [u, v] = edge;
      if (!nodeSet.has(u)) {
        return { ok: false, why: `edge references unknown node: ${String(u)}` };
      }
      if (!nodeSet.has(v)) {
        return { ok: false, why: `edge references unknown node: ${String(v)}` };
      }
    }

    // Build adjacency list and in-degree map, preserving insertion order
    // (Map iteration order follows insertion order) so results are
    // deterministic given the same nodes/edges order.
    const adjacency = new Map();
    const inDegree = new Map();
    for (const n of nodes) {
      adjacency.set(n, []);
      inDegree.set(n, 0);
    }
    for (const [u, v] of edges) {
      adjacency.get(u).push(v);
      inDegree.set(v, inDegree.get(v) + 1);
    }

    const queue = nodes.filter((n) => inDegree.get(n) === 0);
    const order = [];

    while (queue.length > 0) {
      const u = queue.shift();
      order.push(u);
      for (const v of adjacency.get(u)) {
        const next = inDegree.get(v) - 1;
        inDegree.set(v, next);
        if (next === 0) {
          queue.push(v);
        }
      }
    }

    if (order.length === nodes.length) {
      return { ok: true, isDAG: true, order };
    }

    const orderedSet = new Set(order);
    const cycleNodes = nodes.filter((n) => !orderedSet.has(n));
    return { ok: true, isDAG: false, cycleNodes };
  } catch (e) {
    return { ok: false, why: e instanceof Error ? e.message : 'unknown error' };
  }
}

/**
 * orbitGuard(passes, opts)
 * Did an iterated piece of work really get better, or did it go round in a circle?
 * It judges each pass by the STATE it left behind (a fingerprint: a hash, a file
 * digest, a test-result string) and the SCORE it measured, never by what the pass
 * said it intended. Two passes with different intents that leave the same state
 * are the same place.
 *
 * passes: array (1..10000) of { state: string | finite number, score: finite number }
 * opts.minGain: finite number >= 0 (default 0). A gain must be strictly above it.
 *
 * Each pass after the first is one of:
 *   'orbit'   — its state was already visited (it came back to an earlier place)
 *   'spiral'  — a new state whose score beats the best so far by more than minGain
 *   'stall'   — a new state, but the score moved no more than minGain either way
 *   'regress' — a new state whose score fell more than minGain below the best
 * Returns { ok:true, verdict, landed, steps, best, cycleStates } or { ok:false, why }.
 * verdict is the last pass's kind ('start' when there is one pass); landed is
 * verdict === 'spiral'. cycleStates are the states trapped in a loop of the
 * state-transition graph, found by cycleGuard.
 */
export function orbitGuard(passes, opts) {
  try {
    if (!Array.isArray(passes)) return { ok: false, why: 'passes must be an array' };
    if (passes.length < 1) return { ok: false, why: 'need at least one pass' };
    if (passes.length > 10000) return { ok: false, why: 'too many passes' };
    let minGain = 0;
    if (opts !== undefined && opts !== null) {
      if (typeof opts !== 'object') return { ok: false, why: 'opts must be an object' };
      if (opts.minGain !== undefined) {
        if (typeof opts.minGain !== 'number' || !Number.isFinite(opts.minGain) || opts.minGain < 0) {
          return { ok: false, why: 'minGain must be a finite number >= 0' };
        }
        minGain = opts.minGain;
      }
    }
    for (const p of passes) {
      if (p === null || typeof p !== 'object') return { ok: false, why: 'each pass must be an object' };
      if (!isValidNodeValue(p.state)) return { ok: false, why: 'pass state must be a string or finite number' };
      if (typeof p.score !== 'number' || !Number.isFinite(p.score)) {
        return { ok: false, why: 'pass score must be a finite number' };
      }
    }

    const firstSeen = new Map();
    firstSeen.set(passes[0].state, 0);
    let bestI = 0;
    const steps = [];
    for (let i = 1; i < passes.length; i++) {
      const { state, score } = passes[i];
      const best = passes[bestI].score;
      const gain = score - best;
      let kind;
      let sameAs = null;
      if (firstSeen.has(state)) {
        kind = 'orbit';
        sameAs = firstSeen.get(state);
      } else {
        firstSeen.set(state, i);
        if (gain > minGain) kind = 'spiral';
        else if (gain < -minGain) kind = 'regress';
        else kind = 'stall';
      }
      steps.push({ i, kind, gain, sameAs });
      if (kind === 'spiral') bestI = i;
    }

    const states = [...firstSeen.keys()];
    const edges = [];
    for (let i = 1; i < passes.length; i++) edges.push([passes[i - 1].state, passes[i].state]);
    const g = cycleGuard(states, edges);
    const cycleStates = g.isDAG ? [] : g.cycleNodes;

    const verdict = steps.length === 0 ? 'start' : steps[steps.length - 1].kind;
    return {
      ok: true,
      verdict,
      landed: verdict === 'spiral',
      steps,
      best: { i: bestI, score: passes[bestI].score },
      cycleStates,
    };
  } catch (e) {
    return { ok: false, why: e instanceof Error ? e.message : 'unknown error' };
  }
}
