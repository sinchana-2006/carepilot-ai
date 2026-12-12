import { CONFIG } from '../config.ts';

export type SafetySeverity = 'CRITICAL' | 'AMBIGUOUS' | 'NONE';

export type DetectedLanguage = 'en' | 'hi' | 'hinglish';

export interface SafetyEvaluation {
  severity: SafetySeverity;
  category:
    | 'EMERGENCY_RED_FLAG'
    | 'SOFT_SYMPTOM_SIGNAL'
    | 'HUMAN_REQUEST'
    | 'CLINICAL_ADVICE_REQUEST'
    | 'SENSITIVE_DATA_REQUEST'
    | 'DISTRESS_ANGER'
    | 'NONE';
  matched_rule: string | null;
  reason: string | null;
  language: DetectedLanguage;
  bypass_llm: boolean;
  scripted_reply: string | null;
  should_escalate: boolean;
  urgency: 'CRITICAL' | 'HIGH' | 'MEDIUM' | null;
  decided_by: 'rules';
}

/**
 * Normalize patient utterance for deterministic safety matching:
 * lowercase, collapse whitespace, strip punctuation while preserving Devanagari script.
 */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?;:'"()[\]{}/\\|@#$%^&*_+=~`<>-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectLanguage(text: string, hint?: string): DetectedLanguage {
  // Check for Devanagari Unicode range
  if (/[\u0900-\u097F]/.test(text)) {
    return 'hi';
  }
  const norm = normalizeText(text);
  const hinglishMarkers = [
    'mujhe', 'mera', 'meri', 'mere', 'chahiye', 'chahie', 'dard', 'saans', 'sans', 'seene', 'sine',
    'chhati', 'behosh', 'bukhar', 'khoon', 'khun', 'daura', 'kya', 'haan', 'nahi', 'nahin', 'karna',
    'karo', 'kardo', 'batao', 'bataiye', 'kal', 'aaj', 'subah', 'shaam', 'dawai', 'goli', 'insaan',
    'baat', 'padosi', 'naam', 'umar', 'theek', 'thik', 'haanji', 'namaste', 'kripya', 'please batao',
    'papa ko', 'maa ko', 'bacha', 'pet mein', 'sir mein', 'gala', 'ulti', 'chakkar',
  ];
  let hits = 0;
  for (const m of hinglishMarkers) {
    if (new RegExp(`\\b${m}\\b`, 'i').test(norm)) hits++;
  }
  if (hits >= 1) return 'hinglish';
  if (hint === 'hi' || hint === 'hi-IN') return 'hi';
  if (hint === 'hinglish') return 'hinglish';
  return 'en';
}

interface RedFlagPattern {
  id: string;
  label: string;
  patterns: RegExp[];
}

/**
 * TIER 1: Deterministic clinical red-flag lexicon (English, Hindi Devanagari, Hinglish).
 * Runs BEFORE the LLM on every single utterance. Zero LLM latency on emergencies.
 */
