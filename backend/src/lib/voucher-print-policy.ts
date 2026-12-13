/** Pure print rules shared with regression tests. No network or filesystem access. */
export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function chooseVoucherTemplate<T extends { isActive: boolean }>(explicit: T | null, linked: T | null, fallback: T | null): T | null {
  return [explicit, linked, fallback].find(item => item?.isActive) ?? null;
}

export function fillVisualVoucher(template: string, fields: Record<string, string>, localQrHtml: string): string {
  // Single pass avoids treating voucher data as a second template expression.
  return template.replace(/\{\{(\w+)\}\}/g, (match, key: string) => {
    if (key === 'qr') return localQrHtml;
    return Object.hasOwn(fields, key) ? escapeHtml(fields[key]) : match;
  });
}
