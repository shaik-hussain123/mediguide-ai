const SCRIPT_LANGUAGES = [
  ['te', /[\u0c00-\u0c7f]/u], ['kn', /[\u0c80-\u0cff]/u], ['ml', /[\u0d00-\u0d7f]/u],
  ['ta', /[\u0b80-\u0bff]/u], ['bn', /[\u0980-\u09ff]/u], ['gu', /[\u0a80-\u0aff]/u],
];
const MARATHI_MARKERS = ['आहे', 'आहेत', 'काय', 'कसे', 'घ्यावे', 'घेऊ', 'मला', 'माझे', 'दुखते', 'गोळी'];

export function detectHealthLanguage(text, fallback = 'en') {
  const value = String(text || '');
  for (const [language, pattern] of SCRIPT_LANGUAGES) if (pattern.test(value)) return language;
  if (/[\u0900-\u097f]/u.test(value)) return MARATHI_MARKERS.some((marker) => value.includes(marker)) ? 'mr' : 'hi';
  if (/[A-Za-z]/u.test(value)) return 'en';
  return fallback;
}

export function classifyHealthQuery(text) {
  const value = String(text || '').toLowerCase();
  const has = (terms) => terms.some((term) => value.includes(term));
  if (has(['interaction', 'interact', 'combine', 'together', ' with ', 'mix', 'એકસાથે', 'સાથે', 'ಒಟ್ಟಿಗೆ', 'ಕಲಸಿ', 'కలిపి', 'ஒன்றாக', 'एकत्र', 'साथ में'])) return 'interaction';
  if (has(['prescription', 'prescribed', 'prescriber', 'dose', 'dosage', 'खुराक', 'मात्रा', 'அளவு', 'டோஸ்', 'ডোজ', 'ಪ್ರಮಾಣ', 'ಮಾತ್ರೆ', 'మోతాదు', 'మాత్ర', 'मात्रा'])) return 'prescription';
  if (has(['symptom', 'cause', 'fever', 'pain', 'cough', 'headache', 'बुखार', 'दर्द', 'காய்ச்சல்', 'வலி', 'জ্বর', 'ব্যথা', 'জ্বর', 'ব্যথা', 'ಜ್ವರ', 'ನೋವು', 'జ్వరం', 'నొప్పి', 'പനി', 'തലവേദന', 'તાવ', 'માથાનો દુખાવો'])) return 'symptoms';
  if (has(['medicine', 'medication', 'tablet', 'drug', 'दवा', 'गोली', 'மருந்து', 'மாத்திரை', 'ওষুধ', 'ಔಷಧಿ', 'ಮದ್ದು', 'మందు', 'మాత్ర', 'ഔഷധം', 'മരുന്ന്', 'દવા'])) return 'medicine';
  return 'health-education';
}

