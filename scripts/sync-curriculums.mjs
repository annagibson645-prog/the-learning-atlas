import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { marked } from 'marked';

const SOURCE_DIR = path.resolve(
  'C:/Users/apgib/OneDrive/Desktop/Personal Curriculums and Databases/Personal Curriculums/Personal Curriculum Apps'
);
const NOTION_SYLLABI_DIR = path.resolve('src/data/notion-syllabi');
const OUT_FILE = path.resolve('src/data/curriculums.json');

const EXCLUDED_FILES = new Set([
  'Batuka Bhairava Course (Brooke).md',
  'Lead, Presence, Ritual Tracker.md',
  'The Solopreneur MBA.md',
  'The Ghost.md',
  'Outreach Desk.md',
  'Runway to January.md',
  'Kalabhairava 108 Names.md',
  "Kavi's Curriculum.md",
  'Copy by Hand.md',
  'Copy Reps.md',
]);

const TITLE_OVERRIDES = {
  'Apotheosis Resources.md': 'Apotheosis Term 1',
  'Religious Studies for Brian.md': 'Religious Studies',
};

function cleanDisplayTitle(rawTitle) {
  return rawTitle.replace(/\s+Tracker$/i, '').trim();
}

const PRIVATE_URL_PATTERNS = [
  /mega\.nz/i,
  /app\.notion\.com/i,
  /notion\.so/i,
  /claude\.ai\/artifact/i,
];

function slugify(name) {
  return name
    .replace(/\.md$/i, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function sanitizeMarkdown(raw) {
  let lines = raw.split(/\r?\n/);

  // Remove any list item or standalone line referencing mega.nz or private notion links
  lines = lines.filter((line) => {
    const trimmed = line.trim();
    if (/mega\.nz|app\.notion\.com|notion\.so/i.test(trimmed)) {
      return false;
    }
    // Remove standalone "Tracker app:" callout lines
    if (/^>?\s*Tracker app:/i.test(trimmed) && /claude\.ai\/artifact/i.test(trimmed)) {
      return false;
    }
    return true;
  });

  let text = lines.join('\n');

  // Strip inline Claude artifact references
  text = text.replace(/Tracker app:\s*\[[^\]]*\]\(https?:\/\/claude\.ai\/artifact\/[^)]+\)(\s*\([^)]*\))?\.?/gi, '');
  text = text.replace(/Tracker app:\s*https?:\/\/claude\.ai\/artifact\/\S+\.?/gi, '');
  text = text.replace(/\[[^\]]*\]\(https?:\/\/claude\.ai\/artifact\/[^)]+\)/gi, '');
  text = text.replace(/https?:\/\/claude\.ai\/artifact\/\S+/gi, '');

  // Clean Obsidian wikilinks: [[Target|Label]] -> Label, [[Target]] -> Target
  text = text.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2');
  text = text.replace(/\[\[([^\]]+)\]\]/g, '$1');

  // Convert Obsidian callouts (> [!note] ...) into clean blockquotes
  text = text.replace(/^>\s*\[!([a-zA-Z]+)\]\s*(.*)$/gm, (_, _type, rest) => {
    return rest ? `> **Note:** ${rest}` : '>';
  });

  // Clean up any empty blockquote lines left behind
  text = text.replace(/^(>\s*\n)+/gm, '');

  return text.trim();
}

