import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, View } from 'react-native';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSQLiteContext } from 'expo-sqlite';
import * as Haptics from 'expo-haptics';
import { lookUpBarcode, lookupMessage, searchFoods } from '@/data/food';
import type { FoodProduct } from '@/data/types';
import { ALLERGEN_LABELS, KEY_NUTRIENTS, NUTRIENTS, formatNutrient, productTitle } from '@/lib/nutrition';
import { useTheme } from '@/theme/theme';
import { Icon } from './Icon';
import { TextField } from './TextField';
import { Button, Card, IconButton, Row, T } from './ui';

export type FinderMode = 'scan' | 'search';

/** One line of the nutrients that matter most, per serving when the label gives one. */
export function productSummary(p: FoodProduct): string {
  const piece = p.unit ?? p.serving;
  const per = piece ? piece.grams / 100 : 1;
  const parts = KEY_NUTRIENTS.filter((k) => p.per100g[k] !== undefined).map((k) => `${NUTRIENTS.find((n) => n.key === k)!.label.toLowerCase()} ${formatNutrient(k, p.per100g[k]! * per)}`);
  const basis = piece ? `per ${piece.label} (${Math.round(piece.grams)} g)` : 'per 100 g';
  return parts.length ? `${parts.join(' · ')} ${basis}` : 'No nutrition listed';
}

/**
 * Full-screen finder for the Solids sheet: scan a barcode or search generic foods.
 * Food data comes from Open Food Facts and USDA FoodData Central through the food-lookup function.
 */
export function FoodFinder({ mode, initialQuery = '', onPick, onClose }: { mode: FinderMode | null; initialQuery?: string; onPick: (p: FoodProduct) => void; onClose: () => void }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!mode} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.ground, paddingTop: insets.top + 8, paddingBottom: insets.bottom }}>
        <Row style={{ paddingHorizontal: 16, justifyContent: 'space-between' }}>
          <T size={20} weight="800">
            {mode === 'scan' ? 'Scan a barcode' : 'Look up a food'}
          </T>
          <IconButton icon="close" label="Close" onPress={onClose} />
        </Row>
        {mode === 'scan' ? <Scanner onPick={onPick} /> : mode === 'search' ? <Search initialQuery={initialQuery} onPick={onPick} /> : null}
        <T size={11} muted style={{ textAlign: 'center', paddingHorizontal: 16, paddingTop: 6 }}>
          Food data: Open Food Facts (ODbL) and USDA FoodData Central. Labels can be wrong or out of date.
        </T>
      </View>
    </Modal>
  );
}

function ProductCard({ product, onAdd, addLabel = 'Add to meal' }: { product: FoodProduct; onAdd: () => void; addLabel?: string }) {
  const { c, cat, dark } = useTheme();
  const k = cat('solids');
  return (
    <Card style={{ gap: 8 }}>
      <T size={18} weight="800">
        {productTitle(product)}
      </T>
      <T size={14} muted>
        {productSummary(product)}
      </T>
      {product.allergens?.length ? (
        <T size={14} weight="800" color={c.warnInk}>
          {`Contains ${product.allergens.map((a) => ALLERGEN_LABELS[a]).join(', ')}`}
        </T>
      ) : null}
      <Button label={addLabel} icon="plus" color={k.icon} textColor={dark ? '#0E0A08' : '#FFFFFF'} onPress={onAdd} />
    </Card>
  );
}

type ScanState = { kind: 'aiming' } | { kind: 'looking'; code: string } | { kind: 'found'; product: FoodProduct } | { kind: 'missing'; code: string } | { kind: 'error'; text: string };

