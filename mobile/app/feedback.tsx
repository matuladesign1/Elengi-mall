// Avis sur l'application : note et commentaire lus par l'équipe dans la console
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app';
import { SignedOut, PrimaryButton, sx, toast } from '@/components';
import { C } from '@/theme';
import { Text, TextInput } from '@/text';

export default function Feedback() {
  const { t, userId, build } = useApp();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    const { error } = await supabase.from('app_feedback').insert({
      user_id: userId, rating, comment: comment.trim() || null, platform: Platform.OS === 'ios' ? 'ios' : 'android',
      app_version: `${Constants.expoConfig?.version ?? ''}${build ? ` (${build})` : ''}`.slice(0, 40),
    });
    setBusy(false);
    if (error) return toast(error.message, 'error');
    toast(t('feedback_thanks')); router.back();
  }
  if (!userId) return <SignedOut icon="chatbox-ellipses-outline" />;
  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
      <Text style={sx.h1}>{t('feedback_title')}</Text>
      <Text style={sx.body}>{t('feedback_sub')}</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10, paddingVertical: 8 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} onPress={() => setRating(n)} hitSlop={6} accessibilityRole="radio" accessibilityState={{ selected: rating === n }} accessibilityLabel={`${n} / 5`}>
            <Ionicons name={rating >= n ? 'star' : 'star-outline'} size={42} color={C.star} />
          </Pressable>
        ))}
      </View>
      {rating > 0 && <Text style={{ textAlign: 'center', fontWeight: '700', color: C.ink }}>{t(`rate_${rating}`)}</Text>}
      <TextInput value={comment} onChangeText={setComment} multiline maxLength={2000} placeholder={t('feedback_ph')} placeholderTextColor={C.muted}
        style={[sx.input, { minHeight: 130, textAlignVertical: 'top' }]} />
      <PrimaryButton title={t('send')} busy={busy} disabled={!rating} onPress={send} />
    </ScrollView>
  );
}
