import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Icon, type IconName } from '@/components/Icon';
import { Button, Card, IconButton, Row, Screen, SectionLabel, Segmented, T } from '@/components/ui';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { entriesBetween, entriesOfType } from '@/data/repo';
import { useNow } from '@/data/hooks';
import { buildReportHtml, entriesToCsv } from '@/lib/report';
import { DAY, addDays, formatShortDate, startOfDay } from '@/lib/time';
import { useTheme } from '@/theme/theme';

const safe = (s: string) => s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'baby';

/** Pediatrician report (PDF) and spreadsheet export (CSV). */
export default function Report() {
  const db = useSQLiteContext();
  const router = useRouter();
  const baby = useBaby();
  const me = useMe();
  const { settings } = useApp();
  const { c } = useTheme();
  const [days, setDays] = useState<'7' | '14'>('7');
  const [csvRange, setCsvRange] = useState<'30' | '90' | 'all'>('30');
  const [busy, setBusy] = useState<'pdf' | 'csv' | null>(null);
  const today = startOfDay(useNow(60_000));
  const n = Number(days);
  const first = addDays(today, -(n - 1));

  const share = async (uri: string, mimeType: string, UTI: string, title: string) => {
    if (!(await Sharing.isAvailableAsync())) return Alert.alert('Sharing is not available on this device');
    await Sharing.shareAsync(uri, { mimeType, UTI, dialogTitle: title });
  };

  const makePdf = async () => {
    setBusy('pdf');
    try {
      const now = Date.now();
      const [period, growth] = await Promise.all([entriesBetween(db, baby.id, first, today + DAY), entriesOfType(db, baby.id, 'growth')]);
      const html = buildReportHtml({ baby, entries: [...period.filter((e) => e.type !== 'growth'), ...growth], firstDay: first, days: n, now, units: settings, preparedBy: me.name });
      const { uri } = await Print.printToFileAsync({ html });
      // Give it a readable name for the doctor's inbox.
      const named = new File(Paths.cache, `${safe(baby.name)}-${n}-day-report-${formatShortDate(now).replace(/\s/g, '-')}.pdf`);
      if (named.exists) named.delete();
      await new File(uri).copy(named);
      await share(named.uri, 'application/pdf', 'com.adobe.pdf', `${baby.name}'s report`);
    } catch (err) {
      console.warn('[joey] report failed', err);
      Alert.alert("Couldn't make the report", 'Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const makeCsv = async () => {
    setBusy('csv');
    try {
      const from = csvRange === 'all' ? 0 : addDays(today, -(Number(csvRange) - 1));
      const entries = await entriesBetween(db, baby.id, from, today + DAY);
      const file = new File(Paths.cache, `${safe(baby.name)}-joey-${csvRange === 'all' ? 'all' : `${csvRange}-days`}.csv`);
      if (file.exists) file.delete();
      file.create();
      await file.write(entriesToCsv(entries, settings, baby.name));
      await share(file.uri, 'text/csv', 'public.comma-separated-values-text', `${baby.name}'s log`);
    } catch (err) {
      console.warn('[joey] export failed', err);
      Alert.alert("Couldn't export", 'Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const includes: [IconName, string][] = [
    ['sleep', 'Sleep, naps and feeds day by day, with averages'],
    ['bottle', 'Breastfeeds, bottles, solids and new foods'],
    ['growth', 'Latest growth with WHO/CDC percentiles'],
    ['medicine', 'Medicines given, temperatures, symptoms and visits'],
    ['milestone', 'Milestones and notes'],
  ];

  return (
    <Screen bottomPad={60}>
      <Row gap={12}>
        <IconButton icon="chevronLeft" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/more'))} />
        <T size={24} weight="800" style={{ flex: 1 }}>
          Reports
        </T>
      </Row>

      <SectionLabel>For the pediatrician</SectionLabel>
      <Card style={{ gap: 12 }}>
        <T size={15}>{`A one-page PDF summary of ${baby.name}'s last ${n} days, ready to email or print before a visit.`}</T>
        <Segmented
          options={[
            { value: '7', label: '7 days' },
            { value: '14', label: '14 days' },
          ]}
          value={days}
          onChange={setDays}
        />
        <View style={{ gap: 8 }}>
          {includes.map(([icon, text]) => (
            <Row key={text} gap={10}>
              <Icon name={icon} size={16} color={c.primary} strokeWidth={2.2} />
              <T size={14} style={{ flex: 1 }}>
                {text}
              </T>
            </Row>
          ))}
        </View>
        <T size={12} muted>{`${formatShortDate(first)} – ${formatShortDate(today)}`}</T>
        <Button label={busy === 'pdf' ? 'Making the PDF…' : 'Create PDF report'} icon="file" big disabled={!!busy} onPress={makePdf} />
      </Card>

      <SectionLabel>Spreadsheet</SectionLabel>
      <Card style={{ gap: 12 }}>
        <T size={15}>Every entry as a CSV file: date, time, type, details, notes and who logged it. Opens in Numbers, Excel or Google Sheets.</T>
        <Segmented
          options={[
            { value: '30', label: '30 days' },
            { value: '90', label: '90 days' },
            { value: 'all', label: 'Everything' },
          ]}
          value={csvRange}
          onChange={setCsvRange}
        />
        <Button label={busy === 'csv' ? 'Exporting…' : 'Export CSV'} icon="share" variant="outline" disabled={!!busy} onPress={makeCsv} />
      </Card>
      <T size={11} muted style={{ textAlign: 'center' }}>
        Files are made on this phone and only go where you share them.
      </T>
    </Screen>
  );
}
