// The clippings parser expects UTC and can silently misread Chinese dates as other years.
const chineseDate =
  /^(\d{4})年(\d{1,2})月(\d{1,2})日\s*(?:(?:星期|周)[一二三四五六日天])?\s*(?:(上午|下午)\s*(\d{1,2}):(\d{2}):(\d{2}))?$/;

function normalizeDate(timestamp: string): string {
  const field = timestamp.trim().replace(/^(?:添加于|Added on)\s*/, '');
  if (!/^\d{4}年/.test(field)) return timestamp;
  const parts = chineseDate.exec(field);
  if (!parts) return '';

  const [, year, month, day, period, hour, minute, second] = parts;
  if (period && (+hour < 1 || +hour > 12)) return '';
  const hours = period ? (+hour % 12) + (period === '下午' ? 12 : 0) : 0;
  const date = window.moment.utc([
    +year,
    +month - 1,
    +day,
    hours,
    Number(minute || 0),
    Number(second || 0),
  ]);
  return date.isValid() ? date.toISOString() : '';
}

function normalizeLabels(labels: string): string {
  // The library treats 页 as a separator before a location, even on
  // page-only entries. Keep the annotation type for its parser.
  return labels
    .replace(
      /第\s*(\d+(?:-\d+)?)\s*页\s*(的(?:书签|标注|笔记))(?=\s*(?:\||$))/,
      '$2 on page $1'
    )
    .replace(/位置\s*/, 'Location ');
}

export const chinese = { normalizeLabels, normalizeDate };
