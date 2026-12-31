'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { CHANGE_GROUPS, wordChanges, type ChangePlace, type ChangeWhat, type PaperChange, type RightChoice, type ScoreGroup } from '../config/paperChanges';

/** Changes said by two values side by side, « 2 → 3 ». */
const VALUES = new Set<ChangeWhat>(['total', 'points', 'planned', 'scoring', 'answerLines', 'linesChanged', 'answer', 'header']);
/** Changes that show words to know them by, neither lost nor new. */
const KNOWN_BY = new Set<ChangeWhat>(['questionMoved', 'partMoved', 'textMoved', 'look', 'questionType']);
const AREAS = new Set<ChangeWhat>(['linesAdded', 'linesRemoved']);
/** Beyond it, a text is shown cut, with the rest one click away; and what is kept of the words around a change. */
const LONG = 260;
const AROUND = 45;

const GONE = 'rounded-sm bg-red-100 text-red-800 decoration-red-500/70 dark:bg-red-950/60 dark:text-red-200';
const COME = 'rounded-sm bg-emerald-100 text-emerald-900 no-underline dark:bg-emerald-950/60 dark:text-emerald-200';

function usePlace() {
  const { t } = useTranslation();
  return (place: ChangePlace) => {
    const part = 'part' in place && place.part !== undefined ? `${t('examPaper.changes.place.part', { number: place.part + 1 })} · ` : '';
    switch (place.kind) {
      case 'question': return part + t('examPaper.changes.place.question', { number: place.name });
      case 'before': return part + t('examPaper.changes.place.before', { number: place.name });
      case 'part': return t('examPaper.changes.place.part', { number: place.index + 1 });
      case 'reading': return t('examPaper.changes.place.reading');
      case 'paper': return t('examPaper.changes.place.paper');
    }
  };
}

/** Unchanged words far from any change, cut. */
function around(text: string, first: boolean, last: boolean) {
  if (text.length <= AROUND * 2 + 10) return text;
  return `${first ? '' : text.slice(0, AROUND)} … ${last ? '' : text.slice(-AROUND)}`;
}

function Rewritten({ before, after, whole }: { before: string; after: string; whole: boolean }) {
  const pieces = useMemo(() => wordChanges(before, after), [before, after]);
  return pieces.map(({ kind, text }, index) => (kind === 'gone' ? <del key={index} className={GONE}>{text}</del>
    : kind === 'come' ? <ins key={index} className={cn('ms-0.5', COME)}>{text}</ins>
      : <span key={index}>{whole ? text : around(text, index === 0, index === pieces.length - 1)}</span>));
}

/** The words of a change: what went struck through, what came marked, so that neither is told by its colour alone. */
function Words({ change: { what, before = '', after = '' } }: { change: PaperChange }) {
  const { t } = useTranslation();
  const [whole, setWhole] = useState(false);
  if (!before && !after) return null;
  const long = before.length + after.length > LONG;
  const cut = (text: string) => (whole || text.length <= LONG ? text : `${text.slice(0, LONG).trimEnd()}…`);
  return (
    <div className="grid justify-items-start gap-1">
      <p dir="auto" className="max-w-full text-sm leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">
        {KNOWN_BY.has(what) ? <span className="text-muted-foreground">{cut(after)}</span>
          : before && after ? <Rewritten before={before} after={after} whole={whole || !long} />
            : before ? <del className={GONE}>{cut(before)}</del> : <ins className={COME}>{cut(after)}</ins>}
      </p>
      {long && (
        <button type="button" aria-expanded={whole} className="text-xs font-medium text-primary underline-offset-2 hover:underline" onClick={() => setWhole(!whole)}>
          {t(whole ? 'examPaper.changes.less' : 'examPaper.changes.more')}
        </button>
      )}
    </div>
  );
}

function Values({ before, after }: { before: ReactNode; after: ReactNode }) {
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-sm">
      {before ? <del className={cn('px-1', GONE)}><bdi>{before}</bdi></del> : <span className="px-1 text-muted-foreground">—</span>}
      <ArrowRight aria-hidden className="size-3.5 text-muted-foreground rtl:rotate-180" />
      {after ? <ins className={cn('px-1', COME)}><bdi>{after}</bdi></ins> : <span className="px-1 text-muted-foreground">—</span>}
    </p>
  );
}

