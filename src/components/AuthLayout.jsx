function Brand({ compact = false }) {
  return (
    <div className="flex items-center gap-3">
      <span className="rounded-full border border-gold-400 p-1 shadow-[0_0_26px_rgba(212,175,55,.2)]">
        <span className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border border-gold-400/60 bg-burgundy-800 p-1.5">
          <img alt="" className="h-full w-full object-contain" src={`${import.meta.env.BASE_URL}campusos-emblem.svg`} />
        </span>
      </span>
      <span className="text-center">
        <span className={`block font-serif leading-tight text-ivory ${compact ? 'text-2xl' : 'text-[28px]'}`}>CampusOS</span>
        <span className="mt-1 block text-[10px] uppercase tracking-[0.25em] text-gold-300/80">Smart Campus Suite</span>
      </span>
    </div>
  )
}

export default function AuthLayout({ children }) {
  return (
    <div className="auth-shell grid h-[100dvh] min-h-0 w-full grid-cols-1 overflow-hidden bg-ivory lg:grid-cols-[55%_45%]">
      <aside className="auth-brand-panel relative hidden h-full flex-col justify-between overflow-hidden bg-burgundy-900 p-8 text-ivory lg:flex xl:p-12">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-90"
          style={{
            backgroundImage: 'radial-gradient(circle, rgba(212,175,55,0.18) 1px, transparent 1px)',
            backgroundSize: '22px 22px',
          }}
        />
        <div aria-hidden="true" className="absolute -right-44 top-[18%] h-[520px] w-[520px] rounded-t-full border border-gold-400/25" />
        <div aria-hidden="true" className="absolute -right-16 top-[30%] h-[380px] w-[380px] rounded-t-full border border-gold-400/25" />

        <div className="relative z-10">
          <Brand />
        </div>

        <div className="relative z-10 my-8 w-full max-w-2xl xl:my-12">
          <h1 className="font-serif text-5xl leading-tight text-ivory xl:text-7xl">
            One campus.<br />
            Every <em className="font-semibold text-gold-300">system.</em>
          </h1>
          <div className="mt-7 h-px w-12 bg-gold-400" />
          <div className="royal-glass mt-6 max-w-lg rounded-2xl border border-gold-300/20 px-5 py-4">
            <p className="text-base leading-7 text-ivory/80">
              A refined digital home for campus life, designed for students, faculty and staff.
            </p>
          </div>
          <div className="mt-10 flex items-center gap-4 text-[11px] uppercase tracking-[0.2em] text-gold-300/80">
            <span>Clarity</span>
            <span aria-hidden="true" className="h-1 w-1 rotate-45 bg-gold-400" />
            <span>Community</span>
            <span aria-hidden="true" className="h-1 w-1 rotate-45 bg-gold-400" />
            <span>Excellence</span>
          </div>
        </div>

        <div className="relative z-10">
          <p className="text-[11px] uppercase tracking-[0.3em] text-gold-300">CAMPUSOS</p>
          <p className="mt-1 text-sm text-ivory/50">Smart Campus Suite</p>
        </div>
      </aside>

      <main className="auth-form-panel relative h-[100dvh] min-h-0 overflow-visible overscroll-contain bg-ivory">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage: 'radial-gradient(circle, #3D0E1A 1px, transparent 1px)',
            backgroundSize: '22px 22px',
          }}
        />
        <div className="relative z-10 bg-burgundy-900 px-5 py-4 sm:px-8 lg:hidden">
          <Brand compact />
        </div>
        <div className="auth-form-scroll relative z-10 mx-auto flex h-full min-h-full w-full max-w-[460px] flex-col overflow-y-auto overscroll-contain px-5 py-5 sm:px-8 lg:my-0 lg:max-w-[520px] lg:translate-x-[-3rem] lg:px-0 lg:py-8">
          <div className="auth-scrollbar royal-card auth-form-sheet my-auto w-full rounded-2xl border border-gold-400/45 bg-white p-6 shadow-[0_28px_76px_-34px_rgba(43,10,18,.62)] sm:rounded-3xl sm:p-8 lg:p-9">
            {children}
          </div>
        </div>
      </main>
    </div>
  )
}
