import { useRef, type ReactNode } from 'react';
import { Pressable } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/theme/theme';
import { T } from './ui';

/** The row that's open, so opening another closes it, like iPhone lists. */
let openRow: SwipeableMethods | null = null;

/**
 * Swipe left to show Delete, like Mail and Messages. Without `onDelete` the row doesn't swipe
 * (someone who may not change the entry). Long-press stays as the accessible way to delete.
 */
export function SwipeToDelete({ children, onDelete, radius = 18 }: { children: ReactNode; onDelete?: () => void; radius?: number }) {
  const { c } = useTheme();
  const ref = useRef<SwipeableMethods>(null);
  if (!onDelete) return <>{children}</>;
  return (
    <Swipeable
      ref={ref}
      friction={1.5}
      rightThreshold={40}
      overshootRight={false}
      onSwipeableWillOpen={() => {
        if (openRow && openRow !== ref.current) openRow.close();
        openRow = ref.current;
        Haptics.selectionAsync().catch(() => {});
      }}
      onSwipeableClose={() => {
        if (openRow === ref.current) openRow = null;
      }}
      renderRightActions={(_p, _t, methods) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete"
          onPress={() => {
            methods.close();
            onDelete();
          }}
          // Tucked under the row's rounded corner, as in the design.
          style={{ width: 96 + radius, marginLeft: -radius, paddingLeft: radius, backgroundColor: c.danger, borderTopRightRadius: radius, borderBottomRightRadius: radius, alignItems: 'center', justifyContent: 'center' }}
        >
          <T size={15} weight="800" color="#FFFFFF">
            Delete
          </T>
        </Pressable>
      )}
    >
      {children}
    </Swipeable>
  );
}
