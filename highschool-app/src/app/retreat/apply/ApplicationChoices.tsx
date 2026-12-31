import styles from "./application.module.css";

export function Required() {
  return <span className={styles.required} aria-hidden="true"> *</span>;
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={`${id}-error`} className={styles.error}>{message}</p> : null;
}

export default function ApplicationChoices({ id, label, values, labels = values, value, onChange, error, descriptionId, required = true }: {
  id: string;
  label: string;
  values: readonly string[];
  labels?: readonly string[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
  descriptionId?: string;
  required?: boolean;
}) {
  return (
    <fieldset id={id} className={styles.field} data-invalid={!!error}
      aria-describedby={[descriptionId, error && `${id}-error`].filter(Boolean).join(" ") || undefined}>
      <legend>{label}{required ? <Required /> : <span className={styles.optional}>선택</span>}</legend>
      <div className={styles.choices} style={{ gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))` }}>
        {values.map((option, index) => (
          <label className={styles.choice} key={option}>
            <input name={id} type="radio" value={option} checked={value === option} required={required} onChange={() => onChange(option)} />
            <span>{labels[index]}</span>
          </label>
        ))}
      </div>
      <FieldError id={id} message={error} />
    </fieldset>
  );
}
