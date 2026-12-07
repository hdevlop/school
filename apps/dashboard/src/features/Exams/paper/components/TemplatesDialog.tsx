'use client';

import { Calculator, ClipboardList, FileText, LayoutTemplate, Languages, Sparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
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

/**
 * The papers a teacher starts from, behind the header's "Modèles" button so
 * the Infos tab keeps its room for the exam and the paper's header.
 */
export function TemplatesDialog({ open, onClose, onTemplate }: { open: boolean; onClose: () => void; onTemplate: (template: ExamPaperTemplate) => void }) {
  const { t } = useTranslation();
  const choose = (template: ExamPaperTemplate) => { onClose(); onTemplate(template); };
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl gap-4 overflow-y-auto">
        <DialogHeader className="flex-row items-center gap-3 text-start">
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><LayoutTemplate className="size-5" /></span>
          <div className="grid gap-0.5">
            <DialogTitle>{t('examPaper.templates.title')}</DialogTitle>
            <DialogDescription>{t('examPaper.templates.dialogHint')}</DialogDescription>
          </div>
        </DialogHeader>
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
      </DialogContent>
    </Dialog>
  );
}
