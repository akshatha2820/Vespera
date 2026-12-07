import { AlertTriangle, CheckCircle2, Circle } from 'lucide-react';
import { evaluateCustomerPassword } from '@/utils/passwordStrength';

export function PasswordStrengthMeter({ password, minLength = 8 }) {
  if (!password) return null;
  const { score, label, checks } = evaluateCustomerPassword(password, minLength);

  const barColors = [
    'bg-cream-300',
    'bg-semantic-error',
    'bg-semantic-warning',
    'bg-sf-gold-500',
    'bg-semantic-success',
  ];

  const rules = [
    { key: 'minLength', label: `${minLength}+ chars` },
    { key: 'hasUpper', label: 'Uppercase (A–Z)' },
    { key: 'hasLower', label: 'Lowercase (a–z)' },
    { key: 'hasNumber', label: 'Number (0–9)' },
    { key: 'hasSpecial', label: 'Symbol (!@#$)' },
  ];

  return (
    <div className="rounded-sm border border-cream-300 bg-cream-100/70 p-3 space-y-2" aria-live="polite">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-sf-ink-600">Credential Strength</span>
        <span
          className={`font-semibold ${
            score >= 4
              ? 'text-semantic-success'
              : score === 3
                ? 'text-sf-gold-700'
                : score === 2
                  ? 'text-semantic-warning'
                  : 'text-semantic-error'
          }`}
        >
          {label}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((seg) => (
          <div
            key={seg}
            className={`h-1.5 rounded-pill transition-colors ${
              score >= seg ? barColors[score] : 'bg-cream-300'
            }`}
          />
        ))}
      </div>

      <ul className="grid grid-cols-2 sm:grid-cols-3 gap-x-2 gap-y-1 pt-0.5 text-[11px]">
        {rules.map((r) => {
          const ok = checks[r.key];
          return (
            <li
              key={r.key}
              className={`flex items-center gap-1 ${ok ? 'text-semantic-success' : 'text-sf-ink-400'}`}
            >
              {ok ? (
                <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
              ) : (
                <Circle className="h-3 w-3 shrink-0" aria-hidden="true" />
              )}
              <span>{r.label}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ConfirmPasswordMatchBadge({ password, confirmPassword }) {
  if (!confirmPassword) return null;
  const matches = password === confirmPassword;
  return (
    <p
      className={`text-[11px] font-medium flex items-center gap-1 ${
        matches ? 'text-semantic-success' : 'text-semantic-error'
      }`}
    >
      {matches ? (
        <>
          <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Passwords match</span>
        </>
      ) : (
        <span>Passwords do not match yet</span>
      )}
    </p>
  );
}

export function CapsLockNotice({ active }) {
  if (!active) return null;
  return (
    <p
      role="status"
      className="flex items-center gap-1.5 text-[11px] font-medium text-semantic-warning"
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Caps Lock is on</span>
    </p>
  );
}
