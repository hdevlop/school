import { Err, Service } from '../../najm';
import { I18n, type TFn } from 'najm-i18n';
import { DiagnosticRepository } from './DiagnosticRepository';

@Service()
export class DiagnosticValidator {
  @I18n('diagnostics') private t!: TFn;
  constructor(private repository: DiagnosticRepository) {}

  async ensureExists(id: string) {
    const row = await this.repository.find(id);
    if (!row) Err(this.t('errors.notFound'), 404);
    return row!;
  }
}
