import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

const escapeHtml = (s) =>
  String(s ?? '').replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>');

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { items } = await base44.asServiceRole.entities.Product.filter(
      { is_active: true },
      { limit: 500 }
    );

    const lowStock = items.filter(
      (p) => p.reorder_threshold > 0 && p.available <= p.reorder_threshold
    );

    if (lowStock.length === 0) {
      return Response.json({ sent: false, count: 0 });
    }

    const users = await base44.asServiceRole.entities.User.list();
    const adminEmails = users
      .filter((u) => u.role === 'admin' && u.email)
      .map((u) => u.email);

    if (adminEmails.length === 0) {
      return Response.json({ sent: false, count: lowStock.length, reason: 'no admins' });
    }

    const itemsRows = lowStock
      .map(
        (p) =>
          `<tr><td style="padding:10px 0;border-bottom:1px solid #e5e7eb"><strong>${escapeHtml(p.name)}</strong><br/><span style="color:#615e56;font-size:13px">SKU ${escapeHtml(p.sku)}</span></td><td style="padding:10px 0;border-bottom:1px solid #e5e7eb;text-align:right">${p.available} left</td><td style="padding:10px 0 10px 16px;border-bottom:1px solid #e5e7eb;text-align:right;color:#615e56">${p.reorder_threshold}</td></tr>`
      )
      .join('');

    const variables = {
      items_count: String(lowStock.length),
      items_rows: itemsRows,
    };

    const results = await Promise.allSettled(
      adminEmails.map((to) =>
        base44.asServiceRole.integrations.Core.SendEmail({
          to,
          template_name: 'LowStockAlert',
          variables,
          category: 'transactional',
        })
      )
    );

    const sent = results.filter((r) => r.status === 'fulfilled').length;
    return Response.json({ sent: true, count: lowStock.length, emailed: sent });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}