import { useId } from 'react';
import { createPortal } from 'react-dom';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';

interface Props {
  title: string;
  description: string;
  action: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function ConfirmDialog({ title, description, action, onCancel, onConfirm }: Props) {
  const id = useId();
  const dialog = useDialogBehavior(onCancel);
  return createPortal(
    <div className="paper-modal-backdrop" onClick={event => {
      if (event.target === event.currentTarget) onCancel();
    }}>
      <div className="paper-modal paper-modal-offer" ref={dialog} role="dialog" aria-modal="true"
        aria-labelledby={id} aria-describedby={id + '-detail'}>
        <h2 id={id} className="paper-modal-title">{title}</h2>
        <p id={id + '-detail'} className="my-4 text-base">{description}</p>
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className="site-btn-secondary" onClick={onCancel}>Cancel</button>
          <button type="button" className="site-btn-secondary site-btn-danger" onClick={onConfirm}>{action}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
