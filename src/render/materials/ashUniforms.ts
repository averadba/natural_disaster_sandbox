/** Share of upward-facing surfaces hidden by ash, 0..1; shared by buildings, trees and distant ground. */
export const ashCover = { value: 0 };

/** Coverage of the ground by an ash layer of the given thickness (m). */
export function coverFor(thickness: number): number {
  return 1 - Math.exp(-thickness / 0.02);
}

/** GLSL colour (linear) of settled ash. */
export const ASH_GLSL = 'vec3(0.23, 0.22, 0.21)';
