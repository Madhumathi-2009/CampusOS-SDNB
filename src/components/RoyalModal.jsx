import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'

export default function RoyalModal({
  open,
  onClose,
  title,
  eyebrow,
  titleId = 'royal-modal-title',
  maxWidth = 'max-w-xl',
  children,
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          animate={{ opacity: 1 }}
          className="royal-modal fixed inset-0 z-[70] flex items-center justify-center bg-burgundy-950/65 p-4 backdrop-blur-md"
          exit={{ opacity: 0 }}
          initial={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <motion.section
            animate={{ opacity: 1, scale: 1, y: 0 }}
            aria-labelledby={titleId}
            aria-modal="true"
            className={`auth-scrollbar royal-card max-h-[calc(100dvh-2rem)] w-full ${maxWidth} overflow-y-auto rounded-3xl border border-gold-400/55 bg-white p-5 shadow-[0_34px_90px_-22px_rgba(20,4,9,.72)] sm:p-7`}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            role="dialog"
            transition={{ type: 'spring', stiffness: 340, damping: 28, mass: 0.85 }}
          >
            <div className="flex items-start justify-between gap-4 border-b border-gold-400/20 pb-4">
              <div>
                {eyebrow && (
                  <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold-500">
                    {eyebrow}
                  </p>
                )}
                <h2 className="mt-1 font-serif text-2xl font-bold text-burgundy-900" id={titleId}>
                  {title}
                </h2>
              </div>
              <button
                aria-label="Close modal"
                className="rounded-xl p-2 text-burgundy-900/60 transition hover:bg-cream hover:text-burgundy-950"
                onClick={onClose}
                type="button"
              >
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-5">{children}</div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
