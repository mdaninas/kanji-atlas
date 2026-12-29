export const DEFAULT_QUIZ_TYPE = 'reading';

export const QUIZ_TYPES = [
  { value: 'reading', labelKey: 'quizTypeReading' },
  { value: 'writing', labelKey: 'quizTypeWriting' },
  { value: 'context', labelKey: 'quizTypeContext' },
  { value: 'synonym', labelKey: 'quizTypeSynonym' },
];

export function normalizeQuizType(value) {
  return QUIZ_TYPES.some((type) => type.value === value) ? value : DEFAULT_QUIZ_TYPE;
}
