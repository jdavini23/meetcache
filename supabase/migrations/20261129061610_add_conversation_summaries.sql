-- Rolling summary of the part of a conversation that no longer fits in the
-- recent-message window sent to Gemini. Written only by the API (service role);
-- parents can read their own summary, and it is deleted with the conversation.
create table public.conversation_summaries (
  conversation_id uuid primary key references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  summary text not null check (char_length(summary) between 1 and 4000),
  summarized_through timestamptz not null,
  updated_at timestamptz not null default now()
);

create index conversation_summaries_user_id_idx on public.conversation_summaries (user_id);

alter table public.conversation_summaries enable row level security;

create policy "users read own conversation summary" on public.conversation_summaries
  for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.conversation_summaries from anon, authenticated;
grant select on public.conversation_summaries to authenticated;
