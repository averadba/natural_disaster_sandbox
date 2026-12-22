import { lazy, Suspense, useEffect, useState } from 'react';
import { BarChart3, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { TopBar } from './ui/layout/TopBar';
import { ControlBar } from './ui/layout/ControlBar';
import { ViewportOverlays } from './ui/layout/ViewportOverlays';
import { ConfigPanel } from './ui/panels/ConfigPanel';
import { useUi } from './state/uiStore';
import { bindController, controller } from './simulation/controller';
import { detectWebGL2 } from './render/webgl';
import { HelpModal } from './ui/modals/HelpModal';
import { ScenariosModal } from './ui/modals/ScenariosModal';
import { GraphicsModal, SettingsModal } from './ui/modals/SettingsModals';
import { loadJSON, saveJSON } from './persistence/storage';

const Viewport = lazy(() => import('./render/scene/Viewport').then((m) => ({ default: m.Viewport })));
const AnalyticsPanel = lazy(() => import('./ui/panels/AnalyticsPanel').then((m) => ({ default: m.AnalyticsPanel })));
const CompareModal = lazy(() => import('./ui/modals/CompareModal').then((m) => ({ default: m.CompareModal })));

function NoWebGL() {
  return (
    <div className="flex h-full items-center justify-center p-6" data-testid="no-webgl">
      <div className="glass max-w-lg rounded-xl p-6 text-center">
        <h1 className="text-lg font-semibold text-white">WebGL 2 is not available</h1>
        <p className="mt-2 text-sm text-slate-300">TerraForce renders a real-time 3D simulation and needs a browser with WebGL 2 enabled (recent Chrome, Edge, Firefox or Safari). Hardware acceleration may be disabled in your browser settings.</p>
        <p className="mt-4 text-xs text-slate-500">TerraForce is an educational and entertainment simulator, not a validated disaster prediction or emergency-management tool.</p>
      </div>
    </div>
  );
}

function DisclaimerBanner() {
  const [dismissed, setDismissed] = useState(() => loadJSON<boolean>('terraforce.disclaimer.v1', false));
  if (dismissed) return null;
  return (
    <div className="glass absolute bottom-12 left-1/2 z-20 w-[min(94%,560px)] -translate-x-1/2 rounded-lg px-4 py-3 text-xs text-slate-200" role="note" data-testid="disclaimer">
      <strong className="text-amber-300">Educational simulator.</strong> TerraForce illustrates tsunami, hurricane and volcanic eruption behaviour for learning and entertainment. It is not a validated disaster prediction, evacuation-planning or emergency-management tool.
      <button className="btn ml-2 mt-2 sm:mt-0" onClick={() => { saveJSON('terraforce.disclaimer.v1', true); setDismissed(true); }}>
        I understand
      </button>
    </div>
  );
}

export default function App() {
  const [webgl] = useState(() => detectWebGL2());
  const leftOpen = useUi((s) => s.leftOpen);
  const rightOpen = useUi((s) => s.rightOpen);
  const setLeftOpen = useUi((s) => s.setLeftOpen);
  const setRightOpen = useUi((s) => s.setRightOpen);
  const modal = useUi((s) => s.modal);
  const setModal = useUi((s) => s.setModal);

  useEffect(() => {
    if (!webgl) return;
    const unbind = bindController();
    void controller.regenerate();
    return () => {
      unbind();
      controller.dispose();
    };
  }, [webgl]);

  if (!webgl) return <NoWebGL />;
  const close = () => setModal(null);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <TopBar />
      <div className="relative flex min-h-0 flex-1">
        <aside
          className={`panel absolute inset-y-0 left-0 z-20 w-[300px] border-r transition-transform duration-200 lg:relative lg:z-0 lg:w-[270px] xl:w-[310px] 2xl:w-[330px] min-[2400px]:w-[380px] ${leftOpen ? 'translate-x-0' : '-translate-x-full lg:hidden'}`}
          aria-label="Simulation configuration"
          data-testid="left-panel"
        >
          <ConfigPanel />
        </aside>
        <main className="relative min-w-0 flex-1" data-testid="viewport">
          <Suspense fallback={<div className="flex h-full items-center justify-center text-xs text-slate-500">Loading 3D engine…</div>}>
            <Viewport />
          </Suspense>
          <ViewportOverlays />
          <button className="glass btn-icon absolute left-1 top-1/2 -translate-y-1/2" onClick={() => setLeftOpen(!leftOpen)} aria-label={leftOpen ? 'Collapse configuration panel' : 'Expand configuration panel'} title="Toggle configuration panel" data-testid="toggle-left">
            {leftOpen ? <ChevronLeft size={16} /> : <SlidersHorizontal size={15} />}
          </button>
          <button className="glass btn-icon absolute right-1 top-1/2 -translate-y-1/2" onClick={() => setRightOpen(!rightOpen)} aria-label={rightOpen ? 'Collapse analytics panel' : 'Expand analytics panel'} title="Toggle analytics panel" data-testid="toggle-right">
            {rightOpen ? <ChevronRight size={16} /> : <BarChart3 size={15} />}
          </button>
          <DisclaimerBanner />
        </main>
        <aside
          className={`panel absolute inset-y-0 right-0 z-20 w-[330px] border-l transition-transform duration-200 lg:relative lg:z-0 lg:w-[300px] xl:w-[350px] 2xl:w-[400px] min-[2400px]:w-[760px] ${rightOpen ? 'translate-x-0' : 'translate-x-full lg:hidden'}`}
          aria-label="Impact analytics"
          data-testid="right-panel"
        >
          <Suspense fallback={null}>
            <AnalyticsPanel />
          </Suspense>
        </aside>
      </div>
      <ControlBar />
      {modal === 'help' && <HelpModal onClose={close} />}
      {modal === 'scenarios' && <ScenariosModal onClose={close} />}
      {modal === 'graphics' && <GraphicsModal onClose={close} />}
      {modal === 'settings' && <SettingsModal onClose={close} />}
      {modal === 'compare' && (
        <Suspense fallback={null}>
          <CompareModal onClose={close} />
        </Suspense>
      )}
    </div>
  );
}
