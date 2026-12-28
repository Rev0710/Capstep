// Same list as server/src/data/expertise.js.
export const EXPERTISE = [
  ['Programmer', 'Writes the code'],
  ['UI/UX Designer', 'Designs the screens'],
  ['Documentation / Researcher', 'Writes the paper and studies'],
  ['QA Tester', 'Finds and reports bugs'],
  ['Project Manager', 'Plans and keeps the team on track'],
  ['Generalist', 'A bit of everything'],
];

// One tap to choose. Tapping the chosen one again clears it.
export default function ExpertisePicker({ value, onChange, legend = 'What are you best at?', hint }) {
  return (
    <fieldset className="expertise">
      <legend>{legend}</legend>
      {hint && <p className="hint">{hint}</p>}
      <div className="expertise-grid">
        {EXPERTISE.map(([name, about]) => (
          <label key={name} className={value === name ? 'on' : ''}>
            <input type="radio" name="expertise" value={name} checked={value === name} onChange={() => onChange(name)} onClick={() => { if (value === name) onChange(''); }} />
            <b>{name}</b><small>{about}</small>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
