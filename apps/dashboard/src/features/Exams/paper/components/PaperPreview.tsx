'use client';

import { forwardRef, Fragment, type CSSProperties, type ReactNode } from 'react';
import { boldPieces, type ExamPaper, type ExamPaperHeader, type ExamPaperQuestion } from '@sms/contracts';
import { formatPoints, partPoints, questionCount, showsPoints, shuffledOrder, splitBlanks } from '../config/examPaperModel';
import { PAPER_CSS } from '../config/paperDocument';
import { PAPER_LABELS, PART_NUMERALS, type PaperLabels } from '../config/paperLabels';
import { isMathLine } from '../config/paperMath';
import { Chart, Figure, MathText, Operations } from './PaperMath';

/**
 * The reading text with its bold words. A plain `<b>` sets no direction of
 * its own, so a bold run beside a comma or a year reads in the text's order.
 * A text without bold prints as a single string, as before bold existed.
 */
function ReadingText({ text }: { text: ExamPaper['text'] }) {
  if (!text.bold?.length) return <>{text.body}</>;
  return <>{boldPieces(text.body, text.bold).map((piece, index) => (piece.bold ? <b key={index}>{piece.text}</b> : <Fragment key={index}>{piece.text}</Fragment>))}</>;
}

type Props = {
  paper: ExamPaper;
  numbers: Map<string, number>;
  activeQuestionId: string | null;
  /** The answer key: ticked boxes, expected answers and the order, in green. */
  showKey: boolean;
  logo?: string | null;
  /** The Ministry of Education's emblem, as an absolute address the print frame can reach. */
  ministry?: string | null;
  /** Shown on a paper with nothing on it yet, in the editor's language. */
  emptyText: string;
  onSelectQuestion?: (questionId: string) => void;
  style?: CSSProperties;
};

type Context = { labels: PaperLabels; showKey: boolean; language: ExamPaper['language']; classTest: boolean };

const DOTS = '……';
const LONG_DOTS = '……………………';

function Lines({ count, first }: { count: number; first?: string }) {
  if (count <= 0) return null;
  return (
    <div className="lines">
      {Array.from({ length: count }, (_, index) => <div key={index} className="line" dir="auto">{index === 0 ? first : null}</div>)}
    </div>
  );
}

function Box({ ticked }: { ticked: boolean }) {
  return <span className={ticked ? 'box ok' : 'box'}>{ticked ? '✓' : ''}</span>;
}

/**
 * The question's words, line by line: blanks drawn where a fill-in question
 * has them, fractions stacked, a calculation printed left to right, and
 * `after` (its points) right at the end of the first line, the instruction,
 * as the school's papers write them: "أضع وأنجز ما يلي: (7 ن)".
 */
function Prompt({ question, after }: { question: ExamPaperQuestion; after?: ReactNode }) {
  return (
    <>
      {question.prompt.split('\n').map((line, index) => {
        const pieces = question.type === 'fill_blank' ? splitBlanks(line) : [line];
        const math = isMathLine(line);
        return (
          <span key={index} className={math ? (index === 0 ? 'pl math-line lead' : 'pl math-line') : 'pl'} dir={math ? 'ltr' : undefined}>
            {pieces.map((piece, at) => (
              <Fragment key={at}>
                <MathText text={piece} />
                {at < pieces.length - 1 && <span className="blank" />}
              </Fragment>
            ))}
            {/* An empty line keeps its height. */}
            {!line && ' '}
            {index === 0 && after}
          </span>
        );
      })}
    </>
  );
}

