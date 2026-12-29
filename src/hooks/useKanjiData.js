import { useEffect, useMemo, useState } from 'react';
import { LEVELS } from '../constants.js';
import { formatText, normalizeKanji } from '../utils.js';

export function useKanjiData(activeLevelValues, activeLevelLabel, language) {
  const [kanjiByLevel, setKanjiByLevel] = useState({});
  const [isKanjiLoading, setIsKanjiLoading] = useState(true);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    // One level that fails must not hide the others
    Promise.allSettled(
      LEVELS.map((level) => level.loadKanji().then((module) => [
        level.value,
        normalizeKanji(module.default, level.value),
      ])),
    ).then((results) => {
      if (cancelled) return;
      const loaded = results.filter(({ status }) => status === 'fulfilled').map(({ value }) => value);
      setKanjiByLevel(Object.fromEntries(loaded));
      setHasFailed(loaded.length < results.length);
      setIsKanjiLoading(false);
    });

    return () => { cancelled = true; };
  }, []);

  const loadError = hasFailed ? formatText(language, 'kanjiError', { level: activeLevelLabel }) : '';

  const currentKanji = useMemo(
    () => activeLevelValues.flatMap((level) => kanjiByLevel[level] || []),
    [activeLevelValues, kanjiByLevel],
  );

  const allKanji = useMemo(
    () => LEVELS.flatMap((level) => kanjiByLevel[level.value] || []),
    [kanjiByLevel],
  );

  const levelCounts = useMemo(() => {
    const counts = {};
    LEVELS.forEach((level) => {
      counts[level.value] = (kanjiByLevel[level.value] || []).length;
    });
    return counts;
  }, [kanjiByLevel]);

  return { allKanji, currentKanji, isKanjiLoading, loadError, levelCounts };
}