function Scanner({ onPick }: { onPick: (p: FoodProduct) => void }) {
  const db = useSQLiteContext();
  const { c } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [state, setState] = useState<ScanState>({ kind: 'aiming' });
  const busy = useRef(false);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) requestPermission();
  }, [permission, requestPermission]);

  const scanned = async ({ data }: BarcodeScanningResult) => {
    const code = data.replace(/\D/g, '');
    if (busy.current || code.length < 8) return;
    busy.current = true;
    Haptics.selectionAsync().catch(() => {});
    setState({ kind: 'looking', code });
    try {
      const product = await lookUpBarcode(db, code);
      setState(product ? { kind: 'found', product } : { kind: 'missing', code });
    } catch (err) {
      setState({ kind: 'error', text: lookupMessage(err) });
    }
  };
  const again = () => {
    busy.current = false;
    setState({ kind: 'aiming' });
  };

  if (!permission) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (!permission.granted) {
    return (
      <View style={{ padding: 16, gap: 12 }}>
        <T size={15}>Joey needs the camera to read barcodes. Nothing is recorded or kept.</T>
        <Button label={permission.canAskAgain ? 'Allow camera' : 'Open settings'} onPress={() => (permission.canAskAgain ? requestPermission() : Linking.openSettings())} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, gap: 12, paddingHorizontal: 16, paddingTop: 8 }}>
      <View style={{ height: 260, borderRadius: 20, overflow: 'hidden', backgroundColor: '#000' }}>
        <CameraView
          style={{ flex: 1 }}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
          onBarcodeScanned={state.kind === 'aiming' ? scanned : undefined}
        />
        <View pointerEvents="none" style={{ position: 'absolute', left: '12%', right: '12%', top: '38%', height: '24%', borderWidth: 3, borderColor: '#FFFFFF', borderRadius: 14, opacity: 0.85 }} />
      </View>
      <ScrollView contentContainerStyle={{ gap: 12 }}>
        {state.kind === 'aiming' ? (
          <T size={15} muted style={{ textAlign: 'center' }}>
            Hold the barcode inside the frame.
          </T>
        ) : null}
        {state.kind === 'looking' ? (
          <Row style={{ justifyContent: 'center' }}>
            <ActivityIndicator color={c.primary} />
            <T size={15}>{`Looking up ${state.code}…`}</T>
          </Row>
        ) : null}
        {state.kind === 'found' ? <ProductCard product={state.product} onAdd={() => onPick(state.product)} /> : null}
        {state.kind === 'missing' ? (
          <Card style={{ gap: 6 }}>
            <T size={16} weight="800">
              Not found
            </T>
            <T size={14} muted>{`Nothing is listed for ${state.code}. Add the food by name, or use Look up to find a similar food.`}</T>
          </Card>
        ) : null}
        {state.kind === 'error' ? (
          <Card style={{ backgroundColor: c.warnSoft, borderWidth: 0 }}>
            <T size={14} color={c.warnInk}>
              {state.text}
            </T>
          </Card>
        ) : null}
        {state.kind !== 'aiming' && state.kind !== 'looking' ? <Button label="Scan another" icon="scan" variant="outline" onPress={again} /> : null}
      </ScrollView>
    </View>
  );
}

function Search({ initialQuery, onPick }: { initialQuery: string; onPick: (p: FoodProduct) => void }) {
  const { c } = useTheme();
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<FoodProduct[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const asked = useRef(0);

  const run = async (q = query) => {
    if (q.trim().length < 2) return;
    const n = ++asked.current;
    setLoading(true);
    setError(null);
    try {
      const found = await searchFoods(q);
      if (n === asked.current) setResults(found);
    } catch (err) {
      if (n === asked.current) setError(lookupMessage(err));
    } finally {
      if (n === asked.current) setLoading(false);
    }
  };

  // Opened from a food already in the meal: search for it straight away.
  const first = useRef(initialQuery);
  useEffect(() => {
    if (first.current.trim().length >= 2) run(first.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={{ flex: 1, gap: 12, paddingHorizontal: 16, paddingTop: 8 }}>
      <Row gap={8}>
        <View style={{ flex: 1 }}>
          <TextField label="Food" value={query} onChangeText={setQuery} placeholder="Sweet potato, oatmeal, egg…" maxLength={60} returnKeyType="search" onSubmitEditing={() => run()} autoFocus={!initialQuery} />
        </View>
      </Row>
      <Button label={loading ? 'Searching…' : 'Search'} icon="search" disabled={loading || query.trim().length < 2} onPress={() => run()} />
      <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        {error ? (
          <Card style={{ backgroundColor: c.warnSoft, borderWidth: 0 }}>
            <T size={14} color={c.warnInk}>
              {error}
            </T>
          </Card>
        ) : null}
        {results && !results.length && !loading ? (
          <T size={15} muted style={{ textAlign: 'center' }}>
            Nothing found. Try a simpler word, like &quot;pear&quot; or &quot;rice cereal&quot;.
          </T>
        ) : null}
        {results?.map((p) => (
          <Pressable
            key={p.code}
            accessibilityRole="button"
            accessibilityLabel={`${productTitle(p)}. ${productSummary(p)}. Add`}
            onPress={() => onPick(p)}
            style={({ pressed }) => ({ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 })}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <T size={15} weight="800">
                {productTitle(p)}
              </T>
              <T size={13} muted>
                {productSummary(p)}
              </T>
            </View>
            <Icon name="plus" size={20} color={c.primary} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
