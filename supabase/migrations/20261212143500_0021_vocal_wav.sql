-- Messages vocaux en WAV (APK 19) : format lu par DeepSeek pour la transcription
update storage.buckets
set allowed_mime_types = (
  select array_agg(distinct m) from unnest(coalesce(allowed_mime_types, '{}') || array['audio/wav', 'audio/x-wav', 'audio/wave']) m
)
where id = 'chat-media';
