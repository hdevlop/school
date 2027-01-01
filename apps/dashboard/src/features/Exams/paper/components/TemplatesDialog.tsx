'use client';

import { useState, type FormEvent } from 'react';
import { ArrowLeft, BookmarkPlus, Calculator, ClipboardList, FileText, LayoutTemplate, Languages, Sparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, NajmScroll, NButton, SegmentedControl } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { examBankTitle, type ExamBankEntry, type ExamPaper } from '@sms/contracts';
import { isPaperBlank } from '../config/examPaperModel';
import { paperTemplate } from '../config/paperReuse';
import { BankBrowser, BankSaveFields, useBankSave, type BankContext } from './QuestionBank';
import { CLASS_TEST_TEMPLATES, classTestComponent, type ExamPaperTemplate } from '../config/examPaperTemplates';

function TemplateCard({ icon: Icon, title, description, lang, onClick }: { icon: typeof FileText; title: string; description: string; lang?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="grid content-start gap-1 rounded-xl border p-3 text-start transition-colors hover:border-primary hover:bg-primary/5">
      <span className="flex items-center gap-2 text-sm font-semibold">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="size-4" aria-hidden /></span>
        <span lang={lang} dir="auto">{title}</span>
      </span>
      <span className="text-xs text-muted-foreground">{description}</span>
    </button>
  );
}

/** This paper kept as a template: all of it, or how it looks alone. */
function SaveTemplate({ paper, suggestedTitle, context, onDone }: { paper: ExamPaper; suggestedTitle: string; context: BankContext; onDone: () => void }) {
  const { t } = useTranslation();
  const blank = isPaperBlank(paper);
  const [content, setContent] = useState(!blank);
  const [title, setTitle] = useState(() => examBankTitle(paper.title || suggestedTitle));
  // A whole exam, its answer key with it: private unless the teacher shares this one.
  const { shared, setShared, submit, saving } = useBankSave(context, { remember: false });
  // Shared as a look alone is not shared with its questions: the choice is asked again.
  const choose = (next: boolean) => { setContent(next); setShared(false); };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (title.trim() && await submit({ template: paperTemplate(paper, content) }, title, t('examPaper.templates.saved'))) onDone();
  };
  return (
    <form onSubmit={save} className="mx-auto grid min-h-0 w-full max-w-md flex-1 content-start gap-4 overflow-y-auto">
      {!blank && (
        <SegmentedControl<'content' | 'look'> className="flex w-full p-0.5 [&_button]:h-9 [&_button]:flex-1 [&_button]:px-2 [&_button]:text-xs"
          value={content ? 'content' : 'look'} ariaLabel={t('examPaper.bank.scope')} onChange={(next) => choose(next === 'content')}
          options={[{ value: 'content', label: t('examPaper.templates.content') }, { value: 'look', label: t('examPaper.templates.look') }]} />
      )}
      <p className="text-sm text-muted-foreground">{t(content ? 'examPaper.templates.contentHint' : 'examPaper.templates.lookHint')}</p>
      <BankSaveFields title={title} onTitle={setTitle} context={context} shared={shared} onShared={setShared} />
      <div className="flex justify-end gap-2">
        <NButton type="button" variant="outline" autoLoading={false} onClick={onDone} disabled={saving}>
          <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />{t('examPaper.publish.back')}
        </NButton>
        <NButton type="submit" loading={saving} disabled={!title.trim()}><BookmarkPlus className="size-4" aria-hidden />{t('examPaper.bank.confirmSave')}</NButton>
      </div>
    </form>
  );
}

type TemplatesProps = {
  /** Opened to keep this paper as a template. */
  saving?: boolean;
  onClose: () => void;
  onTemplate: (template: ExamPaperTemplate) => void;
  /** The paper as it is now, for a template of it. */
  paper: ExamPaper;
  suggestedTitle: string;
  context: BankContext;
  /** One of the saved templates, put on the paper. */
  onSaved: (entry: ExamBankEntry) => void;
};

/**
 * The papers a teacher starts from, behind the header's "Modèles" button so
 * the Infos tab keeps its room for the exam and the paper's header: the ones
 * the builder offers, and the ones teachers saved from their own papers.
 */
