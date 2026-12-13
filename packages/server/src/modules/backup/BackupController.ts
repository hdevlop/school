import { RateLimit } from 'najm-rate';
import { BACKUP_PASSWORD_HEADER, decodeBackupPassword } from '@sms/contracts/backup';
import { ArrayBufferBody, Body, Controller, Get, Headers, Post, ResMsg, User, Validate } from '../../najm';
import { Can, isAdmin } from '../../auth';
import { resetSchoolDto, type ResetSchoolDto } from './BackupDto';
import { BackupService } from './BackupService';

/**
 * A full backup holds every account and its password hash, so these routes ask
 * for system permissions the administrator holds and the principal does not.
 * The reset deletes everything, roles included, so it is the administrator's
 * alone and also asks for their password. The restore replaces every account
 * and role, so it asks for the password too, in BACKUP_PASSWORD_HEADER.
 */
@Controller('/backup')
export class BackupController {
  constructor(private service: BackupService) {}

  @Get()
  @Can('backup:system')
  async download() {
    return this.service.download();
  }

  /** The body is the ZIP itself; the password comes in BACKUP_PASSWORD_HEADER, percent-encoded. */
  @Post('/restore')
  @Can('restore:system')
  @RateLimit({ limit: 5, window: '10m', key: 'user' })
  @ResMsg('backup.success.restored')
  async restore(
    @ArrayBufferBody() body: ArrayBuffer,
    @Headers(BACKUP_PASSWORD_HEADER.toLowerCase()) password: string | undefined,
    @User('id') userId: string,
  ) {
    return this.service.restoreConfirmed(userId, decodeBackupPassword(password), new Uint8Array(body));
  }

  @Post('/reset')
  @isAdmin()
  @RateLimit({ limit: 5, window: '10m', key: 'user' })
  @Validate(resetSchoolDto)
  @ResMsg('backup.success.reset')
  async reset(@Body() { password }: ResetSchoolDto, @User('id') userId: string) {
    return this.service.reset(password, userId);
  }
}
