import { describe, expect, it } from 'vitest';
import { partnerInviteEmail, waitlistAlertEmail, waitlistInviteEmail } from './email.js';

// Locks in the exact email output so layout refactors can't change what parents receive.
describe('email output', () => {
  it('waitlist invite email is unchanged', () => {
    expect(waitlistInviteEmail('parent@example.com', 'https://www.meetcache.com/')).toMatchSnapshot();
  });

  it('partner invite email is unchanged', () => {
    expect(partnerInviteEmail({ inviteUrl: 'https://www.meetcache.com/app?invite=abc', inviterEmail: 'dad@example.com', childNickname: 'Milo' })).toMatchSnapshot();
  });

  it('partner invite email without names is unchanged', () => {
    expect(partnerInviteEmail({ inviteUrl: 'https://www.meetcache.com/app?invite=abc', inviterEmail: null, childNickname: null })).toMatchSnapshot();
  });

  it('waitlist alert email is unchanged', () => {
    expect(waitlistAlertEmail({ email: 'parent@example.com', source: 'tiktok', utmSource: 'tiktok', utmMedium: 'bio', utmCampaign: 'launch', total: 42 })).toMatchSnapshot();
  });
});
