import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, View } from 'react-native';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/Icon';
import { Tip } from '@/components/log';
import { Button, Row, T } from '@/components/ui';
import { useBaby } from '@/data/AppState';
import { lookupBarcode, type LookupResult } from '@/data/foodLookup';
import { useLiveQuery } from '@/data/hooks';
import { entriesOfType } from '@/data/repo';
import { setScannedFood } from '@/data/scanResult';
import { allergenWarnings, foodFromProduct, isFoodBarcode, type ScannedProduct } from '@/lib/foodLabels';
import { formatShortDate } from '@/lib/time';
import { useTheme } from '@/theme/theme';

type State = { step: 'scanning' } | { step: 'looking'; code: string } | ({ step: 'done'; code: string } & LookupResult);

/**
 * Scan a baby food label (opened from the Solids sheet). Reads the barcode, looks the product up in
 * Open Food Facts, shows its allergens and warns about this baby's past reactions, then adds it to
 * the meal. Only the barcode number leaves the phone.
 */
export default function ScanLabel() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { c, cat, dark } = useTheme();
  const k = cat('solids');
  const baby = useBaby();
  const [permission, requestPermission] = useCameraPermissions();
  const [state, setState] = useState<State>({ step: 'scanning' });
  const busy = useRef(false);
  const meals = useLiveQuery((d) => entriesOfType(d, baby.id, 'solids'), ['entries'], [baby.id]) ?? [];

  const lookUp = useCallback(async (code: string) => {
    setState({ step: 'looking', code });
    const result = await lookupBarcode(code);
    Haptics.notificationAsync(result.status === 'found' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
    setState({ step: 'done', code, ...result });
  }, []);

  const onScanned = useCallback(
    ({ data }: BarcodeScanningResult) => {
      if (busy.current || !isFoodBarcode(data)) return;
      busy.current = true;
      Haptics.selectionAsync().catch(() => {});
      lookUp(data);
    },
    [lookUp],
  );

  const again = () => {
    busy.current = false;
    setState({ step: 'scanning' });
  };

  const add = (p: ScannedProduct) => {
    setScannedFood(foodFromProduct(p));
    router.back();
  };

  // ---------- camera permission ----------
  if (!permission) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!permission.granted) {
    return (
      <View style={{ flex: 1, backgroundColor: c.ground, padding: 24, paddingTop: insets.top + 24, gap: 16, justifyContent: 'center' }}>
        <View style={{ width: 72, height: 72, borderRadius: 24, backgroundColor: k.tile, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' }}>
          <Icon name="solids" size={36} color={k.icon} />
        </View>
        <T size={22} weight="800" style={{ textAlign: 'center' }}>
          Scan baby food labels
        </T>
        <T size={15} muted style={{ textAlign: 'center' }}>
          Joey uses the camera only to read the barcode. It looks up the product name and allergens and adds it to {baby.name || 'your baby'}'s meal.
        </T>
        {permission.canAskAgain ? (
          <Button label="Allow camera" big onPress={requestPermission} />
        ) : (
          <>
            <T size={14} muted style={{ textAlign: 'center' }}>
              Camera access is off for Joey. You can turn it on in Settings.
            </T>
            <Button label="Open Settings" big onPress={() => Linking.openSettings()} />
          </>
        )}
        <Button label="Not now" variant="ghost" onPress={() => router.back()} />
      </View>
    );
  }

  // ---------- scanner ----------
  const scanning = state.step === 'scanning';
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
        onBarcodeScanned={scanning ? onScanned : undefined}
      />

      {/* Viewfinder */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: '78%', aspectRatio: 1.7, borderRadius: 24, borderWidth: 4, borderColor: scanning ? '#FFFFFF' : k.tile, opacity: scanning ? 0.9 : 0.5 }} />
        {scanning ? (
          <T size={16} weight="800" color="#FFFFFF" style={{ marginTop: 18, textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6 }}>
            Point at the barcode on the label
          </T>
        ) : null}
      </View>

      {/* Close */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close scanner"
        onPress={() => router.back()}
        style={{ position: 'absolute', top: insets.top + 8, left: 16, width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name="close" size={22} color="#FFFFFF" strokeWidth={2.6} />
      </Pressable>

      {/* Result panel */}
      {!scanning ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '70%', backgroundColor: c.ground, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 16 }}>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 20, gap: 14 }}>
            {state.step === 'looking' ? (
              <Row style={{ justifyContent: 'center', paddingVertical: 24 }} gap={12}>
                <ActivityIndicator color={k.icon} />
                <T size={16} weight="800">
                  Looking up {state.code}…
                </T>
              </Row>
            ) : state.status === 'found' ? (
              <Found product={state.product} warnings={allergenWarnings(state.product, meals)} babyName={baby.name} onAdd={add} onAgain={again} />
            ) : (
              <>
                <T size={18} weight="800">
                  {state.status === 'offline' ? "Couldn't reach the food database" : "We don't know this product yet"}
                </T>
                <T size={14} muted>
                  {state.status === 'offline'
                    ? 'Check your connection and try again, or type the food in yourself.'
                    : `Barcode ${state.code} isn't in Open Food Facts. You can type the food in yourself.`}
                </T>
                {state.status === 'offline' ? <Button label="Try again" big color={k.icon} textColor={dark ? '#0E0A08' : '#FFFFFF'} onPress={() => lookUp(state.code)} /> : null}
                <Button label="Type it instead" variant="outline" color={k.icon} onPress={() => router.back()} />
                <Button label="Scan another" variant="ghost" onPress={again} />
              </>
            )}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

function Found({
  product: p,
  warnings,
  babyName,
  onAdd,
  onAgain,
}: {
  product: ScannedProduct;
  warnings: ReturnType<typeof allergenWarnings>;
  babyName: string;
  onAdd: (p: ScannedProduct) => void;
  onAgain: () => void;
}) {
  const { c, cat, dark } = useTheme();
  const k = cat('solids');
  return (
    <>
      <Row gap={14}>
        {p.imageUrl ? (
          <Image source={{ uri: p.imageUrl }} resizeMode="contain" style={{ width: 64, height: 64, borderRadius: 12, backgroundColor: c.surface }} accessibilityIgnoresInvertColors />
        ) : (
          <View style={{ width: 64, height: 64, borderRadius: 16, backgroundColor: k.tile, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="solids" size={30} color={k.icon} />
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <T size={18} weight="800">
            {p.name}
          </T>
          {p.brand || p.quantity ? (
            <T size={14} muted>
              {[p.brand, p.quantity].filter(Boolean).join(' · ')}
            </T>
          ) : null}
        </View>
      </Row>

      {warnings.map((w) => (
        <Tip key={w.food} tone="danger">
          {w.allergen
            ? `${babyName || 'Your baby'} had an allergic reaction to ${w.food} on ${formatShortDate(w.when)}. This contains ${w.allergen}. Check with your pediatrician before giving it.`
            : `${babyName || 'Your baby'} had an allergic reaction to ${w.food} on ${formatShortDate(w.when)}. Check with your pediatrician before giving it again.`}
        </Tip>
      ))}

      <View style={{ gap: 6 }}>
        <T size={13} weight="800" muted upper>
          Allergens
        </T>
        <T size={15} weight="700">
          {p.allergens.length ? `Contains ${p.allergens.join(', ')}` : 'None listed on the label data'}
        </T>
        {p.traces.length ? (
          <T size={14} muted>
            May contain {p.traces.join(', ')}
          </T>
        ) : null}
      </View>

      {p.ingredients ? (
        <View style={{ gap: 4 }}>
          <T size={13} weight="800" muted upper>
            Ingredients
          </T>
          <T size={14} muted numberOfLines={4}>
            {p.ingredients}
          </T>
        </View>
      ) : null}

      <T size={12} muted>
        From Open Food Facts, a community database. Always check the package label. General information only, not medical advice.
      </T>

      <Button label="Add to meal" icon="plus" big color={k.icon} textColor={dark ? '#0E0A08' : '#FFFFFF'} onPress={() => onAdd(p)} />
      <Button label="Scan another" variant="ghost" onPress={onAgain} />
    </>
  );
}