function extractSectionsAndRender(markdown, slug) {
  // Split into intro + sections by ### Week / ### Module / ### Part / ## Plan
  const lines = markdown.split(/\r?\n/);
  const weeks = [];
  let currentWeek = null;
  const introLines = [];

  for (const line of lines) {
    const weekMatch = line.match(/^#{2,3}\s+(Week\s+\d+[^:\n]*:?\s*.*)$/i);
    if (weekMatch) {
      if (currentWeek) {
        weeks.push(currentWeek);
      }
      const fullHeading = weekMatch[1].trim();
      const numMatch = fullHeading.match(/Week\s+(\d+)/i);
      currentWeek = {
        index: numMatch ? Number(numMatch[1]) : weeks.length + 1,
        heading: fullHeading,
        lines: [],
      };
    } else if (currentWeek) {
      currentWeek.lines.push(line);
    } else {
      introLines.push(line);
    }
  }
  if (currentWeek) {
    weeks.push(currentWeek);
  }

  let itemCounter = 0;

  const RESOURCE_TAGS = [
    [/^📚\s*/, 'Book'],
    [/^🎬\s*/, 'Video'],
    [/^🎧\s*/, 'Podcast'],
    [/^(?:📜|📰)\s*/, 'Article'],
    [/^✍️\s*/, 'Essay'],
    [/^✅\s*/, 'Task'],
    [/^(?:📝|❓)\s*/, 'Quiz'],
    [/^🧘\s*/, 'Practice'],
  ];

  function addResourceTag(innerHtml) {
    for (const [re, label] of RESOURCE_TAGS) {
      if (re.test(innerHtml)) {
        return innerHtml.replace(
          re,
          `<span class="res-tag">${label}</span> `
        );
      }
    }
    return innerHtml;
  }

  function renderWithCheckboxes(mdText, weekIndex = 0) {
    const html = marked.parse(mdText, { gfm: true, breaks: false });
    // Transform standard GFM task list items into diamond-checkbox items
    return html.replace(
      /<li>\s*<input[^>]*type="checkbox"[^>]*>\s*([\s\S]*?)<\/li>/gi,
      (_, inner) => {
        const id = `${slug}::w${weekIndex}::${itemCounter++}`;
        const cleanInner = addResourceTag(inner.trim());
        return `<li class="task-item" data-week="${weekIndex}"><label class="it"><input type="checkbox" class="atlas-check" data-item-id="${id}" data-week="${weekIndex}" /><span class="t">${cleanInner}</span></label></li>`;
      }
    );
  }

  const introHtml = renderWithCheckboxes(introLines.join('\n'), 0);
  const renderedWeeks = weeks.map((w) => {
    const bodyMd = w.lines.join('\n');
    const html = renderWithCheckboxes(bodyMd, w.index);
    const taskCount = (html.match(/class="atlas-check"/g) || []).length;
    return {
      index: w.index,
      heading: w.heading,
      html,
      taskCount,
    };
  });

  const totalTasks =
    (introHtml.match(/class="atlas-check"/g) || []).length +
    renderedWeeks.reduce((sum, w) => sum + w.taskCount, 0);

  return {
    introHtml,
    weeks: renderedWeeks,
    totalTasks,
  };
}

function extractCourseQuestion(markdown) {
  const m = markdown.match(/\*\*Course question:\*\*\s*(.+)/i);
  return m ? m[1].trim() : '';
}

function extractTimeCheck(markdown) {
  const m = markdown.match(/\*\*Time check:\*\*\s*(.+)/i);
  return m ? m[1].trim() : '';
}

function main() {
  if (!fs.existsSync(SOURCE_DIR)) {
    console.error(`Source directory not found: ${SOURCE_DIR}`);
    process.exit(1);
  }

  const files = fs
    .readdirSync(SOURCE_DIR)
    .filter((f) => f.endsWith('.md') && !EXCLUDED_FILES.has(f))
    .sort((a, b) => a.localeCompare(b));

  const curriculums = [];

  for (const file of files) {
    const fullPath = path.join(SOURCE_DIR, file);
    const raw = fs.readFileSync(fullPath, 'utf8');
    const parsed = matter(raw);
    const data = parsed.data || {};

    const rawTitle = TITLE_OVERRIDES[file] || file.replace(/\.md$/i, '');
    const title = cleanDisplayTitle(rawTitle);
    const slug = slugify(file);
    const area = (data.Area || 'Study').toString().trim();
    const summary = (data['What it tracks'] || '')
      .toString()
      .trim()
      .replace(/Cipher's Notion posts/gi, "Cipher's Substack posts");
    const position = (data['Position '] ?? data.Position ?? 'Not Started')
      .toString()
      .trim();
    const lastUpdated = data['Last updated']
      ? String(data['Last updated']).slice(0, 10)
      : '';

    let cleanMd = sanitizeMarkdown(parsed.content || '');
    const notionFallbackPath = path.join(NOTION_SYLLABI_DIR, `${slug}.md`);
    if (cleanMd.length <= 500 && fs.existsSync(notionFallbackPath)) {
      const notionRaw = fs.readFileSync(notionFallbackPath, 'utf8');
      cleanMd = sanitizeMarkdown(notionRaw);
    }
    const isFullSyllabus = cleanMd.length > 500;
    const courseQuestion = extractCourseQuestion(cleanMd);
    const timeCheck = extractTimeCheck(cleanMd);

    const { introHtml, weeks, totalTasks } = extractSectionsAndRender(cleanMd, slug);

    curriculums.push({
      slug,
      title,
      area,
      summary,
      position,
      lastUpdated,
      isFullSyllabus,
      courseQuestion,
      timeCheck,
      totalTasks,
      weekCount: weeks.length,
      introHtml,
      weeks,
    });
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(curriculums, null, 2), 'utf8');

  const fullCount = curriculums.filter((c) => c.isFullSyllabus).length;
  console.log(
    `Synced ${curriculums.length} curriculums (${fullCount} full syllabi, ${
      curriculums.length - fullCount
    } summary cards) -> ${OUT_FILE}`
  );
}

main();
