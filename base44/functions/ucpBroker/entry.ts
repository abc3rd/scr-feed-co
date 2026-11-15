import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { createUcpHandler } from './handler.js';

// Called by the UCP Command Broker, not by signed-in users: every request is
// authenticated by its HMAC signature before any data access, which uses the
// service role.
export default createUcpHandler({
  secret: () => Deno.env.get('UCP_WEBHOOK_SECRET') || '',
  createClient: createClientFromRequest,
});
