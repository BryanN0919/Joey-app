import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Chip, ChipGroup, IconButton, Row, T, ToggleRow } from '@/components/ui';
import { Field, LogSheet, MultiChips, Tip, useLogForm } from '@/components/log';
import { TextField } from '@/components/TextField';
import { TimeField } from '@/components/TimeField';
import { FoodFinder, productSummary, type FinderMode } from '@/components/FoodFinder';
import { useLiveQuery, useNow } from '@/data/hooks';
import { entriesOfType } from '@/data/repo';
import type { FoodProduct, SolidFood, SolidsData } from '@/data/types';
import { cleanSolids, hasFood, isFirstTime, triedFoods } from '@/lib/health';
import { ALLERGEN_LABELS, KEY_NUTRIENTS, NUTRIENTS, allergensOf, formatNutrient, mealTotals, newAllergens, portions, productTitle } from '@/lib/nutrition';
import { ALLERGY, COMMON_FOODS, FOOD_AMOUNTS, MEALS, REACTIONS, SEVERITY } from '@/lib/options';
import { parseNumber } from '@/lib/units';
import { useTheme } from '@/theme/theme';

/** S-LOG-SOLIDS, with barcode scan and food lookup for nutrition (food scanning, phase A). */
export default function LogSolids() {
  const { c, cat, dark } = useTheme();
  const k = cat('solids');
  const now = useNow(30_000);
  const [meal, setMeal] = useState<SolidsData['meal']>();
  const [foods, setFoods] = useState<SolidFood[]>([]);
  const [search, setSearch] = useState('');
  /** Open finder, and which food in the meal a picked product attaches to (null = add a new food). */
  const [finder, setFinder] = useState<{ mode: FinderMode; attachTo: number | null; query?: string } | null>(null);
  const [gramsText, setGramsText] = useState<Record<number, string>>({});
  const form = useLogForm('solids', (e) => {
    setMeal(e.data.meal);
    setFoods(e.data.foods);
  });
  const meals = useLiveQuery((d) => entriesOfType(d, form.baby.id, 'solids'), ['entries'], [form.baby.id]);

  const typed = search.trim();
  const tried = triedFoods(meals ?? []);
  const all = [...tried, ...COMMON_FOODS.filter((f) => !tried.some((t) => t.toLowerCase() === f.toLowerCase()))];
  const matches = all.filter((f) => f.toLowerCase().includes(typed.toLowerCase()) && !hasFood(foods, f)).slice(0, 10);
  const isNew = !!typed && !all.some((f) => f.toLowerCase() === typed.toLowerCase()) && !hasFood(foods, typed);

  const add = (name: string) => {
    if (!hasFood(foods, name)) setFoods([...foods, { name }]);
    setSearch('');
  };
  const change = (i: number, patch: Partial<SolidFood>) => setFoods(foods.map((f, n) => (n === i ? { ...f, ...patch } : f)));

  const picked = (product: FoodProduct) => {
    const at = finder?.attachTo ?? null;
    setFinder(null);
    if (at !== null) return change(at, { product, grams: undefined });
    const name = productTitle(product);
    const i = foods.findIndex((f) => f.name.toLowerCase() === name.toLowerCase());
    if (i >= 0) return change(i, { product });
    setFoods([...foods, { name, product }]);
    setSearch('');
  };
  const setGrams = (i: number, text: string) => {
    setGramsText({ ...gramsText, [i]: text });
    const g = text.trim() ? parseNumber(text) : undefined;
    change(i, { grams: g && g > 0 && g <= 2000 ? g : undefined });
  };
  const { totals, counted } = mealTotals(foods);
  const shownTotals = KEY_NUTRIENTS.filter((key) => totals[key] !== undefined);

  const save = () => form.save(cleanSolids({ meal, foods }, meals ?? [], form.time, form.id), form.id ? 'Meal updated' : 'Meal logged');

  return (
    <LogSheet type="solids" title="Solids" form={form} canSave={foods.length > 0 && meals !== undefined} onSave={save}>
      <Field label="Meal">
        <ChipGroup options={MEALS} value={meal} onChange={setMeal} color={k.icon} />
      </Field>

      <TextField label="Add a food" value={search} onChangeText={setSearch} placeholder="Search or type a new food" maxLength={60} returnKeyType="done" submitBehavior="submit" onSubmitEditing={() => typed && add(typed)} />
      <Row gap={8}>
        <Button label="Scan barcode" icon="scan" variant="outline" color={k.icon} style={{ flex: 1 }} onPress={() => setFinder({ mode: 'scan', attachTo: null })} />
        <Button label="Look up" icon="search" variant="outline" color={k.icon} style={{ flex: 1 }} onPress={() => setFinder({ mode: 'search', attachTo: null, query: typed })} />
      </Row>
      {isNew ? <Button label={`Add "${typed}"`} icon="plus" variant="outline" color={k.icon} onPress={() => add(typed)} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {matches.map((f) => (
          <Chip key={f} label={f} selected={false} onPress={() => add(f)} color={k.icon} />
        ))}
      </View>

      {foods.map((f, i) => (
        <Card key={f.name} style={{ gap: 12 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1, gap: 4 }}>
              <T size={18} weight="800">
                {f.name}
              </T>
              {meals && isFirstTime(meals, f.name, form.time, form.id) ? (
                <View style={{ alignSelf: 'flex-start', backgroundColor: c.successSoft, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3 }}>
                  <T size={12} weight="800" color={dark ? c.ink : '#1E5B26'}>
                    First time trying
                  </T>
                </View>
              ) : null}
            </View>
            <IconButton
              icon="close"
              label={`Remove ${f.name}`}
              onPress={() => {
                setFoods(foods.filter((_, n) => n !== i));
                setGramsText({});
              }}
            />
          </Row>
          {(() => {
            const fresh = meals ? newAllergens(f, meals, form.time, form.id) : [];
            const has = allergensOf(f);
            return (
              <>
                {has.length ? (
                  <T size={13} weight="800" color={c.warnInk}>
                    {`Contains ${has.map((a) => ALLERGEN_LABELS[a]).join(', ')}`}
                  </T>
                ) : null}
                {fresh.length ? (
                  <Tip tone="warn">{`First time with ${fresh.map((a) => ALLERGEN_LABELS[a]).join(' and ')} for ${form.baby.name}. Common advice is to offer a new allergen early in the day, one at a time, and watch for a reaction over the next couple of hours. Follow your pediatrician's advice.`}</Tip>
                ) : null}
              </>
            );
          })()}
          {f.product ? (
            <>
              <T size={13} muted>
                {productSummary(f.product)}
              </T>
              <Field label="How much was eaten (for nutrition)">
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {portions(f.product).map((p) => (
                    <Chip
                      key={p.label}
                      label={p.label}
                      selected={f.grams === p.grams}
                      onPress={() => {
                        setGramsText({ ...gramsText, [i]: '' });
                        change(i, { grams: f.grams === p.grams ? undefined : p.grams });
                      }}
                      color={k.icon}
                    />
                  ))}
                </View>
                <TextField
                  label="Or grams"
                  value={gramsText[i] ?? (f.grams && !portions(f.product).some((p) => p.grams === f.grams) ? String(f.grams) : '')}
                  onChangeText={(t) => setGrams(i, t)}
                  keyboardType="decimal-pad"
                  placeholder="About how many grams"
                  maxLength={6}
                />
              </Field>
            </>
          ) : (
            <Button label="Add nutrition" icon="search" variant="outline" color={k.icon} onPress={() => setFinder({ mode: 'search', attachTo: i, query: f.name })} />
          )}
          <Field label="Amount">
            <ChipGroup options={FOOD_AMOUNTS} value={f.amount} onChange={(amount) => change(i, { amount })} color={k.icon} />
          </Field>
          <Field label="Reaction">
            <ChipGroup options={REACTIONS} value={f.reaction} onChange={(reaction) => change(i, { reaction })} color={k.icon} />
          </Field>
          <ToggleRow label="Allergic reaction" value={!!f.allergic} onChange={(allergic) => change(i, { allergic })} color={c.danger} last />
          {f.allergic ? (
            <>
              <Tip tone="danger">Trouble breathing, swelling of the face or lips, or repeated vomiting: call emergency services now. Otherwise, call your pediatrician before giving this food again.</Tip>
              <MultiChips options={ALLERGY} value={f.symptoms ?? []} onChange={(symptoms) => change(i, { symptoms })} color={k.icon} />
              <ChipGroup options={SEVERITY} value={f.severity} onChange={(severity) => change(i, { severity })} color={k.icon} />
            </>
          ) : null}
        </Card>
      ))}

      {counted ? (
        <Card style={{ gap: 6 }}>
          <T size={15} weight="800">{`This meal, roughly (${counted} of ${foods.length} ${foods.length === 1 ? 'food' : 'foods'})`}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4 }}>
            {shownTotals.map((key) => (
              <T key={key} size={14}>{`${NUTRIENTS.find((n) => n.key === key)!.label} ${formatNutrient(key, totals[key]!)}`}</T>
            ))}
          </View>
          <T size={12} muted>
            Estimated from labels and USDA data and the amounts above. General information only, not medical advice.
          </T>
        </Card>
      ) : null}

      <FoodFinder mode={finder?.mode ?? null} initialQuery={finder?.query} onPick={picked} onClose={() => setFinder(null)} />

      <Card style={{ paddingVertical: 2 }}>
        <TimeField label="Time" value={form.time} onChange={form.setTime} maximum={now + 60_000} last />
      </Card>
    </LogSheet>
  );
}
