export interface Appearance {
  format: 'Author – Title' | 'Title – Author' | 'Title' | 'Legacy';
  cleanup: boolean;
  style: 'Plain' | 'Quote' | 'Marked';
  separator: 'Line' | 'Space' | 'Dots';
  personal: 'Callout' | 'Plain text' | 'Italic';
  link: boolean;
  breaks: boolean;
  legacyTitle?: boolean;
  legacyNote?: boolean;
  legacyHighlight?: boolean;
  legacyCustomHighlight?: boolean;
}

export const defaultAppearance: Appearance = {
  format: 'Author – Title',
  cleanup: true,
  style: 'Plain',
  separator: 'Line',
  personal: 'Callout',
  link: true,
  breaks: false,
  legacyTitle: false,
  legacyNote: false,
  legacyHighlight: false,
};

// A change to filename preferences must not change the body of an existing vault's notes.
export const legacyAppearance: Appearance = {
  ...defaultAppearance,
  format: 'Legacy',
  personal: 'Plain text',
  legacyTitle: true,
  legacyNote: true,
  legacyHighlight: true,
  legacyCustomHighlight: true,
};

// Match balanced pairs, including nested edition labels. Don't guess when the
// title is malformed or the entire title is parenthesized.
export function withoutParentheses(title: string): string {
  let result = '';
  const expected: string[] = [];
  for (const char of title) {
    if (char === '(' || char === '（') expected.push(char === '(' ? ')' : '）');
    else if (char === ')' || char === '）') {
      if (expected.pop() !== char) return title;
    } else if (!expected.length) result += char;
  }
  return expected.length ? title : result.trim() || title;
}

export const filenameTemplates: Record<Appearance['format'], string> = {
  Legacy: '{{authorsLastNames}}-{{title}}',
  'Author – Title': '{% if author %}{{ author }} – {% endif %}{{ title }}',
  'Title – Author': '{{ title }}{% if author %} – {{ author }}{% endif %}',
  Title: '{{ title }}',
};

export const simpleBookTemplate =
  '# {{ title }}\n{{ author }}\n\n## Highlights\n\n{{ highlights }}';

// Generate ordinary Nunjucks so a reader can make a custom template from
// the active style. Keep {{ text }} on the first line for block placement.
export function simpleHighlightTemplate(appearance: Appearance): string {
  const { style, personal, link, separator } = appearance;
  let passage = '{{ text }}';
  if (style === 'Quote') {
    passage = '{% if text %}> {% endif %}{{ text | replace("\\n", "\\n> ") }}';
  } else if (style === 'Marked') {
    passage =
      '{% if text %}=={% endif %}{{ text | replace("\\n", "==\\n==") }}{% if text %}=={% endif %}';
  }

  const location = link
    ? '{% if location %}{% if appLink %} [Loc. {{ location }}]({{ appLink }}){% else %} Loc. {{ location }}{% endif %}{% elif page %} Page {{ page }}{% endif %}'
    : '';
  let memo = '{{ note }}';
  if (personal === 'Italic') memo = '*{{ note }}*';
  if (personal === 'Callout') {
    memo = '> [!note] My note\n> {{ note | replace("\\n", "\\n> ") }}';
  }
  const boundary = { Line: '\n\n---\n', Dots: '\n\n· · ·\n', Space: '\n' }[separator];
  return (
    passage +
    '{% if text %}' +
    location +
    '{% endif %}' +
    '{% if note %}{% if text %}\n\n{% endif %}' +
    memo +
    '{% if not text %}' +
    location +
    '{% endif %}{% endif %}' +
    boundary
  );
}
