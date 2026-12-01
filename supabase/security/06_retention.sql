-- NOT APPLIED. Data retention for feedback and rate-limit records.
--
-- This deletes data and cannot be undone. Before running it:
--   1. Choose how long feedback is kept (12 months is used below).
--   2. Export anything you want to keep (SECURITY.md, "Backup").
--   3. Put the same period in the Privacy Policy and publish it.
--   4. Run the two counting queries and check the numbers.
--
-- Why: the amended COPPA Rule (16 CFR 312.10) says children's personal
-- information may not be kept indefinitely, if the rule applies to this app.
-- A fixed period is good practice either way. Whether it applies is a legal
-- question.

-- 1. See what would be removed. These change nothing.
select count(*) as feedback_older_than_period
  from public.feedback where created_at < now() - interval '12 months';
select count(*) as expired_rate_limit_rows
  from public.rate_limits where window_start < now() - interval '2 days';

-- 2. Remove it once. Uncomment after reviewing the counts.
-- delete from public.feedback where created_at < now() - interval '12 months';
-- delete from public.rate_limits where window_start < now() - interval '2 days';

-- 3. Optional: do it every night. Needs the pg_cron extension
--    (Dashboard > Database > Extensions). The rate limiter only cleans up while
--    people are sending messages, so without this old rows can sit for weeks.
-- select cron.schedule('tsa-hub-retention', '17 7 * * *', $job$
--     delete from public.feedback where created_at < now() - interval '12 months';
--     delete from public.rate_limits where window_start < now() - interval '2 days';
-- $job$);

-- To stop the nightly job:
-- select cron.unschedule('tsa-hub-retention');