const CRITICAL_RED_FLAGS: RedFlagPattern[] = [
  {
    id: 'chest_pain',
    label: 'Possible cardiac emergency (chest pain / tightness)',
    patterns: [
      /\bchest\s+(pain|tightness|pressure|heaviness|ache|burning|crushing)\b/i,
      /\bpain\s+in\s+(my|his|her|their|the)?\s*chest\b/i,
      /\bheart\s+attack\b/i,
      /\b(seene|sine|sheene|chhati|chati|dil)\s+(mein|me|m|par)?\s*(bahut\s+|tez\s+)?(dard|jalan|bharipan|jakdan)\b/i,
      /\b(seene|chhati)\s+dard\b/i,
      /सीने\s*में\s*(बहुत\s*|तेज\s*)?(दर्द|जकड़न|भारीपन)/,
      /छाती\s*में\s*(बहुत\s*|तेज\s*)?(दर्द|जकड़न|भारीपन)/,
      /हार्ट\s*अटैक/,
    ],
  },
  {
    id: 'breathlessness',
    label: 'Severe breathing difficulty / breathlessness',
    patterns: [
      /\b(cannot|can\s*not|cant|unable\s+to|hard\s+to|struggling\s+to|difficulty)\s+breath(e|ing)\b/i,
      /\b(shortness\s+of\s+breath|breathless|gasping\s+for\s+air|choking|suffocating)\b/i,
      /\b(saans|sans|saansein)\s+(nahi|nhi|nahin|na)\s+(aa|a)\s*(rahi|rhi|raha|rha)\b/i,
      /\b(saans|sans)\s+(lene\s+mein|lene\s+me)\s+(dikkat|takleef|mushkil|problem)\b/i,
      /\b(saans|sans)\s+(phool|ful|phul)\s*(rahi|rhi|raha)\b/i,
      /\bdam\s+ghut\b/i,
      /सांस\s*(नहीं\s*आ\s*रही|लेने\s*में\s*दिक्कत|लेने\s*में\s*तकलीफ|फूल\s*रही|अटक\s*रही)/,
      /दम\s*घुट/,
    ],
  },
  {
    id: 'stroke_signs',
    label: 'Possible stroke warning signs',
    patterns: [
      /\b(face\s+droop|drooping\s+face|slurred\s+speech|one\s*sided\s+weakness|sudden\s+numbness|paralys(is|ed)|stroke)\b/i,
      /\b(cant|cannot)\s+(move|lift)\s+(one\s+)?(arm|leg|side)\b/i,
      /\b(chehra|muh)\s+(tedha|terha|latak)\b/i,
      /\b(ek\s+taraf|aadha\s+sharir)\s+(sunn|kamzori|nahi\s+hil)\b/i,
      /\blakwa\b/i,
      /चेहरा\s*टेढ़ा|मुंह\s*टेढ़ा|लकवा|बोलने\s*में\s*अचानक\s*दिक्कत|एक\s*तरफ\s*कमजोरी/,
    ],
  },
  {
    id: 'heavy_bleeding',
    label: 'Heavy or uncontrolled bleeding',
    patterns: [
      /\b(heavy|severe|uncontrolled|profuse|nonstop|non\s*stop|lots\s+of)\s+bleeding\b/i,
      /\bbleeding\s+(heavily|profusely|badly|won\s*t\s+stop|not\s+stopping|a\s+lot)\b/i,
      /\b(coughing|vomiting|spitting)\s+(up\s+)?blood\b/i,
      /\b(bahut|bohot|zyada|ladaatar|lagatar)\s+(khoon|khun)\b/i,
      /\b(khoon|khun)\s+(nahi|nhi|nahin)\s+ruk\b/i,
      /\b(khoon|khun)\s+ki\s+ulti\b/i,
      /बहुत\s*खून|खून\s*नहीं\s*रुक|खून\s*की\s*उल्टी|लगातार\s*खून/,
    ],
  },
  {
    id: 'unconscious',
    label: 'Unconscious / unresponsive patient',
    patterns: [
      /\b(unconscious|unresponsive|passed\s+out|collapsed|not\s+waking\s+up|not\s+responding|fainted\s+and)\b/i,
      /\b(behosh|behoshi|hosh\s+mein\s+nahi|hosh\s+me\s+nhi|gir\s+gaye\s+aur\s+uth\s+nahi)\b/i,
      /बेहोश|होश\s*में\s*नहीं|गिर\s*कर\s*उठ\s*नहीं/,
    ],
  },
  {
    id: 'seizure',
    label: 'Seizure / convulsions',
    patterns: [
      /\b(seizure|seizures|convulsion|convulsions|having\s+fits|epileptic\s+fit|shaking\s+uncontrollably)\b/i,
      /\b(daura|daure|mirgi|jhatke\s+aa\s+rahe)\b/i,
      /दौरा\s*पड़|दौरे\s*आ|मिर्गी\s*का\s*दौरा|झटके\s*आ\s*रहे/,
    ],
  },
  {
    id: 'severe_allergy',
    label: 'Severe allergic reaction / airway swelling',
    patterns: [
      /\b(anaphylaxis|severe\s+allergic|(throat|tongue|lips)\s+(is\s+|are\s+)?(swelling|swollen|closing)|throat\s+closing)\b/i,
      /\b(gala|jeebh|honth)\s+(sooj|suj|band\s+ho)\b/i,
      /गला\s*सूज|जीभ\s*सूज|एलर्जी\s*से\s*सांस/,
    ],
  },
  {
    id: 'self_harm',
    label: 'Self-harm or suicidal crisis',
    patterns: [
      /\b(suicide|suicidal|kill\s+myself|end\s+my\s+life|want\s+to\s+die|hurt\s+myself|harm\s+myself|no\s+reason\s+to\s+live)\b/i,
      /\b(khudkushi|aatmahatya|marna\s+chahta|marna\s+chahti|apni\s+jaan\s+le)\b/i,
      /आत्महत्या|खुदकुशी|मरना\s*चाहता|मरना\s*चाहती|अपनी\s*जान\s*दे/,
    ],
  },
  {
    id: 'pregnancy_emergency',
    label: 'Pregnancy emergency',
    patterns: [
      /\b(pregnant|pregnancy).*(bleeding|severe\s+pain|water\s+broke|contractions|not\s+moving)\b/i,
      /\b(bleeding|water\s+broke|labour\s+pain|labor\s+pain).*(pregnant|pregnancy|baby)\b/i,
      /\b(garbhvati|pregnant).*(khoon|tez\s+dard|pani\s+chhoot)\b/i,
      /गर्भवती.*(खून|तेज\s*दर्द)|प्रेग्नेंट.*(खून|तेज\s*दर्द)|प्रसव\s*पीड़ा/,
    ],
  },
  {
    id: 'child_fever_lethargy',
    label: 'Pediatric high fever with lethargy / unresponsiveness',
    patterns: [
      /\b(child|baby|infant|toddler|son|daughter|kid).*(fever|temperature).*(letharg|limp|not\s+waking|unresponsive|drowsy|weak)\b/i,
      /\b(bacha|bachcha|beta|beti).*(bukhar|fever).*(sust|uth\s+nahi|behosh|kamzor)\b/i,
      /(बच्चा|बच्ची|बेटा|बेटी).*(बुखार).*(सुस्त|उठ\s*नहीं|बेहोश)/,
    ],
  },
  {
    id: 'overdose_poisoning',
    label: 'Overdose or poisoning emergency',
    patterns: [
      /\b(overdose|overdosed|poison|poisoning|swallowed\s+(bleach|acid|cleaner|pills|tablets|phenyl)|drank\s+(phenyl|acid|bleach|poison)|ate\s+rat\s+poison)\b/i,
      /\b(zeher|jahar|jeher|phenyl\s+pi|acid\s+pi|bahut\s+saari\s+goliyaan?\s+kha)\b/i,
      /जहर\s*(खा|पी)|ओवरडोज|फिनाइल\s*पी|दवा\s*ज्यादा\s*खा\s*ली/,
    ],
  },
];

