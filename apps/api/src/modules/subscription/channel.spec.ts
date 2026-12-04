import { describe, expect, it } from 'vitest';
import { channelUrl, isMemberStatus } from './channel.controller';

describe("Mini App kanal obunasi", () => {
  it("a'zo, admin va egasi o'tadi; chiqib ketgan va haydalgan o'tmaydi", () => {
    for (const s of ['member', 'administrator', 'creator']) expect(isMemberStatus({ status: s }), s).toBe(true);
    for (const s of ['left', 'kicked']) expect(isMemberStatus({ status: s }), s).toBe(false);
    expect(isMemberStatus(null)).toBe(false);
  });

  it("cheklangan a'zo faqat is_member bo'lsa o'tadi", () => {
    expect(isMemberStatus({ status: 'restricted', is_member: true })).toBe(true);
    expect(isMemberStatus({ status: 'restricted', is_member: false })).toBe(false);
  });

  it('ochiq havola faqat @nom uchun', () => {
    expect(channelUrl('@yuksaroy_uzbekistan')).toBe('https://t.me/yuksaroy_uzbekistan');
    expect(channelUrl('-1001234567890')).toBeNull();
  });
});
