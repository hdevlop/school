import { AccountAccessPolicy, type AccountAccessSubject } from 'najm-auth';
import { Injectable } from '../najm';
import { PortalAccessService } from '../modules/settings/PortalAccessService';
import { PORTAL_CLOSED_KEY } from '../modules/settings/portalAccess';

/**
 * The school's portal switches as najm-auth's account-access policy: a parent,
 * teacher or student account whose portal is closed cannot sign in (password
 * or Google), refresh, or make a request, REST or MCP. Other roles are never
 * refused here. Registered by `authConfig`, not by the settings module.
 */
@Injectable()
export class PortalAccessPolicy extends AccountAccessPolicy {
  constructor(private portals: PortalAccessService) {
    super();
  }

  async refusal({ role }: AccountAccessSubject): Promise<string | null> {
    return (await this.portals.isOpen(role)) ? null : PORTAL_CLOSED_KEY;
  }
}
