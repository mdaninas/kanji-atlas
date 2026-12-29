const LEVEL_RULES = {
  N5: '8 to 18 characters, one clause, です/ます or て-form. Write only very basic words, and only N5 kanji; everything else in kana.',
  N4: '14 to 28 characters, at most two clauses joined with forms like ～ので, ～たら, ～ながら. Only N5 and N4 kanji; harder words in kana.',
  N3: '20 to 40 characters, everyday adult Japanese with grammar like ～ようになる, ～わけではない, ～について. Use N5 to N3 kanji normally.',
  N2: '30 to 55 characters, the tone of news, work, or an explanatory text, with grammar like ～に伴って, ～ざるを得ない, ～にもかかわらず. Use kanji as an adult reader expects.',
  N1: '40 to 75 characters, the written style of an editorial, essay, or formal report, with abstract vocabulary and grammar like ～を余儀なくされる, ～に足る, ～いかんによらず. Use kanji exactly as a newspaper does; never write common kanji words in hiragana.',
};

export function normalizeLevel(value) {
  return Object.hasOwn(LEVEL_RULES, value) ? value : 'N3';
}

export function describeLevels(levels) {
  return [...new Set(levels.map(normalizeLevel))]
    .sort()
    .reverse()
    .map((level) => `- ${level}: ${LEVEL_RULES[level]}`)
    .join('\n');
}
