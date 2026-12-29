import {
  formatQuizExplanation,
  getQuizSentenceParts,
  getQuizSentenceTranslation,
  getQuizSentenceVocabWords,
  getQuizWordTranslation,
} from '../../utils.js';
import { renderJapanese } from '../../utils/highlight.jsx';
import { AnswerHelp } from './AnswerHelp.jsx';
import { SpeakerButton } from '../ReadingLines.jsx';

const ANSWER_LABELS = ['A', 'B', 'C', 'D'];

export function QuizQuestion({
  t,
  question,
  language,
  model,
  showFurigana,
  selectedAnswer,
  onAnswer,
  onNext,
  isActive,
  isLastQuestion,
}) {
  const sentenceParts = getQuizSentenceParts(question);
  const sentenceVocabWords = getQuizSentenceVocabWords(question);
  const secondaryHighlightWords = sentenceVocabWords.filter((w) => w !== sentenceParts.target);
  const wordTranslation = getQuizWordTranslation(question);
  const sentenceTranslation = getQuizSentenceTranslation(question);
  const isRevealed = Boolean(selectedAnswer);
  const annotations = {
    highlightWords: secondaryHighlightWords,
    furigana: showFurigana ? question.furigana || [] : [],
  };
  // These types ask for the word itself, so it stays hidden until the question is answered
  let shownTarget = sentenceParts.target;
  if (!isRevealed && question.type === 'writing') shownTarget = question.answer_reading;
  if (!isRevealed && question.type === 'context') shownTarget = '（　　）';

  return (
    <article className="quizQuestion" id={`q-${question.id}`}>
      <p className="quizPrompt">{question.question}</p>
      <div className="contextSentence" lang="ja">
        <span>{renderJapanese(sentenceParts.before, annotations)}</span>
        <mark lang="ja">{shownTarget}</mark>
        <span>{renderJapanese(sentenceParts.after, annotations)}</span>
      </div>

      <div className="choiceList">
        {ANSWER_LABELS.map((label) => {
          const isSelected = selectedAnswer === label;
          const isCorrect = question.answer === label;
          const className = [
            isRevealed && isCorrect ? 'correctChoice' : '',
            isRevealed && isSelected && !isCorrect ? 'wrongChoice' : '',
          ].filter(Boolean).join(' ');

          return (
            <button
              type="button"
              className={className}
              key={label}
              onClick={() => !isRevealed && onAnswer(label)}
              disabled={isRevealed && !isCorrect && !isSelected}
            >
              <strong>{label}</strong>
              <span lang="ja">{question.choices[label]}</span>
            </button>
          );
        })}
      </div>

      {isRevealed && (
        <>
          <div className="answerPill">
            {t('correctAnswer')}: {question.answer} - <span lang="ja">{question.answer_text || question.answer_reading}</span>
            {question.answer_reading && (
              <SpeakerButton text={question.answer_reading} label={t('playAudio')} />
            )}
          </div>
          {sentenceVocabWords.length > 0 && (
            <div className="sentenceVocabList">
              <strong>{t('sentenceVocab')}</strong>
              <div>
                {sentenceVocabWords.map((word) => <span key={word} lang="ja">{word}</span>)}
              </div>
            </div>
          )}
          {wordTranslation && (
            <div className="translationPill">
              <strong>{t('wordTranslation')}</strong>
              <span>{wordTranslation}</span>
            </div>
          )}
          {sentenceTranslation && (
            <div className="translationPill sentenceMeaning">
              <strong>{t('sentenceTranslation')}</strong>
              <span>{sentenceTranslation}</span>
            </div>
          )}
          {question.type && question.type !== 'reading' && (
            <div className="translationPill" lang="ja">
              <strong lang={language}>{t('soundLabel')}</strong>
              <span>{question.target_vocab}（{question.answer_reading}）</span>
            </div>
          )}
          <small>{formatQuizExplanation(language, question)}</small>
          <AnswerHelp
            t={t}
            question={question}
            selectedAnswer={selectedAnswer}
            language={language}
            model={model}
          />
          {isActive && !isLastQuestion && (
            <button type="button" className="nextQuestionBtn" onClick={onNext}>
              {t('nextQuestionPrefix')} {t('nextQuestion')}
            </button>
          )}
        </>
      )}
    </article>
  );
}
