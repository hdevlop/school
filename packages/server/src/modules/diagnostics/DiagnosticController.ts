import { Body, Controller, Delete, Get, Params, Post, RawResponse, ResMsg, User, Validate } from '../../najm';
import { RateLimit } from 'najm-rate';
import { DIAGNOSTIC_LIMITS } from '@sms/contracts';
import { CanSchoolWide, isAuth } from '../../auth';
import { diagnosticIdParam, diagnosticReportDto, type DiagnosticReportDto } from './DiagnosticDto';
import { DiagnosticService } from './DiagnosticService';

/**
 * "Diagnose": every signed-in person may test their own connection and send
 * the result; only whoever reads reports school-wide sees them. REST only:
 * reports hold device details, not school data an assistant should browse.
 */
@Controller('/diagnostics')
export class DiagnosticController {
  constructor(private service: DiagnosticService) {}

  // Sign-in alone: any account, whatever its role, may report its own device.
  @Post() @isAuth() @RateLimit({ limit: DIAGNOSTIC_LIMITS.perHour, window: '1h', key: 'user' }) @Validate(diagnosticReportDto)
  @ResMsg({ message: 'diagnostics.success.sent', status: 201 })
  create(@Body() report: DiagnosticReportDto, @User('id') userId: string) { return this.service.create(userId, report); }

  // The test's own reads: a database query timed by the server, and bytes to time a download.
  @Get('/server') @isAuth() @ResMsg('diagnostics.success.checked')
  server() { return this.service.serverCheck(); }

  @Get('/download') @isAuth() @RawResponse()
  download() {
    return new Response(this.service.downloadPayload(), {
      headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' },
    });
  }

  @Get() @CanSchoolWide('read:diagnostics') @ResMsg('diagnostics.success.loaded')
  list() { return this.service.list(); }

  @Get('/:id') @CanSchoolWide('read:diagnostics') @Validate({ params: diagnosticIdParam }) @ResMsg('diagnostics.success.loaded')
  find(@Params('id') id: string) { return this.service.find(id); }

  @Delete('/:id') @CanSchoolWide('delete:diagnostics') @Validate({ params: diagnosticIdParam }) @ResMsg('diagnostics.success.deleted')
  remove(@Params('id') id: string) { return this.service.remove(id); }
}
