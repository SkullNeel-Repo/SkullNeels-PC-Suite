import { useEffect, useRef } from 'react';
import { useTheme } from '../../context/ThemeContext';

/**
 * Reusable native <dialog> shell for Voice Studio modals.
 * Provides browser-native focus trap, Escape handling, backdrop click dismissal,
 * and consistent light/dark surface tokens across all Voice Studio dialogs.
 */
export default function StudioDialog({
  isOpen,
  onClose,
  labelledBy,
  maxWidthClass = 'max-w-2xl',
  className = '',
  children
}) {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const dialogRef = useRef(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return undefined;
    if (isOpen) {
      if (!el.open) {
        try {
          el.showModal();
        } catch {
          el.setAttribute('open', '');
        }
      }
    } else if (el.open) {
      try {
        el.close();
      } catch {
        el.removeAttribute('open');
      }
    }
    return undefined;
  }, [isOpen]);

  if (!isOpen) return null;

  const surfaceCls = isLight
    ? 'bg-white border-slate-200 text-slate-900 shadow-2xl'
    : 'bg-[#101318] border-white/[0.12] text-slate-100 shadow-2xl';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose?.();
      }}
      className={`m-auto w-[calc(100%-2rem)] ${maxWidthClass} max-h-[90vh] rounded-xl border p-0 overflow-hidden backdrop:bg-black/65 ${surfaceCls} ${className}`}
    >
      {children}
    </dialog>
  );
}
