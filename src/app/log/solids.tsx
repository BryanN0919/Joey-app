import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { View } from 'react-native';
import { Button, Card, Chip, ChipGroup, IconButton, Row, T, ToggleRow } from '@/components/ui';
import { Field, LogSheet, MultiChips, Tip, useLogForm } from '@/components/log';
import { TextField } from '@/components/TextField';
import { TimeField } from '@/components/TimeField';
import { useLiveQuery, useNow } from '@/data/hooks';
import { entriesOfType } from '@/data/repo';
import { takeScannedFood } from '@/data/scanResult';
import type { SolidFood, SolidsData } from '@/data/types';
import { allergenWarnings } from '@/lib/foodLabels';
import { cleanSolids, hasFood, isFirstTime, triedFoods } from '@/lib/health';
import { formatShortDate } from '@/lib/time';
import { ALLERGY, COMMON_FOODS, FOOD_AMOUNTS, MEALS, REACTIONS, SEVERITY } from '@/lib/options';
import { useTheme } from '@/theme/theme';

/** S-LOG-SOLIDS */
export default function LogSolids() {
  const { c, cat, dark } = useTheme();
  const k = cat('solids');
  const now = useNow(30_000);
  const [meal, setMeal] = useState<SolidsData['meal']>();
  const [foods, setFoods] = useState<SolidFood[]>([]);
  const [search, setSearch] = useState('');
  const form = useLogForm('solids', (e) => {
    setMeal(e.data.meal);
    setFoods(e.data.foods);
  });
  const meals = useLiveQuery((d) => entriesOfType(d, form.baby.id, 'solids'), ['entries'], [form.baby.id]);
  const router = useRouter();

  // Back from the label scanner: add the scanned food to this meal.
  useFocusEffect(
    useCallback(() => {
      const food = takeScannedFood();
      if (food) setFoods((list) => (hasFood(list, food.name) ? list : [...list, food]));
    }, []),
  );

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

  const save = () => form.save(cleanSolids({ meal, foods }, meals ?? [], form.time, form.id), form.id ? 'Meal updated' : 'Meal logged');

  return (
    <LogSheet type="solids" title="Solids" form={form} canSave={foods.length > 0 && meals !== undefined} onSave={save}>
      <Field label="Meal">
        <ChipGroup options={MEALS} value={meal} onChange={setMeal} color={k.icon} />
      </Field>

      <TextField label="Add a food" value={search} onChangeText={setSearch} placeholder="Search or type a new food" maxLength={60} returnKeyType="done" submitBehavior="submit" onSubmitEditing={() => typed && add(typed)} />
      {isNew ? <Button label={`Add "${typed}"`} icon="plus" variant="outline" color={k.icon} onPress={() => add(typed)} /> : null}
      <Button label="Scan a label" icon="scan" variant="outline" color={k.icon} onPress={() => router.push('/scan')} />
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
            <IconButton icon="close" label={`Remove ${f.name}`} onPress={() => setFoods(foods.filter((_, n) => n !== i))} />
          </Row>
          {f.allergens?.length ? (
            <T size={14} weight="700" muted>
              Contains {f.allergens.join(', ')}
            </T>
          ) : null}
          {meals && f.barcode
            ? allergenWarnings({ barcode: f.barcode, name: f.name, allergens: f.allergens ?? [], traces: [] }, meals.filter((m) => m.id !== form.id)).map((w) => (
                <Tip key={w.food} tone="danger">
                  {`${form.baby.name || 'Your baby'} had an allergic reaction to ${w.food} on ${formatShortDate(w.when)}${w.allergen ? `, which also contains ${w.allergen}` : ''}. Check with your pediatrician before giving it.`}
                </Tip>
              ))
            : null}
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

      <Card style={{ paddingVertical: 2 }}>
        <TimeField label="Time" value={form.time} onChange={form.setTime} maximum={now + 60_000} last />
      </Card>
    </LogSheet>
  );
}
