// Edge Function: envia push para o aparelho quando uma linha nova entra em `notifications` (PA Shalom).
// Chamada pelo gatilho push_on_notification (pg_net). Veja PUSH-PA.md.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.headers.get('x-webhook-secret') !== Deno.env.get('PUSH_WEBHOOK_SECRET')) {
    return json({ error: 'forbidden' }, 403);
  }

  let payload: any;
  try { payload = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  const rec = payload?.record;
  if (payload?.type !== 'INSERT' || !rec?.user_id || rec.read) return json({ skipped: true });

  webpush.setVapidDetails(
    Deno.env.get('VAPID_SUBJECT')!,
    Deno.env.get('VAPID_PUBLIC_KEY')!,
    Deno.env.get('VAPID_PRIVATE_KEY')!,
  );

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: subs, error } = await supabase
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth')
    .eq('user_id', rec.user_id);
  if (error) return json({ error: error.message }, 500);
  if (!subs?.length) return json({ sent: 0 });

  // O service worker do PA lê title, body, url e tag.
  // Leva direto à página do aviso: tarefa (/?task=ID), ação (/?action=ID) ou início.
  const url = rec.related_task_id
    ? `/?task=${rec.related_task_id}`
    : rec.related_action_id
      ? `/?action=${rec.related_action_id}`
      : '/';
  const message = JSON.stringify({
    title: rec.title || 'PA Shalom',
    body: rec.message || '',
    url,
    tag: rec.id,
  });

  let sent = 0;
  const dead: string[] = [];
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, message, { TTL: 86400 });
      sent++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) dead.push(s.endpoint);
      else console.error('push falhou', e?.statusCode, e?.body);
    }
  }));
  if (dead.length) await supabase.from('push_subscriptions').delete().in('endpoint', dead);
  return json({ sent, removed: dead.length });
});
