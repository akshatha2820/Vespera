import { forwardRef, useId } from 'react';
import { AlertCircle } from 'lucide-react';

export const Input = forwardRef(function Input(
  { label, error, helperText, required, id, className = '', ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errorId = `${inputId}-error`;
  const helperId = `${inputId}-helper`;
  const describedBy =
    [error ? errorId : null, helperText ? helperId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-ink">
          {label}
          {required && (
            <span className="ml-1 text-semantic-error" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        required={required}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={describedBy}
        className={[
          'h-10 w-full rounded-sm border bg-white px-3.5 text-sm text-ink placeholder:text-taupe transition-colors outline-none',
          error
            ? 'border-semantic-error focus:border-semantic-error'
            : 'border-sand focus:border-espresso focus:shadow-glow-gold',
          className,
        ].join(' ')}
        {...rest}
      />
      {helperText && !error && (
        <p id={helperId} className="text-xs text-ink-muted">
          {helperText}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="flex items-center gap-1.5 text-xs text-semantic-error">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
});

export const Select = forwardRef(function Select(
  { label, error, helperText, required, id, className = '', children, ...rest },
  ref,
) {
  const autoId = useId();
  const selectId = id ?? autoId;
  const errorId = `${selectId}-error`;

  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label htmlFor={selectId} className="block text-sm font-medium text-ink">
          {label}
          {required && (
            <span className="ml-1 text-semantic-error" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      <select
        ref={ref}
        id={selectId}
        required={required}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? errorId : undefined}
        className={[
          'h-10 w-full rounded-sm border bg-white px-3 text-sm text-ink transition-colors outline-none',
          error
            ? 'border-semantic-error'
            : 'border-sand focus:border-espresso focus:shadow-glow-gold',
          className,
        ].join(' ')}
        {...rest}
      >
        {children}
      </select>
      {helperText && !error && <p className="text-xs text-ink-muted">{helperText}</p>}
      {error && (
        <p id={errorId} role="alert" className="flex items-center gap-1.5 text-xs text-semantic-error">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
});

export const Textarea = forwardRef(function Textarea(
  { label, error, helperText, required, id, className = '', rows = 3, ...rest },
  ref,
) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const errorId = `${fieldId}-error`;

  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label htmlFor={fieldId} className="block text-sm font-medium text-ink">
          {label}
          {required && (
            <span className="ml-1 text-semantic-error" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      <textarea
        ref={ref}
        id={fieldId}
        rows={rows}
        required={required}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? errorId : undefined}
        className={[
          'w-full rounded-sm border bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-taupe transition-colors outline-none',
          error
            ? 'border-semantic-error'
            : 'border-sand focus:border-espresso focus:shadow-glow-gold',
          className,
        ].join(' ')}
        {...rest}
      />
      {helperText && !error && <p className="text-xs text-ink-muted">{helperText}</p>}
      {error && (
        <p id={errorId} role="alert" className="flex items-center gap-1.5 text-xs text-semantic-error">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
});
