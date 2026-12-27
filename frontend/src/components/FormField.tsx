
interface FormFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  min?: string;
  max?: string;
  maxLength?: number;
  disabled?: boolean;
  multiline?: boolean;
  hint?: string;
}

const CONTROL =
  "w-full rounded-xl border border-[#E8E3DF] px-4 py-3 text-sm text-gray-800 placeholder-gray-400 " +
  "focus:outline-none focus:ring-2 focus:ring-[#8B1A3A]/40 focus:border-[#8B1A3A] transition " +
  "disabled:bg-gray-50 disabled:text-gray-500";

export default function FormField({
  id,
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  min,
  max,
  maxLength,
  disabled,
  multiline,
  hint,
}: FormFieldProps) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block text-xs font-semibold uppercase tracking-widest text-gray-600"
      >
        {label}
      </label>

      {multiline ? (
        <textarea
          id={id}
          rows={4}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className={`${CONTROL} resize-none`}
        />
      ) : (
        <input
          id={id}
          type={type}
          value={value}
          min={min}
          max={max}
          maxLength={maxLength}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className={CONTROL}
        />
      )}

      {hint && (
        <p className="mt-1 text-xs text-gray-500">
          {hint}
        </p>
      )}
    </div>
  );
}
