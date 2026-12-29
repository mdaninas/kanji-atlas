export function FuriganaToggle({ t, checked, onChange }) {
  return (
    <label className="toggleLabel">
      <input type="checkbox" checked={checked} onChange={() => onChange(!checked)} />
      {t('furiganaShow')}
    </label>
  );
}
