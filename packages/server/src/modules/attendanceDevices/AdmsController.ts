import { Controller, Get, Headers, Post, Query, RawResponse, TextBody, Validate } from '../../najm';
import { Public } from 'najm-guard';
import { AttendanceDeviceService } from './AttendanceDeviceService';
import { admsQueryDto, type AdmsQueryDto } from './AttendanceDeviceDto';

const text = (body: string) => new Response(body, {
  headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
});

/**
 * The address a fingerprint terminal's "Cloud Server" (ADMS) setting points
 * at: `/iclock/*`, which the dashboard forwards here. A device has no session;
 * it is known by its serial number, and AttendanceDeviceValidator answers only
 * the serials listed in ATTENDANCE_DEVICE_SERIALS, and only from
 * ATTENDANCE_DEVICE_NETWORKS when that is set. Answers are plain text, as the
 * device expects.
 */
@Controller('/iclock')
@Public()
export class AdmsController {
  constructor(private service: AttendanceDeviceService) {}

  @Get('/cdata')
  @RawResponse()
  @Validate({ query: admsQueryDto })
  async handshake(@Query() query: AdmsQueryDto, @Headers('x-forwarded-for') forwardedFor?: string) {
    this.service.admit(forwardedFor);
    return text(await this.service.handshake(query.SN));
  }

  @Post('/cdata')
  @RawResponse()
  @Validate({ query: admsQueryDto })
  async upload(@Query() query: AdmsQueryDto, @TextBody() body: string, @Headers('x-forwarded-for') forwardedFor?: string) {
    this.service.admit(forwardedFor);
    const accepted = await this.service.receive(query.SN, query.table, body ?? '');
    return text(`OK: ${accepted}`);
  }

  @Get('/getrequest')
  @RawResponse()
  @Validate({ query: admsQueryDto })
  async poll(@Query() query: AdmsQueryDto, @Headers('x-forwarded-for') forwardedFor?: string) {
    this.service.admit(forwardedFor);
    return text(await this.service.poll(query.SN));
  }

  // The device reports what came of the commands its last poll received.
  @Post('/devicecmd')
  @RawResponse()
  @Validate({ query: admsQueryDto })
  async commandResult(@Query() query: AdmsQueryDto, @TextBody() body: string, @Headers('x-forwarded-for') forwardedFor?: string) {
    this.service.admit(forwardedFor);
    await this.service.commandResult(query.SN, body ?? '');
    return text('OK');
  }
}