/** The right answers of a question to tick, each by its words and its picture, by its number where neither tells it. */
function RightChoices({ choices }: { choices: readonly RightChoice[] }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {choices.map(({ text, picture, number }, index) => (
        <span key={index} className="inline-flex items-center gap-1">
          {number !== undefined && <span>{t('examPaper.changes.choice', { number })}</span>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {picture && <img src={picture} alt={text ? '' : t('examPaper.changes.choicePicture')} className="max-h-14 max-w-24 rounded border bg-white object-contain" />}
          {text && <bdi>{text}</bdi>}{index < choices.length - 1 && ','}
        </span>
      ))}
    </span>
  );
}

function Pictures({ before, after }: { before?: string; after?: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* data: URLs, already in the page: nothing to optimise or fetch. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {before && <img src={before} alt={t('examPaper.changes.pictureBefore')} className="max-h-20 max-w-32 rounded border border-red-400 bg-white object-contain opacity-60" />}
      {before && after && <ArrowRight aria-hidden className="size-3.5 text-muted-foreground rtl:rotate-180" />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {after && <img src={after} alt={t('examPaper.changes.pictureAfter')} className="max-h-20 max-w-32 rounded border bg-white object-contain" />}
    </div>
  );
}

/** What changed between two copies of a paper (F12b), group by group. */
export function PaperChanges({ changes, className }: { changes: readonly PaperChange[]; className?: string }) {
  const { t } = useTranslation();
  const placed = usePlace();
  /** « Exercice 1, Exercice 2 + تمرين 1 »: the scores side by side, as their totals are written. */
  const scores = (groups: readonly ScoreGroup[]) => groups.map((parts, at) => (
    <span key={at}>{at > 0 && ' + '}{parts.map(({ title, index }, each) => <span key={index}>{each > 0 && ', '}<bdi>{title || placed({ kind: 'part', index })}</bdi></span>)}</span>
  ));
  const body = (change: PaperChange) => {
    const { what, before = '', after = '', picture, types, choices, groups } = change;
    if (choices) return <Values before={choices.before.length > 0 && <RightChoices choices={choices.before} />} after={choices.after.length > 0 && <RightChoices choices={choices.after} />} />;
    if (groups) return <Values before={scores(groups.before)} after={scores(groups.after)} />;
    if (picture) return <Pictures {...picture} />;
    if (types) return <><Values before={t(`examPaper.types.${types[0]}`)} after={t(`examPaper.types.${types[1]}`)} /><Words change={change} /></>;
    if (what === 'language') return <Values before={t(`examPaper.languages.${before}`)} after={t(`examPaper.languages.${after}`)} />;
    if (what === 'questionMoved') return <><p className="text-xs text-muted-foreground">{t('examPaper.changes.wasAt', { number: before })}</p><Words change={change} /></>;
    if (AREAS.has(what)) return null;
    return VALUES.has(what) ? (before || after) && <Values before={before} after={after} /> : <Words change={change} />;
  };
  if (!changes.length) return <p className={cn('text-sm text-muted-foreground', className)}>{t('examPaper.changes.none')}</p>;
  return (
    <div className={cn('space-y-4', className)}>
      {CHANGE_GROUPS.map((group) => {
        const own = changes.filter((change) => change.group === group);
        return own.length > 0 && (
          <section key={group} data-changes={group} aria-label={t(`examPaper.changes.group.${group}`)}>
            <h3 className="mb-1.5 flex items-center gap-2 text-sm font-semibold">{t(`examPaper.changes.group.${group}`)}
              <span className="rounded-full bg-muted px-2 text-xs font-medium text-muted-foreground">{own.length}</span>
            </h3>
            <dl className="space-y-1.5">
              {own.map((change) => (
                <div key={change.key} data-change={change.what} className="rounded-lg border bg-card px-3 py-2">
                  <dt className="mb-1 text-xs text-muted-foreground"><span className="font-medium text-foreground">{t(`examPaper.changes.what.${change.what}`)}</span>
                    {change.place.kind !== 'paper' && <> · {placed(change.place)}</>}
                    {change.field && change.field !== 'prompt' && <> · {t(change.field === 'title' ? 'examPaper.changes.partTitle' : `examPaper.spelling.place.field.${change.field}`)}</>}
                  </dt>
                  <dd className="grid gap-1">{body(change)}</dd>
                </div>
              ))}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
