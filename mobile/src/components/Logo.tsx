// Лого проєкту: картинка з системи або кружок з першою літерою в кольорі категорії.
import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { authImage } from '@/lib/api';
import { kindOf } from '@/lib/kinds';

export function Logo({ name, kind, logo, size = 48 }: { name: string; kind?: string; logo?: string | null; size?: number }) {
  const [bad, setBad] = useState(false);
  const k = kindOf(kind);
  const r = size * 0.28;
  if (logo && !bad) {
    return (
      <View style={{ width: size, height: size, borderRadius: r, overflow: 'hidden', backgroundColor: '#fff', borderCurve: 'continuous' }}>
        <Image source={authImage(logo)} onError={() => setBad(true)} style={{ width: size, height: size }} resizeMode="contain" />
      </View>
    );
  }
  const letter = (name.replace(/^Тест:\s*/, '').match(/[\p{L}\p{N}]/u)?.[0] ?? '•').toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: r, backgroundColor: k.color, alignItems: 'center', justifyContent: 'center', borderCurve: 'continuous' }}>
      <Text style={{ color: '#fff', fontSize: size * 0.42, fontWeight: '700' }}>{letter}</Text>
    </View>
  );
}
