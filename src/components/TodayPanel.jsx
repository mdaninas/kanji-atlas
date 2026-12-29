export function TodayPanel({ t, dueCount, newCount, mistakeCount, levels, onStart, onPracticeMistakes }) {
  return (
    <section className="todayPanel appShell" aria-labelledby="today-title">
      <div className="todayPlan">
        <h2 id="today-title">{t('todayTitle')}</h2>
        <p>{t('todayPlan', { due: dueCount, fresh: newCount })}</p>
        <div className="todayActions">
          <button type="button" className="primaryButton" onClick={onStart} disabled={dueCount + newCount === 0}>
            {t('todayStart')}
          </button>
          {mistakeCount > 0 && (
            <button type="button" className="paperButton" onClick={onPracticeMistakes}>
              {t('todayMistakes', { count: mistakeCount })}
            </button>
          )}
        </div>
      </div>
      <ul className="levelProgress">
        {levels.map(({ label, mastered, total }) => (
          <li key={label}>
            <span>{t('levelProgress', { level: label, mastered, total })}</span>
            <progress value={mastered} max={total || 1} aria-label={label} />
          </li>
        ))}
      </ul>
    </section>
  );
}
