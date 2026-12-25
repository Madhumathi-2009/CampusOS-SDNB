import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, LoaderCircle } from 'lucide-react'

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Delete',
  busyLabel = 'Deleting…',
  busy = false,
  onCancel,
  onConfirm,
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-burgundy-950/55 p-4 backdrop-blur-sm"
          exit={{ opacity: 0 }}
          initial={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <motion.section
            animate={{ opacity: 1, scale: 1, y: 0 }}
            aria-labelledby="confirm-dialog-title"
            aria-modal="true"
            className="w-full max-w-md rounded-3xl border border-gold-400/40 bg-white p-6 shadow-[0_28px_70px_-20px_rgba(43,10,18,0.55)]"
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            role="dialog"
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="flex items-start gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-red-200 bg-red-50 text-red-700">
                <AlertTriangle aria-hidden="true" className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-serif text-xl font-bold text-burgundy-900" id="confirm-dialog-title">
                  {title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-burgundy-900/70">{description}</p>
              </div>
            </div>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                className="rounded-xl border border-burgundy-800/30 bg-white px-4 py-2.5 text-sm font-semibold text-burgundy-800 transition hover:bg-cream active:scale-[0.98]"
                disabled={busy}
                onClick={onCancel}
                type="button"
              >
                Cancel
              </button>
              <button
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-burgundy-900 to-burgundy-700 px-4 py-2.5 text-sm font-semibold text-ivory shadow-md transition hover:brightness-110 active:scale-[0.98] disabled:opacity-65"
                disabled={busy}
                onClick={onConfirm}
                type="button"
              >
                {busy && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}
                {busy ? busyLabel : confirmLabel}
              </button>
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
