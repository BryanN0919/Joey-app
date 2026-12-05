// Supabase Edge Function: turns what a parent said or typed ("she had 4 oz at 3 and fell asleep
// at 3:20") into draft log entries. The app checks every draft (src/lib/voice.ts) and shows them
// for confirmation; nothing is saved here.
//   POST { text, now: "2026-12-05 03:40", weekday: "Saturday", units: "oz"|"ml", temperature: "F"|"C" }
//   Answer: { entries: RawVoiceEntry[] }  (shape in src/lib/voice.ts)
// Only the sentence and the time are sent to Claude: no names, family or account details.
// Secret: ANTHROPIC_API_KEY. Deploy: npx supabase functions deploy voice-log (signed-in callers only).
import Anthropic from 'npm:@anthropic-ai/sdk@1';

const nullable = (type: string, extra: Record<string, unknown> = {}) => ({ type: [type, 'null'], ...extra });

const ENTRY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['type', 'start', 'end', 'amount', 'unit', 'contents', 'diaper', 'side', 'left_minutes', 'right_minutes', 'left_amount', 'right_amount', 'foods', 'medicine', 'dose_unit', 'temperature', 'note'],
  properties: {
    type: { type: 'string', enum: ['sleep', 'breast', 'bottle', 'diaper', 'pump', 'solids', 'medicine', 'temperature', 'note'] },
    start: nullable('string', { description: 'Local start time "YYYY-MM-DD HH:MM", or null if no time was said (means now).' }),
    end: nullable('string', { description: 'Local end time "YYYY-MM-DD HH:MM" for sleep or feeds that ended, else null.' }),
    amount: nullable('number', { description: 'Bottle amount, pump total, or medicine dose.' }),
    unit: nullable('string', { enum: ['oz', 'ml', null] }),
    contents: nullable('string', { enum: ['formula', 'breast_milk', 'mixed', null] }),
    diaper: nullable('string', { enum: ['wet', 'dirty', 'both', 'dry', null] }),
    side: nullable('string', { enum: ['left', 'right', null], description: 'Breastfeeding side, the last one if both.' }),
    left_minutes: nullable('number'),
    right_minutes: nullable('number'),
    left_amount: nullable('number', { description: 'Pumped from the left side.' }),
    right_amount: nullable('number', { description: 'Pumped from the right side.' }),
    foods: { type: 'array', items: { type: 'string' }, description: 'Solid foods eaten, as short names.' },
    medicine: nullable('string', { description: 'Medicine or vitamin name.' }),
    dose_unit: nullable('string', { enum: ['ml', 'mg', 'drops', 'tablet', 'IU', null] }),
    temperature: nullable('number'),
    note: nullable('string', { description: 'Only for type "note": the note text, short.' }),
  },
};

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['entries'],
  properties: { entries: { type: 'array', items: ENTRY_SCHEMA } },
};

const SYSTEM = `You turn a parent's short spoken or typed baby-log message into log entries for a baby tracker.
Rules:
- One entry per event. "Fed 4 oz and changed a wet diaper" is two entries.
- Times: use the current local time given to you. "At 3" means the most recent 3:00 that is not in the future. "20 minutes ago" is relative to now. If no time is said, start is null.
- Sleep: "fell asleep at 8:10" with no wake time is a sleep with a start and end null. "Napped from 1 to 2:30" has both.
- Breastfeeding: put minutes per side when said; side is the side fed last.
- Bottle: amount and unit; contents only when said (formula, breast milk, or mixed).
- Diaper: wet, dirty (poop), both, or dry.
- Never invent amounts, times or details that were not said. Leave them null.
- If something isn't a baby-care event, or you can't tell what was meant, leave it out. If nothing fits, return no entries.
- Use "note" only when the parent clearly wants to save a note.`;

type Body = { text?: unknown; now?: unknown; weekday?: unknown; units?: unknown; temperature?: unknown };

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' },
  });
}

const client = new Anthropic(); // reads ANTHROPIC_API_KEY

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json(200, {});
  const b = ((await req.json().catch(() => null)) ?? {}) as Body;
  const text = typeof b.text === 'string' ? b.text.trim() : '';
  const now = typeof b.now === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(b.now) ? b.now : null;
  if (!text || text.length > 1000 || !now) return json(400, { error: 'bad_request' });
  const weekday = typeof b.weekday === 'string' ? b.weekday.slice(0, 12) : '';
  const units = b.units === 'ml' ? 'ml' : 'oz';
  const temperature = b.temperature === 'C' ? 'C' : 'F';

  try {
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: `Current local time: ${weekday} ${now}. Default units: ${units}, temperature °${temperature}.\n\nMessage:\n${text}`,
        },
      ],
    });
    if (response.stop_reason === 'refusal') return json(200, { entries: [] });
    if (response.stop_reason === 'max_tokens') return json(422, { error: 'too_long' });
    const out = response.content.find((c) => c.type === 'text');
    const parsed = out && out.type === 'text' ? JSON.parse(out.text) : { entries: [] };
    return json(200, { entries: Array.isArray(parsed.entries) ? parsed.entries.slice(0, 12) : [] });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return json(429, { error: 'busy' });
    if (err instanceof Anthropic.AuthenticationError) {
      console.error('voice-log: ANTHROPIC_API_KEY missing or invalid');
      return json(503, { error: 'not_configured' });
    }
    console.error('voice-log failed', err);
    return json(502, { error: 'failed' });
  }
});
