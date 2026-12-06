'use client';

import { useEffect, useRef, type HTMLAttributes, type Ref } from 'react';
import { Copy, GripVertical, Trash2, X } from 'lucide-react';
import { cn, SimpleTooltip } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_QUESTION_TYPE_VALUES, type ExamPaperQuestion, type ExamQuestionType } from '@sms/contracts';
import { changeQuestionType, newPaperId, PAIRED_TYPES, type QuestionIssue } from '../config/examPaperModel';
import { parseShapes } from '../config/paperMath';
import { AreaField, Field, NumberField, SelectField, TextField } from './paperFields';

export type QuestionChange = Partial<ExamPaperQuestion> | ((question: ExamPaperQuestion) => ExamPaperQuestion);

export type DragHandleProps = {
  ref?: Ref<HTMLButtonElement>;
  attributes?: HTMLAttributes<HTMLElement>;
  listeners?: Record<string, unknown>;
};

type Props = {
  question: ExamPaperQuestion;
  number: number;
  open: boolean;
  issues: QuestionIssue[];
  /** Puts the cursor in the question field when the row opens. */
  focusPrompt?: boolean;
  onToggle: () => void;
  onChange: (change: QuestionChange) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  handle?: DragHandleProps;
  /** The floating copy that follows the pointer while dragging. */
  overlay?: boolean;
};

function IconButton({ label, onClick, children, className }: { label: string; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <SimpleTooltip content={label}>
      <button type="button" aria-label={label} onClick={(event) => { event.stopPropagation(); onClick(); }}
        className={cn('flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground', className)}>
        {children}
      </button>
    </SimpleTooltip>
  );
}

/** Vrai / Faux, the one chosen in green. */
function TrueFalse({ value, onValue }: { value: boolean | null; onValue: (value: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <div className="inline-flex w-fit shrink-0 overflow-hidden rounded-md border" role="radiogroup">
      {([true, false] as const).map((option) => (
        <button key={String(option)} type="button" role="radio" aria-checked={value === option}
          onClick={() => onValue(option)}
          className={cn('px-3 py-1.5 text-sm', value === option ? 'bg-green-600 text-white' : 'hover:bg-muted')}>
          {option ? t('examPaper.question.true') : t('examPaper.question.false')}
        </button>
      ))}
    </div>
  );
}

/** What each paired type's rows are called, and what stands between their two sides. */
const PAIR_WORDS: Record<string, { title: string; left: string; right: string; between: string; hint: string }> = {
  matching: { title: 'pairs', left: 'matchLeft', right: 'matchRight', between: '—', hint: 'pairsHint' },
  transform: { title: 'transformRows', left: 'transformGiven', right: 'transformAnswer', between: '→', hint: 'transformHint' },
  operations: { title: 'operations', left: 'operationLeft', right: 'operationRight', between: '=', hint: 'operationsHint' },
  chart: { title: 'bars', left: 'barLabel', right: 'barValue', between: ':', hint: 'chartHint' },
};

/** Squared paper or a blank box, its size, its axis and the shapes it gives. */
function FigureEditor({ question, onChange }: Pick<Props, 'question' | 'onChange'>) {
  const { t } = useTranslation();
  const { figure } = question;
  const set = (change: Partial<ExamPaperQuestion['figure']>) => onChange((current) => ({ ...current, figure: { ...current.figure, ...change } }));
  const { errors } = parseShapes(figure.shapes);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex h-9 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-primary" checked={figure.grid} onChange={(event) => set({ grid: event.target.checked })} />
          {t('examPaper.question.figureGrid')}
        </label>
        <Field label={t('examPaper.question.figureColumns')} className="w-24">
          {(id) => <NumberField id={id} value={figure.columns} min={1} max={36} onValue={(columns) => set({ columns: Math.max(1, Math.round(columns)) })} />}
        </Field>
        <Field label={t('examPaper.question.figureRows')} className="w-24">
          {(id) => <NumberField id={id} value={figure.rows} min={1} max={40} onValue={(rows) => set({ rows: Math.max(1, Math.round(rows)) })} />}
        </Field>
        <label className="flex h-9 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-primary" checked={figure.axis !== null}
            onChange={(event) => set({ axis: event.target.checked ? Math.round(figure.columns / 2) : null })} />
          {t('examPaper.question.figureAxis')}
        </label>
        {figure.axis !== null && (
          <Field label={t('examPaper.question.figureAxisColumn')} className="w-24">
            {(id) => <NumberField id={id} value={figure.axis ?? 0} min={1} max={figure.columns - 1} onValue={(axis) => set({ axis: Math.round(axis) })} />}
          </Field>
        )}
      </div>
      <Field label={t('examPaper.question.figureShapes')}>
        {(id) => <AreaField id={id} dir="ltr" className="font-mono text-xs" rows={3} value={figure.shapes} placeholder="A 3,1 B 9,1 C 9,5 D 3,5 A" onChange={(event) => set({ shapes: event.target.value })} />}
      </Field>
      {errors.length > 0 && <p className="text-xs font-medium text-destructive">{t('examPaper.question.figureShapesError', { lines: errors.join(', ') })}</p>}
      <p className="text-xs text-muted-foreground">{t('examPaper.question.figureShapesHint')}</p>
      <Field label={t('examPaper.question.criteria')}>
        {(id) => <AreaField id={id} value={question.expected} rows={2} onChange={(event) => onChange({ expected: event.target.value })} />}
      </Field>
    </div>
  );
}

