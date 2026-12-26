// There is no request handler to catch an error on a later turn.
export function guardTimer(task: string, run: () => void): () => void {
  return () => {
    try { run(); } catch (err) { console.error(`[timer] ${task} failed`, err); }
  };
}