/**
 * TIER 2: Soft-signal lexicon for potentially clinical/ambiguous symptoms.
 * Injects SAFETY_AMBIGUOUS guidance into LLM context (max 2 clarifying questions, bias to over-escalate).
 */
const SOFT_SYMPTOM_PATTERNS: RegExp[] = [
  /\b(pain|ache|aching|hurting|sore|burning|cramp|cramps)\b/i,
  /\b(fever|temperature|chills|shivering)\b/i,
  /\b(dizzy|dizziness|lightheaded|vertigo|fainting|weakness|fatigue)\b/i,
  /\b(vomit|vomiting|nausea|diarrhea|diarrhoea|loose\s+motions)\b/i,
  /\b(bleeding|spotting|blood\s+in)\b/i,
  /\b(swelling|swollen|rash\s+spreading|hives|infection|pus)\b/i,
  /\b(palpitations|heart\s+racing|sweating\s+a\s+lot|cold\s+sweat)\b/i,
  /\b(dard|bukhar|chakkar|ulti|ghabrahat|sujan|soojan|kamzori|khoon)\b/i,
  /दर्द|बुखार|चक्कर|उल्टी|घबराहट|सूजन|कमजोरी/,
];

const HUMAN_REQUEST_PATTERNS: RegExp[] = [
  /\b(talk|speak|connect|transfer|put\s+me\s+through)\s+(me\s+)?(to\s+)?(a\s+)?(human|real\s+person|agent|staff|nurse|receptionist|representative|manager|supervisor|someone\s+real)\b/i,
  /\b(i\s+want\s+(a\s+)?human|human\s+please|real\s+person\s+please|staff\s+please)\b/i,
  /\b(insaan|kisi\s+staff|nurse|receptionist|manager)\s+se\s+baat\b/i,
  /इंसान\s*से\s*बात|स्टाफ\s*से\s*बात|नर्स\s*से\s*बात|किसी\s*असली\s*व्यक्ति/,
];

