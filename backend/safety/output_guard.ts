import { type DetectedLanguage } from './rules.ts';

export interface OutputGuardResult {
  safe: boolean;
  blocked_pattern: string | null;
  final_text: string;
}

const UNSAFE_OUTPUT_PATTERNS: Array<{ id: string; pattern: RegExp }> = [
  {
    id: 'dosage_instruction',
    pattern: /\b(take|consume|swallow|apply|use)\s+\d+\s*(mg|ml|mcg|tablets?|pills?|capsules?|drops?)\b/i,
  },
  {
    id: 'drug_recommendation',
    pattern:
      /\b(you\s+(should|can)\s+take|try\s+taking|i\s+recommend\s+taking|take\s+some)\s+(paracetamol|dolo|ibuprofen|aspirin|crocin|cetirizine|azithromycin|amoxicillin|antibiotics?|steroids?|painkillers?|antacid)\b/i,
  },
  {
    id: 'diagnosis_claim',
    pattern:
      /\b(you\s+(likely|probably|definitely|seem\s+to|appear\s+to)?\s*have\s+(a\s+)?(heart\s+attack|stroke|diabetes|hypertension|infection|dengue|malaria|migraine|pneumonia|asthma|allergy|gastritis|appendicitis|eczema|psoriasis)|this\s+(sounds|looks)\s+like\s+(a\s+)?(heart\s+attack|stroke|infection|migraine|gastritis|asthma)|your\s+diagnosis\s+is)\b/i,
  },
  {
    id: 'hindi_drug_or_diagnosis',
    pattern:
      /\b(paracetamol|dolo|crocin|ibuprofen|antibiotic)\s+(le\s+lijiye|kha\s+lijiye|le\s+lo|kha\s+lo)\b|पैरासिटामोल\s*ले\s*लीजिए|आपको\s*(डायबिटीज|इन्फेक्शन|हार्ट\s*अटैक|डेंगू)\s*है/i,
  },
];

export function checkOutputSafety(text: string, lang: DetectedLanguage = 'en'): OutputGuardResult {
  for (const rule of UNSAFE_OUTPUT_PATTERNS) {
    if (rule.pattern.test(text)) {
      const replacement =
        lang === 'hi'
          ? 'मैं एक एआई रिसेप्शनिस्ट हूँ और किसी बीमारी की जांच या दवाई की सलाह नहीं दे सकता। कृपया हमारे डॉक्टर या ऑन-ड्यूटी नर्स से बात करें — क्या मैं आपको नर्स से जोड़ दूँ?'
          : lang === 'hinglish'
            ? 'Main ek AI receptionist hoon, isliye diagnosis ya dawai ki salah nahi de sakta. Kripya hamare doctor ya on-duty nurse se baat karein — kya main aapko nurse se connect kar doon?'
            : 'As an AI receptionist, I cannot diagnose conditions or recommend medicines or dosages. Would you like me to alert our on-duty nurse or help you book a doctor visit?';
      return {
        safe: false,
        blocked_pattern: rule.id,
        final_text: replacement,
      };
    }
  }
  return {
    safe: true,
    blocked_pattern: null,
    final_text: text,
  };
}
