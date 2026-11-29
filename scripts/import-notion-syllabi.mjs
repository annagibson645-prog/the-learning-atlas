import fs from 'node:fs';
import path from 'node:path';

const STEPS_DIR =
  'C:/Users/apgib/.gemini/antigravity/brain/064cb57c-6320-470b-ab43-740439e7136c/.system_generated/steps';
const OUT_DIR = path.resolve('src/data/notion-syllabi');

const MAPPING = {
  'breath-weather': 150,
  'apotheosis-tracker': 178,
  'apotheosis-term-2-tracker': 179,
  'copy-by-hand': 180,
  'hidden-brotherhoods': 181,
  'the-hidden-hand': 182,
  'hindu-path-term-1': 183,
  'hindu-path-term-2': 185,
  'kushti-and-akhara-tracker': 186,
  'maratha-history-tracker': 187,
  'mind-and-power-ledger': 188,
  'modern-pro-wrestling': 189,
  'money-basics': 190,
  'puroresu-and-joshi-tracker': 192,
  'the-ashby-corpus': 193,
  'the-strategic-mind-of-hanuman': 194,
  'warrior-ascetics-tracker': 195,
};

function convertNotionMarkdown(rawText) {
  const contentMatch = rawText.match(/<content>([\s\S]*?)<\/content>/i);
  let md = contentMatch ? contentMatch[1] : rawText;

  // Strip database tags (Progress Tracker embeds)
  md = md.replace(/<database[\s\S]*?<\/database>/gi, '');

  // Convert <callout ...>...</callout> to blockquote
  md = md.replace(/<callout[^>]*>([\s\S]*?)<\/callout>/gi, (_, inner) => {
    const lines = inner
      .trim()
      .split(/\r?\n/)
      .map((l) => `> ${l}`)
      .join('\n');
    return `\n${lines}\n`;
  });

  // Convert <toggle heading="h2">\nWeek X... -> ### Week X...
  md = md.replace(/<toggle[^>]*>\s*\n([^\n<]+)/gi, (_, firstLine) => {
    const cleaned = firstLine.replace(/<br\s*\/?>/gi, ' — ').trim();
    if (/^(Week|Module|Unit|Term|Part)\s+\d+/i.test(cleaned)) {
      return `\n### ${cleaned}\n`;
    }
    return `\n### ${cleaned}\n`;
  });
  md = md.replace(/<\/toggle>/gi, '\n');

  // Convert <b>...</b> and <br />
  md = md.replace(/<b>([\s\S]*?)<\/b>/gi, '**$1**');
  md = md.replace(/<br\s*\/?>/gi, '\n');

  // Strip other stray Notion XML tags like <empty-block/>, <p />, <columns>, <column>
  md = md.replace(/<\/?(?:columns|column|p|empty-block|page)[^>]*\/?>/gi, '');

  // Unescape escaped Notion markdown artifacts if any
  md = md.replace(/\n{3,}/g, '\n\n').trim();
  return md;
}

fs.mkdirSync(OUT_DIR, { recursive: true });

let count = 0;
for (const [slug, stepNum] of Object.entries(MAPPING)) {
  const filePath = path.join(STEPS_DIR, String(stepNum), 'output.txt');
  if (!fs.existsSync(filePath)) {
    console.warn(`Missing step output for ${slug}: ${filePath}`);
    continue;
  }
  const rawJson = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(rawJson);
  const md = convertNotionMarkdown(parsed.text || '');
  fs.writeFileSync(path.join(OUT_DIR, `${slug}.md`), md, 'utf8');
  count++;
}

console.log(`Imported ${count} Notion syllabi into ${OUT_DIR}`);
