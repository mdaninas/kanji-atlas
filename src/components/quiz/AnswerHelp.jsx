import { useState } from 'react';
import { describeApiError, postToApi } from '../../claudeApi.js';

// Explanations already paid for, kept while the page is open
const explanations = new Map();

export function AnswerHelp({ t, question, selectedAnswer, language, model }) {
  const isWrong = selectedAnswer !== question.answer;
  const payload = {
    type: question.type,
    word: question.target_vocab,
    reading: question.target_vocab_reading,
    sentence: `${question.sentence_before}${question.target_vocab}${question.sentence_after}`,
    correct: question.answer_text || question.answer_reading,
  };
  const key = JSON.stringify([payload, question.choices[selectedAnswer], language]);
  const [explanation, setExplanation] = useState(() => explanations.get(key));
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState('idle');

  async function explain() {
    setIsLoading(true);
    setError('');
    try {
      const data = await postToApi('/api/explain-answer', {
        ...payload,
        chosen: question.choices[selectedAnswer],
        explanationLanguage: language,
        model,
      });
      explanations.set(key, data.explanation);
      setExplanation(data.explanation);
    } catch (cause) {
      setError(cause.messageKey === 'quizError' ? t('whyWrongError') : describeApiError(t, cause));
    } finally {
      setIsLoading(false);
    }
  }

  async function sendReport() {
    setReport('sending');
    try {
      await postToApi('/api/report-question', { ...payload, choices: Object.values(question.choices) });
      setReport('sent');
    } catch {
      setReport('failed');
    }
  }

  return (
    <div className="answerHelp">
      {explanation && (
        <div className="translationPill answerExplanation">
          <strong>{t('whyWrong')}</strong>
          <span>{explanation.difference}</span>
          {explanation.memoryTip && (
            <>
              <strong>{t('memoryTip')}</strong>
              <span>{explanation.memoryTip}</span>
            </>
          )}
        </div>
      )}
      <div className="answerHelpActions">
        {isWrong && !explanation && (
          <button type="button" className="paperButton" onClick={explain} disabled={isLoading}>
            {isLoading ? t('whyWrongLoading') : t('whyWrong')}
          </button>
        )}
        {report === 'sent' ? null : (
          <button type="button" className="reportButton" onClick={sendReport} disabled={report === 'sending'}>
            {t('reportQuestion')}
          </button>
        )}
        <span role="status">
          {report === 'sent' && t('reportSent')}
          {report === 'failed' && t('reportFailed')}
        </span>
      </div>
      {error && <div className="loadError" role="alert">{error}</div>}
    </div>
  );
}
