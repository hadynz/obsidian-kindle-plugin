// Line numbers move during edits. Track each rule independently in each file
// so resolving a different warning cannot make room for a new one.
export function countWarnings(warnings, keyFor = ({ file, ruleId }) => `${file}  ${ruleId}`) {
  const counts = {};
  for (const finding of warnings) {
    const key = keyFor(finding);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort());
}

export function compareWarnings(previous, current) {
  return Object.keys(current)
    .filter((key) => current[key] > (previous[key] ?? 0))
    .map((key) => `${key} (${previous[key] ?? 0} → ${current[key]})`);
}

const recommendations = new Set([
  '@typescript-eslint/no-deprecated',
  '@typescript-eslint/no-unused-vars',
  'directory/dependency-range',
]);

export function levelOf({ ruleId }) {
  return recommendations.has(ruleId) ? 'recommendation' : 'warning';
}
