import { useEffect } from 'react';
import { useQuizState } from '../hooks/useQuizState.js';
import { QuizModal } from './QuizModal.jsx';
import { QuizNotice } from './quiz/QuizNotice.jsx';

/** Stays mounted while the dialog is closed, so a quiz keeps generating in the background. */
export function QuizSession({
  isOpen,
  onOpen,
  onClose,
  preferredVocabLevels,
  onPreferredVocabLevelsChange,
  onRecordQuizResults,
  onRecordSession,
  quizCache,
  mistakes,
  mistakesDeck,
  ...modalProps
}) {
  const { t, language, selectedStudySet, quizModel, quizType } = modalProps;
  const quiz = useQuizState({
    isOpen,
    t,
    language,
    selectedStudySet,
    preferredVocabLevels,
    onPreferredVocabLevelsChange,
    quizModel,
    quizType,
    mistakes,
    onRecordQuizResults,
    onRecordSession,
    quizCache,
  });

  // A new deck of missed words arrives when the learner asks to practise them
  useEffect(() => {
    if (mistakesDeck) quiz.loadMistakesDeck(mistakesDeck);
    // The quiz object is new on every render, so it would reload the deck each time
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mistakesDeck]);

  return isOpen
    ? <QuizModal {...modalProps} quiz={quiz} onClose={onClose} />
    : <QuizNotice t={t} quiz={quiz} onOpen={onOpen} />;
}
