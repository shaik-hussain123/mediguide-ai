/** Recover the structured medicine result from JSON, fenced JSON, or a model preamble. */
export function parseScanResult(reply) {
  if (reply && typeof reply === 'object' && reply.medicineName && !reply.rawAnalysis) return { result: reply, text: '' };
  const text = typeof reply === 'string' ? reply : String(reply?.rawAnalysis || reply?.text || '');
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  for (const candidate of [fenced, text]) {
    if (!candidate) continue;
    try { return { result: JSON.parse(candidate.trim()), text }; } catch { /* model may add a short preamble */ }
    const start = candidate.indexOf('{'); const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try { return { result: JSON.parse(candidate.slice(start, end + 1)), text }; } catch { /* fall through to readable text */ }
    }
  }
  return { result: null, text };
}

/** Replace model uncertainty placeholders with readable, safe UI values. */
export function cleanScanResult(result) {
  const clean = (value) => typeof value === 'string' && /^(unclear|unknown|n\/?a|not visible)$/i.test(value.trim()) ? '' : value;
  return {
    ...result,
    medicineName: clean(result.medicineName) || 'Medicine not identified',
    genericName: clean(result.genericName) || '',
    dosage: clean(result.dosage) || '',
    manufacturer: clean(result.manufacturer) || '',
    category: clean(result.category) || '',
    storage: clean(result.storage) || '',
    confidence: Math.max(0, Math.min(100, Number(result.confidence) || 0)),
    uses: Array.isArray(result.uses) ? result.uses.map(clean).filter(Boolean) : [],
    directions: Array.isArray(result.directions) ? result.directions.map(clean).filter(Boolean) : [],
    precautions: Array.isArray(result.precautions) ? result.precautions.map(clean).filter(Boolean) : [],
    warnings: Array.isArray(result.warnings) ? result.warnings.map(clean).filter(Boolean) : [],
    sideEffects: Array.isArray(result.sideEffects) ? result.sideEffects.map(clean).filter(Boolean) : [],
    interactions: Array.isArray(result.interactions) ? result.interactions.map(clean).filter(Boolean) : [],
  };
}

/** Reject common vision-model hallucination formats before showing OCR as label text. */
export function cleanOcrText(value) {
  let text = String(value || '').trim();
  if (!text || text.length > 4000 || /\b(?:the image appears|here is the transcribed|transcribed text:|i can see)\b/i.test(text)) return '';
  const fenced = text.match(/```(?:[a-z]+)?\s*([\s\S]*?)```/i);
  if (fenced) text = fenced[1].trim();
  else {
    const lines = text.split(/\r?\n/);
    if (/^\s*(?:the image|this image)\s+(?:shows|contains)\b.*(?:following visible|visible text|as follows|medicine lines)\s*:/i.test(lines[0] || '')) lines.shift();
    else if (/^\s*(?:the image|this image)\s+(?:is|appears|shows|contains)\b/i.test(lines[0] || '')) return '';
    text = lines.join('\n');
  }
  text = text.split(/\r?\n/).filter((line) => !/^\s*(?:please note|note that|if you can provide|if you have a clearer image)\b/i.test(line)).join('\n')
    .replace(/^\s*[-*•]\s*/gm, '').trim();
  const lines = text.split(/\r?\n/).map((line) => line.trim())
    .filter((line) => line && !/^[\[({]?\s*(?:unclear|illegible|unreadable|unknown|not readable)\s*[\])}]?[.!]?$/i.test(line));
  text = lines.join('\n');
  if (!text || text.length > 2000 || lines.length > 30 || lines.some((line) => line.length > 160)) return '';
  const words = text.toLowerCase().match(/[a-z0-9]+/g) || [];
  if (words.length > 160) return '';
  const counts = new Map();
  for (let i = 0; i + 3 < words.length; i += 1) {
    const phrase = words.slice(i, i + 4).join(' ');
    counts.set(phrase, (counts.get(phrase) || 0) + 1);
    if (counts.get(phrase) > 2) return '';
  }
  return text;
}
