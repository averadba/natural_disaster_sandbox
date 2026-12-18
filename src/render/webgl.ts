/** Returns true if the browser can create a WebGL2 context (required by the renderer). */
export function detectWebGL2(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}
