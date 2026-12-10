import type express from 'express';
import * as Sentry from '@sentry/node';
import { cancelCustomerSubscriptions, findHouseholdBilling, stopRenewalIfPayerLeft } from '../billing.js';
import { partnerInviteEmail } from '../email.js';
import { createInviteToken, emailPattern, findHouseholdId, hashInviteToken, inviteTokenPattern } from '../household.js';
import { getAuthenticatedUser, logEvent, sendError, uuidPattern } from '../http.js';
import type { AppContext } from '../types.js';

const acceptErrors: Record<string, [number, string]> = {
  invite_not_found: [404, 'This invite link is no longer valid. Ask your partner to send a new one.'],
  invite_expired: [410, 'This invite link has expired. Ask your partner to send a new one.'],
  invite_email_mismatch: [403, 'This invite was sent to a different email address. Sign in with the address it was sent to.'],
  household_full: [409, 'This family already has two parents.'],
  already_in_family: [409, 'You already share Cache with someone. Remove them before joining another family.'],
  has_own_family: [409, 'You already set up a child profile. Joining will replace it, along with your chat.'],
};

function databaseErrorCode(error: { message?: string } | null | undefined, codes: string[]) {
  return codes.find((code) => error?.message?.includes(code));
}

export function registerHouseholdRoutes(app: express.Express, { supabase, waitlistAlert, billing }: AppContext) {
  app.get('/api/household', async (request, response) => {
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;
    const userId = authenticated.user.id;

    try {
      const householdId = await findHouseholdId(supabase, userId);
      if (!householdId) return response.status(200).json({ household: null });

      const [membersResult, inviteResult] = await Promise.all([
        supabase.from('household_members').select('user_id, role, created_at').eq('household_id', householdId).order('created_at'),
        supabase.from('household_invites').select('email, expires_at, created_at')
          .eq('household_id', householdId).is('accepted_at', null).is('revoked_at', null)
          .gt('expires_at', new Date().toISOString()).maybeSingle(),
      ]);
      if (membersResult.error) throw membersResult.error;
      if (inviteResult.error) throw inviteResult.error;

      const members = await Promise.all((membersResult.data ?? []).map(async (member: { user_id: string; role: string; created_at: string }) => {
        const isMe = member.user_id === userId;
        let email: string | null = isMe ? authenticated.user.email ?? null : null;
        if (!isMe) {
          const { data } = await supabase.auth.admin.getUserById(member.user_id);
          email = data?.user?.email ?? null;
        }
        return { id: member.user_id, role: member.role, is_me: isMe, email, joined_at: member.created_at };
      }));

      return response.status(200).json({ household: { members, invite: inviteResult.data ?? null } });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'household_load_failed' } });
      logEvent('household_load_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not load your family right now.');
    }
  });

  app.post('/api/household/invites', async (request, response) => {
    const email = typeof request.body?.email === 'string' ? request.body.email.trim().toLowerCase() : '';
    if (!email || email.length > 320 || !emailPattern.test(email)) return sendError(response, 400, 'Enter your partner’s email address.');
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;
    const userId = authenticated.user.id;
    const ownEmail = authenticated.user.email?.toLowerCase() ?? null;
    if (email === ownEmail) return sendError(response, 400, 'Enter your partner’s email address, not your own.');

    const { token, tokenHash } = createInviteToken();
    const appUrl = (waitlistAlert.appUrl ?? 'https://www.meetcache.com').replace(/\/$/, '');
    const inviteUrl = `${appUrl}/app?email=${encodeURIComponent(email)}&invite=${token}`;

    let invite: { id: string; email: string; expires_at: string };
    let childNickname: string | null = null;
    try {
      const { data, error } = await supabase.rpc('create_household_invite', { p_user_id: userId, p_email: email, p_token_hash: tokenHash });
      const code = databaseErrorCode(error, ['household_not_found', 'household_full', 'invite_limit_reached']);
      if (code === 'household_not_found') return sendError(response, 409, 'Set up your child’s profile before inviting your partner.', code);
      if (code === 'household_full') return sendError(response, 409, 'Your family already has two parents.', code);
      if (code === 'invite_limit_reached') return sendError(response, 429, 'You’ve sent several invites today. Try again tomorrow.', code);
      if (error || !data) throw error ?? new Error('The invite was not created.');
      invite = data;
      const householdId = await findHouseholdId(supabase, userId);
      if (householdId) {
        const { data: profile } = await supabase.from('child_profiles').select('nickname').eq('household_id', householdId).maybeSingle();
        childNickname = profile?.nickname ?? null;
      }
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'partner_invite_failed' } });
      logEvent('partner_invite_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not create the invite right now.');
    }

    // The link is also returned so the parent can text it; email is a convenience.
    let emailSent = false;
    const { resendApiKey, inviteFrom = 'Cache <hello@meetcache.com>', inviteReplyTo, fetchImpl = fetch } = waitlistAlert;
    if (resendApiKey) {
      const message = partnerInviteEmail({ inviteUrl, inviterEmail: ownEmail, childNickname });
      try {
        const resendResponse = await fetchImpl('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': `partner-invite-${invite.id}`,
          },
          body: JSON.stringify({
            from: inviteFrom,
            to: [email],
            subject: message.subject,
            text: message.text,
            html: message.html,
            ...(inviteReplyTo ? { reply_to: inviteReplyTo } : {}),
          }),
        });
        if (!resendResponse.ok) throw new Error(`Resend responded with ${resendResponse.status}`);
        emailSent = true;
      } catch (error) {
        Sentry.captureException(error, { tags: { event: 'partner_invite_email_failed' } });
        logEvent('partner_invite_email_failed', response.locals.requestId);
      }
    }

    logEvent('partner_invite_sent', response.locals.requestId, { emailSent });
    return response.status(201).json({ invite: { email: invite.email, expires_at: invite.expires_at }, inviteUrl, emailSent });
  });

  app.delete('/api/household/invites', async (request, response) => {
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;

    try {
      const householdId = await findHouseholdId(supabase, authenticated.user.id);
      if (householdId) {
        const { error } = await supabase.from('household_invites').update({ revoked_at: new Date().toISOString() })
          .eq('household_id', householdId).is('accepted_at', null).is('revoked_at', null);
        if (error) throw error;
      }
      return response.status(204).send();
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'partner_invite_cancel_failed' } });
      logEvent('partner_invite_cancel_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not cancel the invite right now.');
    }
  });

  app.post('/api/household/accept', async (request, response) => {
    const token = typeof request.body?.token === 'string' ? request.body.token : '';
    const replaceOwnFamily = request.body?.replaceOwnFamily === true;
    if (!inviteTokenPattern.test(token)) return sendError(response, 404, acceptErrors.invite_not_found[1], 'invite_not_found');
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;

    try {
      // Joining replaces a family this parent set up alone. If they pay for Plus
      // there, that subscription is cancelled once the old family is gone.
      const ownHouseholdId = billing && replaceOwnFamily ? await findHouseholdId(supabase, authenticated.user.id) : null;
      const replacedBilling = ownHouseholdId ? await findHouseholdBilling(supabase, ownHouseholdId) : null;
      const { data, error } = await supabase.rpc('accept_household_invite', {
        p_user_id: authenticated.user.id,
        p_email: authenticated.user.email ?? '',
        p_token_hash: hashInviteToken(token),
        p_replace_own_family: replaceOwnFamily,
      });
      const code = databaseErrorCode(error, Object.keys(acceptErrors));
      if (code) {
        const [status, message] = acceptErrors[code];
        return sendError(response, status, message, code);
      }
      if (error) throw error;
      // A repeated accept succeeds without replacing anything, so only cancel when
      // the parent really moved to a different family.
      const joinedHouseholdId = replacedBilling ? await findHouseholdId(supabase, authenticated.user.id) : null;
      if (billing && replacedBilling && joinedHouseholdId !== replacedBilling.household_id) {
        // The billing row went with the old household, so cancel from Stripe directly.
        await cancelCustomerSubscriptions(billing.stripe, replacedBilling.stripe_customer_id).catch((billingError) => {
          Sentry.captureException(billingError, { tags: { event: 'billing_cancel_on_join_failed' } });
        });
      }
      logEvent('partner_invite_accepted', response.locals.requestId);
      return response.status(200).json({ result: data });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'partner_invite_accept_failed' } });
      logEvent('partner_invite_accept_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not accept the invite right now.');
    }
  });

  app.delete('/api/household/members/:id', async (request, response) => {
    const memberId = request.params.id;
    if (!uuidPattern.test(memberId)) return sendError(response, 404, 'That family member was not found.');
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;

    try {
      const householdId = billing ? await findHouseholdId(supabase, authenticated.user.id) : null;
      const { error } = await supabase.rpc('remove_household_member', { p_user_id: authenticated.user.id, p_member_id: memberId });
      if (databaseErrorCode(error, ['member_not_found'])) return sendError(response, 404, 'That family member was not found.');
      if (error) throw error;
      if (billing && householdId) {
        await stopRenewalIfPayerLeft(supabase, billing.stripe, householdId, memberId).catch((billingError) => {
          Sentry.captureException(billingError, { tags: { event: 'billing_stop_on_leave_failed' } });
        });
      }
      logEvent('partner_removed', response.locals.requestId);
      return response.status(204).send();
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'partner_remove_failed' } });
      logEvent('partner_remove_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not remove them right now.');
    }
  });
}
