'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { type ComponentProps, type ReactNode, useRef } from 'react';

type ButtonVariant = 'ink' | 'amber' | 'mint' | 'apricot' | 'cream' | 'outline';
type ButtonProps = ComponentProps<'button'> & { variant?: ButtonVariant };

export function Button({ className = '', variant = 'ink', type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={`ui-button ui-button--${variant} ${className}`} {...props} />;
}

export function Input({ className = '', ...props }: ComponentProps<'input'>) {
  return <input className={`ui-input ${className}`} {...props} />;
}

export function Label({ className = '', ...props }: ComponentProps<'label'>) {
  return <label className={`ui-label ${className}`} {...props} />;
}

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  children: ReactNode;
  className?: string;
};

export function Dialog({ open, onOpenChange, title, children, className = '' }: DialogProps) {
  const openerRef = useRef<HTMLElement | null>(null);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="ui-dialog-overlay" />
        <div className="ui-dialog">
          <DialogPrimitive.Content
            className={`ui-dialog-panel ${className}`}
            aria-describedby={undefined}
            onOpenAutoFocus={() => {
              openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              openerRef.current?.focus({ preventScroll: true });
              openerRef.current = null;
            }}
          >
            <DialogPrimitive.Title>{title}</DialogPrimitive.Title>
            {children}
          </DialogPrimitive.Content>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
