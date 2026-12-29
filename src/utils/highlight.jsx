function longestMatch(words, text, index) {
  return words.find((word) => text.startsWith(word, index));
}

/** Render Japanese text with highlighted words and, when asked, hiragana above the kanji. */
export function renderJapanese(text, { highlightWords = [], furigana = [] } = {}) {
  const highlights = new Set(highlightWords);
  const readings = new Map(furigana.map((item) => [item.text, item.reading]));
  const words = [...new Set([...highlights, ...readings.keys()])]
    .filter((word) => word && text.includes(word))
    .sort((first, second) => second.length - first.length);
  const nodes = [];
  let plain = '';
  let index = 0;

  function flush() {
    if (plain) nodes.push(plain);
    plain = '';
  }

  while (index < text.length) {
    const word = longestMatch(words, text, index);
    if (!word) {
      plain += text[index];
      index += 1;
      continue;
    }
    flush();
    const key = `${word}-${index}`;
    const content = readings.has(word)
      ? <ruby key={key}>{word}<rt>{readings.get(word)}</rt></ruby>
      : renderJapanese(word, { furigana });
    nodes.push(highlights.has(word)
      ? <mark className="secondaryHighlight" key={key}>{content}</mark>
      : content);
    index += word.length;
  }
  flush();
  return nodes;
}