/** Two columns to connect with a line: the left in order, the right shuffled. */
function Matching({ question, context }: { question: ExamPaperQuestion; context: Context }) {
  const pairs = question.pairs.filter((pair) => pair.left.trim() || pair.right.trim());
  const order = shuffledOrder(`${question.id}:match`, pairs.length);
  return (
    <div className="match">
      {pairs.map((pair, row) => {
        const right = pairs[order[row]];
        return (
          <div key={pair.id} className="match-row">
            <span className="match-left" dir="auto">{pair.left}</span>
            <span className="match-dot" />
            <span className="match-dot" />
            <span className="match-right" dir="auto">
              {right.right}
              {context.showKey && right.left.trim() && <span className="key-inline"> ← {right.left}</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** A table to fill in: an empty cell is dotted for the pupil. */
function Table({ question }: { question: ExamPaperQuestion }) {
  const { columns, rows } = question.table;
  if (!columns.length) return null;
  return (
    <table className="fill-table">
      <thead><tr>{columns.map((column, index) => <th key={index} dir="auto"><MathText text={column} /></th>)}</tr></thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index}>{columns.map((_, cell) => <td key={cell} dir="auto">{row[cell]?.trim() ? <MathText text={row[cell]} /> : <span className="dots">{LONG_DOTS}</span>}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

/** "given → answer" rows, the first one filled in as the example. */
function Transform({ question, context }: { question: ExamPaperQuestion; context: Context }) {
  const rows = question.pairs.filter((pair) => pair.left.trim());
  // Words go two to a line, as on the school's papers; sentences one.
  const wide = rows.some((pair) => pair.left.trim().length > 18);
  return (
    <div className={wide ? 'transform wide' : 'transform'}>
      {rows.map((pair, index) => {
        const isExample = question.example && index === 0;
        return (
          <div key={pair.id} className={isExample ? 'tr example' : 'tr'}>
            {isExample && <b>{context.labels.example} : </b>}
            <span dir="auto">{pair.left}</span>
            <span className="arrow">{context.language === 'ar' ? '←' : '→'}</span>
            {isExample || (context.showKey && pair.right.trim())
              ? <span dir="auto" className={isExample ? undefined : 'key-inline'}>{pair.right}</span>
              : <span className="dots">{LONG_DOTS}</span>}
          </div>
        );
      })}
    </div>
  );
}

function Answer({ question, context }: { question: ExamPaperQuestion; context: Context }) {
  const { labels, showKey } = context;
  switch (question.type) {
    case 'mcq':
      return (
        <div className="choices">
          {question.choices.filter((choice) => choice.text.trim()).map((choice) => (
            <span key={choice.id} dir="auto"><Box ticked={showKey && choice.id === question.correctChoiceId} />{choice.text}</span>
          ))}
        </div>
      );
    case 'true_false': {
      // Several statements under one instruction, each with its own boxes, as the CE6 papers ask them.
      const statements = question.pairs.filter((pair) => pair.left.trim());
      if (statements.length) {
        return (
          <ul className="tf-list">
            {statements.map((pair) => (
              <li key={pair.id}>
                <span dir="auto">– <MathText text={pair.left} /></span>
                <span className="tf-boxes">
                  <span><Box ticked={showKey && pair.right === 'true'} />{labels.true}</span>
                  <span><Box ticked={showKey && pair.right === 'false'} />{labels.false}</span>
                </span>
              </li>
            ))}
          </ul>
        );
      }
      return (
        <div className="choices">
          <span><Box ticked={showKey && question.answer === true} />{labels.true}</span>
          <span><Box ticked={showKey && question.answer === false} />{labels.false}</span>
        </div>
      );
    }
    case 'short_answer':
      return (
        <>
          <Lines count={question.lines} first={showKey ? question.expected : undefined} />
          {showKey && question.lines === 0 && question.expected.trim() && <div className="key" dir="auto">{labels.answer} : {question.expected}</div>}
        </>
      );
    case 'writing':
      return (
        <>
          <Lines count={question.lines} />
          {showKey && question.expected.trim() && <div className="key" dir="auto">{labels.criteria} : {question.expected}</div>}
        </>
      );
    case 'fill_blank':
      return showKey && question.expected.trim() ? <div className="key" dir="auto">{labels.answer} : {question.expected}</div> : null;
    case 'matching':
      return <Matching question={question} context={context} />;
    case 'table':
      return (
        <>
          <Table question={question} />
          {showKey && question.expected.trim() && <div className="key" dir="auto">{labels.answer} : {question.expected}</div>}
        </>
      );
    case 'transform':
      return <Transform question={question} context={context} />;
    case 'operations':
      return <Operations question={question} showKey={showKey} />;
    case 'figure':
      return (
        <>
          <Figure question={question} />
          {showKey && question.expected.trim() && <div className="key" dir="auto">{labels.criteria} : {question.expected}</div>}
        </>
      );
    case 'chart':
      return (
        <>
          <Chart question={question} />
          <Lines count={question.lines} first={showKey ? question.expected : undefined} />
          {showKey && question.lines === 0 && question.expected.trim() && <div className="key" dir="auto">{labels.answer} : {question.expected}</div>}
        </>
      );
    case 'reorder': {
      const sentences = question.sentences.filter((sentence) => sentence.trim());
      const order = shuffledOrder(question.id, sentences.length);
      // The pupil numbers the sentences in a dotted box, as the school's and the CE6 papers ask.
      return (
        <ul className="sentences numbered">
          {order.map((sentence, position) => (
            <li key={position} dir="auto"><span className="num-box">{showKey ? sentence + 1 : '....'}</span> <MathText text={sentences[sentence]} /></li>
          ))}
        </ul>
      );
    }
  }
}

type HeaderProps = { header: ExamPaperHeader; labels: PaperLabels; language: ExamPaper['language']; logo?: string | null; ministry?: string | null };

/** A space for the pupil to write in, with its label. */
function Blank({ label, wide }: { label: string; wide?: boolean }) {
  return <div className={['slot', wide && 'wide'].filter(Boolean).join(' ')}><b>{label}</b><span className="write" /></div>;
}

/**
 * The paper's letterhead, for an exam and a class test alike: the Ministry's
 * emblem and the school's logo around what the paper is, then a strip where
 * the pupil writes their name, and beside it, in its own bordered box, the
 * mark out of the exam's total.
 */
function PaperHeader({ header, labels, language, logo, ministry }: HeaderProps) {
  const classTest = header.kind === 'continuous';
  // A class test names its level on its top line, beside the test: "المراقبة المستمرة 1 للأسدس الأول – المستوى الثالث".
  const chips = classTest
    ? []
    : [header.level, header.session && `${labels.session} : ${header.session}`, header.duration && `${labels.duration} : ${header.duration}`];
  // One line: a provincial exam names the certificate it is for after its kind.
  const line = classTest
    ? header.session.trim() || labels.kinds.continuous
    : header.kind === 'provincial' ? `${labels.kinds.provincial} ${labels.certificate}` : labels.kinds[header.kind];
  // Out of the exam's total marks, as the teacher set them: no conversion printed.
  const scale = `/ ${formatPoints(header.totalPoints, language)}`;
  return (
    <header className="paper-head">
      <div className="lh">
        <div className="lh-side">
          {/* Plain images: the print frame copies the paper's markup, which next/image would not survive. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {ministry && <img className="ministry" src={ministry} alt="" />}
          {!classTest && header.direction.trim() && <span className="lh-note" dir="auto">{labels.direction} : {header.direction}</span>}
        </div>
        <div className="lh-title">
          <span className="pill" dir="auto">{classTest && header.level.trim() ? `${line} – ${header.level.trim()}` : line}</span>
          <h2 dir="auto">{header.subject.trim() || DOTS}</h2>
          {classTest && header.component.trim() && <h3 dir="auto">{header.component}</h3>}
          {chips.some((chip) => chip?.trim()) && (
            <div className="chips">{chips.filter((chip) => chip?.trim()).map((chip, index) => <span key={index} dir="auto">{chip}</span>)}</div>
          )}
        </div>
        <div className="lh-side">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logo && <img className="school-logo" src={logo} alt="" />}
          {/* The logo already names the school: the name stands in for it only. */}
          {!logo && header.school.trim() && <span className="lh-note school" dir="auto">{header.school}</span>}
        </div>
      </div>
      <div className="id-strip">
        <div className="id-fields">
          {classTest
            ? <><Blank label={labels.name} wide /><Blank label={labels.classroom} /></>
            : <><Blank label={labels.pupil} wide /><Blank label={labels.examNumber} /></>}
        </div>
        {/* Printed points or not, the teacher writes the mark here. */}
        <div className="score">
          <span className="score-label">{labels.mark}</span>
          <span className="score-value"><span className="write" /> {scale}</span>
        </div>
      </div>
    </header>
  );
}

/**
 * The pupil's paper, as it prints: an A4 sheet in the paper's language and
 * direction. A standardized exam prints its official header and points; a
 * class test prints the school's own layout. Clicking a question opens it in
 * the editor.
 */
export const PaperPreview = forwardRef<HTMLDivElement, Props>(function PaperPreview(
  { paper, numbers, activeQuestionId, showKey, logo, ministry, emptyText, onSelectQuestion, style },
  ref,
) {
  const { language, header, text } = paper;
  const labels = PAPER_LABELS[language];
  const classTest = header.kind === 'continuous';
  const pointed = showsPoints(paper);
  const context: Context = { labels, showKey, language, classTest };
  const points = (value: number) => labels.points(formatPoints(value, language));
  const hasText = !text.none && Boolean(text.title.trim() || text.body.trim());
  const isEmpty = !hasText && questionCount(paper) === 0;

  return (
    <>
      <style>{PAPER_CSS}</style>
      <div ref={ref} className={classTest ? 'exam-paper class-test' : 'exam-paper'} dir={language === 'ar' ? 'rtl' : 'ltr'} lang={language} style={style}>
        <div className="frame" aria-hidden />
        <PaperHeader header={header} labels={labels} language={language} logo={logo} ministry={ministry} />

        {isEmpty ? <p className="empty">{emptyText}</p> : (
          <>
            {hasText && (
              <>
                <p className="instruction">{labels.instruction}</p>
                <div className="text">
                  {text.title.trim() && <h3 dir="auto">{text.title}</h3>}
                  <p dir="auto"><ReadingText text={text} /></p>
                  {text.source?.trim() && <p className="source" dir="auto">{text.source}</p>}
                </div>
              </>
            )}
            {paper.parts.map((part, index) => {
              const partTotal = part.planned > 0 ? part.planned : partPoints(part);
              const title = part.title.trim();
              return (
                <section key={part.id} className="part">
                  {classTest
                    ? title && <h4 className="topic" dir="auto">{title}{pointed && ` (${points(partTotal)})`}</h4>
                    : <h4 dir="auto">{PART_NUMERALS[language][index] ?? index + 1}. {title || DOTS} ({points(partTotal)})</h4>}
                  {part.questions.map((question) => (
                    <div
                      key={question.id}
                      data-question={question.id}
                      className={question.id === activeQuestionId ? 'q is-active' : 'q'}
                      onClick={onSelectQuestion ? () => onSelectQuestion(question.id) : undefined}
                    >
                      <div className="q-head">
                        <span className="num">{numbers.get(question.id)}</span>
                        <span className="prompt" dir="auto">
                          <Prompt question={question} after={pointed ? <span className="pts">({points(question.points)})</span> : undefined} />
                        </span>
                      </div>
                      <Answer question={question} context={context} />
                    </div>
                  ))}
                </section>
              );
            })}
            <p className="closing">{labels.closing}</p>
          </>
        )}
      </div>
    </>
  );
});
