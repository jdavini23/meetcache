# Supabase auth email templates

These files are the source of truth for the emails Supabase Auth sends. Supabase
does not read them from this repository: after a change is merged, paste the
file into **Supabase dashboard → Authentication → Emails → Templates** and set
the subject shown below.

| Template | File | Subject |
| --- | --- | --- |
| Magic link (sign-in) | `magic_link.html` | `Your Cache sign-in link` |
| Confirm signup (first sign-in) | `confirm_signup.html` | `Confirm your email for Cache` |

Notes:

- Supabase fills in Go template variables: `{{ .ConfirmationURL }}` is the
  sign-in link and `{{ .Email }}` is the recipient. Keep both.
- The copy says the link expires in 1 hour, which matches Supabase's default
  email OTP expiry (Authentication → Providers → Email). Update the copy if that
  setting changes.
- Styling matches the transactional emails in `server/email.ts`: inline styles,
  table layout, Georgia/Arial fallbacks for Fraunces/Inter, and a
  `prefers-color-scheme` block for clients that support dark mode.
