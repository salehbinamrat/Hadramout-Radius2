import { createHash, timingSafeEqual, randomInt, createHmac } from 'node:crypto';
export function verifySubscriberPassword(actual: string, supplied: string): boolean {
  if (!actual || !supplied || supplied.length > 256) return false;
  return timingSafeEqual(createHash('sha256').update(actual).digest(), createHash('sha256').update(supplied).digest());
}
export function registeredInternationalPhone(value: string): string | null {
  const cleaned = value.trim().replace(/[ ()-]/g, '');
  // Explicit country code. Preserve legacy 62 and Yemeni 967 international records.
  const digits = cleaned.startsWith('+') ? cleaned.slice(1) : cleaned.startsWith('00') ? cleaned.slice(2) : /^(967|62)/.test(cleaned) ? cleaned : '';
  return /^[1-9][0-9]{7,14}$/.test(digits) ? digits : null;
}
export function phoneLookup(value: string): string[] {
  const phone = registeredInternationalPhone(value);
  return [...new Set([value.trim(), ...(phone ? [phone, '+'+phone, '00'+phone] : [])])];
}
export function otpOwner(role: 'agent'|'customer', id: string): string { return `otp:${role}:${id}`; }
export function createMobileOtp(): string { return randomInt(100000, 1000000).toString(); }
export function otpDigest(owner: string, phone: string, code: string): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('Missing OTP signing secret');
  return createHmac('sha256', secret).update(JSON.stringify([owner, phone, code])).digest('hex');
}
