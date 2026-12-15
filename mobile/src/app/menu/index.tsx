// «Ще» — каталог другорядних інструментів. Кожен — окремий екран /menu/[tool]. Лічильники — /api/mobile/menu.
// Критичне (помилки, що треба тобі; борги на сьогодні) і так видно на «Сьогодні» — тут повний доступ.
import { router } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ErrorBar, Group, Header, Row, Screen } from '@/components/ui';
import { useData } from '@/lib/api';
import { APP_VERSION } from '@/lib/config';
import { settingsSheet, useOnTasksChanged } from '@/lib/events';
import { PROMPT_HINT, sharePrompt } from '@/lib/sharePrompt';
import { SP, TYPE, useTheme } from '@/lib/theme';

type Index = {
  confirms: number; errors: { critical: number; action: number; watch: number }; debt: string | null;
  version: string; updated: string; backup: string | null; backupError: string | null;
};
const dm = (s: string | null) => (s ? `${s.slice(8, 10)}.${s.slice(5, 7)}` : '—');
const go = (tool: string) => router.push(`/menu/${tool}`);

export default function More() {
  const t = useTheme();
  const { data: d, error, refreshing, reload } = useData<Index>('/api/mobile/menu?tool=index');
  useOnTasksChanged(useCallback(() => { reload(); }, [reload]));
  const errN = d ? d.errors.critical + d.errors.action : 0;
  const healthy = d && !errN && !d.backupError;

  return (
    <Screen refreshing={refreshing} onRefresh={() => reload(true)}>
      <Header title="Ще" />
      <ErrorBar error={error} hasData={!!d} onRetry={() => reload(true)} />

      {/* Профіль і здоровʼя одним рядком */}
      <Group style={{ marginTop: SP.l }}>
        <Row first left={<View style={[s.ava, { backgroundColor: t.accent }]}><Text style={[TYPE.headline, { color: t.onAccent }]}>С</Text></View>}
          title="Саша" sub={!d ? 'Завантажую…' : healthy ? `Система працює · додаток ${APP_VERSION}` : errN ? `Потрібна твоя дія: ${errN}` : 'Бекап на Диск не пройшов'}
          onPress={() => go('monitor')} />
      </Group>

      <Group title="Робота">
        <Row first icon="checkmark.seal.fill" iconColor="#34C759" title="Підтверди" sub="що Джері знайшов у чатах" value={d?.confirms ? String(d.confirms) : undefined} valueColor={t.accent} onPress={() => go('confirm')} />
        <Row icon="chart.bar.fill" iconColor="#5E5CE6" title="Прогрес" sub="скільки зробив за тиждень" onPress={() => go('progress')} />
        <Row icon="banknote.fill" iconColor="#30B0C7" title="Фінанси" sub="оплати, витрати, борги" value={d?.debt ?? undefined} valueColor={t.bad} onPress={() => go('finance')} />
        <Row icon="clock.arrow.circlepath" iconColor="#8E8E93" title="Історія подій" sub="що робив по проєктах" onPress={() => go('history')} />
        <Row icon="archivebox.fill" iconColor="#A2845E" title="Архів" sub="закриті проєкти і старі задачі" onPress={() => go('archive')} />
        <Row icon="text.bubble.fill" iconColor="#FF9500" title="Над чим я працюю" sub={PROMPT_HINT} numberOfLines={1} onPress={() => sharePrompt('work')} />
      </Group>

      <Group title="Система">
        <Row first icon="exclamationmark.triangle.fill" iconColor={errN ? t.bad : '#8E8E93'} title="Помилки" sub="групами: критичні, дія, нагляд, вирішені"
          value={d ? (errN ? String(errN) : d.errors.watch ? `нагляд ${d.errors.watch}` : 'нема') : undefined} valueColor={errN ? t.bad : t.dim} onPress={() => go('errors')} />
        <Row icon="waveform.path.ecg" iconColor="#34C759" title="Моніторинг" sub="сервер і програми" onPress={() => go('monitor')} />
        <Row icon="externaldrive.fill" iconColor={d?.backupError ? t.bad : '#007AFF'} title="Резервні копії" value={d ? dm(d.backup) : undefined} valueColor={d?.backupError ? t.bad : undefined} onPress={() => go('backups')} />
        <Row icon="sparkles" iconColor="#AF52DE" title="Історія оновлень" sub="що нового в системі" onPress={() => go('updates')} />
      </Group>

      <Group title="Додаток">
        <Row first icon="bell.badge.fill" iconColor="#FF3B30" title="Сповіщення" sub="які пуші надсилати" onPress={() => go('notifications')} />
        <Row icon="gearshape.fill" iconColor="#8E8E93" title="Налаштування" sub="тема, вихід" onPress={() => settingsSheet.open()} />
        <Row icon="info.circle.fill" iconColor="#8E8E93" title="Версія" value={d ? `${APP_VERSION} · ${d.version}` : APP_VERSION} onPress={() => go('version')} />
      </Group>
    </Screen>
  );
}

const s = StyleSheet.create({
  ava: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
