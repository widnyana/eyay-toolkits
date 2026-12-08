export const firstFailureStreak = (results, limit = 3) => {
  const byTool = new Map();
  for (const { toolName, isError, text } of results) {
    const seen = byTool.get(toolName) ?? [];
    seen.push({ isError, text });
    byTool.set(toolName, seen);
    const head = seen.slice(0, limit);
    if (head.length === limit && head.every((result) => result.isError && result.text === head[0].text)) {
      return { toolName, text: head[0].text };
    }
  }
  return null;
};