export function TemplatesDialog({ open, ...props }: TemplatesProps & { open: boolean }) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) props.onClose(); }}>
      {open && <TemplatesContent {...props} />}
    </Dialog>
  );
}

function TemplatesContent({ saving = false, onClose, onTemplate, paper, suggestedTitle, context, onSaved }: TemplatesProps) {
  const { t } = useTranslation();
  const [view, setView] = useState<'offered' | 'saved' | 'save'>(saving ? 'save' : 'offered');
  const choose = (template: ExamPaperTemplate) => { onClose(); onTemplate(template); };
  return (
    <DialogContent className="flex h-[90dvh] max-w-3xl flex-col gap-4 overflow-hidden">
        <DialogHeader className="flex-row items-center gap-3 text-start">
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><LayoutTemplate className="size-5" /></span>
          <div className="grid gap-0.5">
            <DialogTitle>{t(view === 'save' ? 'examPaper.templates.save' : 'examPaper.templates.title')}</DialogTitle>
            <DialogDescription>{t(view === 'save' ? 'examPaper.templates.saveLead' : 'examPaper.templates.dialogHint')}</DialogDescription>
          </div>
        </DialogHeader>
        {view === 'save' ? (
          <SaveTemplate paper={paper} suggestedTitle={suggestedTitle} context={context} onDone={() => setView('saved')} />
        ) : (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <SegmentedControl<'offered' | 'saved'> className="flex w-full p-0.5 sm:w-auto [&_button]:h-8 [&_button]:whitespace-nowrap [&_button]:flex-1 [&_button]:px-3 [&_button]:text-xs"
              value={view} ariaLabel={t('examPaper.templates.open')} onChange={setView}
              options={[{ value: 'offered', label: t('examPaper.templates.offered') }, { value: 'saved', label: t('examPaper.templates.own') }]} />
            <NButton type="button" size="sm" variant="outline" autoLoading={false} className="w-full sm:ms-auto sm:w-auto" onClick={() => setView('save')}>
              <BookmarkPlus className="size-4" aria-hidden />{t('examPaper.templates.save')}
            </NButton>
          </div>
        )}
        {view === 'saved' && <BankBrowser context={context} paperHasText={false} templates onInsert={onSaved} />}
        {view === 'offered' && (
        <NajmScroll axis="y" autoHide="leave" className="-mx-1 min-h-0 flex-1">
        <div className="grid gap-4 px-1 pb-1">
        <div className="grid gap-2 sm:grid-cols-3">
          <TemplateCard icon={Sparkles} title={t('examPaper.templates.ce6Fr')} description={t('examPaper.templates.ce6FrDescription')} onClick={() => choose('ce6-fr')} />
          <TemplateCard icon={Languages} title={t('examPaper.templates.ce6Ar')} description={t('examPaper.templates.ce6ArDescription')} lang="ar" onClick={() => choose('ce6-ar')} />
          <TemplateCard icon={Calculator} title={t('examPaper.templates.ce6MathAr')} description={t('examPaper.templates.ce6MathDescription')} lang="ar" onClick={() => choose('ce6-math-ar')} />
          <TemplateCard icon={Calculator} title={t('examPaper.templates.ce6MathFr')} description={t('examPaper.templates.ce6MathDescription')} onClick={() => choose('ce6-math-fr')} />
          <TemplateCard icon={FileText} title={t('examPaper.templates.blank')} description={t('examPaper.templates.blankDescription')} onClick={() => choose('blank')} />
        </div>
        <h4 className="text-xs font-semibold text-muted-foreground">{t('examPaper.templates.classTests')}</h4>
        <div className="grid gap-2 sm:grid-cols-3">
          {CLASS_TEST_TEMPLATES.map((template) => (
            <TemplateCard key={template} icon={ClipboardList} title={classTestComponent(template)} lang="ar"
              description={t(`examPaper.templates.descriptions.${template}`)} onClick={() => choose(template)} />
          ))}
        </div>
        </div>
        </NajmScroll>
        )}
    </DialogContent>
  );
}
