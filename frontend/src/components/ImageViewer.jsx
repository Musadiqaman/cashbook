import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export function ImageViewer({ src, alt = 'Attachment', onClose }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (src && dialog && !dialog.open) dialog.showModal();
    if (!src && dialog?.open) dialog.close();
  }, [src]);

  if (!src) return null;

  return createPortal((
    <dialog
      ref={dialogRef}
      className="image-lightbox"
      aria-label="Full-screen image preview"
      onCancel={(event) => { event.preventDefault(); onClose?.(); }}
      onClick={(event) => { if (event.target === dialogRef.current) onClose?.(); }}
    >
      <button type="button" className="image-lightbox-close" onClick={onClose} aria-label="Close image preview">
        <X size={22} />
      </button>
      {src && <img src={src} alt={alt} />}
    </dialog>
  ), document.body);
}
