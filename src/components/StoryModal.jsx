import { useRef, useState } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap.js';
import { renderJapanese } from '../utils/highlight.jsx';
import { Icon } from './Icon.jsx';
import { FuriganaToggle } from './FuriganaToggle.jsx';
import { SpeakerButton } from './ReadingLines.jsx';

export function StoryModal({ t, session, showFurigana, onToggleFurigana, onClose }) {
  const { story, answers, answer, generate, isLoading, error } = session;
  const [showTranslation, setShowTranslation] = useState(false);
  const contentRef = useRef(null);
  const modalRef = useFocusTrap(true, { initialFocusRef: contentRef });
  const furigana = showFurigana && story ? story.furigana : [];

  return (
    <div className="modalBackdrop" role="presentation" onClick={onClose}>
      <section
        ref={modalRef}
        className="vocabModal storyModal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="story-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modalHeader">
          <h2 id="story-title">{t('storyTitle')}</h2>
          <button type="button" className="iconButton" onClick={onClose} aria-label={t('close')}>
            <Icon name="close" />
          </button>
        </div>
        <p ref={contentRef} tabIndex={-1} className="modalIntro">{t('storyHint')}</p>

        <div className="quizActions storyActions">
          <button type="button" className="primaryButton" onClick={generate} disabled={isLoading}>
            {story ? t('storyNew') : t('storyCreate')}
          </button>
          {story && <FuriganaToggle t={t} checked={showFurigana} onChange={onToggleFurigana} />}
          {story && (
            <label className="toggleLabel">
              <input
                type="checkbox"
                checked={showTranslation}
                onChange={() => setShowTranslation((current) => !current)}
              />
              {t('storyTranslation')}
            </label>
          )}
        </div>

        {error && <div className="loadError" role="alert">{error}</div>}
        {isLoading && (
          <div className="loadingQuizPanel" role="status">
            <span className="loadingSpinner" />
            <strong>{t('storyLoading')}</strong>
          </div>
        )}

        {story && !isLoading && (
          <section className="quizPanel">
            <p className="eyebrow">{story.level}</p>
            <h3 lang="ja">
              {renderJapanese(story.title, { furigana })}
              <SpeakerButton text={story.sentences.map((item) => item.japanese).join('')} label={t('playAudio')} />
            </h3>
            <div className="storyText">
              {story.sentences.map((item, index) => (
                <p key={index}>
                  <span lang="ja">
                    {renderJapanese(item.japanese, { furigana, highlightWords: story.words.map(({ word }) => word) })}
                  </span>
                  {showTranslation && <small>{item.translation}</small>}
                </p>
              ))}
            </div>
            <h3>{t('storyQuestions')}</h3>
            <div className="quizList">
              {story.questions.map((question) => {
                const selected = answers[question.id];
                return (
                  <article className="quizQuestion" key={question.id}>
                    <p className="quizPrompt" lang="ja">{question.question}</p>
                    <div className="choiceList">
                      {Object.entries(question.choices).map(([label, choice]) => {
                        const isCorrect = label === question.answer;
                        let className = '';
                        if (selected && isCorrect) className = 'correctChoice';
                        else if (selected === label) className = 'wrongChoice';
                        return (
                          <button
                            type="button"
                            key={label}
                            className={className}
                            onClick={() => answer(question.id, label)}
                            disabled={Boolean(selected) && !isCorrect && selected !== label}
                          >
                            <strong>{label}</strong>
                            <span lang="ja">{choice}</span>
                          </button>
                        );
                      })}
                    </div>
                    {selected && <small>{question.explanation}</small>}
                  </article>
                );
              })}
            </div>
          </section>
        )}

        <div className="modalFooter">
          <button type="button" className="paperButton" onClick={onClose}>{t('close')}</button>
        </div>
      </section>
    </div>
  );
}