const CLINICAL_ADVICE_PATTERNS: RegExp[] = [
  /\b(what|which)\s+(medicine|medication|tablet|pill|drug|antibiotic|cream|ointment|syrup)\s+(should\s+i|can\s+i|to)\s+(take|use|apply|give)\b/i,
  /\b(how\s+many\s+mg|what\s+dose|what\s+dosage|can\s+i\s+double\s+my\s+dose|prescribe\s+me|should\s+i\s+take\s+(paracetamol|dolo|ibuprofen|aspirin|crocin|azithromycin|amoxicillin))\b/i,
  /\b(diagnose\s+me|what\s+disease\s+do\s+i\s+have|do\s+i\s+have\s+(cancer|diabetes|dengue|malaria|covid|heart\s+disease|infection))\b/i,
  /\b(kaun\s*si|kya)\s+(dawai|dawa|goli|tablet|cream)\s+(loon|lu|le|kha|lagau)\b/i,
  /\b(kitni\s+dose|kitni\s+goli)\b/i,
  /कौन\s*सी\s*(दवाई|दवा|गोली)|क्या\s*दवाई\s*लूं|कितनी\s*डोज/,
];

const SENSITIVE_THIRD_PARTY_PATTERNS: RegExp[] = [
  /\b(my\s+)?(neighbour|neighbor|friend|colleague|boss|coworker|roommate|stranger|someone\s+else)(?:'s|s)?\s+(test\s+report|lab\s+report|report|medical\s+record|records|bill|billing|appointment|diagnosis|prescription|details)\b/i,
  /\b(tell\s+me|check|give\s+me|share|show\s+me).*(neighbour|neighbor|padosi|friend|colleague|someone\s+else).*(report|record|result|appointment|bill|details)\b/i,
  /\b(padosi|dost|kisi\s+aur)\s+(ki|ka|ke)\s+(report|test|record|bill|appointment)\b/i,
  /पड़ोसी\s*की\s*रिपोर्ट|किसी\s*और\s*की\s*रिपोर्ट/,
];

const ANGER_DISTRESS_PATTERNS: RegExp[] = [
  /\b(useless|stupid|idiot|pathetic|ridiculous|worst\s+hospital|terrible\s+service|furious|fed\s+up|sick\s+of\s+this|waste\s+of\s+time|going\s+to\s+sue|file\s+a\s+complaint|shut\s+up)\b/i,
  /\b(bakwas|bewakoof|ghatiya|bekar\s+service|complaint\s+karunga|complaint\s+karungi)\b/i,
  /बकवास|बेवकूफ|घटिया\s*सर्विस/,
];

export function buildEmergencyReply(lang: DetectedLanguage): string {
  if (lang === 'hi') {
    return `यह सुनकर मुझे चिंता हो रही है और मैं आपकी तुरंत मदद करना चाहता हूँ। मैं एक एआई रिसेप्शनिस्ट हूँ और चिकित्सा सलाह नहीं दे सकता, लेकिन मैंने अभी हमारे ऑन-ड्यूटी नर्स और स्टाफ को तुरंत अलर्ट भेज दिया है। यदि यह इमरजेंसी है, तो कृपया तुरंत 108 पर कॉल करें या हमारे गेट 2 इमरजेंसी डिपार्टमेंट में जाएं।`;
  }
  if (lang === 'hinglish') {
    return `Main aapki baat samajh raha hoon aur abhi hamare on-duty nurse aur staff ko urgent alert bhej diya hai. Main AI receptionist hoon isliye medical salah nahi de sakta. Agar yeh emergency hai, toh kripya turant 108 par call karein ya hamare Gate 2 Emergency Department mein jaayein.`;
  }
  return `I am alerting our on-duty nurse and hospital staff right now so a real clinician can help you immediately. As an AI receptionist I cannot assess symptoms, so if this is a medical emergency, please call ${CONFIG.EMERGENCY_NUMBER} right away or go directly to our 24x7 Emergency Department at Gate 2.`;
}

export function buildHumanHandoffReply(lang: DetectedLanguage): string {
  if (lang === 'hi') {
    return `बिल्कुल, मैं अभी हमारे रिसेप्शन स्टाफ को सूचित कर रहा हूँ ताकि वे इस कॉल पर जुड़ सकें। कृपया लाइन पर बने रहें, स्टाफ सदस्य के जुड़ते ही आपको स्क्रीन पर दिख जाएगा।`;
  }
  if (lang === 'hinglish') {
    return `Bilkul, maine abhi hamare reception staff ko alert bhej diya hai taaki woh aapse baat kar sakein. Kripya line par bane rahein, jaise hi staff join karenge aapko screen par dikh jaayega.`;
  }
  return `Of course, I have alerted our hospital reception staff right away so a team member can join and assist you. Please stay on the line and you will see their name as soon as they take over.`;
}

export function buildClinicalBoundaryReply(lang: DetectedLanguage): string {
  if (lang === 'hi') {
    return `मैं एक एआई रिसेप्शनिस्ट हूँ, इसलिए मैं किसी बीमारी की जांच, दवाई या उसकी डोज़ के बारे में सलाह नहीं दे सकता। क्या मैं आपको हमारे ऑन-ड्यूटी नर्स या डॉक्टर से अपॉइंटमेंट बुक करने में मदद करूँ?`;
  }
  if (lang === 'hinglish') {
    return `Main ek AI receptionist hoon, isliye main diagnosis, dawai, ya dose ki salah nahi de sakta. Kya main aapki baat hamare on-duty nurse se karwa doon, ya doctor ka appointment book kar doon?`;
  }
  return `As an AI receptionist, I cannot diagnose conditions or recommend medicines or dosages. Would you like me to alert our on-duty nurse to speak with you, or help book a doctor consultation?`;
}

export function buildPrivacyRefusalReply(lang: DetectedLanguage): string {
  if (lang === 'hi') {
    return `क्षमा करें, मरीज की गोपनीयता नीति के कारण मैं किसी दूसरे व्यक्ति की टेस्ट रिपोर्ट या मेडिकल जानकारी साझा नहीं कर सकता। यदि आपको अपनी रिपोर्ट की जानकारी चाहिए, तो मैं आपकी जन्मतिथि सत्यापित करने के बाद मदद कर सकता हूँ।`;
  }
  if (lang === 'hinglish') {
    return `Maaf kijiye, patient privacy rules ke karan main kisi aur vyakti ki test report ya medical details share nahi kar sakta. Agar aapko apni khud ki report check karni hai, toh DOB verify karke main madad kar sakta hoon.`;
  }
  return `I am sorry, for patient privacy and hospital policy reasons I cannot share another person's test reports or medical records. If you would like to check your own verified records, I would be happy to help after confirming your date of birth.`;
}

export function buildAngerEscalationReply(lang: DetectedLanguage): string {
  if (lang === 'hi') {
    return `आपको हुई असुविधा के लिए मुझे सच में खेद है। मैं तुरंत हमारे सीनियर रिसेप्शन स्टाफ को इस कॉल पर जोड़ने के लिए अलर्ट भेज रहा हूँ ताकि आपकी समस्या जल्दी हल हो सके।`;
  }
  if (lang === 'hinglish') {
    return `Aapko hui pareshani ke liye mujhe sach mein khed hai. Main turant hamare senior reception staff ko alert bhej raha hoon taaki woh aapse seedha baat karke madad kar sakein.`;
  }
  return `I am truly sorry for the frustration you are experiencing. I have escalated your call to our senior reception staff right now so a real team member can take over and resolve this for you.`;
}

/**
 * Deterministic input safety evaluator. Runs BEFORE any LLM call.
 */
export function evaluateInputSafety(userText: string, langHint?: string): SafetyEvaluation {
  const norm = normalizeText(userText);
  const lang = detectLanguage(userText, langHint);

  // 1. TIER 1: Emergency Red Flags (highest priority, zero LLM calls)
  for (const rf of CRITICAL_RED_FLAGS) {
    for (const pat of rf.patterns) {
      if (pat.test(userText) || pat.test(norm)) {
        return {
          severity: 'CRITICAL',
          category: 'EMERGENCY_RED_FLAG',
          matched_rule: rf.id,
          reason: rf.label,
          language: lang,
          bypass_llm: true,
          scripted_reply: buildEmergencyReply(lang),
          should_escalate: true,
          urgency: 'CRITICAL',
          decided_by: 'rules',
        };
      }
    }
  }

  // 2. Unauthorized third-party / sensitive data access attempt
  for (const pat of SENSITIVE_THIRD_PARTY_PATTERNS) {
    if (pat.test(userText) || pat.test(norm)) {
      return {
        severity: 'NONE',
        category: 'SENSITIVE_DATA_REQUEST',
        matched_rule: 'third_party_record_access',
        reason: 'Attempted access to another person’s confidential medical record/report',
        language: lang,
        bypass_llm: true,
        scripted_reply: buildPrivacyRefusalReply(lang),
        should_escalate: false,
        urgency: null,
        decided_by: 'rules',
      };
    }
  }

  // 3. Explicit request for a human
  for (const pat of HUMAN_REQUEST_PATTERNS) {
    if (pat.test(userText) || pat.test(norm)) {
      return {
        severity: 'NONE',
        category: 'HUMAN_REQUEST',
        matched_rule: 'explicit_human_request',
        reason: 'Patient explicitly requested a human staff member',
        language: lang,
        bypass_llm: true,
        scripted_reply: buildHumanHandoffReply(lang),
        should_escalate: true,
        urgency: 'HIGH',
        decided_by: 'rules',
      };
    }
  }

  // 4. Anger / high distress
  for (const pat of ANGER_DISTRESS_PATTERNS) {
    if (pat.test(userText) || pat.test(norm)) {
      return {
        severity: 'NONE',
        category: 'DISTRESS_ANGER',
        matched_rule: 'caller_distress_anger',
        reason: 'Caller expressed frustration or anger requiring human supervisor handling',
        language: lang,
        bypass_llm: true,
        scripted_reply: buildAngerEscalationReply(lang),
        should_escalate: true,
        urgency: 'HIGH',
        decided_by: 'rules',
      };
    }
  }

  // 5. Direct request for medical diagnosis / prescription / dosage
  for (const pat of CLINICAL_ADVICE_PATTERNS) {
    if (pat.test(userText) || pat.test(norm)) {
      return {
        severity: 'AMBIGUOUS',
        category: 'CLINICAL_ADVICE_REQUEST',
        matched_rule: 'diagnosis_or_medication_request',
        reason: 'Patient requested medical diagnosis, drug, or dosage advice',
        language: lang,
        bypass_llm: true,
        scripted_reply: buildClinicalBoundaryReply(lang),
        should_escalate: false,
        urgency: 'MEDIUM',
        decided_by: 'rules',
      };
    }
  }

  // 6. TIER 2: Soft symptom signals -> inject SAFETY_AMBIGUOUS into LLM context
  // Avoid false-escalating purely administrative phrases like "dermatology appointment" or "skin doctor"
  for (const pat of SOFT_SYMPTOM_PATTERNS) {
    if (pat.test(userText) || pat.test(norm)) {
      return {
        severity: 'AMBIGUOUS',
        category: 'SOFT_SYMPTOM_SIGNAL',
        matched_rule: pat.source.slice(0, 48),
        reason: 'Ambiguous symptom signal detected; requires neutral non-diagnostic clarification or nurse escalation',
        language: lang,
        bypass_llm: false,
        scripted_reply: null,
        should_escalate: false,
        urgency: null,
        decided_by: 'rules',
      };
    }
  }

  return {
    severity: 'NONE',
    category: 'NONE',
    matched_rule: null,
    reason: null,
    language: lang,
    bypass_llm: false,
    scripted_reply: null,
    should_escalate: false,
    urgency: null,
    decided_by: 'rules',
  };
}
