import { AudioButton } from './components/AudioButton';
import { GlassCard } from './components/GlassCard';
import { SparklesIcon } from './components/Icons';

export function App() {
  return (
    <div className="sky-shell flex min-h-dvh flex-col items-center justify-center px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="sky-orb sky-orb-primary" aria-hidden="true" />
      <div className="sky-orb sky-orb-aqua" aria-hidden="true" />

      <main className="relative z-10 w-full max-w-[520px]">
        <GlassCard variant="hero" className="p-7 sm:p-9">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/75 px-3.5 py-1.5 text-xs font-semibold text-[#007AFF] shadow-xs">
            <SparklesIcon size={14} />
            <span>Style 01 · Capsule Glass PWA</span>
          </div>

          <h1 className="mt-4 text-3xl font-bold tracking-tight text-[#0F172A] sm:text-4xl">
            LexiSprint
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#475569] sm:text-base">
            Daily 3–5 minute B1+ to B2 English vocabulary &amp; usage sprints.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <AudioButton
              text="Let us align on the scope before we ship."
              label="Nghe mẫu"
              showSlowToggle
            />
          </div>
        </GlassCard>
      </main>
    </div>
  );
}

export default App;
