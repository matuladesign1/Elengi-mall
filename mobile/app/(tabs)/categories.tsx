import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, Text } from 'react-native';
import { supabase } from '@/lib/supabase';
import { pick, useApp } from '@/lib/app';
import { Loading } from '@/ui';
import { C } from '@/theme';

export default function Categories() {
  const { lang } = useApp();
  const [cats, setCats] = useState<any[] | null>(null);
  useEffect(() => { supabase.from('categories').select('id, name, parent_id').eq('is_active', true).order('sort').then(({ data }) => setCats(data ?? [])); }, []);
  if (!cats) return <Loading />;
  return (
    <FlatList data={cats.filter((c) => !c.parent_id)} keyExtractor={(c) => c.id} numColumns={2}
      columnWrapperStyle={{ gap: 12 }} contentContainerStyle={{ gap: 12, padding: 16 }}
      renderItem={({ item }) => (
        <Pressable onPress={() => router.push({ pathname: '/search', params: { category: item.id, label: pick(item.name, lang) } })}
          style={{ flex: 1, minHeight: 84, backgroundColor: C.white, borderRadius: 12, borderWidth: 1, borderColor: C.line, padding: 14, justifyContent: 'flex-end', borderLeftWidth: 4, borderLeftColor: C.brand }}>
          <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }}>{pick(item.name, lang)}</Text>
        </Pressable>
      )} />
  );
}