function QuestionEditor({ question, onChange, focusPrompt }: Pick<Props, 'question' | 'onChange' | 'focusPrompt'>) {
  const { t } = useTranslation();
  const prompt = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!focusPrompt) return;
    prompt.current?.focus();
    prompt.current?.scrollIntoView({ block: 'nearest' });
  }, [focusPrompt]);
  const typeOptions = EXAM_QUESTION_TYPE_VALUES.map((type) => ({ value: type, label: t(`examPaper.types.${type}`) }));
  const setChoices = (change: (choices: ExamPaperQuestion['choices']) => ExamPaperQuestion['choices']) =>
    onChange((current) => ({ ...current, choices: change(current.choices) }));
  const setSentences = (change: (sentences: string[]) => string[]) =>
    onChange((current) => ({ ...current, sentences: change(current.sentences) }));
  const setPairs = (change: (pairs: ExamPaperQuestion['pairs']) => ExamPaperQuestion['pairs']) =>
    onChange((current) => ({ ...current, pairs: change(current.pairs) }));
  const setTable = (change: (table: ExamPaperQuestion['table']) => ExamPaperQuestion['table']) =>
    onChange((current) => ({ ...current, table: change(current.table) }));

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 border-t px-3 pb-3 pt-3" onClick={(event) => event.stopPropagation()}>
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
        <Field label={t('examPaper.question.type')}>
          {(id) => <SelectField id={id} value={question.type} options={typeOptions}
            onValue={(type: ExamQuestionType) => onChange((current) => changeQuestionType(current, type))} />}
        </Field>
        <Field label={t('examPaper.question.points')}>
          {(id) => <NumberField id={id} value={question.points} step={0.5} max={100} onValue={(points) => onChange({ points })} />}
        </Field>
      </div>

      <Field label={question.type === 'true_false' && question.pairs.length === 0 ? t('examPaper.question.statement') : t('examPaper.question.prompt')}>
        {(id) => <AreaField id={id} ref={prompt} value={question.prompt} rows={2} onChange={(event) => onChange({ prompt: event.target.value })} />}
      </Field>

      {question.type === 'mcq' && (
        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.choices')}</span>
          {question.choices.map((choice, index) => (
            <div key={choice.id} className="flex items-center gap-2">
              <input type="radio" name={`correct-${question.id}`} checked={question.correctChoiceId === choice.id}
                onChange={() => onChange({ correctChoiceId: choice.id })}
                aria-label={t('examPaper.question.markCorrect', { number: index + 1 })}
                title={t('examPaper.question.markCorrect', { number: index + 1 })}
                className="size-4 shrink-0 accent-green-600" />
              <TextField className="min-w-0 flex-1" value={choice.text} placeholder={t('examPaper.question.choicePlaceholder', { number: index + 1 })}
                onChange={(event) => setChoices((choices) => choices.map((item) => (item.id === choice.id ? { ...item, text: event.target.value } : item)))} />
              <IconButton label={t('examPaper.question.removeChoice')} onClick={() => onChange((current) => ({
                ...current,
                choices: current.choices.filter((item) => item.id !== choice.id),
                correctChoiceId: current.correctChoiceId === choice.id ? null : current.correctChoiceId,
              }))}><X className="size-3.5" aria-hidden /></IconButton>
            </div>
          ))}
          {question.choices.length < 8 && (
            <button type="button" className="w-fit text-xs font-medium text-primary hover:underline"
              onClick={() => setChoices((choices) => [...choices, { id: newPaperId(), text: '' }])}>
              + {t('examPaper.question.addChoice')}
            </button>
          )}
        </div>
      )}

      {question.type === 'true_false' && (question.pairs.length === 0 ? (
        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.correctAnswer')}</span>
          <TrueFalse value={question.answer} onValue={(answer) => onChange({ answer })} />
          <button type="button" className="w-fit text-xs font-medium text-primary hover:underline"
            onClick={() => onChange((current) => ({ ...current, pairs: [{ id: newPaperId(), left: '', right: '' }, { id: newPaperId(), left: '', right: '' }] }))}>
            + {t('examPaper.question.addStatements')}
          </button>
        </div>
      ) : (
        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.statements')}</span>
          {question.pairs.map((pair, index) => (
            <div key={pair.id} className="flex items-center gap-2">
              <span className="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">{index + 1}</span>
              <TextField className="min-w-0 flex-1" value={pair.left} placeholder={t('examPaper.question.statement')}
                onChange={(event) => setPairs((pairs) => pairs.map((item) => (item.id === pair.id ? { ...item, left: event.target.value } : item)))} />
              <TrueFalse value={pair.right === 'true' ? true : pair.right === 'false' ? false : null}
                onValue={(answer) => setPairs((pairs) => pairs.map((item) => (item.id === pair.id ? { ...item, right: String(answer) } : item)))} />
              <IconButton label={t('examPaper.question.removeRow')} onClick={() => setPairs((pairs) => pairs.filter((item) => item.id !== pair.id))}>
                <X className="size-3.5" aria-hidden />
              </IconButton>
            </div>
          ))}
          {question.pairs.length < 20 && (
            <button type="button" className="w-fit text-xs font-medium text-primary hover:underline"
              onClick={() => setPairs((pairs) => [...pairs, { id: newPaperId(), left: '', right: '' }])}>
              + {t('examPaper.question.addStatement')}
            </button>
          )}
          <p className="text-xs text-muted-foreground">{t('examPaper.question.statementsHint')}</p>
        </div>
      ))}

      {question.type === 'fill_blank' && (
        <>
          <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{t('examPaper.question.blankHint')}</p>
          <Field label={t('examPaper.question.blankAnswers')}>
            {(id) => <TextField id={id} value={question.expected} onChange={(event) => onChange({ expected: event.target.value })} />}
          </Field>
        </>
      )}

      {question.type === 'reorder' && (
        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.sentences')}</span>
          {question.sentences.map((sentence, index) => (
            <div key={index} className="flex items-center gap-2">
              <span className="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">{index + 1}</span>
              <TextField className="min-w-0 flex-1" value={sentence} onChange={(event) => setSentences((sentences) => sentences.map((item, at) => (at === index ? event.target.value : item)))} />
              <IconButton label={t('examPaper.question.removeSentence')} onClick={() => setSentences((sentences) => sentences.filter((_, at) => at !== index))}>
                <X className="size-3.5" aria-hidden />
              </IconButton>
            </div>
          ))}
          {question.sentences.length < 12 && (
            <button type="button" className="w-fit text-xs font-medium text-primary hover:underline" onClick={() => setSentences((sentences) => [...sentences, ''])}>
              + {t('examPaper.question.addSentence')}
            </button>
          )}
        </div>
      )}

      {PAIRED_TYPES.includes(question.type) && (() => {
        const words = PAIR_WORDS[question.type];
        return (
          <div className="grid gap-1.5">
            {question.type === 'transform' && (
              <label className="flex w-fit cursor-pointer items-center gap-2 text-xs">
                <input type="checkbox" className="size-4 accent-primary" checked={question.example} onChange={(event) => onChange({ example: event.target.checked })} />
                {t('examPaper.question.exampleFirst')}
              </label>
            )}
            <span className="text-xs font-medium text-muted-foreground">{t(`examPaper.question.${words.title}`)}</span>
            {question.pairs.map((pair, index) => (
              <div key={pair.id} className="flex items-center gap-2">
                <span className="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
                  {question.type === 'transform' && question.example && index === 0 ? '★' : index + 1}
                </span>
                <TextField className={cn('min-w-0', question.type === 'operations' ? 'flex-2' : 'flex-1')} value={pair.left}
                  dir={question.type === 'operations' ? 'ltr' : undefined}
                  placeholder={t(`examPaper.question.${words.left}`)}
                  onChange={(event) => setPairs((pairs) => pairs.map((item) => (item.id === pair.id ? { ...item, left: event.target.value } : item)))} />
                <span className="shrink-0 text-muted-foreground" aria-hidden>{words.between}</span>
                <TextField className="min-w-0 flex-1" value={pair.right}
                  dir={question.type === 'operations' || question.type === 'chart' ? 'ltr' : undefined}
                  placeholder={t(`examPaper.question.${words.right}`)}
                  onChange={(event) => setPairs((pairs) => pairs.map((item) => (item.id === pair.id ? { ...item, right: event.target.value } : item)))} />
                <IconButton label={t('examPaper.question.removeRow')} onClick={() => setPairs((pairs) => pairs.filter((item) => item.id !== pair.id))}>
                  <X className="size-3.5" aria-hidden />
                </IconButton>
              </div>
            ))}
            {question.pairs.length < 20 && (
              <button type="button" className="w-fit text-xs font-medium text-primary hover:underline"
                onClick={() => setPairs((pairs) => [...pairs, { id: newPaperId(), left: '', right: '' }])}>
                + {t('examPaper.question.addRow')}
              </button>
            )}
            <p className="text-xs text-muted-foreground">{t(`examPaper.question.${words.hint}`)}</p>
          </div>
        );
      })()}

      {question.type === 'figure' && <FigureEditor question={question} onChange={onChange} />}

      {(question.type === 'operations' || question.type === 'chart') && (
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
          <Field label={t('examPaper.question.expected')}>
            {(id) => <AreaField id={id} value={question.expected} rows={2} onChange={(event) => onChange({ expected: event.target.value })} />}
          </Field>
          <Field label={question.type === 'operations' ? t('examPaper.question.workingLines') : t('examPaper.question.lines')}>
            {(id) => <NumberField id={id} value={question.lines} max={30} onValue={(lines) => onChange({ lines: Math.round(lines) })} />}
          </Field>
        </div>
      )}

      {question.type === 'table' && (
        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.table')}</span>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-1">
              <thead>
                <tr>
                  {question.table.columns.map((column, index) => (
                    <th key={index} className="min-w-28 font-normal">
                      <div className="flex items-center gap-1">
                        <TextField className="min-w-0 flex-1 font-semibold" value={column} placeholder={t('examPaper.question.columnPlaceholder', { number: index + 1 })}
                          onChange={(event) => setTable((table) => ({ ...table, columns: table.columns.map((item, at) => (at === index ? event.target.value : item)) }))} />
                        {question.table.columns.length > 1 && (
                          <IconButton label={t('examPaper.question.removeColumn')} onClick={() => setTable((table) => ({
                            columns: table.columns.filter((_, at) => at !== index),
                            rows: table.rows.map((row) => row.filter((_, at) => at !== index)),
                          }))}><X className="size-3.5" aria-hidden /></IconButton>
                        )}
                      </div>
                    </th>
                  ))}
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody>
                {question.table.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {question.table.columns.map((_, cell) => (
                      <td key={cell}>
                        <TextField value={row[cell] ?? ''} placeholder="……"
                          onChange={(event) => setTable((table) => ({
                            ...table,
                            rows: table.rows.map((item, at) => (at === rowIndex ? table.columns.map((__, c) => (c === cell ? event.target.value : item[c] ?? '')) : item)),
                          }))} />
                      </td>
                    ))}
                    <td>
                      <IconButton label={t('examPaper.question.removeRow')} onClick={() => setTable((table) => ({ ...table, rows: table.rows.filter((_, at) => at !== rowIndex) }))}>
                        <X className="size-3.5" aria-hidden />
                      </IconButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex gap-4">
            {question.table.rows.length < 20 && (
              <button type="button" className="w-fit text-xs font-medium text-primary hover:underline"
                onClick={() => setTable((table) => ({ ...table, rows: [...table.rows, table.columns.map(() => '')] }))}>
                + {t('examPaper.question.addRow')}
              </button>
            )}
            {question.table.columns.length < 8 && (
              <button type="button" className="w-fit text-xs font-medium text-primary hover:underline"
                onClick={() => setTable((table) => ({ columns: [...table.columns, ''], rows: table.rows.map((row) => [...row, '']) }))}>
                + {t('examPaper.question.addColumn')}
              </button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">{t('examPaper.question.tableHint')}</p>
          <Field label={t('examPaper.question.blankAnswers')}>
            {(id) => <TextField id={id} value={question.expected} onChange={(event) => onChange({ expected: event.target.value })} />}
          </Field>
        </div>
      )}

      {(question.type === 'short_answer' || question.type === 'writing') && (
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
          <Field label={question.type === 'writing' ? t('examPaper.question.criteria') : t('examPaper.question.expected')}>
            {(id) => <AreaField id={id} value={question.expected} rows={question.type === 'writing' ? 3 : 2} onChange={(event) => onChange({ expected: event.target.value })} />}
          </Field>
          <Field label={t('examPaper.question.lines')}>
            {(id) => <NumberField id={id} value={question.lines} max={30} onValue={(lines) => onChange({ lines: Math.round(lines) })} />}
          </Field>
        </div>
      )}

      <p className="text-xs text-muted-foreground">{t('examPaper.question.mathHint')} {t('examPaper.question.tip')}</p>
    </div>
  );
}

/** One question of a part: a line that opens into its form. */
export function QuestionRow({ question, number, open, issues, focusPrompt, onToggle, onChange, onDuplicate, onDelete, handle, overlay }: Props) {
  const { t } = useTranslation();
  const incomplete = issues.length > 0;
  const missing = issues.map((issue) => t(`examPaper.issues.${issue}`)).join(' · ');
  const preview = question.prompt.split('\n')[0].trim();

  return (
    <div className={cn(
      'min-w-0 rounded-lg border bg-card transition-shadow',
      open && 'border-primary shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_14%,transparent)]',
      overlay && 'rotate-[1.5deg] shadow-xl',
    )}>
      <div role="button" tabIndex={0} aria-expanded={open}
        onClick={onToggle}
        onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onToggle(); } }}
        className="flex min-h-10 cursor-pointer items-center gap-1.5 px-1.5 py-1 outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
        <SimpleTooltip content={t('examPaper.actions.drag')}>
          <button type="button" ref={handle?.ref} {...handle?.attributes} {...(handle?.listeners ?? {})}
            aria-label={t('examPaper.actions.drag')} onClick={(event) => event.stopPropagation()}
            className="flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted active:cursor-grabbing">
            <GripVertical className="size-4" aria-hidden />
          </button>
        </SimpleTooltip>
        <SimpleTooltip content={incomplete ? missing : t('examPaper.question.complete')}>
          <span className={cn(
            'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
            incomplete ? 'bg-amber-500 text-white' : open ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground',
          )}>{number}</span>
        </SimpleTooltip>
        <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
          {t(`examPaper.typeShort.${question.type}`)}
        </span>
        <span dir="auto" className={cn('min-w-0 flex-1 truncate text-sm', !preview && 'italic text-muted-foreground')}>
          {preview || t('examPaper.question.noPrompt')}
        </span>
        <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">{t('examPaper.pointsShort', { count: question.points })}</span>
        <IconButton label={t('examPaper.actions.duplicate')} onClick={onDuplicate}><Copy className="size-3.5" aria-hidden /></IconButton>
        <IconButton label={t('examPaper.actions.deleteQuestion')} onClick={onDelete} className="hover:text-destructive"><Trash2 className="size-3.5" aria-hidden /></IconButton>
      </div>
      {open && !overlay && <QuestionEditor question={question} onChange={onChange} focusPrompt={focusPrompt} />}
    </div>
  );
}
