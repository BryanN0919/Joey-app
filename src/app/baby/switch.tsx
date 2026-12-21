import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { BabyAvatar } from '@/components/BabyPicker';
import { Icon } from '@/components/Icon';
import { Button, Card, Screen, T } from '@/components/ui';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { useNow } from '@/data/hooks';
import { selectBaby } from '@/data/repo';
import { canManage } from '@/lib/permissions';
import { formatAge } from '@/lib/time';
import { useTheme } from '@/theme/theme';

/** Baby switcher sheet (spec §1). */
export default function SwitchBaby() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { babies } = useApp();
  const shown = useBaby();
  const me = useMe();
  const { c } = useTheme();
  const now = useNow(60_000);

  return (
    <Screen bottomPad={40}>
      <T size={24} weight="800">
        {babies.length > 1 ? 'Switch baby' : 'Your baby'}
      </T>
      <Card style={{ paddingVertical: 2 }}>
        {babies.map((b, i) => (
          <Pressable
            key={b.id}
            accessibilityRole="button"
            accessibilityState={{ selected: b.id === shown.id }}
            accessibilityLabel={`${b.name}, ${formatAge(b.birthDate, now)}`}
            onPress={async () => {
              await selectBaby(db, b);
              router.back();
            }}
            style={{ minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}
          >
            <BabyAvatar name={b.name} sex={b.sex} />
            <View style={{ flex: 1 }}>
              <T size={17} weight="800">
                {b.name}
              </T>
              <T size={13} muted>
                {formatAge(b.birthDate, now)}
              </T>
            </View>
            {b.id === shown.id ? <Icon name="check" size={22} color={c.primary} strokeWidth={2.6} /> : null}
          </Pressable>
        ))}
      </Card>
      {canManage(me) ? <Button label="Add another baby" icon="plus" big onPress={() => router.replace('/baby/add')} /> : null}
      <Button label="Cancel" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}
