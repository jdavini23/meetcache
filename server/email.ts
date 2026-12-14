export function waitlistAlertEmail(signup: {
  email: string;
  source: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  total: number | null;
}) {
  const campaign = [signup.utmSource, signup.utmMedium, signup.utmCampaign].filter(Boolean).join(' / ');
  const lines = [
    `New waitlist signup: ${signup.email}`,
    '',
    `Form: ${signup.source ?? 'unknown'}`,
    `Campaign: ${campaign || 'none (direct or untagged link)'}`,
  ];
  if (signup.total !== null) lines.push(`Total signups: ${signup.total}`);
  return {
    subject: signup.total !== null
      ? `Cache waitlist #${signup.total}: ${signup.email}`
      : `Cache waitlist signup: ${signup.email}`,
    text: lines.join('\n'),
  };
}

type ResendEmail = {
  apiKey: string;
  idempotencyKey: string;
  from: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  fetchImpl?: typeof fetch;
};

// Sends one email through Resend. Throws when Resend does not accept it.
export async function sendEmail({ apiKey, idempotencyKey, from, to, subject, text, html, replyTo, fetchImpl = fetch }: ResendEmail) {
  const response = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({ from, to: [to], subject, text, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!response.ok) throw new Error(`Resend responded with ${response.status}`);
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] as string));
}

export function waitlistInviteEmail(email: string, appUrl: string) {
  const signInUrl = `${appUrl.replace(/\/$/, '')}/app?email=${encodeURIComponent(email)}`;
  const subject = 'You’re in: your Cache invite is ready';
  const text = [
    'Your spot on Cache is ready.',
    '',
    'Cache is parenting guidance that remembers what works for your child: their routines, temperament, and what you have already tried, so you never start from a blank chat.',
    '',
    `Sign in with this email address (${email}) and we will send you a secure link:`,
    signInUrl,
    '',
    'Cache offers general parenting guidance and is not medical, mental-health, or emergency care.',
    '',
    'Thanks for waiting,',
    'Joe, founder of Cache',
  ].join('\n');
  const safeEmail = escapeHtml(email);
  const safeUrl = escapeHtml(signInUrl);
  const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><title>${subject}</title></head>
<body style="margin:0;padding:0;background-color:#faf6f0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#faf6f0" style="background-color:#faf6f0;"><tr><td align="center" style="padding-top:32px;padding-bottom:32px;padding-left:16px;padding-right:16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;"><tr><td bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #e9e4dd;border-radius:24px;padding-top:36px;padding-bottom:36px;padding-left:32px;padding-right:32px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding-right:10px;vertical-align:middle;"><img src="https://www.meetcache.com/email-icon.png" width="36" height="36" alt="" style="display:block;width:36px;height:36px;border:0;border-radius:8px;"></td><td style="vertical-align:middle;"><p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:22px;line-height:28px;color:#2b2622;font-weight:bold;">cache<span style="color:#c9603f;">.</span></p></td></tr></table>
<p style="margin-top:28px;margin-bottom:0;font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:34px;color:#2b2622;">Your spot is ready.</p>
<p style="margin-top:16px;margin-bottom:0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:#4a443f;">Cache is parenting guidance that remembers what works for your child: their routines, temperament, and what you’ve already tried, so you never start from a blank chat.</p>
<p style="margin-top:16px;margin-bottom:0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:#4a443f;">Sign in with <strong style="color:#2b2622;">${safeEmail}</strong> and we’ll send you a secure link.</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;"><tr><td bgcolor="#c9603f" style="background-color:#c9603f;border-radius:12px;">
<a href="${safeUrl}" style="display:inline-block;padding-top:14px;padding-bottom:14px;padding-left:24px;padding-right:24px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:20px;color:#ffffff;font-weight:bold;text-decoration:none;">Open Cache</a>
</td></tr></table>
<p style="margin-top:28px;margin-bottom:0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:#4a443f;">Thanks for waiting,<br>Joe, founder of Cache</p>
<p style="margin-top:28px;margin-bottom:0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:#8a837c;">Cache offers general parenting guidance and is not medical, mental-health, or emergency care.</p>
</td></tr></table>
</td></tr></table>
</body></html>`;
  return { subject, text, html, signInUrl };
}

export function partnerInviteEmail({ inviteUrl, inviterEmail, childNickname }: { inviteUrl: string; inviterEmail: string | null; childNickname: string | null }) {
  const who = inviterEmail ?? 'Your partner';
  const child = childNickname ?? 'your child';
  const subject = `${who} invited you to Cache`;
  const text = [
    `${who} invited you to share Cache for ${child}.`,
    '',
    `Cache is parenting guidance that remembers what works for ${child}. When you join, you both see the same profile and saved memories, so you get the same next step when bedtime, big emotions, or transitions get hard. Your chats stay private to you.`,
    '',
    'Join with this link (it works once and expires in 7 days):',
    inviteUrl,
    '',
    'Cache offers general parenting guidance and is not medical, mental-health, or emergency care.',
  ].join('\n');
  const safeWho = escapeHtml(who);
  const safeChild = escapeHtml(child);
  const safeUrl = escapeHtml(inviteUrl);
  const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background-color:#faf6f0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#faf6f0" style="background-color:#faf6f0;"><tr><td align="center" style="padding-top:32px;padding-bottom:32px;padding-left:16px;padding-right:16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;"><tr><td bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #e9e4dd;border-radius:24px;padding-top:36px;padding-bottom:36px;padding-left:32px;padding-right:32px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding-right:10px;vertical-align:middle;"><img src="https://www.meetcache.com/email-icon.png" width="36" height="36" alt="" style="display:block;width:36px;height:36px;border:0;border-radius:8px;"></td><td style="vertical-align:middle;"><p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:22px;line-height:28px;color:#2b2622;font-weight:bold;">cache<span style="color:#c9603f;">.</span></p></td></tr></table>
<p style="margin-top:28px;margin-bottom:0;font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:34px;color:#2b2622;">Parent from the same page.</p>
<p style="margin-top:16px;margin-bottom:0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:#4a443f;"><strong style="color:#2b2622;">${safeWho}</strong> invited you to share Cache for ${safeChild}.</p>
<p style="margin-top:16px;margin-bottom:0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:#4a443f;">When you join, you both see the same profile and saved memories, so you get the same next step when bedtime, big emotions, or transitions get hard. Your chats stay private to you.</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;"><tr><td bgcolor="#c9603f" style="background-color:#c9603f;border-radius:12px;">
<a href="${safeUrl}" style="display:inline-block;padding-top:14px;padding-bottom:14px;padding-left:24px;padding-right:24px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:20px;color:#ffffff;font-weight:bold;text-decoration:none;">Join ${safeChild}’s family</a>
</td></tr></table>
<p style="margin-top:20px;margin-bottom:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;color:#6b645e;">The link works once and expires in 7 days.</p>
<p style="margin-top:28px;margin-bottom:0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:#8a837c;">Cache offers general parenting guidance and is not medical, mental-health, or emergency care.</p>
</td></tr></table>
</td></tr></table>
</body></html>`;
  return { subject, text, html };
}
