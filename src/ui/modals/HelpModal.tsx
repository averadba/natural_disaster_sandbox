import { HelpCircle } from 'lucide-react';
import { Modal } from '../common/Modal';

export function HelpModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Help & documentation" onClose={onClose} icon={<HelpCircle size={16} className="text-accent-400" />} wide>
      <div className="space-y-5 text-[13px] leading-relaxed">
        <div className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-3 text-amber-100">
          <strong>Disclaimer.</strong> TerraForce is an educational and entertainment simulator. It is <em>not</em> a validated disaster prediction, evacuation-planning or emergency-management tool. Do not use its results for real-world decisions. In a real tsunami, hurricane or volcano warning, follow official guidance.
        </div>
        <section>
          <h3 className="mb-1 font-semibold text-white">Quick start</h3>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Choose Tsunami, Hurricane or Volcanic eruption in the top bar, then pick a scenario (or tune its parameters) in the left panel.</li>
            <li>Press <strong>Start</strong>. Use the speed buttons to fast-forward; amber ticks on the timeline mark key moments such as wave crests the eyewall arriving or a pyroclastic flow.</li>
            <li>Watch the right panel: every statistic is computed from the live simulation grid.</li>
            <li>Toggle overlays (layers button, top-left of the viewport) to see depth, velocity, peak inundation, damage or impact zones.</li>
            <li>Save the run, change one variable (e.g. enable the seawall), run again and compare in <strong>Compare</strong>.</li>
          </ol>
        </section>
        <section>
          <h3 className="mb-1 font-semibold text-white">Camera controls</h3>
          <ul className="grid gap-1 sm:grid-cols-2">
            <li><strong>Rotate:</strong> left-drag · one-finger drag</li>
            <li><strong>Pan:</strong> right-drag · two-finger drag</li>
            <li><strong>Zoom:</strong> wheel · pinch</li>
            <li><strong>Move:</strong> W A S D / arrow keys, Q/E down/up, Shift = faster</li>
            <li><strong>First-person:</strong> drag to look, WASD to walk</li>
            <li><strong>Views:</strong> bookmark button saves/restores camera positions</li>
          </ul>
        </section>
        <section>
          <h3 className="mb-1 font-semibold text-white">Simulation model (summary)</h3>
          <p>Water is computed by a 2D <strong>local-inertial shallow-water solver</strong> (Bates et al. 2010; de Almeida et al. 2012) on a staggered grid (≈7–14 m cells depending on graphics quality) with Manning friction, wetting/drying over terrain, exact mass conservation and a positivity limiter. Tsunami waves enter through the offshore boundary as solitary-like crests (optionally preceded by a trough that causes the sea to recede). Intact buildings are solid obstacles; collapsed buildings become porous rubble. See <code>SIMULATION_MODEL.md</code> in the repository for equations, units and limitations.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg bg-navy-950/60 p-3">
              <div className="label mb-1 text-emerald-300">Physically modelled</div>
              <ul className="list-disc space-y-0.5 pl-4 text-[12px]">
                <li>Wave propagation speed √(g·h), shoaling, reflection</li>
                <li>Inland flooding following terrain, pooling in low areas, recession</li>
                <li>Flow around buildings and over/against seawalls</li>
                <li>Surface friction (Manning) incl. vegetation roughness</li>
                <li>Damage from depth, velocity and exposure duration</li>
                <li>Debris transport by the simulated current</li>
              </ul>
            </div>
            <div className="rounded-lg bg-navy-950/60 p-3">
              <div className="label mb-1 text-amber-300">Visual approximations</div>
              <ul className="list-disc space-y-0.5 pl-4 text-[12px]">
                <li>Surface ripples, foam texture, spray particles, fresnel reflections</li>
                <li>Collapse animation and building tilt</li>
                <li>Debris rotation and bobbing (kinematic, not rigid-body)</li>
                <li>Wave breaking, turbulence and vertical structure are not resolved</li>
                <li>Wavelengths and timings are compressed to fit a 1.6 km domain</li>
              </ul>
            </div>
          </div>
        </section>
        <section>
          <h3 className="mb-1 font-semibold text-white">Hurricane model</h3>
          <p>A parametric storm (Holland 1980 wind profile, counter-clockwise rotation) moves inland past the domain. It raises the sea with surge, low pressure and tide, sends storm waves ashore, drags on the water surface, drops rain and loads buildings and trees with gusts. Many hours of storm are compressed into minutes, so surge currents are faster than in reality. The surge height is a setting, not a prediction from wind speed. Airborne debris, tornadoes and shelter from neighbouring buildings are not modelled.</p>
        </section>
        <section>
          <h3 className="mb-1 font-semibold text-white">Volcano model</h3>
          <p>A volcano is added inland of the town. <strong>Lava</strong> is a cooling Bingham fluid that thickens and turns to rock; it runs 60× faster than in reality. <strong>Ash</strong> thins away from the vent and drifts downwind, and its weight brings down roofs. <strong>Pyroclastic flows</strong> are depth-averaged avalanches with friction, and <strong>mudflows</strong> use the water solver with a denser fluid. <strong>Bombs</strong> follow ballistic paths with air drag. Heat can set buildings on fire. Ash thickness and flow volumes are settings, not predictions. The ash column is drawn shorter than its real height. Earthquakes, gas, toxic air, lightning and fire spreading between buildings are not modelled.</p>
        </section>
        <section>
          <h3 className="mb-1 font-semibold text-white">Building damage states</h3>
          <p>Undamaged → Minor → Moderate → Severe → Partial collapse → Destroyed. Damage accumulates while hydrodynamic load (½·g·h² + Cd·½·h·v²) exceeds 35% of a structure’s capacity, which depends on material, type, height and the resistance/durability settings. Very strong flows cause rapid failure. Floating debris impacts add damage. In hurricanes, damage from the strongest gust so far is added to water damage.</p>
        </section>
        <section>
          <h3 className="mb-1 font-semibold text-white">Privacy & storage</h3>
          <p>Everything runs in your browser. Scenarios, saved runs and settings are kept in local browser storage only; nothing is uploaded.</p>
        </section>
      </div>
    </Modal>
  );
}
