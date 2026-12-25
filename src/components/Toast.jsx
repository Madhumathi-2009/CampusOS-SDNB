import { useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, CheckCircle2, X } from 'lucide-react'

export default function Toast({ toast, onDismiss, duration = 4500 }) {
  useEffect(() => {
    if (!toast) return undefined
    const timer = window.setTimeout(() => onDismiss(), duration)
    return () => window.clearTimeout(timer)
  }, [duration, onDismiss, toast])

  return (
    <div aria-live="polite" className="pointer-events-none fixed right-4 top-20 z-50 flex w-full max-w-sm flex-col gap-2 px-2 sm:right-6">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={`${toast.type}-${toast.message}`}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className={`pointer-events-auto flex items-start gap-3 rounded-2xl border px-4 py-3.5 shadow-[0_18px_40px_-15px_rgba(43,10,18,0.35)] backdrop-blur-md ${
              toast.type === 'error'
                ? 'border-red-200 bg-red-50/95 text-red-900'
                : 'border-emerald-200 bg-emerald-50/95 text-emerald-950'
            }`}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            role={toast.type === 'error' ? 'alert' : 'status'}
            transition={{ duration: 0.22, ease: 'easeOut' }}
          >
            {toast.type === 'error' ? (
              <AlertCircle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            ) : (
              <CheckCircle2 aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            )}
            <p className="min-w-0 flex-1 text-sm font-medium leading-snug">{toast.message}</p>
            <button
              aria-label="Dismiss notification"
              className="rounded-lg p-1 opacity-65 transition hover:bg-black/5 hover:opacity-100"
              onClick={onDismiss}
              type="button"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
