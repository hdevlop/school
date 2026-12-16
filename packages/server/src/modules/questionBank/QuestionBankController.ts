import { Body, Controller, Delete, Get, Params, Post, Put, Query, ResMsg, User, Validate } from '../../najm';
import { Can } from '../../auth';
import { QuestionBankService } from './QuestionBankService';
import type { BankActor } from './QuestionBankValidator';
import {
  bankFiltersDto, bankQuestionIdParam, changeBankQuestionDto, saveBankQuestionDto,
  type BankFiltersDto, type ChangeBankQuestionDto, type SaveBankQuestionDto,
} from './QuestionBankDto';

/**
 * The exam builder's question bank. Whoever writes papers uses it: reading
 * papers lets one take a saved question, writing them lets one save, rename,
 * share and remove one's own. Who sees which question is the bank's own rule
 * (its author's, or shared), the same for every role. REST only, as the
 * paper itself; not tied to a school year.
 */
@Controller('/question-bank')
export class QuestionBankController {
  constructor(private bank: QuestionBankService) {}

  @Get()
  @Can('read:exam-papers')
  @Validate({ query: bankFiltersDto })
  @ResMsg('questionBank.success.retrieved')
  async list(@Query() query: BankFiltersDto, @User() actor: BankActor) {
    return this.bank.list(query, actor);
  }

  @Get('/:id')
  @Can('read:exam-papers')
  @Validate({ params: bankQuestionIdParam })
  @ResMsg('questionBank.success.retrieved')
  async get(@Params('id') id: string, @User() actor: BankActor) {
    return this.bank.get(id, actor);
  }

  @Post()
  @Can('update:exam-papers')
  @Validate(saveBankQuestionDto)
  @ResMsg({ message: 'questionBank.success.saved', status: 201 })
  async save(@Body() body: SaveBankQuestionDto, @User() actor: BankActor) {
    return this.bank.save(body, actor);
  }

  // Taking a saved question onto a paper is writing it: whoever writes papers counts a use.
  @Post('/:id/use')
  @Can('update:exam-papers')
  @Validate({ params: bankQuestionIdParam })
  @ResMsg('questionBank.success.used')
  async countUse(@Params('id') id: string, @User() actor: BankActor) {
    return this.bank.countUse(id, actor);
  }

  @Put('/:id')
  @Can('update:exam-papers')
  @Validate({ params: bankQuestionIdParam, body: changeBankQuestionDto })
  @ResMsg('questionBank.success.changed')
  async change(@Params('id') id: string, @Body() body: ChangeBankQuestionDto, @User() actor: BankActor) {
    return this.bank.change(id, body, actor);
  }

  @Delete('/:id')
  @Can('update:exam-papers')
  @Validate({ params: bankQuestionIdParam })
  @ResMsg('questionBank.success.removed')
  async remove(@Params('id') id: string, @User() actor: BankActor) {
    return this.bank.remove(id, actor);
  }
}
